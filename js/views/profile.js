// Perfil y ajustes: respuestas del cuestionario, comidas, macros, recordatorios, IA, cuenta, importación y datos.
import { S, N, store, weightNow, meals } from '../core/state.js';
import { mealLayout } from '../data/presets.js';
import { esc, r0, r1, n0, sheet, toast, confirmSheet, choose } from '../core/ui.js';
import { on, rerender, go } from '../core/nav.js';
import { editSection, SECTIONS, sectionSummary, openOnboarding } from './onboarding.js';
import { importHevy } from './train.js';
import { parseMFP, mapMeal } from '../logic/importers.js';
import { mealTimes, schedule, askPermission, syncPush } from '../logic/reminders.js';
import { testConnection } from '../logic/ai.js';
import * as sync from '../core/sync.js';

const DIAS = [['1', 'L'], ['2', 'M'], ['3', 'X'], ['4', 'J'], ['5', 'V'], ['6', 'S'], ['0', 'D']];

export function viewProfile(root, params) {
  if (params[0] === 'comidas') return viewMeals(root);
  if (params[0] === 'avisos') return viewReminders(root);
  if (params[0] === 'ia') return viewAI(root);
  const p = S.profile(), set = S.settings(), plan = S.plan(), user = sync.currentUser();
  root.innerHTML = `
    <header class="top"><div class="row gap2"><span class="avatar" style="width:52px;height:52px;font-size:1.2rem" data-st="${sync.getStatus()}">${esc((p.name || '?').charAt(0).toUpperCase())}</span>
      <div><h1>${esc(p.name || 'Perfil')}</h1><div class="sub">${p.age} años · ${p.height} cm · ${r1(weightNow())} kg</div></div></div></header>

    <h2 class="sec">Cuenta</h2>
    <section class="card tight">
      ${!sync.configured() ? '<p class="small" style="padding:10px 0">La sincronización no está configurada: los datos se guardan solo en este dispositivo.</p>'
        : user ? `<div class="li"><span class="grow"><b>${esc(user.displayName || user.email)}</b><small>${esc(user.email || '')} · ${esc(sync.getStatus())}</small></span><button class="btn sm ghost" id="logout">Salir</button></div>`
        : `<div class="li"><span class="grow"><b>Guarda tus datos en la nube</b><small>Entra con Google para no perder nada y usar la app en varios dispositivos</small></span><button class="btn sm primary" id="login">Entrar</button></div>`}
    </section>

    <h2 class="sec">Tu plan</h2>
    <section class="card tight">${SECTIONS.map(([id, t]) => `<button class="li" data-sec="${id}"><span class="grow"><b>${esc(t)}</b><small>${esc(sectionSummary(id))}</small></span><span class="chev">›</span></button>`).join('')}
      <a class="li" href="#/perfil/comidas"><span class="grow"><b>Comidas del día</b><small>${meals().map(m => esc(m.name)).join(', ')}</small></span><span class="chev">›</span></a></section>
    <p class="muted xs" style="margin:0 4px">Al cambiar cualquier respuesta se recalculan calorías, macros, menú y, si quieres, tus rutinas.</p>

    <h2 class="sec">Calorías y macros</h2>
    <section class="card">
      <div class="stats"><div><small>Mantenimiento</small><b>${n0(plan.tdee)}</b></div><div><small>Objetivo medio</small><b>${n0(N.baseTarget(p, plan, weightNow()))}</b></div></div>
      <div class="grid2">
        <div><label class="lbl">Proteína (g/kg magro)</label><input class="input" data-p="proteinPerKgLbm" data-n type="number" step="0.1" value="${p.proteinPerKgLbm}"></div>
        <div><label class="lbl">Proteína fija (g)</label><input class="input" data-p="proteinOverride" data-n type="number" value="${p.proteinOverride ?? ''}" placeholder="Automática"></div>
        <div><label class="lbl">Grasa (% de kcal)</label><input class="input" data-p="fatPct" data-n type="number" value="${p.fatPct}"></div>
        <div><label class="lbl">RIR objetivo (entreno)</label><input class="input" data-s="targetRir" data-n type="number" value="${set.targetRir}"></div>
      </div>
      <label class="lbl">Días con más margen de calorías</label>
      <div class="chips round">${DIAS.map(([v, l]) => `<button data-d="${v}" class="${p.weekendDays.includes(+v) ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="lbl">Fijar mantenimiento a mano (kcal)</label>
      <div class="row gap"><input class="input" id="tdee" type="number" value="${plan.tdee}"><button class="btn soft" id="tdee-ok">Fijar</button></div>
      <p class="muted xs">Lo normal es dejar que lo ajuste la revisión semanal.</p>
    </section>

    <h2 class="sec">App</h2>
    <section class="card tight">
      <a class="li" href="#/perfil/avisos"><span class="grow"><b>🔔 Recordatorios</b><small>${set.reminders.enabled ? schedule().length + ' avisos al día' : 'Desactivados'}</small></span><span class="chev">›</span></a>
      <a class="li" href="#/perfil/ia"><span class="grow"><b>✨ Inteligencia artificial</b><small>${set.ai.url && set.ai.token ? 'Conectada a tu servidor' : 'Sin configurar (foto y voz)'}</small></span><span class="chev">›</span></a>
    </section>

    <h2 class="sec">Importar datos</h2>
    <section class="card tight">
      <label class="li"><span class="grow"><b>Historial de Hevy</b><small>CSV de entrenos (Hevy → Ajustes → Exportar datos)</small></span><span class="chev">›</span><input type="file" accept=".csv,text/csv" id="imp-hevy" hidden></label>
      <label class="li"><span class="grow"><b>Historial de MyFitnessPal</b><small>CSV de nutrición, peso o ejercicio (puedes elegir varios)</small></span><span class="chev">›</span><input type="file" accept=".csv,text/csv" id="imp-mfp" multiple hidden></label>
    </section>

    <h2 class="sec">Datos</h2>
    <section class="card tight">
      <button class="li" id="exp"><span class="grow"><b>Exportar copia</b><small>Archivo JSON con todos tus datos</small></span></button>
      <label class="li"><span class="grow"><b>Importar copia</b><small>Restaurar desde un JSON exportado</small></span><input type="file" accept="application/json,.json" id="imp" hidden></label>
      <button class="li" id="redo"><span class="grow"><b>Repetir el cuestionario</b><small>Vuelve a calcular tu plan desde el principio</small></span></button>
      <button class="li" id="wipe"><span class="grow"><b class="warn">Borrar los datos de este dispositivo</b></span></button>
    </section>
    <p class="muted xs center" style="margin:16px 0">Ignacio · Valores nutricionales aproximados (BEDCA/USDA, Open Food Facts) · Las estimaciones de IA pueden tener un margen de error.</p>`;

  const saveP = (k, v) => store.set('profile', { ...S.profile(), [k]: v });
  on(root, '[data-sec]', 'click', b => editSection(b.dataset.sec));
  on(root, '[data-p]', 'change', i => { saveP(i.dataset.p, i.value === '' ? null : parseFloat(i.value)); toast('Guardado'); });
  on(root, '[data-s]', 'change', i => { store.update('settings', {}, s => { s[i.dataset.s] = parseFloat(i.value); }); toast('Guardado'); });
  on(root, '[data-d]', 'click', b => { const d = +b.dataset.d, cur = S.profile().weekendDays; saveP('weekendDays', cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d]); rerender(); });
  on(root, '#tdee-ok', 'click', () => { const v = parseFloat(root.querySelector('#tdee').value); if (v > 1000 && v < 6000) { store.set('plan', { ...S.plan(), tdee: v }); toast('Mantenimiento fijado'); rerender(); } else toast('Pon un valor entre 1000 y 6000'); });
  on(root, '#login', 'click', async () => { try { await sync.login(); rerender(); } catch (e) { toast('No se pudo entrar: ' + (e.code || e.message)); } });
  on(root, '#logout', 'click', async () => { await sync.logout(); rerender(); });
  on(root, '#imp-hevy', 'change', i => i.files[0] && importHevy(i.files[0]));
  on(root, '#imp-mfp', 'change', i => i.files.length && importMFP([...i.files]));
  on(root, '#exp', 'click', () => {
    const blob = new Blob([JSON.stringify(store.exportAll())], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `ignacio-${N.iso()}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  });
  on(root, '#imp', 'change', async i => { try { store.importAll(JSON.parse(await i.files[0].text())); toast('Copia importada'); } catch { toast('Archivo no válido'); } });
  on(root, '#redo', 'click', () => openOnboarding());
  on(root, '#wipe', 'click', async () => {
    if (!await confirmSheet('¿Borrar todos los datos de este dispositivo? Si tienes cuenta, seguirán en la nube.', 'Borrar todo')) return;
    Object.keys(localStorage).filter(k => k.startsWith('ign4:')).forEach(k => localStorage.removeItem(k));
    location.reload();
  });
}

// ---------- importar MyFitnessPal ----------
async function importMFP(files) {
  const ms = meals();
  let nut = 0, wts = 0, ex = 0, unknown = 0;
  const days = {};
  for (const f of files) {
    const r = parseMFP(await f.text());
    if (r.type === 'nutrition') for (const row of r.rows) { (days[row.date] ??= []).push(row); nut++; }
    else if (r.type === 'weight') { const map = new Map(S.weights().map(w => [w.date, w])); r.rows.forEach(w => map.set(w.date, { date: w.date, kg: w.kg })); store.set('weights', [...map.values()].sort((a, b) => a.date.localeCompare(b.date))); wts += r.rows.length; }
    else if (r.type === 'exercise') for (const row of r.rows) { const key = 'day:' + row.date; const d = store.get(key, { entries: [], water: 0, acts: [], seeds: {}, swaps: {}, eaten: {} }); const id = 'mfp-' + row.date + '-' + N.norm(row.name).slice(0, 20); if (!(d.acts || []).some(a => a.id === id)) { d.acts = [...(d.acts || []), { id, type: 'otro', name: row.name, icon: '🏃', min: row.min, intensity: 'media', kcal: Math.round(row.kcal), note: 'MyFitnessPal' }]; store.set(key, d, { silent: true }); ex++; } }
    else unknown++;
  }
  for (const [date, rows] of Object.entries(days)) {
    const key = 'day:' + date;
    const d = store.get(key, { entries: [], water: 0, acts: [], seeds: {}, swaps: {}, eaten: {} });
    d.entries = (d.entries || []).filter(e => !e.mfp);
    rows.forEach((r, i) => d.entries.push({ id: `mfp-${date}-${i}`, slot: mapMeal(r.meal, ms), name: `MyFitnessPal · ${r.meal}`, g: 0, kcal: r.kcal, p: r.p, c: r.c, f: r.f, mfp: true }));
    store.set(key, d, { silent: true });
  }
  store.notifyAll();
  toast(nut || wts || ex ? `Importado: ${nut} comidas, ${wts} pesajes, ${ex} ejercicios${unknown ? ` · ${unknown} archivos no reconocidos` : ''}` : 'No reconozco esos archivos de MyFitnessPal');
}

// ---------- comidas del día ----------
function viewMeals(root) {
  const ms = S.settings().meals;
  const sum = ms.reduce((a, m) => a + (m.pct || 0), 0);
  root.innerHTML = `<header class="top"><a class="icon-btn" href="#/perfil">‹</a><h1 class="grow">Comidas del día</h1></header>
    <p class="muted small">Nombre de cada comida, qué parte de las calorías del día lleva y qué tipo de plato se propone.</p>
    ${ms.map((m, i) => `<section class="card"><div class="row gap"><input class="input grow" data-f="name" data-i="${i}" value="${esc(m.name)}">
        <div class="inwrap" style="width:96px"><input class="input" data-f="pct" data-i="${i}" type="number" value="${m.pct}"><span>%</span></div>
        <button class="icon-btn" data-del="${i}" ${ms.length <= 1 ? 'disabled' : ''} aria-label="Quitar">✕</button></div>
      <select class="input" data-f="style" data-i="${i}" style="margin-top:8px">${[['desayuno', 'Desayuno'], ['principal', 'Plato principal'], ['batido', 'Batido'], ['snack', 'Tentempié'], ['ligero', 'Ligero']].map(([v, l]) => `<option value="${v}" ${m.style === v ? 'selected' : ''}>${l}</option>`).join('')}</select></section>`).join('')}
    <p class="small ${sum === 100 ? 'ok' : 'warn'}">Suma: ${sum} %${sum === 100 ? '' : ' · se reparte automáticamente para que sume 100'}</p>
    <div class="row gap"><button class="btn soft grow" id="add">+ Comida</button><button class="btn soft grow" id="norm">Ajustar a 100 %</button></div>
    <button class="btn ghost block" id="reset">Restaurar según el número de comidas</button>`;
  const save = (fn) => { store.update('settings', {}, s => { s.meals = s.meals || S.settings().meals; fn(s.meals); }); viewMeals(root); };
  on(root, '[data-f]', 'change', i => save(m => { const x = m[+i.dataset.i]; x[i.dataset.f] = i.dataset.f === 'pct' ? Math.max(0, parseFloat(i.value) || 0) : i.value; }));
  on(root, '[data-del]', 'click', b => save(m => { m.splice(+b.dataset.del, 1); }));
  on(root, '#add', 'click', () => save(m => { m.push({ id: 'm' + Date.now().toString(36), name: 'Tentempié', pct: 10, style: 'snack' }); }));
  on(root, '#norm', 'click', () => save(m => { const t = m.reduce((a, x) => a + x.pct, 0) || 1; let acc = 0; m.forEach((x, i) => { x.pct = i === m.length - 1 ? 100 - acc : Math.round(x.pct / t * 100); acc += x.pct; }); }));
  on(root, '#reset', 'click', () => save(m => { m.splice(0, m.length, ...mealLayout(m.length, S.settings().shake !== false)); }));
}

// ---------- recordatorios ----------
function viewReminders(root) {
  const r = S.settings().reminders;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const sw = (k, label, sub) => `<label class="check"><span class="grow"><b>${label}</b>${sub ? `<br><small class="muted">${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" data-r="${k}" ${r[k] ? 'checked' : ''}><span></span></span></label>`;
  root.innerHTML = `<header class="top"><a class="icon-btn" href="#/perfil">‹</a><h1 class="grow">Recordatorios</h1></header>
    <section class="card">${sw('enabled', 'Activar recordatorios', perm === 'denied' ? '⚠ Las notificaciones están bloqueadas en el navegador' : perm === 'unsupported' ? '⚠ Este navegador no admite notificaciones' : '')}</section>
    <div class="${r.enabled ? '' : 'hidden'}">
      <section class="card">${sw('meals', 'Comidas', 'Si ya has registrado esa comida, no avisa')}
        <div class="grid2">${mealTimes().map(m => `<div><label class="lbl">${esc(m.name)}</label><input class="input" type="time" data-mt="${m.id}" value="${m.time}"></div>`).join('')}</div></section>
      <section class="card">${sw('water', 'Agua')}<div class="grid2"><div><label class="lbl">Cada (horas)</label><input class="input" type="number" data-v="waterEvery" value="${r.waterEvery}" min="1" max="6"></div>
        <div><label class="lbl">Sin avisos de</label><div class="row gap"><input class="input" type="time" data-v="quietFrom" value="${r.quietFrom}"><input class="input" type="time" data-v="quietTo" value="${r.quietTo}"></div></div></div></section>
      <section class="card">${sw('weigh', 'Pesaje', 'Lunes, miércoles y viernes')}<label class="lbl">Hora</label><input class="input" type="time" data-v="weighTime" value="${r.weighTime}"></section>
      <section class="card">${sw('train', 'Entreno', 'Si ya has entrenado ese día, no avisa')}<label class="lbl">Hora</label><input class="input" type="time" data-v="trainTime" value="${r.trainTime}"></section>
      <section class="card soft small">${S.settings().ai.url ? 'Los avisos llegan aunque la app esté cerrada gracias a tu servidor. Si cambias algo, pulsa «Guardar y sincronizar».' : 'Sin servidor configurado, los avisos solo llegan con la app abierta. Configura la IA (mismo servidor) para recibirlos siempre.'}</section>
      <button class="btn primary block" id="sync">Guardar y sincronizar</button>
      <button class="btn ghost block" id="test">Enviar un aviso de prueba</button>
    </div>`;
  const upd = (fn) => store.update('settings', {}, s => { s.reminders = { ...S.settings().reminders, ...(s.reminders || {}) }; fn(s.reminders); });
  on(root, '[data-r]', 'change', async i => {
    if (i.dataset.r === 'enabled' && i.checked) { const p = await askPermission(); if (p !== 'granted') { i.checked = false; return toast('Permite las notificaciones para activar los recordatorios'); } }
    upd(x => { x[i.dataset.r] = i.checked; });
    if (i.dataset.r === 'enabled') { viewReminders(root); pushSync(); }
  });
  on(root, '[data-mt]', 'change', i => upd(x => { x.mealTimes = { ...(x.mealTimes || {}), [i.dataset.mt]: i.value }; }));
  on(root, '[data-v]', 'change', i => upd(x => { x[i.dataset.v] = i.type === 'number' ? Math.max(1, +i.value) : i.value; }));
  on(root, '#sync', 'click', pushSync);
  on(root, '#test', 'click', async () => { const reg = await navigator.serviceWorker?.getRegistration(); if (reg && Notification.permission === 'granted') reg.showNotification('🔔 Ignacio', { body: 'Así se verán tus recordatorios.', icon: 'icons/icon-192.png' }); else toast('Activa los permisos de notificación'); });
}
async function pushSync() {
  if (!S.settings().ai.url) return toast('Guardado (solo con la app abierta: falta el servidor)');
  try { const r = await syncPush(); toast(r.ok ? 'Recordatorios sincronizados' : 'No se pudo sincronizar: ' + r.reason); } catch (e) { toast('No se pudo sincronizar: ' + e.message); }
}

// ---------- inteligencia artificial ----------
function viewAI(root) {
  const a = S.settings().ai;
  root.innerHTML = `<header class="top"><a class="icon-btn" href="#/perfil">‹</a><h1 class="grow">Inteligencia artificial</h1></header>
    <section class="card soft small">La foto de comida y la descripción por voz usan Gemini a través de tu propio servidor gratuito en Cloudflare. La clave de Gemini se guarda en el servidor, no en la app. Los pasos están en el README del repositorio.</section>
    <section class="card">
      <label class="lbl">Dirección del servidor</label><input class="input" id="ai-url" value="${esc(a.url)}" placeholder="https://ignacio-ai.tu-usuario.workers.dev">
      <label class="lbl">Contraseña de la app (APP_TOKEN)</label><input class="input" id="ai-token" type="password" value="${esc(a.token)}" placeholder="La que pusiste al crear el servidor">
      <button class="btn primary block" id="ai-save">Guardar y probar</button>
      <p class="small" id="ai-st"></p>
    </section>`;
  on(root, '#ai-save', 'click', async () => {
    const url = root.querySelector('#ai-url').value.trim().replace(/\/$/, ''), token = root.querySelector('#ai-token').value.trim();
    if (url && !/^https:\/\//.test(url)) return toast('La dirección debe empezar por https://');
    store.update('settings', {}, s => { s.ai = { url, token }; });
    const st = root.querySelector('#ai-st');
    if (!url || !token) { st.textContent = 'Guardado. Falta la dirección o la contraseña.'; return; }
    st.textContent = 'Probando conexión…';
    try { const r = await testConnection(); st.innerHTML = `<span class="ok">✓ Conectado${r.model ? ' · ' + esc(r.model) : ''}</span>`; } catch (e) { st.innerHTML = `<span class="warn">✗ ${esc(e.message)}</span>`; }
  });
}
