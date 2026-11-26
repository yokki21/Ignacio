// Recordatorios: locales mientras la app está abierta y push (servidor Cloudflare) con la app cerrada.
import { S, store, getDay, today, meals } from '../core/state.js';
import { workoutsOn } from './training-helpers.js';

const DEFAULT_MEAL_TIMES = { 2: ['14:00', '21:30'], 3: ['08:30', '14:00', '21:30'], 4: ['08:30', '14:00', '18:30', '21:30'], 5: ['08:30', '11:30', '14:30', '18:30', '21:30'], 6: ['08:00', '11:00', '14:00', '17:30', '21:00', '23:00'] };

export function mealTimes() {
  const ms = meals(); const r = S.settings().reminders;
  const def = DEFAULT_MEAL_TIMES[ms.length] || DEFAULT_MEAL_TIMES[4];
  return ms.map((m, i) => ({ id: m.id, name: m.name, time: r.mealTimes?.[m.id] || def[Math.min(i, def.length - 1)] }));
}

// Lista de avisos del día: [{ id, time: 'HH:MM', title, body, days: [0-6] | null }]
export function schedule() {
  const r = S.settings().reminders;
  if (!r.enabled) return [];
  const out = [];
  if (r.meals) mealTimes().forEach(m => out.push({ id: 'meal-' + m.id, time: m.time, title: `🍽️ ${m.name}`, body: 'Registra lo que comes o marca el plato del menú.' }));
  if (r.water) {
    const [qf] = r.quietTo.split(':').map(Number), [qt] = r.quietFrom.split(':').map(Number);
    for (let h = qf + 1; h < qt; h += Math.max(1, r.waterEvery)) out.push({ id: 'water-' + h, time: `${String(h).padStart(2, '0')}:00`, title: '💧 Agua', body: 'Un vaso de agua y lo apuntas en la app.' });
  }
  if (r.weigh) out.push({ id: 'weigh', time: r.weighTime, title: '⚖️ Pesaje', body: 'En ayunas y después del baño.', days: [1, 3, 5] });
  if (r.train && S.gym().trains) out.push({ id: 'train', time: r.trainTime, title: '🏋️ Entreno', body: 'Toca entrenar hoy. ¡Vamos!' });
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

// ---------- locales (con la app abierta) ----------
let timer = null;
export function startLocalReminders() {
  clearInterval(timer);
  timer = setInterval(checkLocal, 30000);
}
async function checkLocal() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date(); const hm = now.toTimeString().slice(0, 5); const d = today();
  const sent = store.get('remsent', {});
  for (const it of schedule()) {
    if (it.time !== hm || sent[d + it.id]) continue;
    if (it.days && !it.days.includes(now.getDay())) continue;
    if (it.id.startsWith('meal-') && getDay(d).entries.some(e => e.slot === it.id.slice(5))) continue;
    if (it.id === 'train' && workoutsOn(d)) continue;
    store.set('remsent', Object.fromEntries(Object.entries({ ...sent, [d + it.id]: 1 }).filter(([k]) => k >= d)), { silent: true });
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(it.title, { body: it.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: it.id });
  }
}

export async function askPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

// ---------- push (servidor) ----------
function b64ToBytes(b64) { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); }
export async function syncPush() {
  const { url, token } = S.settings().ai;
  const r = S.settings().reminders;
  if (!url || !token || !('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, reason: 'sin servidor o sin soporte de notificaciones push' };
  const reg = await navigator.serviceWorker.ready;
  const base = url.replace(/\/$/, '');
  const auth = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  if (!r.enabled) {
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await fetch(base + '/unsubscribe', { method: 'POST', headers: auth, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe(); }
    return { ok: true };
  }
  const { publicKey } = await (await fetch(base + '/vapid', { headers: auth })).json();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  const res = await fetch(base + '/subscribe', { method: 'POST', headers: auth, body: JSON.stringify({ subscription: sub.toJSON(), schedule: schedule(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
  // el service worker necesita saber dónde preguntar el texto del aviso
  const cache = await caches.open('ign-push');
  await cache.put('/push-config', new Response(JSON.stringify({ url: base, token, endpoint: sub.endpoint })));
  return { ok: res.ok, reason: res.ok ? '' : 'el servidor respondió ' + res.status };
}
