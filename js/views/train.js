// Gimnasio al estilo Hevy: rutinas, entreno en curso, historial, ejercicios y estadísticas.
import { S, T as G, N, store, exercise, weightNow, today, getDay } from '../core/state.js';
import { esc, r0, r1, n0, fdate, fshort, sheet, closeSheet, toast, uid, confirmSheet, lineChart, beep, ask } from '../core/ui.js';
import { rerender, go, on } from '../core/nav.js';
import { generateRoutines } from '../logic/routines.js';
import { openCardio } from './log.js';

const fmtKg = G.fmtKg;
const session = () => store.get('session');
const saveSession = (s) => store.set('session', s, { silent: true });
const TABS = [['', 'Entrenar'], ['historial', 'Historial'], ['ejercicios', 'Ejercicios'], ['stats', 'Progreso']];
const SET_TYPES = { n: { l: 'Normal' }, w: { l: 'Calentamiento', s: 'C', c: 'tw' }, f: { l: 'Al fallo', s: 'F', c: 'tf' }, d: { l: 'Drop set', s: 'D', c: 'td' } };
const RESTS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
const fmtRest = (s) => (!s ? 'Desactivado' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ' ' + (s % 60) + ' s' : ''}`);
const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
const clock = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
function relDate(iso) {
  const d = iso.slice(0, 10), t = N.iso();
  if (d === t) return 'Hoy';
  if (d === N.addDays(t, -1)) return 'Ayer';
  return fdate(d);
}
// rutinas antiguas guardaban "sets" como número
export function normItem(it) {
  const sets = Array.isArray(it.sets) ? it.sets : Array.from({ length: it.sets || 3 }, () => ({ w: '', r: '' }));
  return { ex: it.ex, sets, rest: it.rest ?? null, note: it.note || '' };
}

// ================= tarjeta para "Hoy" y barra flotante =================
export function nextRoutineCard() {
  const s = session();
  if (s) return `<a class="card row gap2" href="#/entreno"><span class="thumb">⏱️</span><span class="grow"><small class="muted">Entreno en curso</small><b>${esc(s.name)}</b></span><span class="btn primary sm">Continuar</span></a>`;
  const r = G.nextRoutine(S.routines(), S.workouts());
  if (!r) return '';
  const items = r.items.map(normItem);
  return `<section class="card row gap2"><span class="thumb">🏋️</span><span class="grow"><small class="muted">Te toca</small><b>${esc(r.name)}</b><small class="muted">${items.length} ejercicios</small></span><button class="btn primary sm" data-start-routine="${r.id}">Empezar</button></section>`;
}

export function miniBar(route, params) {
  let bar = document.getElementById('mini-wk');
  const s = session();
  const onSession = route === 'entreno' && !params[0];
  if (!s || onSession) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement('a'); bar.id = 'mini-wk'; bar.href = '#/entreno';
    document.body.appendChild(bar);
  }
  const sec = Math.round((Date.now() - new Date(s.start)) / 1000);
  const rest = s.rest ? Math.max(0, Math.round((s.rest.until - Date.now()) / 1000)) : 0;
  bar.innerHTML = `<span class="mw-dot"></span><span><b>${esc(s.name)}</b><small>${clock(sec)}${rest ? ' · descanso ' + clock(rest) : ''}</small></span><span class="mw-go">Continuar ›</span>`;
}

// ================= router =================
export function viewTrain(root, params) {
  const [sub, id] = params;
  if (sub === 'rutina') return viewRoutineEditor(root, id);
  if (sub === 'ej') return viewExercise(root, id);
  if (sub === 'w') return viewWorkout(root, id);
  if (sub === 'historial') return viewHistory(root);
  if (sub === 'ejercicios') return viewLibrary(root);
  if (sub === 'stats') return viewStats(root);
  if (session()) return viewSession(root);
  viewHome(root);
}
const tabs = (cur) => `<div class="seg">${TABS.map(([k, l]) => `<a href="#/entreno${k ? '/' + k : ''}" class="${k === cur ? 'on' : ''}">${l}</a>`).join('')}</div>`;

// ================= Entrenar =================
function viewHome(root) {
  const routines = S.routines().map(r => ({ ...r, items: r.items.map(normItem) }));
  const next = G.nextRoutine(routines, S.workouts());
  root.innerHTML = `
    <header class="top"><h1>Entreno</h1><span></span></header>${tabs('')}
    <div class="row gap"><button class="btn soft grow" data-start="">＋ Entreno vacío</button><button class="btn soft grow" id="cardio">🏃 Cardio</button></div>
    ${weekCard()}
    <div class="sec-row"><h2 class="sec">Rutinas</h2><a class="linkbtn" href="#/entreno/rutina/nueva">+ Nueva</a></div>
    ${!routines.length ? `<section class="card"><p>Aún no tienes rutinas.</p><button class="btn primary block" id="gen">Generar mis rutinas</button>
      <p class="muted small">Se crean con tus respuestas de entrenamiento (Ajustes → Tu entrenamiento).</p></section>` : ''}
    ${routines.map(r => `<section class="card rcard ${next?.id === r.id ? 'next' : ''}">
      <div class="rc-head"><b>${esc(r.name)}</b><button class="icon-btn" data-rmenu="${r.id}" aria-label="Opciones">⋯</button></div>
      ${next?.id === r.id ? '<span class="chip-next">Te toca</span>' : ''}
      <p class="muted small rc-prev">${r.items.map(i => esc(exercise(i.ex).name)).join(', ')}</p>
      <button class="btn primary block" data-start="${r.id}">Empezar rutina</button>
    </section>`).join('')}
    ${routines.length ? `<section class="card soft small"><b>📈 Programa con progresión automática</b><p>Cada ejercicio usa doble progresión con tu RIR objetivo (${S.settings().targetRir}): cuando todas las series llegan al máximo de repeticiones, la app te propone subir peso; si te estancas dos sesiones, te propone bajar un poco y volver a construir.</p>
      <div class="row gap"><button class="btn sm" id="regen">Rehacer rutinas con mis respuestas</button><button class="btn sm ghost" id="plates">🧮 Discos</button></div></section>` : ''}`;
  on(root, '[data-start]', 'click', b => startSession(b.dataset.start));
  on(root, '#gen', 'click', () => regen(false));
  on(root, '#cardio', 'click', () => openCardio(today()));
  on(root, '#plates', 'click', () => openPlates(60));
  on(root, '#regen', 'click', () => regen(true));
  on(root, '[data-rmenu]', 'click', b => routineMenu(b.dataset.rmenu));
}

function weekCard() {
  const ws = S.workouts(); const mon = G.weekStart(today());
  const done = ws.filter(w => w.date.slice(0, 10) >= mon).length; const goal = S.gym().days || 0;
  let cardio = 0; for (let i = 0; i < 7; i++) cardio += (getDay(N.addDays(mon, i)).acts || []).length;
  if (!goal && !done && !cardio) return '';
  return `<section class="card"><div class="card-head"><b>Esta semana</b><span class="pill g">${done}/${goal || '—'} entrenos</span></div>
    <div class="track"><div style="width:${goal ? Math.min(100, done / goal * 100) : 0}%"></div></div>${cardio ? `<p class="muted small">+ ${cardio} ${cardio === 1 ? 'sesión' : 'sesiones'} de cardio o deporte</p>` : ''}</section>`;
}

async function regen(ask) {
  if (ask && !await confirmSheet('Se sustituyen las rutinas generadas por unas nuevas según tus respuestas. Las que creaste tú se mantienen.', 'Rehacer')) return;
  const { routines, exSettings } = generateRoutines({ ...S.gym(), trains: true });
  store.set('routines', [...S.routines().filter(r => !r.generated), ...routines]);
  store.update('exsettings', {}, o => Object.assign(o, exSettings));
  toast(`${routines.length} rutinas creadas`); rerender();
}

function routineMenu(id) {
  const r = S.routines().find(x => x.id === id);
  sheet(`<div class="sheet-head"><h3>${esc(r.name)}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="menu">
      <button data-a="edit">✏️ Editar rutina</button><button data-a="dup">⧉ Duplicar</button>
      <button data-a="del" class="danger">🗑 Borrar rutina</button></div>`, {
    onMount: (el, close) => on(el, '[data-a]', 'click', async b => {
      close();
      if (b.dataset.a === 'edit') go('#/entreno/rutina/' + id);
      if (b.dataset.a === 'dup') { store.set('routines', [...S.routines(), { ...structuredClone(r), id: 'r-' + uid(), name: r.name + ' (copia)', generated: false }]); rerender(); }
      if (b.dataset.a === 'del' && await confirmSheet(`¿Borrar «${r.name}»? El historial se mantiene.`, 'Borrar')) { store.set('routines', S.routines().filter(x => x.id !== id)); rerender(); }
    }),
  });
}

// ================= entreno en curso =================
export function startSession(routineId, fromWorkout = null) {
  if (session()) { toast('Ya tienes un entreno en curso'); return go('#/entreno'); }
  const r = S.routines().find(x => x.id === routineId);
  const workouts = S.workouts();
  const items = fromWorkout
    ? fromWorkout.exercises.map(e => ({ ex: e.ex, sets: e.sets.map(s => ({ w: '', r: '', type: s.type })), rest: e.rest ?? null }))
    : (r?.items || []).map(normItem);
  const exercises = items.map(it => newBlock(it, workouts));
  store.set('session', { id: 'w-' + uid(), routineId: fromWorkout?.routineId ?? r?.id ?? null, name: fromWorkout?.name || r?.name || 'Entreno', start: new Date().toISOString(), exercises });
  go('#/entreno');
}

function newBlock(item, workouts) {
  const target = S.settings().targetRir;
  const ex = exercise(item.ex);
  const hist = G.exerciseHistory(item.ex, workouts);
  const sug = G.suggestion(ex, hist, target);
  const sets = (item.sets.length ? item.sets : [{}, {}, {}]).map((t, i) => ({
    w: '', r: '', rir: target, type: t.type || 'n', done: false,
    // como en Hevy: manda lo que pone la rutina; si no pone nada, se usa la sugerencia de progresión
    pw: t.w !== '' && t.w != null ? t.w : (sug.w ?? ''),
    pr: t.r !== '' && t.r != null ? t.r : (sug.reps?.[i] ?? (hist.length ? sug.r : ex.repMin)),
  }));
  return { ex: item.ex, sets, note: item.note || '', rest: item.rest ?? ex.rest };
}

let durTimer = null;
function viewSession(root) {
  const s = session();
  const workouts = S.workouts();
  const target = S.settings().targetRir;
  root.innerHTML = `
    <div class="wk-head">
      <a class="icon-btn" href="#/hoy" title="Minimizar">⌄</a>
      <div class="wk-title"><input id="wk-name" value="${esc(s.name)}" aria-label="Nombre del entreno"></div>
      <button class="btn primary sm" id="fin">Terminar</button>
    </div>
    <div class="stats card flat" style="margin:4px 0 12px;padding:12px"><div><small>Duración</small><b id="wk-dur">0:00</b></div><div><small>Volumen</small><b id="wk-vol">0 kg</b></div><div><small>Series</small><b id="wk-sets">0</b></div></div>
    <div id="wk-ex">${s.exercises.map((b, bi) => blockHtml(b, bi, workouts, target)).join('')}</div>
    ${!s.exercises.length ? '<p class="muted center">Empieza añadiendo un ejercicio.</p>' : ''}
    <button class="btn primary block" id="addex">+ Añadir ejercicio</button>
    <div class="row gap"><button class="btn ghost grow" id="wk-settings">Ajustes</button><button class="btn danger-ghost grow" id="discard">Descartar entreno</button></div>`;
  updateStats(root);
  clearInterval(durTimer);
  durTimer = setInterval(() => { if (!document.getElementById('wk-dur')) return clearInterval(durTimer); updateStats(root); }, 1000);
  bindSession(root);
  tickRest();
}

function blockHtml(b, bi, workouts, target) {
  const ex = exercise(b.ex);
  const hist = G.exerciseHistory(b.ex, workouts);
  const prev = hist[0]?.sets || [];
  const sug = G.suggestion(ex, hist, target);
  let n = 0;
  return `<section class="hx" data-b="${bi}">
    <div class="hx-head"><a class="hx-name" href="#/entreno/ej/${esc(b.ex)}">${esc(ex.name)}</a><button class="icon-btn" data-exmenu="${bi}" aria-label="Opciones del ejercicio">⋯</button></div>
    <input class="hx-note" data-note="${bi}" value="${esc(b.note)}" placeholder="Añadir notas aquí…">
    <button class="hx-rest" data-rest="${bi}">⏱ Descanso: ${fmtRest(b.rest)}</button>
    ${hist.length ? `<p class="hx-sug sug-${sug.type || 'new'}">💡 ${esc(sug.text)}</p>` : `<p class="hx-sug">💡 ${ex.repMin}-${ex.repMax} reps dejando ${target} en recámara</p>`}
    <div class="hx-row hx-th"><span><span class="l">SERIE</span><span class="s">#</span></span><span><span class="l">ANTERIOR</span><span class="s">ANT.</span></span><span>KG</span><span>REPS</span><span>RIR</span><span>✓</span></div>
    ${b.sets.map((st, si) => {
      const t = SET_TYPES[st.type] || SET_TYPES.n;
      const label = t.s || String(++n);
      const p = prev[si];
      return `<div class="hx-swipe" data-k="${bi}|${si}"><div class="hx-row ${st.done ? 'done' : ''}">
        <button class="setno ${t.c || ''}" data-type="${bi}|${si}">${label}</button>
        <button class="prev" data-prev="${bi}|${si}" ${p ? '' : 'disabled'}>${p ? `${fmtKg(p.w)} kg × ${p.r}` : '—'}</button>
        <input class="hx-in" type="number" inputmode="decimal" step="0.25" data-f="w" data-k="${bi}|${si}" value="${st.w}" placeholder="${st.pw ?? ''}">
        <input class="hx-in" type="number" inputmode="numeric" data-f="r" data-k="${bi}|${si}" value="${st.r}" placeholder="${st.pr ?? ''}">
        <select class="hx-in rir" data-f="rir" data-k="${bi}|${si}">${[0, 1, 2, 3, 4, 5].map(x => `<option ${+st.rir === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <button class="chk ${st.done ? 'on' : ''}" data-done="${bi}|${si}" aria-label="Completar serie">✓</button>
      </div><div class="hx-del">Borrar</div></div>`;
    }).join('')}
    <button class="hx-addset" data-addset="${bi}">+ Añadir serie</button>
  </section>`;
}

function updateStats(root) {
  const s = session(); if (!s) return;
  let sets = 0, vol = 0;
  for (const b of s.exercises) for (const st of b.sets) if (st.done && st.type !== 'w') { sets++; vol += (+st.w || 0) * (+st.r || 0); }
  const q = (id) => root.querySelector(id);
  if (q('#wk-dur')) q('#wk-dur').textContent = clock(Math.round((Date.now() - new Date(s.start)) / 1000));
  if (q('#wk-vol')) q('#wk-vol').textContent = n0(vol) + ' kg';
  if (q('#wk-sets')) q('#wk-sets').textContent = sets;
}

function bindSession(root) {
  const upd = (fn) => { const x = session(); fn(x); saveSession(x); return x; };
  const redrawBlock = (bi) => {
    const x = session(); const el = root.querySelector(`.hx[data-b="${bi}"]`);
    if (!el) return viewSession(root);
    const tmp = document.createElement('div'); tmp.innerHTML = blockHtml(x.exercises[bi], bi, S.workouts(), S.settings().targetRir);
    el.replaceWith(tmp.firstElementChild); bindSession(root);
  };
  const key = (el) => el.dataset.k.split('|').map(Number);
  // evita enlazar dos veces los mismos elementos
  const once = (sel, evt, fn) => root.querySelectorAll(sel).forEach(el => { if (el.dataset['b' + evt]) return; el.dataset['b' + evt] = 1; el.addEventListener(evt, (e) => fn(el, e)); });

  once('#wk-name', 'change', i => upd(x => { x.name = i.value.trim() || 'Entreno'; }));
  once('[data-f]', 'input', i => { const [bi, si] = key(i); upd(x => { x.exercises[bi].sets[si][i.dataset.f] = i.value === '' ? '' : parseFloat(i.value); }); updateStats(root); });
  once('[data-note]', 'change', i => upd(x => { x.exercises[+i.dataset.note].note = i.value; }));
  once('[data-done]', 'click', b => {
    const [bi, si] = b.dataset.done.split('|').map(Number);
    const x = upd(x => {
      const st = x.exercises[bi].sets[si];
      if (!st.done) {
        if (st.w === '' && st.pw !== '' && st.pw != null) st.w = +st.pw;
        if (st.r === '' && st.pr) st.r = +st.pr;
        if (st.r === '' || st.r == null) return;
        if (st.w === '') st.w = 0;
      }
      st.done = !st.done;
      const rest = x.exercises[bi].rest;
      if (st.done && st.type !== 'w' && rest) x.rest = { until: Date.now() + rest * 1000, total: rest };
    });
    const st = x.exercises[bi].sets[si];
    if (!st.done && (st.r === '' || st.r == null)) return toast('Pon las repeticiones');
    const row = b.closest('.hx-row');
    row.classList.toggle('done', st.done); b.classList.toggle('on', st.done);
    row.querySelector('[data-f="w"]').value = st.w; row.querySelector('[data-f="r"]').value = st.r;
    if (st.done && navigator.vibrate) navigator.vibrate(30);
    updateStats(root); tickRest();
  });
  once('[data-prev]', 'click', b => {
    const [bi, si] = b.dataset.prev.split('|').map(Number);
    const p = G.exerciseHistory(session().exercises[bi].ex, S.workouts())[0]?.sets[si];
    if (!p) return;
    upd(x => { Object.assign(x.exercises[bi].sets[si], { w: p.w, r: p.r }); });
    const row = b.closest('.hx-row'); row.querySelector('[data-f="w"]').value = p.w; row.querySelector('[data-f="r"]').value = p.r;
    updateStats(root);
  });
  once('[data-type]', 'click', b => {
    const [bi, si] = b.dataset.type.split('|').map(Number);
    sheet(`<div class="sheet-head"><h3>Tipo de serie</h3><button class="icon-btn" data-close>✕</button></div><div class="menu">
      ${Object.entries(SET_TYPES).map(([k, t]) => `<button data-t="${k}"><span class="setno ${t.c || ''}">${t.s || '1'}</span> ${t.l}</button>`).join('')}
      <button data-t="del" class="danger">🗑 Borrar serie</button></div>`, {
      onMount: (el, close) => on(el, '[data-t]', 'click', x => {
        close();
        upd(s => { if (x.dataset.t === 'del') s.exercises[bi].sets.splice(si, 1); else s.exercises[bi].sets[si].type = x.dataset.t; });
        redrawBlock(bi); updateStats(root);
      }),
    });
  });
  once('[data-addset]', 'click', b => {
    const bi = +b.dataset.addset;
    upd(x => { const sets = x.exercises[bi].sets; const l = sets[sets.length - 1]; sets.push({ w: '', r: '', rir: l?.rir ?? S.settings().targetRir, type: 'n', done: false, pw: l?.w !== '' ? l?.w : l?.pw, pr: l?.r !== '' ? l?.r : l?.pr }); });
    redrawBlock(bi);
  });
  once('[data-rest]', 'click', b => {
    const bi = +b.dataset.rest;
    sheet(`<div class="sheet-head"><h3>Descanso entre series</h3><button class="icon-btn" data-close>✕</button></div>
      <div class="chips">${RESTS.map(r => `<button data-r="${r}" class="${session().exercises[bi].rest === r ? 'on' : ''}">${fmtRest(r)}</button>`).join('')}</div>`, {
      onMount: (el, close) => on(el, '[data-r]', 'click', x => { close(); upd(s => { s.exercises[bi].rest = +x.dataset.r; }); redrawBlock(bi); }),
    });
  });
  once('[data-exmenu]', 'click', b => exerciseMenu(+b.dataset.exmenu, root));
  once('#addex', 'click', () => pickExercises(ids => { upd(x => { ids.forEach(id => x.exercises.push(newBlock({ ex: id, sets: [{}, {}, {}] }, S.workouts()))); }); viewSession(root); window.scrollTo(0, document.body.scrollHeight); }, { multi: true }));
  once('#discard', 'click', async () => { if (await confirmSheet('¿Descartar el entreno? No se guardará nada.', 'Descartar')) { store.del('session'); clearInterval(durTimer); rerender(); } });
  once('#wk-settings', 'click', () => {
    sheet(`<div class="sheet-head"><h3>Ajustes del entreno</h3><button class="icon-btn" data-close>✕</button></div>
      <label class="lbl">Descanso por defecto para todos los ejercicios</label>
      <div class="chips">${RESTS.map(r => `<button data-r="${r}">${fmtRest(r)}</button>`).join('')}</div>
      <p class="muted small">El RIR objetivo y los rangos de repeticiones se cambian en Ajustes y en la ficha de cada ejercicio.</p>`, {
      onMount: (el, close) => on(el, '[data-r]', 'click', x => { close(); upd(s => { s.exercises.forEach(e => { e.rest = +x.dataset.r; }); }); viewSession(root); }),
    });
  });
  once('#fin', 'click', () => finishSession(root));
  // deslizar a la izquierda para borrar una serie
  root.querySelectorAll('.hx-swipe').forEach(w => {
    if (w.dataset.bsw) return; w.dataset.bsw = 1;
    const row = w.querySelector('.hx-row'); let x0 = null, y0 = null, dx = 0;
    w.addEventListener('touchstart', e => { if (e.target.closest('input,select')) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; }, { passive: true });
    w.addEventListener('touchmove', e => {
      if (x0 === null) return;
      dx = e.touches[0].clientX - x0;
      if (Math.abs(e.touches[0].clientY - y0) > 30) { x0 = null; row.style.transform = ''; return; }
      if (dx < -8) { w.classList.add('sw'); row.style.transform = `translateX(${Math.max(dx, -110)}px)`; }
    }, { passive: true });
    w.addEventListener('touchend', () => {
      if (x0 !== null && dx < -80) {
        const [bi, si] = w.dataset.k.split('|').map(Number);
        upd(x => { x.exercises[bi].sets.splice(si, 1); }); redrawBlock(bi); updateStats(root);
      } else { row.style.transform = ''; setTimeout(() => w.classList.remove('sw'), 160); }
      x0 = null;
    });
  });
}

function exerciseMenu(bi, root) {
  const s = session();
  const name = exercise(s.exercises[bi].ex).name;
  sheet(`<div class="sheet-head"><h3>${esc(name)}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="menu">
      <button data-a="up" ${bi === 0 ? 'disabled' : ''}>↑ Subir</button><button data-a="down" ${bi === s.exercises.length - 1 ? 'disabled' : ''}>↓ Bajar</button>
      <button data-a="warm">🔥 Añadir series de calentamiento</button><button data-a="plates">🧮 Calculadora de discos</button>
      <button data-a="swap">⇄ Sustituir ejercicio</button><button data-a="info">📈 Ver historial y récords</button>
      <button data-a="del" class="danger">🗑 Quitar ejercicio</button></div>`, {
    onMount: (el, close) => on(el, '[data-a]', 'click', b => {
      close();
      const a = b.dataset.a;
      const upd = (fn) => { const x = session(); fn(x); saveSession(x); viewSession(root); };
      if (a === 'up') upd(x => { [x.exercises[bi - 1], x.exercises[bi]] = [x.exercises[bi], x.exercises[bi - 1]]; });
      if (a === 'down') upd(x => { [x.exercises[bi + 1], x.exercises[bi]] = [x.exercises[bi], x.exercises[bi + 1]]; });
      if (a === 'del') upd(x => { x.exercises.splice(bi, 1); });
      if (a === 'info') go('#/entreno/ej/' + s.exercises[bi].ex);
      if (a === 'plates') { const b0 = s.exercises[bi]; const w = +(b0.sets.find(x => x.type !== 'w' && (x.w !== '' || x.pw))?.w || b0.sets.find(x => x.pw)?.pw || 60); openPlates(w); }
      if (a === 'warm') {
        const b0 = s.exercises[bi]; const ex = exercise(b0.ex);
        const work = +(b0.sets.find(x => x.type !== 'w' && x.w !== '')?.w || b0.sets.find(x => x.type !== 'w' && x.pw)?.pw || 0);
        if (!work) return toast('Pon primero el peso de tu primera serie efectiva');
        const ws = G.warmupSets(work, ex, S.settings().bar || 20);
        if (!ws.length) return toast('Con ese peso no hace falta calentamiento');
        upd(x => { const blk = x.exercises[bi]; blk.sets = [...ws.map(w => ({ w: '', r: '', pw: w.w, pr: w.r, rir: 5, type: 'w', done: false })), ...blk.sets.filter(y => y.type !== 'w')]; });
        toast(`${ws.length} series de calentamiento añadidas`);
      }
      if (a === 'swap') pickExercises(([id]) => upd(x => { x.exercises[bi] = newBlock({ ex: id, sets: x.exercises[bi].sets.map(() => ({})) }, S.workouts()); }));
    }),
  });
}

async function finishSession(root) {
  let s = session();
  const pending = s.exercises.reduce((a, b) => a + b.sets.filter(x => !x.done && (x.r !== '' || x.w !== '')).length, 0);
  if (pending) {
    const choice = await new Promise(res => {
      let done = false;
      sheet(`<h3>Tienes ${pending} ${pending > 1 ? 'series' : 'serie'} con datos sin marcar</h3>
        <div class="menu"><button data-c="mark">✓ Marcarlas como hechas</button><button data-c="drop">Descartarlas</button><button data-c="cancel">Volver al entreno</button></div>`, {
        onMount: (el, close) => on(el, '[data-c]', 'click', b => { done = true; close(); res(b.dataset.c); }),
        onClose: () => { if (!done) res('cancel'); },
      });
    });
    if (choice === 'cancel') return;
    if (choice === 'mark') { s.exercises.forEach(b => b.sets.forEach(x => { if (!x.done && x.r !== '') { x.done = true; if (x.w === '') x.w = 0; } })); saveSession(s); }
  }
  s = session();
  const exercises = s.exercises.map(b => ({ ex: b.ex, note: b.note, rest: b.rest, sets: b.sets.filter(x => x.done && +x.r > 0).map(x => ({ w: +x.w || 0, r: +x.r, rir: +x.rir, type: x.type, done: true })) })).filter(b => b.sets.length);
  if (!exercises.length) {
    if (await confirmSheet('No hay ninguna serie completada. ¿Descartar el entreno?', 'Descartar')) { store.del('session'); rerender(); }
    return;
  }
  const duration = Math.max(1, Math.round((Date.now() - new Date(s.start)) / 60000));
  const draft = { id: s.id, date: s.start, routineId: s.routineId, name: s.name, duration, exercises, source: 'app' };
  const before = S.workouts();
  const prs = G.workoutPRs(draft, before);
  const st = G.workoutStats(draft);
  sheet(`<div class="sheet-head"><h3>Guardar entreno</h3><button class="icon-btn" data-close>✕</button></div>
    <input class="input big2" id="sv-name" value="${esc(s.name)}">
    <div class="stats card flat" style="margin:4px 0 12px;padding:12px"><div><small>Duración</small><b>${fmtDur(duration)}</b></div><div><small>Volumen</small><b>${n0(st.vol)} kg</b></div><div><small>Series</small><b>${st.sets}</b></div><div><small>Récords</small><b>${prs.reduce((a, p) => a + p.kinds.length, 0)}</b></div></div>
    <label class="lbl">Descripción (opcional)</label><textarea class="input" id="sv-desc" rows="3" placeholder="¿Cómo ha ido? Sensaciones, molestias…"></textarea>
    ${S.routines().some(r => r.id === s.routineId) ? '<label class="habit check"><span>Actualizar la rutina con los pesos y repeticiones de hoy</span><input type="checkbox" id="sv-upd" checked></label>' : ''}
    <button class="btn primary block" id="sv-ok">Guardar entreno</button>
    <button class="btn danger-ghost block" id="sv-discard">Descartar entreno</button>`, {
    full: true,
    onMount: (el, close) => {
      el.querySelector('#sv-discard').addEventListener('click', async () => { if (await confirmSheet('¿Descartar el entreno?', 'Descartar')) { store.del('session'); rerender(); } });
      el.querySelector('#sv-ok').addEventListener('click', () => {
        const w = { ...draft, name: el.querySelector('#sv-name').value.trim() || s.name, note: el.querySelector('#sv-desc').value.trim(), prs };
        store.set('wk:' + w.id, w);
        if (el.querySelector('#sv-upd')?.checked) updateRoutineFrom(w);
        store.del('session'); clearInterval(durTimer);
        close();
        const num = S.workouts().length;
        sheet(`<div class="done-hero"><div class="trophy">${prs.length ? '🏆' : '💪'}</div><h2>¡Entreno completado!</h2><p class="muted">Es tu entreno número ${num}</p></div>
          <div class="stats card flat" style="margin:4px 0 12px;padding:12px"><div><small>Duración</small><b>${fmtDur(duration)}</b></div><div><small>Volumen</small><b>${n0(st.vol)} kg</b></div><div><small>Series</small><b>${st.sets}</b></div></div>
          ${prs.length ? `<h4>Récords personales</h4><div class="list">${prs.map(p => `<div class="li"><span><b>${esc(exercise(p.ex).name)}</b><small>${p.kinds.map(k => `🏅 ${k.label}${k.k === 'peso' ? ': ' + fmtKg(k.v) + ' kg' : k.k === '1rm' ? ': ' + r1(k.v) + ' kg' : ': ' + n0(k.v) + ' kg'}`).join(' · ')}</small></span></div>`).join('')}</div>` : ''}
          <button class="btn primary block" data-close>Hecho</button>`, { onClose: () => go('#/entreno/historial') });
      });
    },
  });
}

// Actualiza la rutina con lo hecho en el entreno (ejercicios, series, pesos y reps)
function updateRoutineFrom(w) {
  const list = S.routines();
  const i = list.findIndex(r => r.id === w.routineId);
  if (i < 0) return;
  list[i] = { ...list[i], generated: false, items: w.exercises.map(e => ({ ex: e.ex, sets: e.sets.map(s => ({ w: s.w, r: s.r, type: s.type })), rest: e.rest ?? null, note: list[i].items.map(normItem).find(x => x.ex === e.ex)?.note || '' })) };
  store.set('routines', list);
}

// ================= calculadora de discos =================
const PLATE_COLORS = { 25: '#d93636', 20: '#2f6fd6', 15: '#e0a800', 10: '#2c9a4b', 5: '#5b6670', 2.5: '#8a5cd0', 1.25: '#9aa5a0' };
export function openPlates(weight = 60) {
  const set = S.settings();
  let w = weight, bar = set.bar || 20;
  let el;
  const viz = () => {
    const r = G.plates(w, bar);
    const pl = (p) => `<div class="pl" style="background:${PLATE_COLORS[p]};height:${40 + p * 2.6}px;width:${p >= 10 ? 22 : 16}px">${G.fmtKg(p)}</div>`;
    return `<div class="plates">${r.perSide.slice().reverse().map(pl).join('')}<div class="bar"></div>${r.perSide.map(pl).join('')}</div>
      <p class="center"><b>Por lado:</b> ${r.perSide.length ? r.perSide.map(G.fmtKg).join(' + ') + ' kg' : 'solo la barra'}</p>
      ${!r.ok ? `<p class="center warn small">${w < bar ? 'El peso es menor que la barra' : `No se puede exacto: sobran ${G.fmtKg(Math.abs(r.rest))} kg`}</p>` : ''}`;
  };
  const draw = () => {
    el.innerHTML = `<div class="sheet-head"><h3>Calculadora de discos</h3><button class="icon-btn" data-x>✕</button></div>
      <div class="grid2"><div><label class="lbl">Peso total</label><div class="inwrap"><input class="input big" id="pl-w" type="number" inputmode="decimal" step="1.25" value="${w}"><span>kg</span></div></div>
        <div><label class="lbl">Barra</label><div class="chips">${[20, 15, 10].map(b => `<button data-b="${b}" class="${bar === b ? 'on' : ''}">${b} kg</button>`).join('')}</div></div></div>
      <div id="pl-viz">${viz()}</div>
      <div class="chips round" style="justify-content:center">${[-5, -2.5, 2.5, 5].map(x => `<button data-d="${x}">${x > 0 ? '+' : ''}${G.fmtKg(x)}</button>`).join('')}</div>`;
    const inp = el.querySelector('#pl-w');
    on(el, '[data-x]', 'click', () => closeSheet());
    on(el, '[data-b]', 'click', b => { bar = +b.dataset.b; store.update('settings', {}, o => { o.bar = bar; }); draw(); });
    on(el, '[data-d]', 'click', b => { w = Math.max(0, (parseFloat(inp.value) || 0) + +b.dataset.d); inp.value = w; el.querySelector('#pl-viz').innerHTML = viz(); });
    inp.addEventListener('input', () => { w = parseFloat(inp.value) || 0; el.querySelector('#pl-viz').innerHTML = viz(); });
  };
  sheet('<div id="pl"></div>', { onMount: (x) => { el = x.querySelector('#pl'); draw(); } });
}

// ================= temporizador de descanso =================
let restTimer = null;
export function tickRest() {
  let bar = document.getElementById('rest-bar');
  const s = session();
  const onSession = !!document.getElementById('wk-dur');
  if (document.getElementById('mini-wk')) { const p = location.hash.replace(/^#\/?/, '').split('/'); miniBar(p[0], p.slice(1)); }
  if (!s?.rest) { bar?.remove(); clearInterval(restTimer); restTimer = null; return; }
  const left = Math.round((s.rest.until - Date.now()) / 1000);
  if (left <= 0) { const x = session(); delete x.rest; saveSession(x); beep(); toast('¡Descanso terminado!'); return tickRest(); }
  if (!restTimer) restTimer = setInterval(tickRest, 500);
  if (!onSession) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'rest-bar';
    bar.innerHTML = `<div class="rb-prog"><div></div></div><div class="rb-row"><button data-r="-15">−15</button><b id="rest-t"></b><button data-r="15">+15</button><button data-r="x" class="skip">Saltar</button></div>`;
    document.body.appendChild(bar);
    bar.addEventListener('click', e => {
      const v = e.target.dataset?.r; if (!v) return;
      const x = session(); if (!x?.rest) return;
      if (v === 'x') delete x.rest; else { x.rest.until += (+v) * 1000; x.rest.total = Math.max(x.rest.total, Math.round((x.rest.until - Date.now()) / 1000)); }
      saveSession(x); tickRest();
    });
  }
  bar.querySelector('#rest-t').textContent = clock(left);
  bar.querySelector('.rb-prog div').style.width = `${Math.min(100, (left / (s.rest.total || left)) * 100)}%`;
}
setTimeout(tickRest, 300);

// ================= selector de ejercicios =================
export function pickExercises(onPick, { multi = false } = {}) {
  const muscles = [...new Set(G.allExercises(S.customEx()).map(e => e.muscle))];
  const sel = new Set();
  let muscle = '', q = '';
  const recentIds = [...new Set(S.workouts().slice(0, 15).flatMap(w => w.exercises.map(e => e.ex)))].slice(0, 12);
  sheet(`<div class="sheet-head"><h3>${multi ? 'Añadir ejercicios' : 'Elegir ejercicio'}</h3><button class="icon-btn" data-close>✕</button></div>
    <input class="input" id="pe-q" type="search" placeholder="Buscar ejercicio">
    <div class="hscroll" id="pe-m"><button data-m="" class="on">Todos</button>${muscles.map(m => `<button data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div>
    <div id="pe-res"></div>
    <div class="pe-foot"><button class="btn ghost" id="pe-new">+ Crear</button>${multi ? '<button class="btn primary grow" id="pe-ok" disabled>Añadir</button>' : ''}</div>`, {
    full: true,
    onMount: (el, close) => {
      const res = el.querySelector('#pe-res');
      const row = (e) => `<button class="exrow ${sel.has(e.id) ? 'sel' : ''}" data-id="${e.id}"><span class="exav">${esc(e.muscle.slice(0, 2))}</span><span><b>${esc(e.name)}</b><small>${esc(e.muscle)} · ${esc(e.eq)}</small></span>${multi ? `<span class="exchk">${sel.has(e.id) ? '✓' : ''}</span>` : ''}</button>`;
      const draw = () => {
        const n = N.norm(q);
        const all = G.allExercises(S.customEx()).filter(e => (!muscle || e.muscle === muscle) && (!n || N.norm(e.name + ' ' + e.muscle).includes(n)));
        const rec = !n && !muscle ? recentIds.map(id => all.find(e => e.id === id)).filter(Boolean) : [];
        res.innerHTML = (rec.length ? `<h4 class="muted small up">Recientes</h4>${rec.map(row).join('')}<h4 class="muted small up">Todos</h4>` : '') + all.map(row).join('');
        on(res, '[data-id]', 'click', b => {
          if (!multi) { close(); onPick([b.dataset.id]); return; }
          sel.has(b.dataset.id) ? sel.delete(b.dataset.id) : sel.add(b.dataset.id);
          draw();
          const ok = el.querySelector('#pe-ok'); ok.disabled = !sel.size; ok.textContent = sel.size ? `Añadir ${sel.size} ${sel.size > 1 ? 'ejercicios' : 'ejercicio'}` : 'Añadir';
        });
      };
      el.querySelector('#pe-q').addEventListener('input', e => { q = e.target.value; draw(); });
      on(el, '#pe-m button', 'click', b => { muscle = b.dataset.m; el.querySelectorAll('#pe-m button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
      el.querySelector('#pe-ok')?.addEventListener('click', () => { close(); onPick([...sel]); });
      el.querySelector('#pe-new').addEventListener('click', () => createExercise(id => onPick([id]), el.querySelector('#pe-q').value));
      draw();
    },
  });
}
// compatibilidad con otros módulos
export const pickExercise = (fn) => pickExercises(([id]) => fn(id));

function createExercise(onPick, name = '') {
  sheet(`<div class="sheet-head"><h3>Nuevo ejercicio</h3><button class="icon-btn" data-close>✕</button></div>
    <label class="lbl">Nombre</label><input class="input" id="ce-n" value="${esc(name)}">
    <label class="lbl">Músculo principal</label><input class="input" id="ce-m" list="musc" placeholder="Pecho, Espalda…">
    <datalist id="musc">${[...new Set(G.allExercises().map(e => e.muscle))].map(m => `<option>${esc(m)}</option>`).join('')}</datalist>
    <div class="grid2"><div><label class="lbl">Tipo</label><select class="input" id="ce-k"><option value="c">Compuesto</option><option value="i">Aislamiento</option></select></div>
    <div><label class="lbl">Material</label><select class="input" id="ce-e"><option>barra</option><option>mancuerna</option><option>maquina</option><option>polea</option><option>peso corporal</option></select></div>
    <div><label class="lbl">Reps mín.</label><input class="input" id="ce-a" type="number" value="8"></div><div><label class="lbl">Reps máx.</label><input class="input" id="ce-b" type="number" value="12"></div></div>
    <button class="btn primary block" id="ce-ok">Crear</button>`, {
    onMount: (el, close) => el.querySelector('#ce-ok').addEventListener('click', () => {
      const nm = el.querySelector('#ce-n').value.trim();
      if (!nm) return toast('Pon un nombre');
      const kind = el.querySelector('#ce-k').value, eq = el.querySelector('#ce-e').value;
      const ex = { id: 'cx-' + uid(), name: nm, muscle: el.querySelector('#ce-m').value.trim() || 'Otro', kind, eq, avoid: [],
        repMin: +el.querySelector('#ce-a').value || 8, repMax: +el.querySelector('#ce-b').value || 12, inc: eq === 'mancuerna' ? 2 : 2.5, rest: kind === 'c' ? 150 : 90 };
      store.set('exercises', [...S.customEx(), ex]);
      close(); onPick && onPick(ex.id);
    }),
  });
}

// ================= editor de rutinas =================
function viewRoutineEditor(root, id) {
  const existing = S.routines().find(r => r.id === id);
  const r = existing ? { ...structuredClone(existing), items: existing.items.map(normItem) } : { id: 'r-' + uid(), name: '', items: [] };
  const draw = () => {
    root.innerHTML = `
      <div class="wk-head"><a class="linkbtn" href="#/entreno">Cancelar</a><div class="wk-title"><b>${existing ? 'Editar rutina' : 'Nueva rutina'}</b></div><button class="btn primary sm" id="rt-save">Guardar</button></div>
      <input class="input big2" id="rt-n" value="${esc(r.name)}" placeholder="Nombre de la rutina">
      ${r.items.map((it, i) => `<section class="hx">
        <div class="hx-head"><span class="hx-name">${esc(exercise(it.ex).name)}</span><button class="icon-btn" data-m="${i}">⋯</button></div>
        <input class="hx-note" data-note="${i}" value="${esc(it.note)}" placeholder="Notas de la rutina…">
        <button class="hx-rest" data-rest="${i}">⏱ Descanso: ${fmtRest(it.rest ?? exercise(it.ex).rest)}</button>
        <div class="hx-row hx-th rt"><span><span class="l">SERIE</span><span class="s">#</span></span><span>KG</span><span>REPS</span><span></span></div>
        ${it.sets.map((st, si) => `<div class="hx-row rt"><button class="setno ${SET_TYPES[st.type]?.c || ''}" data-type="${i}|${si}">${SET_TYPES[st.type]?.s || si + 1}</button>
          <input class="hx-in" type="number" inputmode="decimal" data-sf="w" data-k="${i}|${si}" value="${st.w ?? ''}" placeholder="kg">
          <input class="hx-in" type="number" inputmode="numeric" data-sf="r" data-k="${i}|${si}" value="${st.r ?? ''}" placeholder="${exercise(it.ex).repMin}-${exercise(it.ex).repMax}">
          <button class="icon-btn" data-delset="${i}|${si}" aria-label="Borrar serie">✕</button></div>`).join('')}
        <button class="hx-addset" data-addset="${i}">+ Añadir serie</button>
      </section>`).join('') || '<p class="muted center">Añade ejercicios a la rutina.</p>'}
      <button class="btn primary block" id="rt-add">+ Añadir ejercicio</button>
      ${existing ? '<button class="btn danger-ghost block" id="rt-del">Borrar rutina</button>' : ''}
      <p class="muted small">Si dejas los kg vacíos, en el entreno se propone el peso según tu historial y tu progresión.</p>`;
    const keep = () => { r.name = root.querySelector('#rt-n').value; };
    on(root, '#rt-n', 'input', i => { r.name = i.value; });
    on(root, '[data-note]', 'input', i => { r.items[+i.dataset.note].note = i.value; });
    on(root, '[data-sf]', 'input', i => { const [a, b] = i.dataset.k.split('|').map(Number); r.items[a].sets[b][i.dataset.sf] = i.value === '' ? '' : parseFloat(i.value); });
    on(root, '[data-addset]', 'click', b => { keep(); const s = r.items[+b.dataset.addset].sets; s.push({ ...(s[s.length - 1] || { w: '', r: '' }), type: 'n' }); draw(); });
    on(root, '[data-delset]', 'click', b => { keep(); const [a, c] = b.dataset.delset.split('|').map(Number); r.items[a].sets.splice(c, 1); draw(); });
    on(root, '[data-type]', 'click', b => { keep(); const [a, c] = b.dataset.type.split('|').map(Number); const st = r.items[a].sets[c]; st.type = st.type === 'w' ? 'n' : 'w'; draw(); });
    on(root, '[data-rest]', 'click', b => {
      keep(); const i = +b.dataset.rest;
      sheet(`<div class="sheet-head"><h3>Descanso</h3><button class="icon-btn" data-close>✕</button></div><div class="chips">${RESTS.map(x => `<button data-r="${x}">${fmtRest(x)}</button>`).join('')}</div>`, {
        onMount: (el, close) => on(el, '[data-r]', 'click', x => { r.items[i].rest = +x.dataset.r; close(); draw(); }),
      });
    });
    on(root, '[data-m]', 'click', b => {
      keep(); const i = +b.dataset.m;
      sheet(`<div class="sheet-head"><h3>${esc(exercise(r.items[i].ex).name)}</h3><button class="icon-btn" data-close>✕</button></div>
        <div class="menu"><button data-a="up">↑ Subir</button><button data-a="down">↓ Bajar</button><button data-a="swap">⇄ Sustituir</button><button data-a="del" class="danger">🗑 Quitar</button></div>`, {
        onMount: (el, close) => on(el, '[data-a]', 'click', x => {
          close(); const a = x.dataset.a, it = r.items;
          if (a === 'up' && i > 0) [it[i - 1], it[i]] = [it[i], it[i - 1]];
          if (a === 'down' && i < it.length - 1) [it[i + 1], it[i]] = [it[i], it[i + 1]];
          if (a === 'del') it.splice(i, 1);
          if (a === 'swap') return pickExercises(([id]) => { it[i] = { ...it[i], ex: id }; draw(); });
          draw();
        }),
      });
    });
    on(root, '#rt-add', 'click', () => { keep(); pickExercises(ids => { ids.forEach(ex => r.items.push({ ex, sets: [{ w: '', r: '' }, { w: '', r: '' }, { w: '', r: '' }], rest: null, note: '' })); draw(); }, { multi: true }); });
    on(root, '#rt-save', 'click', () => {
      keep();
      if (!r.name.trim()) return toast('Ponle un nombre a la rutina');
      if (!r.items.length) return toast('Añade al menos un ejercicio');
      const list = S.routines();
      const idx = list.findIndex(x => x.id === r.id);
      const clean = { ...r, generated: false };
      if (idx >= 0) list[idx] = clean; else list.push(clean);
      store.set('routines', list); toast('Rutina guardada'); go('#/entreno');
    });
    on(root, '#rt-del', 'click', async () => { if (await confirmSheet('¿Borrar la rutina?', 'Borrar')) { store.set('routines', S.routines().filter(x => x.id !== r.id)); go('#/entreno'); } });
  };
  draw();
}

// ================= historial =================
function viewHistory(root) {
  const ws = S.workouts();
  root.innerHTML = `<header class="top"><h1>Entreno</h1><label class="linkbtn">Importar de Hevy<input type="file" accept=".csv,text/csv" id="hevy" hidden></label></header>${tabs('historial')}
    ${ws.length ? '' : '<section class="card"><p class="muted">Aún no hay entrenos. Cuando termines uno aparecerá aquí.</p></section>'}
    ${ws.slice(0, 60).map(w => {
      const st = G.workoutStats(w);
      const prs = (w.prs || []).reduce((a, p) => a + p.kinds.length, 0);
      return `<a class="card feed" href="#/entreno/w/${w.id}">
        <div class="feed-head"><b>${esc(w.name)}</b><span class="muted small cap">${relDate(w.date)}</span></div>
        <div class="feed-stats"><div><small>Tiempo</small><b>${w.duration ? fmtDur(w.duration) : '—'}</b></div><div><small>Volumen</small><b>${n0(st.vol)} kg</b></div><div><small>Récords</small><b>${prs ? '🏆 ' + prs : '—'}</b></div></div>
        <div class="feed-ex">${w.exercises.slice(0, 5).map(e => `<div><span class="exav sm">${esc(exercise(e.ex).muscle.slice(0, 2))}</span>${G.working(e.sets).length} series · ${esc(exercise(e.ex).name)}</div>`).join('')}
        ${w.exercises.length > 5 ? `<div class="muted small">y ${w.exercises.length - 5} ejercicios más</div>` : ''}</div>
      </a>`;
    }).join('')}`;
  on(root, '#hevy', 'change', i => i.files[0] && importHevy(i.files[0]));
}

function viewWorkout(root, id) {
  const w = store.get('wk:' + id);
  if (!w) return go('#/entreno/historial');
  const st = G.workoutStats(w);
  const prSet = new Set((w.prs || []).map(p => p.ex));
  root.innerHTML = `<header class="top"><a class="icon-btn" href="#/entreno/historial">‹</a><div class="grow"><h1>${esc(w.name)}</h1><p class="muted small cap">${relDate(w.date)} · ${new Date(w.date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}${w.source === 'hevy' ? ' · importado de Hevy' : ''}</p></div><button class="icon-btn" id="wmenu">⋯</button></header>
    <div class="card stats"><div><small>Tiempo</small><b>${w.duration ? fmtDur(w.duration) : '—'}</b></div><div><small>Volumen</small><b>${n0(st.vol)} kg</b></div><div><small>Series</small><b>${st.sets}</b></div><div><small>Récords</small><b>${(w.prs || []).reduce((a, p) => a + p.kinds.length, 0)}</b></div></div>
    ${w.note ? `<p class="card soft">${esc(w.note)}</p>` : ''}
    ${w.exercises.map(e => {
      let n = 0;
      return `<section class="card"><a class="hx-name" href="#/entreno/ej/${e.ex}">${esc(exercise(e.ex).name)}</a>${prSet.has(e.ex) ? ' <span class="prb">🏆 Récord</span>' : ''}
        ${e.note ? `<p class="muted small">${esc(e.note)}</p>` : ''}
        <div class="hist-sets">${e.sets.map(s => { const t = SET_TYPES[s.type] || SET_TYPES.n; return `<div><span class="setno ${t.c || ''}">${t.s || ++n}</span><span>${fmtKg(s.w)} kg × ${s.r}${s.rir != null ? ` <small class="muted">RIR ${r1(s.rir)}</small>` : ''}</span></div>`; }).join('')}</div>
      </section>`;
    }).join('')}
    <button class="btn primary block" id="again">Repetir este entreno</button>`;
  on(root, '#again', 'click', () => startSession(null, w));
  on(root, '#wmenu', 'click', () => {
    sheet(`<div class="sheet-head"><h3>${esc(w.name)}</h3><button class="icon-btn" data-close>✕</button></div>
      <div class="menu"><button data-a="routine">💾 Guardar como rutina</button><button data-a="rename">✏️ Cambiar nombre</button><button data-a="del" class="danger">🗑 Borrar entreno</button></div>`, {
      onMount: (el, close) => on(el, '[data-a]', 'click', async b => {
        close();
        if (b.dataset.a === 'routine') {
          const r = { id: 'r-' + uid(), name: w.name, items: w.exercises.map(e => ({ ex: e.ex, sets: e.sets.map(s => ({ w: s.w, r: s.r, type: s.type })), rest: e.rest ?? null, note: '' })) };
          store.set('routines', [...S.routines(), r]); toast('Rutina guardada');
        }
        if (b.dataset.a === 'rename') {
          const nm = await ask('Nombre del entreno', w.name);
          if (nm && nm.trim()) { store.set('wk:' + id, { ...w, name: nm.trim() }); rerender(); }
        }
        if (b.dataset.a === 'del' && await confirmSheet('¿Borrar este entreno?', 'Borrar')) { store.del('wk:' + id); go('#/entreno/historial'); }
      }),
    });
  });
}

// ================= ejercicios =================
function viewLibrary(root) {
  const workouts = S.workouts();
  const counts = {};
  workouts.forEach(w => w.exercises.forEach(e => { counts[e.ex] = (counts[e.ex] || 0) + 1; }));
  const muscles = [...new Set(G.allExercises(S.customEx()).map(e => e.muscle))];
  let q = '', muscle = '', mine = false;
  root.innerHTML = `<header class="top"><h1>Entreno</h1><button class="linkbtn" id="newex">+ Crear</button></header>${tabs('ejercicios')}
    <input class="input" id="lq" type="search" placeholder="Buscar ejercicio">
    <div class="hscroll" id="lm"><button data-m="__mine">Los que hago</button><button data-m="" class="on">Todos</button>${muscles.map(m => `<button data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div>
    <div class="card list" id="lres"></div>`;
  const draw = () => {
    const n = N.norm(q);
    const list = G.allExercises(S.customEx()).filter(e => (!muscle || e.muscle === muscle) && (!mine || counts[e.id]) && (!n || N.norm(e.name + ' ' + e.muscle).includes(n)))
      .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
    root.querySelector('#lres').innerHTML = list.map(e => `<a class="exrow" href="#/entreno/ej/${e.id}"><span class="exav">${esc(e.muscle.slice(0, 2))}</span><span><b>${esc(e.name)}</b><small>${esc(e.muscle)} · ${esc(e.eq)}</small></span><span class="muted small">${counts[e.id] ? counts[e.id] + ' ×' : ''}</span></a>`).join('') || '<p class="muted small">Nada por aquí.</p>';
  };
  on(root, '#lq', 'input', i => { q = i.value; draw(); });
  on(root, '#lm button', 'click', b => { mine = b.dataset.m === '__mine'; muscle = mine ? '' : b.dataset.m; root.querySelectorAll('#lm button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  on(root, '#newex', 'click', () => createExercise(id => go('#/entreno/ej/' + id)));
  draw();
}

let exTab = 'resumen', exMetric = 'peso';
function viewExercise(root, id) {
  const ex = exercise(id);
  const workouts = S.workouts();
  const hist = G.exerciseHistory(id, workouts);
  const rec = G.fullRecords(id, workouts);
  const METRICS = { peso: ['Peso máximo', s => Math.max(...s.map(x => x.w))], '1rm': ['1RM estimado', s => Math.max(...s.map(x => G.e1rm(x.w, x.r)))], serie: ['Mejor serie', s => Math.max(...s.map(G.setVolume))], vol: ['Volumen', s => s.reduce((a, x) => a + G.setVolume(x), 0)], reps: ['Reps totales', s => s.reduce((a, x) => a + x.r, 0)] };
  const pts = [...hist].reverse().map(h => ({ x: h.date.slice(0, 10), y: METRICS[exMetric][1](h.sets) })).filter(p => p.y > 0);
  const body = {
    resumen: () => `
      <div class="hscroll">${Object.entries(METRICS).map(([k, [l]]) => `<button data-mt="${k}" class="${k === exMetric ? 'on' : ''}">${l}</button>`).join('')}</div>
      <section class="card">${lineChart([{ points: pts, color: 'var(--accent)', dots: true }], { unit: exMetric === 'reps' ? 'reps' : 'kg' })}</section>
      <h2 class="sec">Récords personales</h2>
      <section class="card prgrid">
        <div><small>Mayor peso</small><b>${rec.heaviest ? fmtKg(rec.heaviest.w) + ' kg' : '—'}</b>${rec.heaviest ? `<span class="muted small">× ${rec.heaviest.r} · ${fshort(rec.heaviest.date)}</span>` : ''}</div>
        <div><small>Mejor 1RM estimado</small><b>${rec.e1rm ? r1(rec.e1rm.v) + ' kg' : '—'}</b>${rec.e1rm ? `<span class="muted small">${fmtKg(rec.e1rm.w)} × ${rec.e1rm.r}</span>` : ''}</div>
        <div><small>Mejor serie (volumen)</small><b>${rec.bestSet ? n0(rec.bestSet.v) + ' kg' : '—'}</b>${rec.bestSet ? `<span class="muted small">${fmtKg(rec.bestSet.w)} × ${rec.bestSet.r}</span>` : ''}</div>
        <div><small>Mejor sesión (volumen)</small><b>${rec.bestSession ? n0(rec.bestSession.v) + ' kg' : '—'}</b>${rec.bestSession ? `<span class="muted small">${fshort(rec.bestSession.date)}</span>` : ''}</div>
      </section>
      ${Object.keys(rec.byReps).length ? `<h2 class="sec">Récords por repeticiones</h2><section class="card list">${Object.entries(rec.byReps).sort((a, b) => a[0] - b[0]).map(([r, v]) => `<div class="li"><span>${r} ${+r === 1 ? 'rep' : 'reps'}</span><b>${fmtKg(v.w)} kg</b></div>`).join('')}</section>` : ''}`,
    historial: () => hist.length ? hist.slice(0, 40).map(h => `<section class="card"><b class="cap">${relDate(h.date)}</b>
      <div class="hist-sets">${h.sets.map((s, i) => `<div><span class="setno">${i + 1}</span><span>${fmtKg(s.w)} kg × ${s.r}${s.rir != null ? ` <small class="muted">RIR ${r1(s.rir)}</small>` : ''}</span><small class="muted">1RM ${r1(G.e1rm(s.w, s.r))}</small></div>`).join('')}</div></section>`).join('') : '<p class="muted">Sin registros todavía.</p>',
    ajustes: () => `<section class="card"><h4>Progresión</h4>
      <div class="grid2"><div><label class="lbl">Reps mín.</label><input class="input" id="x-a" type="number" value="${ex.repMin}"></div><div><label class="lbl">Reps máx.</label><input class="input" id="x-b" type="number" value="${ex.repMax}"></div>
      <div><label class="lbl">Subida de peso (kg)</label><input class="input" id="x-i" type="number" step="0.25" value="${ex.inc}"></div><div><label class="lbl">Descanso (s)</label><input class="input" id="x-r" type="number" value="${ex.rest}"></div></div>
      <p class="muted small">Doble progresión: cuando todas las series llegan al máximo de reps con el RIR objetivo, la app propone subir el peso.</p>
      <button class="btn primary block" id="x-save">Guardar</button></section>`,
  };
  root.innerHTML = `<header class="top"><a class="icon-btn" href="javascript:history.back()">‹</a><div class="grow"><h1>${esc(ex.name)}</h1><p class="muted small">${esc(ex.muscle)} · ${esc(ex.eq)} · ${hist.length} sesiones</p></div><span></span></header>
    <div class="seg">${[['resumen', 'Resumen'], ['historial', 'Historial'], ['ajustes', 'Ajustes']].map(([k, l]) => `<button data-t="${k}" class="${k === exTab ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${body[exTab]()}`;
  on(root, '.seg [data-t]', 'click', b => { exTab = b.dataset.t; viewExercise(root, id); });
  on(root, '[data-mt]', 'click', b => { exMetric = b.dataset.mt; viewExercise(root, id); });
  on(root, '#x-save', 'click', () => {
    const v = (s) => parseFloat(root.querySelector(s).value);
    if (!(v('#x-a') > 0) || v('#x-b') < v('#x-a')) return toast('Revisa el rango de repeticiones');
    store.update('exsettings', {}, o => { o[id] = { repMin: v('#x-a'), repMax: v('#x-b'), inc: v('#x-i') || 2.5, rest: v('#x-r') || 90 }; });
    toast('Guardado');
  });
}

// ================= estadísticas =================
function viewStats(root) {
  const ws = S.workouts();
  const today = N.iso();
  const wk0 = G.weekStart(today);
  const thisWeek = ws.filter(w => w.date.slice(0, 10) >= wk0);
  const sum = (arr) => arr.reduce((a, w) => { const s = G.workoutStats(w); a.vol += s.vol; a.sets += s.sets; a.min += w.duration || 0; return a; }, { vol: 0, sets: 0, min: 0 });
  const tw = sum(thisWeek);
  // últimas 8 semanas
  const weeks = Array.from({ length: 8 }, (_, i) => N.addDays(wk0, -7 * (7 - i)));
  const perWeek = weeks.map(w => { const list = ws.filter(x => G.weekStart(x.date) === w); return { w, n: list.length, vol: sum(list).vol }; });
  const maxN = Math.max(1, ...perWeek.map(x => x.n)), maxV = Math.max(1, ...perWeek.map(x => x.vol));
  // calendario: 5 semanas
  const days = new Set(ws.map(w => w.date.slice(0, 10)));
  const cal0 = N.addDays(wk0, -28);
  const cal = Array.from({ length: 35 }, (_, i) => N.addDays(cal0, i));
  let streak = 0;
  for (let i = 0; i < 52; i++) { const w = N.addDays(wk0, -7 * i); if (ws.some(x => G.weekStart(x.date) === w)) streak++; else if (i > 0) break; }
  const vol30 = G.weeklyVolume(ws, S.customEx(), new Date(Date.now() - 30 * 864e5).toISOString());
  const maxM = Math.max(1, ...vol30.map(x => x[1]));
  const bars = (data, key, max, fmt) => `<div class="vbars">${data.map(d => `<div class="vb"><span class="vb-v">${d[key] ? fmt(d[key]) : ''}</span><div class="vb-bar" style="height:${(d[key] / max) * 100}%"></div><small>${fshort(d.w)}</small></div>`).join('')}</div>`;
  root.innerHTML = `<header class="top"><h1>Entreno</h1><span></span></header>${tabs('stats')}
    <h2 class="sec">Esta semana</h2>
    <section class="card stats"><div><small>Entrenos</small><b>${thisWeek.length}/${S.gym().days || '—'}</b></div><div><small>Tiempo</small><b>${fmtDur(tw.min)}</b></div><div><small>Volumen</small><b>${n0(tw.vol)} kg</b></div><div><small>Series</small><b>${tw.sets}</b></div></section>
    <section class="card"><div class="meal-head"><b>Últimas 5 semanas</b><span class="muted small">🔥 ${streak} ${streak === 1 ? 'semana' : 'semanas'} seguidas</span></div>
      <div class="cal"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span>
      ${cal.map(d => `<span class="cd ${days.has(d) ? 'on' : ''} ${d === today ? 'today' : ''} ${d > today ? 'fut' : ''}">${+d.slice(8)}</span>`).join('')}</div></section>
    <section class="card"><b>Entrenos por semana</b>${bars(perWeek, 'n', maxN, v => v)}</section>
    <section class="card"><b>Volumen por semana</b>${bars(perWeek, 'vol', maxV, v => (v >= 1000 ? r1(v / 1000) + 't' : n0(v)))}</section>
    ${cardioStats()}
    <section class="card"><b>Series por músculo (30 días)</b>
      ${vol30.length ? vol30.map(([m, n]) => `<div class="hbar"><span>${esc(m)}</span><div><div style="width:${(n / maxM) * 100}%"></div></div><b>${n}</b></div>`).join('') : '<p class="muted small">Sin datos todavía.</p>'}</section>`;
}

function cardioStats() {
  const t0 = today(); let n = 0, min = 0, kcal = 0; const by = {};
  for (let i = 0; i < 30; i++) for (const a of getDay(N.addDays(t0, -i)).acts || []) { n++; min += a.min; kcal += a.kcal || 0; by[a.name] = (by[a.name] || 0) + a.min; }
  if (!n) return '';
  const max = Math.max(...Object.values(by));
  return `<section class="card"><b>Cardio y deportes (30 días)</b><div class="stats" style="margin:10px 0"><div><small>Sesiones</small><b>${n}</b></div><div><small>Tiempo</small><b>${fmtDur(min)}</b></div><div><small>Gasto</small><b>${n0(kcal)} kcal</b></div></div>
    ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="hbar"><span>${esc(k)}</span><div><div style="width:${v / max * 100}%"></div></div><b>${v}′</b></div>`).join('')}</section>`;
}

// ================= importación de Hevy =================
export async function importHevy(file) {
  let rows;
  try { rows = G.parseCSV(await file.text()); } catch { return toast('No se pudo leer el CSV'); }
  if (!rows.length || !('exercise_title' in rows[0])) return toast('No parece una exportación de Hevy');
  const titles = [...new Set(rows.map(r => r.exercise_title).filter(Boolean))];
  const custom = S.customEx();
  const map = {}; const unmatched = [];
  for (const t of titles) { const m = G.matchExercise(t, custom); if (m) map[t] = m; else unmatched.push(t); }
  const lib = G.allExercises(custom);
  const opts = `<option value="__new">Crear como ejercicio nuevo</option><option value="__skip">No importar</option>` + lib.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
  sheet(`<div class="sheet-head"><h3>Importar de Hevy</h3><button class="icon-btn" data-close>✕</button></div>
    <p>${rows.length} series de ${titles.length} ejercicios. Reconocidos automáticamente: ${titles.length - unmatched.length}.</p>
    ${unmatched.length ? `<p class="muted small">Empareja los que no he reconocido (así el historial se une a tus rutinas):</p>
      ${unmatched.map((t, i) => `<label class="lbl">${esc(t)}</label><select class="input" data-u="${i}">${opts}</select>`).join('')}` : ''}
    <button class="btn primary block" id="hv-ok">Importar</button>`, {
    full: true,
    onMount: (el, close) => el.querySelector('#hv-ok').addEventListener('click', () => {
      const newEx = [];
      el.querySelectorAll('[data-u]').forEach(s => {
        const t = unmatched[+s.dataset.u];
        if (s.value === '__new') { const ex = { id: 'cx-' + uid(), name: t, hevyName: t, muscle: 'Otro', kind: 'i', eq: '', avoid: [], repMin: 8, repMax: 12, inc: 2.5, rest: 90 }; newEx.push(ex); map[t] = ex.id; }
        else if (s.value !== '__skip') map[t] = s.value;
      });
      if (newEx.length) store.set('exercises', [...custom, ...newEx]);
      const routines = S.routines();
      let n = 0;
      for (const w of G.hevyRowsToWorkouts(rows, map)) {
        if (store.get('wk:' + w.id)) continue;
        const key = (t) => N.norm(t).replace(/[^a-z0-9]/g, '');
        const r = routines.find(x => key(x.name) === key(w.name)) || routines.find(x => key(w.name).includes(key(x.name.split(/[\s/]/)[0])));
        if (r) w.routineId = r.id;
        store.set('wk:' + w.id, w, { silent: true }); n++;
      }
      close(); toast(`${n} entrenos importados`); rerender();
    }),
  });
}
