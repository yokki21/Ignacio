// Hoy: resumen unificado de comida y entreno del día.
import { S, N, T, store, getDay, saveDay, targetsFor, menuFor, prefs, meals, mealName, today, streak, burnedOn } from '../core/state.js';
import { esc, r0, r1, n0, fdate, sheet, toast, ring, uid, DIAS_CORTOS } from '../core/ui.js';
import { on, rerender, go } from '../core/nav.js';
import { openAddFood, editEntry, openCardio, openWeight, qtyLabel } from './log.js';
import { nextRoutineCard, startSession } from './train.js';
import { checkInDue } from './progress.js';
import * as sync from '../core/sync.js';

let sel = null; // día seleccionado en la tira

export function viewToday(root) {
  const t0 = today();
  if (!sel || sel > t0) sel = t0;
  const d = sel;
  const prof = S.profile(), set = S.settings();
  const tgt = targetsFor(d);
  const day = getDay(d);
  const tot = N.sumMacros(day.entries);
  const burned = burnedOn(d);
  const left = tgt.kcal - tot.kcal;
  const menu = menuFor(d);
  const wk = weekOf(d);
  const st = streak();
  const workoutsToday = S.workouts().filter(w => w.date.slice(0, 10) === d);
  const wToday = S.weights().find(w => w.date === d);

  root.innerHTML = `
    <header class="top"><div><h1>${d === t0 ? 'Hoy' : esc(fdate(d))}</h1><div class="sub cap">${d === t0 ? fdate(d) : 'Viendo otro día'}${st ? ` · 🔥 ${st} ${st === 1 ? 'día' : 'días'} seguidos` : ''}</div></div>
      <a class="avatar" href="#/perfil" data-st="${sync.getStatus()}" aria-label="Perfil">${esc((prof.name || '?').charAt(0).toUpperCase())}</a></header>
    <div class="days">${wk.map(x => {
      const dd = getDay(x); const k = N.sumMacros(dd.entries).kcal; const tg = x <= t0 ? targetsFor(x).kcal : 0;
      const hit = dd.entries.length && Math.abs(k - tg) / tg < 0.1;
      return `<button data-day="${x}" class="${x === d ? 'on' : ''} ${dd.entries.length ? 'logged' : ''} ${hit ? 'hit' : ''}" ${x > t0 ? 'disabled' : ''}><span>${DIAS_CORTOS[new Date(x + 'T12:00').getDay()]}</span><b>${+x.slice(8)}</b></button>`;
    }).join('')}</div>
    ${checkInDue() && d === t0 ? `<a class="banner" href="#/progreso">📊 Toca la revisión semanal: ajusta tus calorías con tu peso real ›</a>` : ''}
    <section class="card">
      <div class="kcal"><div><div class="big num">${n0(Math.abs(left))}</div><div class="lbl2">${left >= 0 ? 'kcal restantes' : 'kcal por encima'}</div></div>
        ${ring(tot.kcal, tgt.kcal, { size: 96, stroke: 10, inner: '🔥' })}</div>
      <div class="kcal-line"><div><b class="num">${n0(tgt.kcal)}</b>Objetivo</div><div><b class="num">${n0(tot.kcal)}</b>Comido</div><div><b class="num">${n0(burned)}</b>Ejercicio</div>
        ${Math.abs(tgt.kcal - tgt.base) > 10 ? `<div><b class="num">${tgt.kcal > tgt.base ? '+' : '−'}${n0(Math.abs(tgt.kcal - tgt.base))}</b>${tgt.kcal > tgt.base ? 'Margen finde' : 'Para el finde'}</div>` : ''}</div>
    </section>
    <div class="macros">
      ${[['p', 'Proteína', 'var(--prot)'], ['c', 'Hidratos', 'var(--carb)'], ['f', 'Grasa', 'var(--fat)']].map(([k, l, c]) => {
        const rest = tgt[k] - tot[k];
        return `<div class="macro">${ring(tot[k], tgt[k], { size: 62, stroke: 7, color: c, label: r0(Math.abs(rest)) + 'g' })}<small>${l} ${rest >= 0 ? 'restante' : 'de más'}</small></div>`;
      }).join('')}
    </div>
    ${trainingBlock(d, workoutsToday, day)}
    <div class="sec-row"><h2 class="sec">Menú ${d === t0 ? 'de hoy' : 'del día'}</h2><a class="linkbtn small" href="#/comida/menu">Semana ›</a></div>
    ${menu.map(m => mealCard(m, day)).join('')}
    <div class="sec-row"><h2 class="sec">Registrado</h2><button class="linkbtn small" data-add="">+ Añadir</button></div>
    <section class="card tight">${day.entries.length ? [...day.entries].sort((a, b) => (b.t || 0) - (a.t || 0)).map(e => `<button class="logrow" data-e="${e.id}">
        ${e.photo ? `<img class="thumb" src="${e.photo}" alt="">` : `<span class="thumb">${e.ai ? '✨' : e.recipeId ? '🍲' : '🍽️'}</span>`}
        <span class="grow"><b>${esc(e.name)}</b><small>${esc(mealName(e.slot))}${e.g ? ' · ' + (e.foodId ? qtyLabel(N.findFood(e.foodId, S.foods()), e.g) : r0(e.g) + ' g') : ''}</small>
        <span class="mini-macros"><i class="p">P ${r0(e.p)}</i><i class="c">H ${r0(e.c)}</i><i class="f">G ${r0(e.f)}</i></span></span><b class="num">${r0(e.kcal)}</b></button>`).join('')
      : `<p class="muted small" style="padding:10px 0">Aún no has registrado nada. Usa el botón <b>+</b> o marca una comida del menú.</p>`}</section>
    <h2 class="sec">Hábitos</h2>
    <div class="habits">
      <div class="habit"><small>💧 Agua</small><div class="hv num">${r1(day.water / 1000)} <span class="muted small">/ ${r1(set.waterGoal / 1000)} L</span></div>
        <div class="track" style="margin-top:6px"><div style="width:${Math.min(100, day.water / set.waterGoal * 100)}%;background:#3b9be0"></div></div>
        <div class="row gap"><button class="btn sm soft grow" data-water="-1">−</button><button class="btn sm soft grow" data-water="1">+${set.glass}</button></div></div>
      <div class="habit"><small>👟 Pasos</small><input class="input" id="steps" type="number" inputmode="numeric" value="${day.steps ?? ''}" placeholder="0" style="margin-top:6px;font-weight:700">
        <small style="margin-top:6px">Objetivo ${n0(set.stepGoal)}</small></div>
      <div class="habit"><small>⚖️ Peso</small><div class="hv num">${wToday ? r1(wToday.kg) + ' kg' : '—'}</div><div class="row"><button class="btn sm soft grow" id="wq">${wToday ? 'Cambiar' : 'Pesarme'}</button></div></div>
      ${set.supplements.length ? `<div class="habit"><small>💊 Suplementos</small>${set.supplements.map(s => `<label class="check" style="padding:4px 0"><span class="small">${esc(s.name)}</span><input type="checkbox" data-sup="${esc(s.id)}" ${day.supps?.[s.id] ? 'checked' : ''}></label>`).join('')}</div>` : ''}
    </div>`;

  on(root, '[data-day]', 'click', b => { sel = b.dataset.day; viewToday(root); });
  on(root, '[data-add]', 'click', b => openAddFood(d, b.dataset.add || undefined));
  on(root, '[data-e]', 'click', b => editEntry(d, b.dataset.e));
  on(root, '[data-water]', 'click', b => { saveDay(d, x => { x.water = Math.max(0, x.water + (+b.dataset.water) * set.glass); }); viewToday(root); });
  on(root, '#steps', 'change', i => saveDay(d, x => { x.steps = parseInt(i.value, 10) || null; }));
  on(root, '[data-sup]', 'change', i => saveDay(d, x => { x.supps = { ...(x.supps || {}), [i.dataset.sup]: i.checked }; }));
  on(root, '#wq', 'click', () => openWeight());
  on(root, '[data-act]', 'click', b => openCardio(d, getDay(d).acts.find(a => a.id === b.dataset.act)));
  on(root, '#add-cardio', 'click', () => openCardio(d));
  on(root, '[data-start-routine]', 'click', b => startSession(b.dataset.startRoutine));
  bindMenu(root, d, menu);
}

function weekOf(d) {
  const x = new Date(d + 'T12:00:00');
  const mon = N.addDays(d, -((x.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => N.addDays(mon, i));
}

function trainingBlock(d, workouts, day) {
  const trains = S.gym().trains;
  const acts = day.acts || [];
  let html = '';
  if (workouts.length) {
    html += workouts.map(w => { const s = T.workoutStats(w); return `<a class="card row gap2" href="#/entreno/w/${w.id}"><span class="thumb">✅</span><span class="grow"><b>${esc(w.name)}</b><small class="muted">${w.duration || '—'} min · ${n0(s.vol)} kg · ${s.sets} series${(w.prs || []).length ? ' · 🏆 ' + w.prs.length : ''}</small></span><span class="chev">›</span></a>`; }).join('');
  } else if (d === today() && (trains || store.get('session'))) html += nextRoutineCard();
  if (acts.length) html += `<section class="card tight">${acts.map(a => `<button class="logrow" data-act="${a.id}"><span class="thumb">${a.icon || '🏃'}</span><span class="grow"><b>${esc(a.name)}</b><small>${a.min} min · ${a.intensity}</small></span><b class="num">${n0(a.kcal)} kcal</b></button>`).join('')}</section>`;
  if (!html) return '';
  return `<div class="sec-row"><h2 class="sec">Entreno</h2><button class="linkbtn small" id="add-cardio">+ Cardio</button></div>${html}`;
}

// ---------- tarjetas del menú ----------
export function fmtQty(it) {
  const f = N.findFood(it.foodId, S.foods());
  const u = f?.units?.[0];
  if (u && it.g % u.g === 0 && it.g / u.g <= 6 && ['huevo', 'wrap', 'clara', 'tortitas', 'platano', 'manzana', 'naranja', 'kiwi', 'mandarina', 'pera', 'yogpro', 'skyr', 'yogsoja'].includes(f.id)) {
    const n = it.g / u.g; return `${n} ${u.n}${n > 1 && !u.n.includes('(') ? 's' : ''}`;
  }
  return `${r0(it.g)} ${['lechesemi', 'lechedes', 'lechesl', 'bebsoja'].includes(it.foodId) ? 'ml' : 'g'}`;
}

export function mealCard(m, day, { compact = false } = {}) {
  const eaten = day.eaten?.[m.slot.id];
  const logged = N.sumMacros(day.entries.filter(e => e.slot === m.slot.id));
  return `<section class="card meal ${eaten ? 'eaten' : ''}">
    <div class="meal-head"><b>${esc(m.slot.name)}</b><span class="pill ${eaten ? 'g' : ''}">${eaten ? '✓ ' : ''}${r0(m.totals.kcal)} kcal</span></div>
    <div class="ttl">${esc(m.template)}</div>
    ${m.items.length ? `<ul class="items">${m.items.map(it => `<li><span><b>${fmtQty(it)}</b> ${esc(it.name)}</span>${compact || it.role === 'S' ? '' : `<button class="swap" data-swap="${m.slot.id}|${it.idx}" aria-label="Cambiar ${esc(it.name)}">⇄</button>`}</li>`).join('')}</ul>` : '<p class="small warn">No hay alimentos compatibles con tus preferencias para este plato. Cambia el plato o revisa tus alergias.</p>'}
    <div class="mini-macros" style="margin-bottom:10px"><i class="p">P ${r0(m.totals.p)}</i><i class="c">H ${r0(m.totals.c)}</i><i class="f">G ${r0(m.totals.f)}</i>${logged.kcal && !eaten ? `<span class="ok">· registrado ${r0(logged.kcal)} kcal</span>` : ''}</div>
    ${compact ? '' : `<div class="row gap">
      ${eaten ? `<button class="btn sm soft grow" data-undo="${m.slot.id}">Deshacer</button>` : `<button class="btn sm primary grow" data-eat="${m.slot.id}" ${m.items.length ? '' : 'disabled'}>✓ Lo he comido</button>`}
      ${m.shake ? '<a class="btn sm soft" href="#/perfil" title="Se cambia en Perfil → Alimentación">🥤 Tu batido</a>' : `<button class="btn sm soft" data-reroll="${m.slot.id}" ${eaten ? 'disabled' : ''}>Cambiar plato</button>`}</div>`}
  </section>`;
}

export function bindMenu(root, d, menu) {
  on(root, '[data-eat]', 'click', b => {
    const m = menu.find(x => x.slot.id === b.dataset.eat);
    saveDay(d, x => {
      x.eaten[m.slot.id] = true;
      m.items.forEach(it => x.entries.push({ id: uid(), t: Date.now(), slot: m.slot.id, foodId: it.foodId, name: it.name, g: it.g, kcal: it.kcal, p: it.p, c: it.c, f: it.f, fromMenu: true }));
    });
    toast('✓ Registrado'); rerender();
  });
  on(root, '[data-undo]', 'click', b => {
    saveDay(d, x => { x.eaten[b.dataset.undo] = false; x.entries = x.entries.filter(e => !(e.slot === b.dataset.undo && e.fromMenu)); });
    rerender();
  });
  on(root, '[data-reroll]', 'click', b => {
    const m = menu.find(x => x.slot.id === b.dataset.reroll);
    const alts = N.mealAlternatives(m.slot, targetsFor(d), d, prefs(), { exclude: N.mealKey(m), st: m.targets });
    const t = m.targets;
    sheet(`<div class="sheet-head"><h3>Cambiar ${esc(m.slot.name.toLowerCase())}</h3><button class="icon-btn" data-close>✕</button></div>
      <p class="muted small">Objetivo de esta comida: <b>${r0(t.kcal)} kcal</b> · P ${r0(t.p)} · H ${r0(t.c)} · G ${r0(t.f)} g</p>
      ${alts.map((a, i) => `<button class="card meal" data-alt="${i}" style="width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer">
        <div class="meal-head"><b>${esc(a.template)}</b><span class="pill">${r0(a.totals.kcal)} kcal</span></div>
        <p class="small muted">${a.items.map(it => `${fmtQty(it)} ${esc(it.name)}`).join(' · ')}</p>
        <div class="mini-macros"><i class="p">P ${r0(a.totals.p)}</i><i class="c">H ${r0(a.totals.c)}</i><i class="f">G ${r0(a.totals.f)}</i></div></button>`).join('') || '<p class="muted">No hay más opciones con tus preferencias.</p>'}`, {
      full: true,
      onMount: (el, close) => on(el, '[data-alt]', 'click', x => {
        const a = alts[+x.dataset.alt];
        saveDay(d, day => { day.seeds[m.slot.id] = a.seed; day.swaps[m.slot.id] = {}; });
        close(); toast('Plato cambiado'); rerender();
      }),
    });
  });
  on(root, '[data-swap]', 'click', b => {
    const [slotId, idx] = b.dataset.swap.split('|');
    const m = menu.find(x => x.slot.id === slotId);
    const it = m.items.find(x => String(x.idx) === idx);
    const opts = N.swapOptions(it, prefs());
    sheet(`<div class="sheet-head"><h3>Cambiar ${esc(it.name)}</h3><button class="icon-btn" data-close>✕</button></div>
      <p class="muted small">${it.role === 'X' ? 'Misma cantidad.' : `Cantidad equivalente en ${{ P: 'proteína', C: 'hidratos', F: 'grasa' }[it.role]}.`} El resto del plato se reajusta.</p>
      <div class="list">${opts.map(o => `<button class="li" data-to="${esc(o.food.id)}"><span class="grow"><b>${r0(o.g)} g ${esc(o.food.name)}</b><small>${r0(o.kcal)} kcal · P ${r1(o.p)} · H ${r1(o.c)} · G ${r1(o.f)}</small></span><span class="small ${o.diff > 0 ? 'warn' : 'ok'}">${o.diff > 0 ? '+' : ''}${r0(o.diff)}</span></button>`).join('') || '<p class="muted">No hay alternativas.</p>'}</div>`, {
      full: true,
      onMount: (el, close) => on(el, '[data-to]', 'click', x => {
        saveDay(d, day => { day.swaps[slotId] = { ...(day.swaps[slotId] || {}), [idx]: x.dataset.to }; });
        close(); rerender();
      }),
    });
  });
}
