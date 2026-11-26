// Comida: diario, menú semanal, lista de la compra y recetas.
import { S, N, store, getDay, saveDay, targetsFor, menuFor, meals, mealName, today, burnedOn } from '../core/state.js';
import { esc, r0, r1, n0, fdate, fshort, sheet, toast, bar, confirmSheet, DIAS, DIAS_CORTOS } from '../core/ui.js';
import { on, rerender, go } from '../core/nav.js';
import { openAddFood, editEntry, openRecipeEditor, saveMealAsRecipe, foodForm, readFoodForm, qtyLabel } from './log.js';
import { mealCard, bindMenu, fmtQty } from './today.js';

let diaryDate = null, menuDate = null, shopRange = 'resto';
const TABS = [['', 'Diario'], ['menu', 'Menú'], ['compra', 'Compra'], ['recetas', 'Recetas']];
const tabs = (cur) => `<div class="seg">${TABS.map(([k, l]) => `<a href="#/comida${k ? '/' + k : ''}" class="${k === cur ? 'on' : ''}">${l}</a>`).join('')}</div>`;
const monday = (d) => N.addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));

export function viewFood(root, params) {
  const sub = params[0] || '';
  if (sub === 'menu') return viewMenu(root);
  if (sub === 'compra') return viewShop(root);
  if (sub === 'recetas') return viewRecipes(root);
  viewDiary(root);
}

// ================= diario =================
function viewDiary(root) {
  const t0 = today();
  const d = diaryDate || t0;
  const day = getDay(d), tgt = targetsFor(d), tot = N.sumMacros(day.entries);
  const slots = [...meals(), { id: 'extra', name: 'Picoteo y extras' }];
  const orphan = day.entries.filter(e => !slots.some(s => s.id === e.slot));
  if (orphan.length) slots.push({ id: '__otros', name: 'Otras comidas' });
  root.innerHTML = `<header class="top"><h1>Comida</h1></header>${tabs('')}
    <div class="row between" style="margin-bottom:10px"><button class="icon-btn" id="dp">‹</button><b class="cap">${d === t0 ? 'Hoy, ' : ''}${fdate(d)}</b><button class="icon-btn" id="dn" ${d >= t0 ? 'disabled' : ''}>›</button></div>
    <section class="card">
      <div class="row between"><div><div style="font-size:1.6rem;font-weight:800" class="num">${n0(tot.kcal)} <span class="muted small">/ ${n0(tgt.kcal)} kcal</span></div>
        <small class="muted">${tgt.kcal - tot.kcal >= 0 ? `Quedan ${n0(tgt.kcal - tot.kcal)} kcal` : `${n0(tot.kcal - tgt.kcal)} kcal por encima`}${burnedOn(d) ? ` · ${n0(burnedOn(d))} kcal de ejercicio` : ''}</small></div></div>
      ${bar('Proteína', tot.p, tgt.p, 'var(--prot)')}${bar('Hidratos', tot.c, tgt.c, 'var(--carb)')}${bar('Grasa', tot.f, tgt.f, 'var(--fat)')}
    </section>
    ${slots.map(s => {
      const es = s.id === '__otros' ? orphan : day.entries.filter(e => e.slot === s.id);
      const st = N.sumMacros(es);
      return `<section class="card">
        <div class="card-head"><b>${esc(s.name)}</b><span class="muted small num">${r0(st.kcal)} kcal${es.length ? ` · P ${r0(st.p)}` : ''}</span></div>
        ${es.map(e => `<button class="logrow" data-e="${e.id}">${e.photo ? `<img class="thumb" src="${e.photo}" alt="">` : ''}<span class="grow"><b>${esc(e.name)}</b><small>${e.servings ? r1(e.servings) + ' ración(es)' : e.g ? (e.foodId ? qtyLabel(N.findFood(e.foodId, S.foods()), e.g) : r0(e.g) + ' g') : ''}${e.brand ? ' · ' + esc(e.brand) : ''}</small></span><span class="num">${r0(e.kcal)}</span></button>`).join('')}
        <div class="row gap" style="margin-top:6px"><button class="btn sm soft" data-add="${s.id === '__otros' ? 'extra' : s.id}">+ Añadir</button>
          ${es.some(e => e.foodId) ? `<button class="btn sm ghost" data-save="${s.id}">Guardar como receta</button>` : ''}</div>
      </section>`;
    }).join('')}
    <label class="card check"><span class="small">Día mal registrado (no contar para el ajuste semanal)</span><input type="checkbox" id="excl" ${day.excluded ? 'checked' : ''}></label>`;
  on(root, '#dp', 'click', () => { diaryDate = N.addDays(d, -1); viewDiary(root); });
  on(root, '#dn', 'click', () => { diaryDate = N.addDays(d, 1); viewDiary(root); });
  on(root, '[data-add]', 'click', b => openAddFood(d, b.dataset.add));
  on(root, '[data-save]', 'click', b => saveMealAsRecipe(d, b.dataset.save));
  on(root, '[data-e]', 'click', b => editEntry(d, b.dataset.e));
  on(root, '#excl', 'change', i => saveDay(d, x => { x.excluded = i.checked; }));
}

// ================= menú semanal =================
function viewMenu(root) {
  const t0 = today();
  const d = menuDate || t0;
  const mon = monday(d);
  const week = Array.from({ length: 7 }, (_, i) => N.addDays(mon, i));
  const menu = menuFor(d), day = getDay(d), tgt = targetsFor(d);
  const tot = N.sumMacros(menu.flatMap(m => m.items));
  root.innerHTML = `<header class="top"><h1>Comida</h1></header>${tabs('menu')}
    <div class="row between" style="margin-bottom:8px"><button class="icon-btn" id="wp">‹</button><b>Semana del ${fshort(mon)} al ${fshort(week[6])}</b><button class="icon-btn" id="wn">›</button></div>
    <div class="days">${week.map(x => `<button data-day="${x}" class="${x === d ? 'on' : ''} ${getDay(x).entries.length ? 'logged' : ''}"><span>${DIAS_CORTOS[new Date(x + 'T12:00').getDay()]}</span><b>${+x.slice(8)}</b></button>`).join('')}</div>
    <section class="card soft"><div class="row between"><span><b class="cap">${DIAS[new Date(d + 'T12:00').getDay()]}</b> · objetivo ${n0(tgt.kcal)} kcal</span><span class="small">Menú: ${n0(tot.kcal)} kcal · P ${r0(tot.p)}</span></div></section>
    ${menu.map(m => mealCard(m, day, { compact: d < t0 })).join('')}
    <div class="row gap"><button class="btn soft grow" id="regen-day">🔄 Otro menú para este día</button><button class="btn soft grow" id="regen-week">🔄 Rehacer la semana</button></div>
    <button class="btn primary block" onclick="location.hash='#/comida/compra'">🛒 Lista de la compra</button>
    <p class="muted small">El menú respeta tus calorías de cada día, tu dieta, alergias y lo que no te gusta, y no repite el alimento principal en el mismo día. Cambia cualquier plato o alimento por otro equivalente.</p>`;
  on(root, '[data-day]', 'click', b => { menuDate = b.dataset.day; viewMenu(root); });
  on(root, '#wp', 'click', () => { menuDate = N.addDays(mon, -7); viewMenu(root); });
  on(root, '#wn', 'click', () => { menuDate = N.addDays(mon, 7); viewMenu(root); });
  const reseed = (dates) => dates.forEach(x => { if (getDay(x).entries.some(e => e.fromMenu)) return; saveDay(x, dd => { meals().forEach(m => { dd.seeds[m.id] = (dd.seeds[m.id] || 0) + 1 + Math.floor(Math.random() * 20); }); dd.swaps = {}; }); });
  on(root, '#regen-day', 'click', () => { reseed([d]); toast('Nuevo menú para el día'); viewMenu(root); });
  on(root, '#regen-week', 'click', async () => { if (await confirmSheet('¿Rehacer el menú de toda la semana? Los días con comidas ya marcadas no se tocan.', 'Rehacer')) { reseed(week.filter(x => x >= t0)); toast('Semana rehecha'); viewMenu(root); } });
  bindMenu(root, d, menu);
}

// ================= lista de la compra =================
const CATS = [['Carne, pescado y huevos', ['pm', 'pw', 'pd']], ['Lácteos y bebidas vegetales', ['pl', 'lq']], ['Legumbres', ['leg']], ['Pan, cereales y pasta', ['cm', 'cd']], ['Fruta', ['fr']], ['Verdura', ['ve']], ['Aceite y frutos secos', ['fa']], ['Suplementos', ['wh']]];
function shopDates(range) {
  const t0 = today(), mon = monday(t0);
  if (range === 'semana') return Array.from({ length: 7 }, (_, i) => N.addDays(mon, i));
  if (range === 'siguiente') return Array.from({ length: 7 }, (_, i) => N.addDays(mon, 7 + i));
  if (range === '7') return Array.from({ length: 7 }, (_, i) => N.addDays(t0, i));
  return Array.from({ length: 7 }, (_, i) => N.addDays(mon, i)).filter(x => x >= t0);
}
function viewShop(root) {
  const dates = shopDates(shopRange);
  const key = 'shop:' + dates[0] + '_' + dates[dates.length - 1];
  const checked = store.get(key, {});
  const agg = {};
  for (const d of dates) {
    for (const m of menuFor(d)) {
      if (getDay(d).eaten?.[m.slot.id]) continue;
      for (const it of m.items) agg[it.foodId] = (agg[it.foodId] || 0) + it.g;
    }
  }
  const foods = Object.entries(agg).map(([id, g]) => ({ food: N.findFood(id, S.foods()), g })).filter(x => x.food);
  const fmt = ({ food, g }) => {
    const u = food.units?.[0];
    const liquid = ['lechesemi', 'lechedes', 'lechesl', 'bebsoja'].includes(food.id);
    if (u && ['huevo', 'platano', 'manzana', 'naranja', 'kiwi', 'mandarina', 'pera', 'yogpro', 'skyr', 'yogsoja', 'wrap', 'tomate'].includes(food.id)) return `${Math.ceil(g / u.g)} ${u.n.replace(/ \(.*\)/, '')}${Math.ceil(g / u.g) > 1 ? 's' : ''}`;
    if (liquid) return `${r1(g / 1000)} L`;
    return g >= 1000 ? `${r1(g / 1000)} kg` : `${Math.ceil(g / 10) * 10} g`;
  };
  const used = new Set();
  // los lácteos van juntos aunque su grupo de menú sea de proteína
  foods.filter(x => x.food.tags?.includes('lacteo') || ['yogsoja', 'bebsoja'].includes(x.food.id)).forEach(x => { x.cat = 'Lácteos y bebidas vegetales'; });
  foods.filter(x => !x.cat && x.food.groups?.includes('leg')).forEach(x => { x.cat = 'Legumbres'; });
  const groups = CATS.map(([name, gs]) => { const list = foods.filter(x => !used.has(x.food.id) && (x.cat ? x.cat === name : x.food.groups?.some(g => gs.includes(g)))); list.forEach(x => used.add(x.food.id)); return [name, list]; });
  groups.push(['Otros', foods.filter(x => !used.has(x.food.id))]);
  const text = groups.filter(([, l]) => l.length).map(([n, l]) => `${n}:\n${l.map(x => `- ${x.food.name.replace(/ \((crud[oa]|cocid[oa]|escurrido|polvo)\)/i, '')}: ${fmt(x)}`).join('\n')}`).join('\n\n');
  root.innerHTML = `<header class="top"><h1>Comida</h1></header>${tabs('compra')}
    <div class="hscroll">${[['resto', 'Resto de la semana'], ['semana', 'Semana entera'], ['siguiente', 'Semana que viene'], ['7', 'Próximos 7 días']].map(([k, l]) => `<button data-r="${k}" class="${shopRange === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="muted small">Del ${fdate(dates[0], false)} al ${fdate(dates[dates.length - 1], false)} · ${foods.length} productos según tu menú (sin las comidas ya marcadas). Cantidades en crudo.</p>
    ${foods.length ? groups.filter(([, l]) => l.length).map(([n, l]) => `<section class="card"><b>${n}</b>
      ${l.sort((a, b) => a.food.name.localeCompare(b.food.name)).map(x => `<label class="shop-item ${checked[x.food.id] ? 'got' : ''}"><input type="checkbox" data-c="${x.food.id}" ${checked[x.food.id] ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent)"><span class="grow">${esc(x.food.name.replace(/ \((crud[oa]|cocid[oa]|escurrido|polvo)\)/i, ''))}</span><b class="small">${fmt(x)}</b></label>`).join('')}</section>`).join('')
      : '<section class="card"><p class="muted">No queda nada por comprar en este periodo.</p></section>'}
    ${foods.length ? `<div class="row gap"><button class="btn primary grow" id="share">📤 Compartir lista</button><button class="btn soft" id="clear">Desmarcar todo</button></div>` : ''}`;
  on(root, '[data-r]', 'click', b => { shopRange = b.dataset.r; viewShop(root); });
  on(root, '[data-c]', 'change', i => { store.update(key, {}, o => { o[i.dataset.c] = i.checked; }); i.closest('.shop-item').classList.toggle('got', i.checked); });
  on(root, '#clear', 'click', () => { store.set(key, {}); viewShop(root); });
  on(root, '#share', 'click', async () => {
    const t = `🛒 Lista de la compra (${fshort(dates[0])} – ${fshort(dates[dates.length - 1])})\n\n${text}`;
    try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Lista copiada'); } } catch { /* cancelado */ }
  });
}

// ================= recetas y alimentos propios =================
function viewRecipes(root) {
  const recipes = S.recipes(), foods = S.foods();
  root.innerHTML = `<header class="top"><h1>Comida</h1></header>${tabs('recetas')}
    <div class="sec-row" style="margin-top:6px"><h2 class="sec">Mis recetas y comidas</h2><button class="linkbtn small" id="newrec">+ Nueva</button></div>
    <section class="card tight">${recipes.map(r => { const m = N.recipeMacros(r, foods); return `<button class="li" data-rec="${r.id}"><span class="grow"><b>${esc(r.name)}</b><small>${r.items.length} ingredientes · ${r0(m.kcal)} kcal por ración · P ${r0(m.p)}</small></span><span class="chev">›</span></button>`; }).join('') || '<p class="muted small" style="padding:10px 0">Crea recetas para registrar en un toque lo que comes a menudo. También puedes guardar cualquier comida del diario como receta.</p>'}</section>
    <div class="sec-row"><h2 class="sec">Mis alimentos</h2><button class="linkbtn small" id="newfood">+ Nuevo</button></div>
    <section class="card tight">${foods.map(f => `<button class="li" data-food="${f.id}"><span class="grow"><b>${esc(f.name)}</b><small>${f.brand ? esc(f.brand) + ' · ' : ''}${r0(f.kcal)} kcal/100 g${f.src === 'off' ? ' · Open Food Facts' : ''}</small></span><span class="chev">›</span></button>`).join('') || '<p class="muted small" style="padding:10px 0">Los productos que escanees o crees aparecerán aquí.</p>'}</section>`;
  on(root, '#newrec', 'click', () => openRecipeEditor());
  on(root, '[data-rec]', 'click', b => openRecipeEditor(S.recipes().find(r => r.id === b.dataset.rec)));
  on(root, '#newfood', 'click', () => editFood(null));
  on(root, '[data-food]', 'click', b => editFood(S.foods().find(f => f.id === b.dataset.food)));
}
function editFood(food) {
  sheet(`<div class="sheet-head"><h3>${food ? 'Editar' : 'Nuevo'} alimento</h3><button class="icon-btn" data-close>✕</button></div>${foodForm(food || {})}
    <div class="sheet-foot">${food ? '<button class="btn danger" id="fd-del">Borrar</button>' : ''}<button class="btn primary grow" id="fd-ok">Guardar</button></div>`, {
    onMount: (el, close) => {
      el.querySelector('#fd-ok').addEventListener('click', () => { const f = readFoodForm(el, food || {}); if (!f) return; store.set('foods', [f, ...S.foods().filter(x => x.id !== f.id)]); close(); rerender(); });
      el.querySelector('#fd-del')?.addEventListener('click', () => { store.set('foods', S.foods().filter(x => x.id !== food.id)); close(); rerender(); });
    },
  });
}
