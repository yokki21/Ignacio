// Progreso: peso y objetivo, ajuste semanal, calorías, informe, medidas y fotos.
import { S, N, T, store, getDay, targetsFor, loggedKcal, weightNow, today } from '../core/state.js';
import { esc, r0, r1, n0, fdate, fshort, sheet, toast, uid, confirmSheet, lineChart, compressImage } from '../core/ui.js';
import { on, rerender } from '../core/nav.js';
import { openWeight } from './log.js';

let range = 90;
const signed = (x) => (x > 0 ? '+' : '') + r1(x);

export function checkInDue() {
  const plan = S.plan();
  if (!plan) return false;
  const t = today(), ref = plan.lastCheck || plan.created;
  return N.daysBetween(ref, t) >= 7 && N.daysBetween(plan.created, t) >= 14;
}

export function viewProgress(root) {
  const t0 = today();
  const prof = S.profile(), plan = S.plan();
  const ws = S.weights();
  const series = N.trendSeries(ws);
  const shown = series.filter(s => s.date >= N.addDays(t0, -range));
  const tNow = weightNow();
  const t7 = N.trendAt(series, N.addDays(t0, -7)), t30 = N.trendAt(series, N.addDays(t0, -30));
  const start = prof.startWeight || ws[0]?.kg || tNow, goal = prof.goalWeight;
  const progress = goal ? Math.max(0, Math.min(100, ((start - tNow) / (start - goal)) * 100)) : null;
  const weekly = t7 != null ? tNow - t7 : null;
  const eta = goal && weekly && Math.sign(goal - tNow) === Math.sign(weekly) && Math.abs(weekly) > 0.05 ? Math.ceil((goal - tNow) / weekly) : null;
  const base = N.baseTarget(prof, plan, tNow);
  const measures = S.measures();
  // calorías últimos 14 días
  const days14 = Array.from({ length: 14 }, (_, i) => N.addDays(t0, -13 + i));
  const kc = days14.map(d => ({ d, k: N.sumMacros(getDay(d).entries).kcal, g: targetsFor(d).kcal }));
  const maxK = Math.max(1, ...kc.map(x => Math.max(x.k, x.g)));

  root.innerHTML = `<header class="top"><h1>Progreso</h1><button class="btn sm primary" id="addw">+ Peso</button></header>
    <section class="card">
      <div class="stats"><div><small>Peso (tendencia)</small><b>${r1(tNow)} kg</b></div><div><small>7 días</small><b>${weekly != null ? signed(weekly) : '—'}</b></div><div><small>30 días</small><b>${t30 != null ? signed(tNow - t30) : '—'}</b></div></div>
      ${goal ? `<div style="margin-top:12px"><div class="row between small"><span>${r1(start)} kg</span><b>${r0(progress)} % hacia ${r1(goal)} kg</b><span>${r1(goal)} kg</span></div><div class="track" style="margin-top:6px"><div style="width:${progress}%"></div></div>
        <p class="muted small">${eta ? `A este ritmo llegarías hacia el ${fdate(N.addDays(t0, eta * 7))}.` : 'Con unas semanas más de datos estimaré cuándo llegas.'}</p></div>` : ''}
      <div class="hscroll" style="margin-top:10px">${[[30, '1 mes'], [90, '3 meses'], [180, '6 meses'], [3650, 'Todo']].map(([v, l]) => `<button data-range="${v}" class="${range === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${lineChart([{ points: shown.map(s => ({ x: s.date, y: s.kg })), color: 'var(--muted)', dots: true, line: false }, { points: shown.map(s => ({ x: s.date, y: s.trend })), color: 'var(--accent)', width: 2.6 }], { unit: 'kg · puntos: pesajes · línea: tendencia' })}
      <details><summary class="small muted">Ver pesajes</summary><div class="list">${[...ws].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60).map(w => `<div class="li"><span class="cap">${fdate(w.date)}</span><span class="row gap"><b>${r1(w.kg)}</b><button class="icon-btn" data-dw="${w.date}" aria-label="Borrar">✕</button></span></div>`).join('')}</div></details>
    </section>

    <h2 class="sec">Calorías y ajuste semanal</h2>
    <section class="card">
      <div class="stats"><div><small>Mantenimiento</small><b>${n0(plan.tdee)}</b></div><div><small>Objetivo medio</small><b>${n0(base)}</b></div><div><small>Proteína</small><b>${targetsFor(t0).p} g</b></div></div>
      <div class="vbars">${kc.map(x => `<div class="vb"><div class="vb-bar ${x.k ? '' : 'goal'}" style="height:${((x.k || x.g * 0.04) / maxK) * 100}%;${x.k > x.g * 1.08 ? 'background:var(--warn)' : ''}"></div><small>${+x.d.slice(8)}</small></div>`).join('')}</div>
      <p class="muted xs">Últimos 14 días. En rojo, los días con más de un 8 % por encima del objetivo.</p>
      <p class="muted small">Cada semana comparo lo que has comido con la evolución real de tu peso y recalculo tu mantenimiento (necesita 10 días registrados y 4 pesajes en 3 semanas).</p>
      <button class="btn ${checkInDue() ? 'primary' : 'soft'} block" id="ci">Hacer revisión semanal</button>
      ${plan.history.length ? `<details><summary class="small muted" style="margin-top:10px">Revisiones anteriores</summary><div class="list">${[...plan.history].reverse().map(h => `<div class="li"><span class="cap">${fdate(h.date)}</span><small>${n0(h.prev)} → <b>${n0(h.tdee)}</b> kcal · ${signed(h.weeklyRate)} kg/sem</small></div>`).join('')}</div></details>` : ''}
    </section>

    <h2 class="sec">Informe de la semana</h2>
    ${weeklyReport(t0)}

    <h2 class="sec">Medidas</h2>
    <section class="card">
      <div class="grid3">${MEAS.map(([k, l]) => `<div><label class="lbl">${l}</label><input class="input" data-m="${k}" type="number" inputmode="decimal" step="0.1"></div>`).join('')}</div>
      <label class="check small"><span>Usar el % de grasa para recalcular proteína y gasto</span><input type="checkbox" id="m-bf" checked></label>
      <button class="btn soft block" id="m-ok">Guardar medidas de hoy</button>
      ${measures.length ? `<div style="overflow-x:auto;margin-top:12px"><table class="mtable"><thead><tr><th>Fecha</th>${MEAS.map(([, l]) => `<th>${l.split(' ')[0]}</th>`).join('')}</tr></thead><tbody>
        ${[...measures].reverse().slice(0, 12).map(m => `<tr><td>${fshort(m.date)}</td>${MEAS.map(([k]) => `<td>${m[k] != null ? r1(m[k]) : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    </section>

    <h2 class="sec">Fotos de progreso</h2>
    <section class="card">
      <div class="row gap"><label class="btn soft grow">📷 Añadir foto<input type="file" accept="image/*" capture="environment" id="ph" hidden></label><button class="btn soft" id="cmp">Comparar</button></div>
      <div class="photos" id="photos"></div>
      <p class="muted xs">Las fotos se guardan solo en este móvil.</p>
    </section>`;

  on(root, '#addw', 'click', () => openWeight());
  on(root, '[data-range]', 'click', b => { range = +b.dataset.range; viewProgress(root); });
  on(root, '[data-dw]', 'click', async b => { if (await confirmSheet('¿Borrar este pesaje?', 'Borrar')) { store.set('weights', S.weights().filter(w => w.date !== b.dataset.dw)); rerender(); } });
  on(root, '#ci', 'click', runCheckIn);
  on(root, '#m-ok', 'click', () => {
    const m = { date: t0 };
    root.querySelectorAll('[data-m]').forEach(i => { if (i.value !== '') m[i.dataset.m] = parseFloat(i.value); });
    if (Object.keys(m).length === 1) return toast('Rellena alguna medida');
    store.set('measures', [...S.measures().filter(x => x.date !== t0), m].sort((a, b) => a.date.localeCompare(b.date)));
    if (m.grasa && root.querySelector('#m-bf').checked) store.set('profile', { ...S.profile(), bodyFat: m.grasa, bfWeight: tNow });
    toast('Medidas guardadas'); rerender();
  });
  on(root, '#ph', 'change', async i => { const f = i.files[0]; if (!f) return; const data = await compressImage(f); await store.savePhoto({ id: uid(), date: t0, data, kg: r1(tNow) }); drawPhotos(root); });
  on(root, '#cmp', 'click', comparePhotos);
  drawPhotos(root);
}
const MEAS = [['cintura', 'Cintura cm'], ['pecho', 'Pecho cm'], ['brazo', 'Brazo cm'], ['cadera', 'Cadera cm'], ['muslo', 'Muslo cm'], ['grasa', '% grasa']];

async function drawPhotos(root) {
  const box = root.querySelector('#photos'); if (!box) return;
  let photos = []; try { photos = await store.listPhotos(); } catch { /* */ }
  box.innerHTML = photos.map(p => `<button class="ph" data-p="${p.id}"><img src="${p.data}" alt=""><span>${fshort(p.date)} · ${p.kg} kg</span></button>`).join('');
  on(box, '[data-p]', 'click', b => {
    const p = photos.find(x => x.id === b.dataset.p);
    sheet(`<img src="${p.data}" alt="" style="width:100%;border-radius:16px"><p class="muted cap">${fdate(p.date)} · ${p.kg} kg</p>
      <div class="row gap"><button class="btn danger" id="phd">Borrar</button><button class="btn soft grow" data-close>Cerrar</button></div>`, {
      full: true, onMount: (el, close) => el.querySelector('#phd').addEventListener('click', async () => { await store.deletePhoto(p.id); close(); drawPhotos(root); }),
    });
  });
}
async function comparePhotos() {
  let photos = []; try { photos = await store.listPhotos(); } catch { /* */ }
  if (photos.length < 2) return toast('Necesitas al menos dos fotos');
  const a = photos[photos.length - 1], b = photos[0];
  sheet(`<div class="sheet-head"><h3>Antes y ahora</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="grid2" style="gap:8px">${[a, b].map(p => `<div><img src="${p.data}" alt="" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:14px"><p class="center small"><b>${fshort(p.date)}</b> · ${p.kg} kg</p></div>`).join('')}</div>
    <p class="center"><b>${signed(b.kg - a.kg)} kg</b> en ${N.daysBetween(a.date, b.date)} días</p>`, { full: true });
}

function runCheckIn() {
  const plan = S.plan(), prof = S.profile(), t0 = today();
  const res = N.weeklyCheckIn({ weights: S.weights(), dayKcal: loggedKcal(), prevTdee: plan.tdee, today: t0 });
  if (!res.ok) {
    sheet(`<h3>Aún no hay datos suficientes</h3><p>Del ${fdate(res.start, false)} al ${fdate(res.end, false)}:</p><ul>${res.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      <p class="muted small">Mientras tanto se mantiene el objetivo actual.</p><button class="btn primary block" data-close>Entendido</button>`);
    return;
  }
  const w = weightNow();
  const newBase = N.baseTarget(prof, { tdee: res.tdee }, w), oldBase = N.baseTarget(prof, plan, w);
  sheet(`<div class="sheet-head"><h3>Revisión semanal</h3><button class="icon-btn" data-close>✕</button></div>
    <p class="muted small">Del ${fdate(res.start, false)} al ${fdate(res.end, false)} · ${res.loggedDays} días registrados · ${res.weighIns} pesajes</p>
    <div class="list">
      <div class="li"><span>Media comida</span><b>${n0(res.avgIntake)} kcal/día</b></div>
      <div class="li"><span>Ritmo real</span><b>${signed(res.weeklyRate)} kg/sem</b></div>
      <div class="li"><span>Mantenimiento observado</span><b>${n0(res.observed)} kcal</b></div>
      <div class="li"><span>Nuevo mantenimiento</span><b>${n0(plan.tdee)} → ${n0(res.tdee)}</b></div>
      <div class="li"><span>Objetivo medio diario</span><b>${n0(oldBase)} → ${n0(newBase)}</b></div>
    </div>
    <p class="muted small">El cambio se suaviza y se limita a ±250 kcal por semana para no reaccionar a una semana rara.</p>
    <div class="sheet-foot"><button class="btn ghost" data-close>Ahora no</button><button class="btn primary grow" id="ci-ok">Aplicar</button></div>`, {
    onMount: (el, close) => el.querySelector('#ci-ok').addEventListener('click', () => {
      store.set('plan', { ...plan, tdee: res.tdee, lastCheck: t0, history: [...plan.history, { date: t0, prev: plan.tdee, tdee: res.tdee, observed: res.observed, weeklyRate: res.weeklyRate, avgIntake: res.avgIntake }] });
      close(); toast('Objetivo actualizado'); rerender();
    }),
  });
}

function weeklyReport(t0) {
  const days = Array.from({ length: 7 }, (_, i) => N.addDays(t0, -6 + i));
  const set = S.settings();
  let kcal = 0, prot = 0, logged = 0, protOk = 0, tgtK = 0, steps = 0, stepDays = 0, water = 0, burned = 0, acts = 0;
  for (const d of days) {
    const day = getDay(d), t = N.sumMacros(day.entries), tg = targetsFor(d);
    if (day.entries.length) { logged++; kcal += t.kcal; prot += t.p; tgtK += tg.kcal; if (t.p >= tg.p * 0.9) protOk++; }
    if (day.steps) { steps += day.steps; stepDays++; }
    water += day.water;
    for (const a of day.acts || []) { acts++; burned += a.kcal || 0; }
  }
  const wk = S.workouts().filter(w => w.date.slice(0, 10) >= days[0]);
  const vol = wk.reduce((a, w) => a + T.workoutStats(w).vol, 0);
  const prs = wk.reduce((a, w) => a + (w.prs || []).reduce((b, p) => b + p.kinds.length, 0), 0);
  const score = Math.round(((logged / 7) * 30 + (protOk / 7) * 25 + Math.min(1, wk.length / Math.max(1, S.gym().days || 3)) * 30 + Math.min(1, (water / 7) / set.waterGoal) * 15));
  return `<section class="card">
    <div class="row between"><div><small class="muted">Puntuación de la semana</small><div style="font-size:2rem;font-weight:800">${score}<span class="muted small">/100</span></div></div><span style="font-size:2rem">${score >= 80 ? '🏆' : score >= 60 ? '💪' : score >= 40 ? '🙂' : '🌱'}</span></div>
    <div class="list">
      <div class="li"><span>Días registrados</span><b>${logged}/7</b></div>
      <div class="li"><span>Media de kcal</span><b>${logged ? n0(kcal / logged) + ' / ' + n0(tgtK / logged) : '—'}</b></div>
      <div class="li"><span>Proteína media</span><b>${logged ? r0(prot / logged) + ' g' : '—'}</b></div>
      <div class="li"><span>Días con la proteína cumplida</span><b>${protOk}/${logged || 7}</b></div>
      <div class="li"><span>Entrenos de fuerza</span><b>${wk.length}${S.gym().days ? '/' + S.gym().days : ''} · ${n0(vol)} kg${prs ? ' · 🏆 ' + prs : ''}</b></div>
      <div class="li"><span>Cardio y deportes</span><b>${acts} · ${n0(burned)} kcal</b></div>
      <div class="li"><span>Pasos de media</span><b>${stepDays ? n0(steps / stepDays) : '—'}</b></div>
      <div class="li"><span>Agua de media</span><b>${r1(water / 7 / 1000)} L</b></div>
    </div></section>`;
}
