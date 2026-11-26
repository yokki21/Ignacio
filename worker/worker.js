// Servidor de Ignacio en Cloudflare Workers (plan gratuito).
// - POST /analyze   → analiza una foto o una descripción de comida con Gemini
// - GET  /vapid     → clave pública para los avisos push (se genera sola la primera vez)
// - POST /subscribe → guarda la suscripción y el horario de avisos
// - GET  /pending   → texto del último aviso (lo pide el service worker)
// - Cron cada 5 min → envía los avisos que tocan
//
// Variables (Settings → Variables and Secrets):
//   APP_TOKEN       (secreto) contraseña que pondrás en la app
//   GEMINI_API_KEY  (secreto) clave de Google AI Studio
//   MODEL           (opcional) por defecto gemini-2.5-flash
//   ALLOWED_ORIGIN  (opcional) por defecto https://yokki21.github.io
//   DAILY_LIMIT     (opcional) análisis máximos al día, por defecto 150
// Enlace KV: IGN

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function cors(env, req) {
  const allowed = (env.ALLOWED_ORIGIN || 'https://yokki21.github.io').split(',').map(s => s.trim());
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) || allowed.includes('*') ? origin || '*' : allowed[0],
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

async function safeEqual(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a || '')), crypto.subtle.digest('SHA-256', enc.encode(b || ''))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0 && !!a;
}
const hash = async (s) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(s))).slice(0, 24);

export default {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!env.APP_TOKEN || !(await safeEqual(token, env.APP_TOKEN))) return json({ error: 'Contraseña de la app incorrecta' }, 401, h);
    try {
      if (url.pathname === '/ping') return json({ ok: true, model: env.MODEL || 'gemini-2.5-flash', push: !!env.IGN }, 200, h);
      if (url.pathname === '/analyze' && req.method === 'POST') return json(await analyze(await req.json(), env), 200, h);
      if (url.pathname === '/vapid') return json({ publicKey: (await vapidKeys(env)).publicKey }, 200, h);
      if (url.pathname === '/subscribe' && req.method === 'POST') {
        const b = await req.json();
        if (!b.subscription?.endpoint) return json({ error: 'Suscripción no válida' }, 400, h);
        const id = await hash(b.subscription.endpoint);
        await env.IGN.put('sub:' + id, JSON.stringify({ subscription: b.subscription, schedule: (b.schedule || []).slice(0, 40), tz: b.tz || 'Europe/Madrid', sent: {} }));
        return json({ ok: true, id }, 200, h);
      }
      if (url.pathname === '/unsubscribe' && req.method === 'POST') {
        const b = await req.json();
        await env.IGN.delete('sub:' + (await hash(b.endpoint || '')));
        return json({ ok: true }, 200, h);
      }
      if (url.pathname === '/pending') {
        const id = await hash(url.searchParams.get('endpoint') || '');
        return json(JSON.parse((await env.IGN.get('msg:' + id)) || '{}'), 200, h);
      }
      return json({ error: 'No encontrado' }, 404, h);
    } catch (e) {
      return json({ error: e.message || 'Error del servidor' }, 500, h);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendDue(env));
  },
};

// ================= IA =================
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'Nombre corto del plato en español' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' }, grams: { type: 'NUMBER' }, kcal: { type: 'NUMBER' },
          protein: { type: 'NUMBER' }, carbs: { type: 'NUMBER' }, fat: { type: 'NUMBER' },
        },
        required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat'],
      },
    },
    notes: { type: 'STRING', description: 'Aviso breve si hay mucha incertidumbre (opcional)' },
  },
  required: ['name', 'items'],
};

async function analyze(body, env) {
  if (!env.GEMINI_API_KEY) throw new Error('Falta GEMINI_API_KEY en el servidor');
  if (!body.image && !(body.text || '').trim()) throw new Error('Envía una foto o una descripción');
  if (body.image && body.image.length > 6_000_000) throw new Error('La foto es demasiado grande');
  // límite diario para no pasarse nunca de la cuota gratuita
  if (env.IGN) {
    const k = 'count:' + new Date().toISOString().slice(0, 10);
    const n = +(await env.IGN.get(k)) || 0;
    if (n >= (+env.DAILY_LIMIT || 150)) throw new Error('Has llegado al límite de análisis de hoy');
    await env.IGN.put(k, String(n + 1), { expirationTtl: 172800 });
  }
  const prompt = [
    'Eres un dietista-nutricionista experto en cocina española. Analiza la comida y devuelve cada alimento por separado.',
    'Para cada alimento: nombre en español, gramos tal como se sirve (cocinado si está cocinado) y kcal, proteína, hidratos y grasa de ESA cantidad (no por 100 g).',
    'Estima las raciones con referencias visuales (plato, cubiertos, envases) y cuenta el aceite, las salsas y los rebozados de forma realista.',
    'Usa valores de tablas de composición españolas (BEDCA) cuando puedas. Redondea los gramos a múltiplos de 5.',
    body.text ? `Información del usuario (tiene prioridad sobre lo que veas): "${String(body.text).slice(0, 600)}"` : '',
    body.previous ? `Análisis anterior a corregir: ${JSON.stringify(body.previous).slice(0, 1500)}. Aplica la corrección del usuario y mantén lo demás.` : '',
    'Si no hay comida, devuelve items vacío.',
  ].filter(Boolean).join('\n');
  const parts = [{ text: prompt }];
  if (body.image) parts.push({ inline_data: { mime_type: body.mime || 'image/jpeg', data: body.image } });
  const model = env.MODEL || 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA } }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error('Gemini: ' + (data.error?.message || r.status));
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '{}';
  const out = JSON.parse(text);
  out.items = (out.items || []).filter(i => i && i.name).slice(0, 15);
  return out;
}

// ================= avisos push =================
async function vapidKeys(env) {
  if (!env.IGN) throw new Error('Falta el enlace KV «IGN» para los avisos');
  const saved = await env.IGN.get('vapid', 'json');
  if (saved) return saved;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const keys = { publicKey: b64url(await crypto.subtle.exportKey('raw', kp.publicKey)), privateJwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
  await env.IGN.put('vapid', JSON.stringify(keys));
  return keys;
}

async function vapidAuth(endpoint, keys) {
  const aud = new URL(endpoint).origin;
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64url(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:avisos@ignacio.app' })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${payload}`));
  return `vapid t=${header}.${payload}.${b64url(sig)}, k=${keys.publicKey}`;
}

function localNow(tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: (+parts.hour % 24) * 60 + +parts.minute, dow };
}

async function sendDue(env) {
  if (!env.IGN) return;
  const keys = await vapidKeys(env);
  const list = await env.IGN.list({ prefix: 'sub:' });
  for (const k of list.keys) {
    const rec = await env.IGN.get(k.name, 'json');
    if (!rec) continue;
    const now = localNow(rec.tz);
    const due = rec.schedule.filter(it => {
      const [hh, mm] = it.time.split(':').map(Number);
      const t = hh * 60 + mm;
      return now.minutes >= t && now.minutes - t < 10 && !rec.sent[now.date + it.id] && (!it.days || it.days.includes(now.dow));
    });
    if (!due.length) continue;
    const it = due[due.length - 1];
    const id = k.name.slice(4);
    await env.IGN.put('msg:' + id, JSON.stringify({ id: it.id, title: it.title, body: it.body }), { expirationTtl: 86400 });
    const res = await fetch(rec.subscription.endpoint, { method: 'POST', headers: { TTL: '3600', Urgency: 'normal', Authorization: await vapidAuth(rec.subscription.endpoint, keys), 'Content-Length': '0' } });
    if (res.status === 404 || res.status === 410) { await env.IGN.delete(k.name); continue; }
    due.forEach(d => { rec.sent[now.date + d.id] = 1; });
    rec.sent = Object.fromEntries(Object.entries(rec.sent).filter(([key]) => key.slice(0, 10) >= now.date));
    await env.IGN.put(k.name, JSON.stringify(rec));
  }
}
