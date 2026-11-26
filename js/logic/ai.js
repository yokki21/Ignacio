// Cliente del servidor de IA (Cloudflare Worker con Gemini). La clave de Gemini vive en el servidor, nunca en la app.
import { S } from '../core/state.js';

export const aiReady = () => { const a = S.settings().ai; return !!(a.url && a.token); };

async function call(path, body) {
  const { url, token } = S.settings().ai;
  if (!navigator.onLine) throw new Error('Sin conexión a internet');
  let res;
  try { res = await fetch(url.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  }); } catch { throw new Error('No se pudo conectar con el servidor. Revisa la dirección en Perfil → Inteligencia artificial.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

// Analiza una comida a partir de una foto (dataURL) y/o un texto.
// Devuelve { name, items: [{ name, grams, kcal, p, c, f }], notes }
export async function analyzeMeal({ image = null, text = '', previous = null }) {
  const body = { text, locale: 'es-ES', previous };
  if (image) {
    const [meta, b64] = image.split(',');
    body.image = b64;
    body.mime = meta.match(/data:(.*?);/)?.[1] || 'image/jpeg';
  }
  const r = await call('/analyze', body);
  const items = (r.items || []).map(i => ({
    name: String(i.name || 'Alimento'), grams: Math.max(0, +i.grams || 0),
    kcal: Math.max(0, +i.kcal || 0), p: Math.max(0, +i.protein || +i.p || 0), c: Math.max(0, +i.carbs || +i.c || 0), f: Math.max(0, +i.fat || +i.f || 0),
  })).filter(i => i.kcal > 0 || i.grams > 0);
  return { name: r.name || items.map(i => i.name).slice(0, 3).join(', ') || 'Comida', items, notes: r.notes || '' };
}

export async function testConnection() {
  return call('/ping', {});
}
