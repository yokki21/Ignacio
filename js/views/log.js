// Registro: botón +, añadir comida (búsqueda, Open Food Facts, código de barras, rápido, crear, recetas),
// foto con IA, descripción por voz/texto, cardio y deportes, peso y agua.
import { S, N, T, store, getDay, saveDay, addRecent, prefs, meals, mealName, today, weightNow } from '../core/state.js';
import { allergenWarning, allowedFood } from '../data/foods.js';
import { esc, r0, r1, n0, sheet, closeSheet, toast, uid, confirmSheet, compressImage, thumbFrom } from '../core/ui.js';
import { on, rerender, go } from '../core/nav.js';
import { aiReady, analyzeMeal } from '../logic/ai.js';

const macroLine = (m) => `<b>${r0(m.kcal)} kcal</b> · P ${r1(m.p)} · H ${r1(m.c)} · G ${r1(m.f)}`;
export function addEntry(date, entry) { saveDay(date, d => { d.entries.push({ id: uid(), t: Date.now(), ...entry }); }); }

// Comida que toca según la hora
export function guessSlot() {
  const ms = meals();
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  const f = Math.min(0.999, Math.max(0, (h - 7) / 16));
  return ms[Math.floor(f * ms.length)]?.id || ms[0].id;
}
const slotTabs = (cur) => `<div class="hscroll">${[...meals(), { id: 'extra', name: 'Picoteo' }].map(m => `<button data-slot="${m.id}" class="${m.id === cur ? 'on' : ''}">${esc(m.name)}</button>`).join('')}</div>`;

// ================= botón + =================
export function openQuickActions() {
  const date = today();
  const nextR = S.gym().trains ? T.nextRoutine(S.routines(), S.workouts()) : null;
  sheet(`<div class="sheet-head"><h3>Registrar</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="actions">
      <button class="action hero" data-a="photo"><span class="ic">📷</span><span><b>Escanear comida con IA</b><br><small>Haz una foto del plato y calcula calorías y macros</small></span></button>
      <button class="action" data-a="describe"><span class="ic">🎙️</span><b>Describir</b><small>Por voz o texto</small></button>
      <button class="action" data-a="search"><span class="ic">🔍</span><b>Buscar alimento</b><small>Base de datos y marcas</small></button>
      <button class="action" data-a="barcode"><span class="ic">▦</span><b>Código de barras</b><small>Productos envasados</small></button>
      <button class="action" data-a="train"><span class="ic">🏋️</span><b>${S.gym().trains ? 'Empezar entreno' : 'Entreno'}</b><small>${nextR ? esc(nextR.name) : 'Rutina o vacío'}</small></button>
      <button class="action" data-a="cardio"><span class="ic">🏃</span><b>Cardio o deporte</b><small>Fútbol, pádel, correr…</small></button>
      <button class="action" data-a="weight"><span class="ic">⚖️</span><b>Peso</b><small>Pesaje de hoy</small></button>
      <button class="action" data-a="water"><span class="ic">💧</span><b>Agua</b><small>+${S.settings().glass} ml</small></button>
    </div>`, {
    onMount: (el, close) => on(el, '[data-a]', 'click', async b => {
      close();
      const a = b.dataset.a;
      if (a === 'photo') openPhotoAI(date, guessSlot());
      if (a === 'describe') openDescribe(date, guessSlot());
      if (a === 'search') openAddFood(date, guessSlot());
      if (a === 'barcode') openAddFood(date, guessSlot(), { view: 'scan' });
      if (a === 'train') { const m = await import('./train.js'); if (nextR) m.startSession(nextR.id); else go('#/entreno'); }
      if (a === 'cardio') openCardio(date);
      if (a === 'weight') openWeight();
      if (a === 'water') { saveDay(date, d => { d.water += S.settings().glass; }); toast(`💧 +${S.settings().glass} ml`); rerender(); }
    }),
  });
}

// ================= añadir comida =================
const defaultQty = (food) => store.get('lastqty', {})[food.id] || food.units?.[0]?.g || food.serving || 100;
const rememberQty = (food, g) => store.update('lastqty', {}, o => { o[food.id] = g; });
function warn(food) {
  const p = prefs();
  const w = allergenWarning(food, p);
  if (!allowedFood(food, p)) w.push('no encaja en tu dieta');
  return w.length ? `<span class="warnchip">⚠ ${esc(w.join(', '))}</span>` : '';
}
export function qtyLabel(food, g) {
  const u = food?.units?.find(x => Math.abs(g / x.g - Math.round(g / x.g)) < 0.01 && g / x.g <= 6);
  return u ? `${r1(g / u.g)} ${u.n}` : `${r0(g)} g`;
}

// Búsqueda en Open Food Facts (productos de marca vendidos en España)
let offCtl = null;
async function searchOFF(q) {
  offCtl?.abort(); offCtl = new AbortController();
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=15&tagtype_0=countries&tag_contains_0=contains&tag_0=spain&fields=code,product_name,product_name_es,brands,nutriments,serving_quantity,allergens_tags`;
  const r = await fetch(url, { signal: offCtl.signal });
  const j = await r.json();
  return (j.products || []).map(offToFood).filter(Boolean);
}
const OFF_ALLERGENS = { 'en:gluten': 'gluten', 'en:milk': 'lactosa', 'en:eggs': 'huevo', 'en:nuts': 'frutos_secos', 'en:peanuts': 'cacahuete', 'en:fish': 'pescado', 'en:crustaceans': 'marisco', 'en:soybeans': 'soja' };
function offToFood(p) {
  const nm = p.nutriments || {};
  const kcal = nm['energy-kcal_100g'] ?? (nm['energy_100g'] ? nm['energy_100g'] / 4.184 : null);
  const name = p.product_name_es || p.product_name;
  if (kcal == null || !name) return null;
  return { id: 'off-' + p.code, barcode: p.code, src: 'off', groups: [], units: [], tags: (p.allergens_tags || []).map(t => OFF_ALLERGENS[t]).filter(Boolean),
    name, brand: (p.brands || '').split(',')[0], kcal: +kcal, p: +(nm.proteins_100g || 0), c: +(nm.carbohydrates_100g || 0), f: +(nm.fat_100g || 0),
    serving: p.serving_quantity ? +p.serving_quantity : null };
}
function saveFood(food) { if (food.src === 'off' || food.src === 'propio') store.set('foods', [food, ...S.foods().filter(f => f.id !== food.id)]); }

export function openAddFood(date, slotId, { view = 'search' } = {}) {
  const allMeals = [...meals(), { id: 'extra', name: 'Picoteo' }];
  const st = { slot: allMeals.some(m => m.id === slotId) ? slotId : guessSlot(), q: '', view, food: null, recipe: null, off: [], offQ: '' };
  let el, offTimer;
  const added = () => getDay(date).entries.filter(e => e.slot === st.slot);
  const foot = () => { const a = added(); const t = N.sumMacros(a); return `<div class="sheet-foot" id="af-foot"><span class="grow small">${a.length ? `${esc(mealName(st.slot))}: <b>${a.length}</b> · ${r0(t.kcal)} kcal · P ${r0(t.p)} g` : 'Toca <b>+</b> para añadir con la cantidad habitual'}</span><button class="btn primary sm" data-done>Hecho</button></div>`; };
  const row = (f) => f.isRecipe
    ? `<div class="frow"><button class="fmain" data-r="${esc(f.id)}"><b>${esc(f.name)}</b><small>Receta · 1 ración · ${macroLine(N.recipeMacros(f, S.foods()))}</small></button><button class="plus" data-qr="${esc(f.id)}">+</button></div>`
    : `<div class="frow"><button class="fmain" data-f="${esc(f.id)}"><b>${esc(f.name)}</b><small>${f.brand ? esc(f.brand) + ' · ' : ''}${qtyLabel(f, defaultQty(f))} · ${macroLine(N.macros(f, defaultQty(f)))}</small>${warn(f)}</button><button class="plus" data-q="${esc(f.id)}">+</button></div>`;
  const findAny = (id) => N.findFood(id, S.foods()) || st.off.find(f => f.id === id);

  const views = {
    search: () => {
      const custom = S.foods(), recipes = S.recipes();
      let body;
      if (!st.q.trim()) {
        const rec = S.recent().map(id => N.findFood(id, custom) || recipes.find(r => r.id === id)).filter(Boolean).map(x => (x.items ? { ...x, isRecipe: true } : x));
        body = `${rec.length ? `<h4 class="sec" style="margin-top:12px">Recientes</h4><div class="list">${rec.slice(0, 15).map(row).join('')}</div>` : ''}
          ${recipes.length ? `<h4 class="sec">Mis recetas y comidas</h4><div class="list">${recipes.map(r => row({ ...r, isRecipe: true })).join('')}</div>` : ''}
          ${!rec.length && !recipes.length ? `<h4 class="sec" style="margin-top:12px">Sugerencias</h4><div class="list">${N.searchFoods('', custom).slice(0, 12).map(row).join('')}</div>` : ''}`;
      } else {
        const res = N.searchFoods(st.q, custom, recipes);
        body = `<div class="list">${res.map(row).join('')}</div>${!res.length ? '<p class="muted small">Nada en tus alimentos ni en la base genérica.</p>' : ''}
          <h4 class="sec">Productos de marca · Open Food Facts</h4><div class="list" id="off-res">${st.offQ === st.q ? (st.off.map(row).join('') || '<p class="muted small">Sin productos.</p>') : '<p class="muted small">Buscando…</p>'}</div>
          <button class="btn ghost block" data-view="create">✏️ Crear «${esc(st.q)}»</button>`;
      }
      const yest = getDay(N.addDays(date, -1)).entries.filter(e => e.slot === st.slot);
      return `<div class="searchbar"><input class="input" id="af-q" type="search" placeholder="Busca alimentos, marcas o recetas" value="${esc(st.q)}" autocomplete="off"></div>
        <div class="hscroll">
          ${prefs().shakeCfg ? '<button data-shake>🥤 Mi batido</button>' : ''}<button data-view="scan">▦ Código</button><button data-ai="photo">📷 Foto IA</button><button data-ai="describe">🎙️ Describir</button>
          <button data-view="quick">⚡ Solo kcal</button><button data-view="create">✏️ Crear alimento</button><button data-copy ${yest.length ? '' : 'disabled'}>📋 Igual que ayer</button>
        </div><div id="af-res">${body}</div>`;
    },
    amount: () => {
      const f = st.food; const g0 = defaultQty(f);
      const chipsQ = [...(f.units || []).flatMap(u => [1, 2].map(k => [k * u.g, `${k} ${u.n}`])), ...(f.serving ? [[f.serving, '1 ración']] : []), [50, '50 g'], [100, '100 g'], [150, '150 g'], [200, '200 g']];
      return `<button class="linkbtn" data-view="search">‹ Volver</button>
        <h3 style="margin-top:6px">${esc(f.name)}</h3>${f.brand ? `<p class="muted small">${esc(f.brand)}</p>` : ''}${warn(f)}
        <div class="qty"><input class="input big grow" id="am-n" type="number" inputmode="decimal" step="any" value="${r0(g0)}"><span class="muted">gramos</span></div>
        <div class="hscroll">${chipsQ.slice(0, 8).map(([g, l]) => `<button type="button" data-g="${g}">${esc(l)}</button>`).join('')}</div>
        <div class="macro4" id="am-prev"></div>
        <button class="btn primary lg block" id="am-ok">Añadir a ${esc(mealName(st.slot))}</button>`;
    },
    recipe: () => `<button class="linkbtn" data-view="search">‹ Volver</button><h3 style="margin-top:6px">${esc(st.recipe.name)}</h3>
        <label class="lbl">Raciones (la receta rinde ${st.recipe.servings})</label>
        <div class="hscroll">${[0.5, 1, 1.5, 2].map(k => `<button type="button" data-s="${k}">${String(k).replace('.', ',')}</button>`).join('')}</div>
        <input class="input" id="ra-n" type="number" inputmode="decimal" step="0.25" value="1">
        <div class="macro4" id="ra-prev"></div><button class="btn primary lg block" id="ra-ok">Añadir</button>`,
    scan: () => `<button class="linkbtn" data-view="search">‹ Volver</button>
      <div class="scan-box" style="aspect-ratio:4/3"><video id="sc-v" playsinline muted></video><div class="scan-line"></div></div>
      <p class="muted small" id="sc-st">Apunta al código de barras.</p>
      <div class="row gap"><input class="input" id="sc-code" inputmode="numeric" placeholder="O escribe el código"><button class="btn" id="sc-go">Buscar</button></div>`,
    quick: () => `<button class="linkbtn" data-view="search">‹ Volver</button>
      <label class="lbl">¿Qué has comido?</label><input class="input" id="q-name" placeholder="Ej.: menú del día" value="${esc(st.q)}">
      <div class="grid4">
        <div><label class="lbl">kcal</label><input class="input" id="q-k" type="number" inputmode="decimal"></div>
        <div><label class="lbl">Prot.</label><input class="input" id="q-p" type="number" inputmode="decimal"></div>
        <div><label class="lbl">Hidr.</label><input class="input" id="q-c" type="number" inputmode="decimal"></div>
        <div><label class="lbl">Grasa</label><input class="input" id="q-f" type="number" inputmode="decimal"></div>
      </div><p class="muted small">Si no sabes los macros, pon solo las calorías.</p>
      <button class="btn primary lg block" id="q-ok">Añadir</button>`,
    create: () => `<button class="linkbtn" data-view="search">‹ Volver</button>` + foodForm({ name: st.q }) + `<button class="btn primary lg block" id="cf-ok">Guardar y elegir cantidad</button>`,
  };

  const draw = () => { stopScan(); el.innerHTML = `<div class="sheet-head"><h3>Añadir comida</h3><button class="icon-btn" data-close2>✕</button></div>${slotTabs(st.slot)}<div>${views[st.view]()}</div>${foot()}`; bind(); };
  const refreshFoot = () => { el.querySelector('#af-foot').outerHTML = foot(); on(el, '[data-done]', 'click', () => closeSheet()); };
  const quickAdd = (food, g) => {
    saveFood(food);
    addEntry(date, { slot: st.slot, foodId: food.id, name: food.name, brand: food.brand, g, ...N.macros(food, g) });
    addRecent(food.id); rememberQty(food, g);
    toast(`Añadido: ${qtyLabel(food, g)} · ${food.name}`);
  };
  const addRecipe = (r, k) => {
    const m = N.recipeMacros(r, S.foods());
    addEntry(date, { slot: st.slot, recipeId: r.id, name: r.name, servings: k, g: r0(m.totalG * k), kcal: m.kcal * k, p: m.p * k, c: m.c * k, f: m.f * k });
    addRecent(r.id); toast(`Añadido: ${r.name}`);
  };
  const bindResults = (root) => {
    on(root, '[data-f]', 'click', b => { st.food = findAny(b.dataset.f); st.view = 'amount'; draw(); });
    on(root, '[data-r]', 'click', b => { st.recipe = S.recipes().find(r => r.id === b.dataset.r); st.view = 'recipe'; draw(); });
    on(root, '[data-q]', 'click', b => { const f = findAny(b.dataset.q); quickAdd(f, defaultQty(f)); b.classList.add('done'); b.textContent = '✓'; refreshFoot(); });
    on(root, '[data-qr]', 'click', b => { addRecipe(S.recipes().find(r => r.id === b.dataset.qr), 1); b.classList.add('done'); b.textContent = '✓'; refreshFoot(); });
  };
  function bind() {
    on(el, '[data-close2]', 'click', () => closeSheet());
    on(el, '[data-done]', 'click', () => closeSheet());
    on(el, '[data-slot]', 'click', b => { st.slot = b.dataset.slot; draw(); });
    on(el, '[data-view]', 'click', b => { st.view = b.dataset.view; draw(); });
    on(el, '[data-ai]', 'click', b => { closeSheet(); setTimeout(() => (b.dataset.ai === 'photo' ? openPhotoAI : openDescribe)(date, st.slot), 260); });
    on(el, '[data-shake]', 'click', () => {
      const items = N.shakeItems(prefs().shakeCfg, S.foods());
      saveDay(date, d => { items.forEach(i => d.entries.push({ id: uid(), t: Date.now(), slot: st.slot, foodId: i.foodId, name: i.name, g: i.g, kcal: i.kcal, p: i.p, c: i.c, f: i.f })); });
      const t = N.sumMacros(items); toast(`🥤 Batido añadido: ${r0(t.kcal)} kcal · ${r0(t.p)} g prot.`); refreshFoot();
    });
    on(el, '[data-copy]', 'click', () => {
      const yest = getDay(N.addDays(date, -1)).entries.filter(e => e.slot === st.slot);
      saveDay(date, d => { yest.forEach(e => d.entries.push({ ...e, id: uid(), t: Date.now(), fromMenu: false })); });
      toast(`Copiado: ${yest.length} ${yest.length === 1 ? 'alimento' : 'alimentos'} de ayer`); refreshFoot();
    });
    bindResults(el);
    const q = el.querySelector('#af-q');
    if (q) {
      q.addEventListener('input', () => {
        st.q = q.value;
        const tmp = document.createElement('div'); tmp.innerHTML = views.search();
        el.querySelector('#af-res').replaceWith(tmp.querySelector('#af-res'));
        bindResults(el.querySelector('#af-res'));
        clearTimeout(offTimer);
        const term = st.q.trim();
        if (term.length >= 3) offTimer = setTimeout(async () => {
          try { st.off = await searchOFF(term); st.offQ = st.q; } catch (e) { if (e.name === 'AbortError') return; st.off = []; st.offQ = st.q; }
          const box = el.querySelector('#off-res');
          if (box && st.q === st.offQ) { box.innerHTML = st.off.map(row).join('') || '<p class="muted small">Sin productos.</p>'; bindResults(box); }
        }, 550);
      });
    }
    if (st.view === 'amount') {
      const f = st.food, n = el.querySelector('#am-n');
      const prev = () => { const m = N.macros(f, parseFloat(n.value) || 0); el.querySelector('#am-prev').innerHTML = `<div><b>${r0(m.kcal)}</b><small>kcal</small></div><div><b style="color:var(--prot)">${r1(m.p)}</b><small>prot.</small></div><div><b style="color:var(--carb)">${r1(m.c)}</b><small>hidr.</small></div><div><b style="color:var(--fat)">${r1(m.f)}</b><small>grasa</small></div>`; };
      n.addEventListener('input', prev); prev();
      on(el, '[data-g]', 'click', b => { n.value = b.dataset.g; prev(); });
      on(el, '#am-ok', 'click', () => { const g = parseFloat(n.value) || 0; if (g <= 0) return toast('Pon una cantidad'); quickAdd(f, g); st.view = 'search'; draw(); });
      setTimeout(() => n.select(), 200);
    }
    if (st.view === 'recipe') {
      const r = st.recipe, m = N.recipeMacros(r, S.foods()), n = el.querySelector('#ra-n');
      const k = () => parseFloat(n.value) || 0;
      const prev = () => { el.querySelector('#ra-prev').innerHTML = `<div><b>${r0(m.kcal * k())}</b><small>kcal</small></div><div><b>${r1(m.p * k())}</b><small>prot.</small></div><div><b>${r1(m.c * k())}</b><small>hidr.</small></div><div><b>${r1(m.f * k())}</b><small>grasa</small></div>`; };
      n.addEventListener('input', prev); prev();
      on(el, '[data-s]', 'click', b => { n.value = b.dataset.s; prev(); });
      on(el, '#ra-ok', 'click', () => { if (k() <= 0) return toast('Pon las raciones'); addRecipe(r, k()); st.view = 'search'; draw(); });
    }
    if (st.view === 'scan') {
      const stEl = el.querySelector('#sc-st');
      const found = async (code) => { stopScan(); stEl.textContent = 'Buscando ' + code + '…'; const food = await lookupBarcode(code, stEl); if (food) { st.food = food; st.view = 'amount'; draw(); } };
      on(el, '#sc-go', 'click', () => { const c = el.querySelector('#sc-code').value.trim(); if (c) found(c); });
      startScan(el.querySelector('#sc-v'), found, stEl);
    }
    if (st.view === 'quick') {
      on(el, '#q-ok', 'click', () => {
        const v = (id) => parseFloat(el.querySelector(id).value) || 0;
        let kcal = v('#q-k'); const p = v('#q-p'), c = v('#q-c'), f = v('#q-f');
        if (!kcal) kcal = p * 4 + c * 4 + f * 9;
        if (!kcal) return toast('Pon al menos las calorías');
        addEntry(date, { slot: st.slot, name: el.querySelector('#q-name').value.trim() || 'Añadido rápido', g: 0, kcal, p, c, f });
        toast('Añadido'); st.view = 'search'; st.q = ''; draw();
      });
    }
    if (st.view === 'create') {
      on(el, '#cf-ok', 'click', () => { const food = readFoodForm(el); if (!food) return; store.set('foods', [food, ...S.foods()]); st.food = food; st.view = 'amount'; draw(); });
    }
  }
  sheet('<div id="af"></div>', {
    full: true,
    onMount: (s) => { el = s.querySelector('#af'); draw(); if (st.view === 'search') setTimeout(() => el.querySelector('#af-q')?.focus(), 280); },
    onClose: () => { stopScan(); rerender(); },
  });
}

// ---------- escáner de código de barras ----------
let scanStop = null;
function stopScan() { if (scanStop) { try { scanStop(); } catch { /* */ } scanStop = null; } }
async function startScan(video, onCode, st) {
  try {
    if ('BarcodeDetector' in window) {
      const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream; await video.play();
      let alive = true;
      scanStop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); };
      const loop = async () => { if (!alive) return; try { const codes = await det.detect(video); if (codes.length) return onCode(codes[0].rawValue); } catch { /* */ } setTimeout(loop, 250); };
      loop();
    } else {
      const { BrowserMultiFormatReader } = await import('https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm');
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromVideoDevice(undefined, video, (result) => { if (result) onCode(result.getText()); });
      scanStop = () => controls.stop();
    }
  } catch (e) { console.warn(e); st.textContent = 'No se pudo abrir la cámara. Escribe el código a mano.'; }
}
async function lookupBarcode(code, st) {
  const existing = S.foods().find(f => f.barcode === code);
  if (existing) return existing;
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_es,brands,nutriments,serving_quantity,allergens_tags`);
    const j = await r.json();
    const food = j.product ? offToFood({ ...j.product, code }) : null;
    if (!food) { st.textContent = 'Producto no encontrado o sin datos. Prueba la foto con IA o créalo.'; return null; }
    saveFood(food);
    return food;
  } catch (e) { st.textContent = 'Sin conexión o error al buscar. Inténtalo de nuevo.'; return null; }
}

// ---------- alimento propio ----------
export function foodForm(food = {}) {
  return `<label class="lbl">Nombre</label><input class="input" id="cf-name" value="${esc(food.name || '')}">
    <label class="lbl">Marca (opcional)</label><input class="input" id="cf-brand" value="${esc(food.brand || '')}">
    <p class="muted small">Valores por 100 g (o 100 ml), como en la etiqueta.</p>
    <div class="grid4">
      <div><label class="lbl">kcal</label><input class="input" id="cf-k" type="number" inputmode="decimal" value="${food.kcal ?? ''}"></div>
      <div><label class="lbl">Prot.</label><input class="input" id="cf-p" type="number" inputmode="decimal" value="${food.p ?? ''}"></div>
      <div><label class="lbl">Hidr.</label><input class="input" id="cf-c" type="number" inputmode="decimal" value="${food.c ?? ''}"></div>
      <div><label class="lbl">Grasa</label><input class="input" id="cf-f" type="number" inputmode="decimal" value="${food.f ?? ''}"></div>
    </div>
    <label class="lbl">Ración habitual en gramos (opcional)</label><input class="input" id="cf-s" type="number" inputmode="decimal" value="${food.serving ?? ''}">`;
}
export function readFoodForm(el, prev = {}) {
  const v = (id) => parseFloat(el.querySelector(id).value);
  const name = el.querySelector('#cf-name').value.trim();
  if (!name || isNaN(v('#cf-k'))) { toast('Faltan el nombre o las kcal'); return null; }
  if (v('#cf-k') > 950) { toast('Revisa las kcal: son por 100 g'); return null; }
  return { groups: [], units: [], tags: [], src: 'propio', ...prev, id: prev.id || 'c-' + uid(), name, brand: el.querySelector('#cf-brand').value.trim(),
    kcal: v('#cf-k'), p: v('#cf-p') || 0, c: v('#cf-c') || 0, f: v('#cf-f') || 0, serving: v('#cf-s') || null };
}

// ================= IA: foto y descripción =================
function aiNotReady() {
  sheet(`<div class="sheet-head"><h3>Falta conectar la IA</h3><button class="icon-btn" data-close>✕</button></div>
    <p>Para analizar fotos y descripciones, la app usa tu servidor gratuito de Cloudflare con Gemini.</p>
    <p class="muted small">Configúralo en Perfil → Inteligencia artificial (los pasos están en el README). Mientras tanto puedes buscar el alimento o usar el código de barras.</p>
    <button class="btn primary block" id="go-cfg">Ir a la configuración</button>`, {
    onMount: (el, close) => el.querySelector('#go-cfg').addEventListener('click', () => { close(); go('#/perfil/ia'); }),
  });
}

export function openPhotoAI(date, slot) {
  if (!aiReady()) return aiNotReady();
  sheet(`<div class="sheet-head"><h3>Escanear comida</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="scan-box" id="ph-box"><div class="scan-frame"></div></div>
    <p class="muted small center">Encuadra todo el plato, con buena luz y desde arriba o en diagonal.</p>
    <div class="row gap"><label class="btn primary lg grow">📷 Hacer foto<input type="file" accept="image/*" capture="environment" id="ph-cam" hidden></label>
      <label class="btn soft lg">🖼️<input type="file" accept="image/*" id="ph-gal" hidden></label></div>
    <label class="lbl">Detalles opcionales (ayudan a la IA)</label><input class="input" id="ph-hint" placeholder="Ej.: 200 g de arroz, salsa aparte, media ración…">`, {
    full: true,
    onMount: (el) => {
      const handle = async (file) => {
        if (!file) return;
        const img = await compressImage(file, 1024, 0.82);
        const hint = el.querySelector('#ph-hint').value;
        runAI(el, { image: img, text: hint }, date, slot);
      };
      el.querySelector('#ph-cam').addEventListener('change', e => handle(e.target.files[0]));
      el.querySelector('#ph-gal').addEventListener('change', e => handle(e.target.files[0]));
    },
  });
}

export function openDescribe(date, slot) {
  if (!aiReady()) return aiNotReady();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  sheet(`<div class="sheet-head"><h3>Describe lo que has comido</h3><button class="icon-btn" data-close>✕</button></div>
    <textarea class="input" id="ds-t" rows="4" placeholder="Ej.: un plato de lentejas con chorizo, un trozo de pan y una manzana"></textarea>
    ${SR ? `<div class="center" style="margin:16px 0"><button class="mic" id="ds-mic" aria-label="Dictar">🎙️</button><p class="muted small" id="ds-st">Toca para dictar</p></div>` : ''}
    <button class="btn primary lg block" id="ds-ok">Calcular</button>`, {
    onMount: (el) => {
      const ta = el.querySelector('#ds-t');
      if (SR) {
        let rec = null;
        el.querySelector('#ds-mic').addEventListener('click', (e) => {
          const btn = e.currentTarget;
          if (rec) { rec.stop(); return; }
          rec = new SR(); rec.lang = 'es-ES'; rec.interimResults = true; rec.continuous = false;
          const base = ta.value ? ta.value + ' ' : '';
          rec.onresult = (ev) => { ta.value = base + [...ev.results].map(r => r[0].transcript).join(' '); };
          rec.onend = () => { rec = null; btn.classList.remove('rec'); el.querySelector('#ds-st').textContent = 'Toca para dictar'; };
          rec.onerror = () => { el.querySelector('#ds-st').textContent = 'No se pudo usar el micrófono'; };
          btn.classList.add('rec'); el.querySelector('#ds-st').textContent = 'Escuchando… toca para parar';
          rec.start();
        });
      }
      el.querySelector('#ds-ok').addEventListener('click', () => {
        if (ta.value.trim().length < 3) return toast('Describe la comida');
        runAI(el, { text: ta.value.trim() }, date, slot);
      });
    },
  });
}

async function runAI(el, input, date, slot) {
  el.innerHTML = `${input.image ? `<div class="ai-hero"><img src="${input.image}" alt=""></div>` : ''}<div class="ai-loading"><div class="spinner"></div><b>Analizando…</b><p class="muted small">Identificando alimentos y cantidades</p></div>`;
  try {
    const res = await analyzeMeal(input);
    if (!res.items.length) throw new Error('No he reconocido comida');
    aiResult(el, res, input, date, slot);
  } catch (e) {
    el.innerHTML = `<div class="sheet-head"><h3>No se pudo analizar</h3><button class="icon-btn" data-close3>✕</button></div><p>${esc(e.message)}</p>
      <p class="muted small">Revisa la conexión y la configuración de la IA, o registra la comida buscándola.</p>
      <button class="btn primary block" id="ai-retry">Reintentar</button><button class="btn ghost block" id="ai-search">Buscar alimento</button>`;
    on(el, '[data-close3]', 'click', () => closeSheet());
    on(el, '#ai-retry', 'click', () => runAI(el, input, date, slot));
    on(el, '#ai-search', 'click', () => { closeSheet(); setTimeout(() => openAddFood(date, slot), 260); });
  }
}

function aiResult(el, res, input, date, slot) {
  const st = { name: res.name, items: res.items.map(i => ({ ...i, base: i.grams })), mult: 1, slot };
  const scaled = (i) => { const f = i.grams && i.base ? i.grams / i.base : 1; return { kcal: i.kcal * f, p: i.p * f, c: i.c * f, f: i.f * f }; };
  const total = () => { const t = N.sumMacros(st.items.map(scaled)); return { kcal: t.kcal * st.mult, p: t.p * st.mult, c: t.c * st.mult, f: t.f * st.mult }; };
  const draw = () => {
    const t = total();
    el.innerHTML = `${input.image ? `<div class="ai-hero"><img src="${input.image}" alt=""></div>` : ''}
      <input class="input big" id="ai-name" value="${esc(st.name)}" style="font-size:1.3rem;margin-top:12px">
      <div class="macro4"><div><b>${r0(t.kcal)}</b><small>kcal</small></div><div><b style="color:var(--prot)">${r0(t.p)}</b><small>prot.</small></div><div><b style="color:var(--carb)">${r0(t.c)}</b><small>hidr.</small></div><div><b style="color:var(--fat)">${r0(t.f)}</b><small>grasa</small></div></div>
      <label class="lbl">Raciones</label><div class="hscroll">${[0.5, 1, 1.5, 2].map(k => `<button data-m="${k}" class="${st.mult === k ? 'on' : ''}">${String(k).replace('.', ',')}×</button>`).join('')}</div>
      <h4 class="sec">Ingredientes detectados</h4>
      ${st.items.map((i, x) => { const s = scaled(i); return `<div class="ing"><span>${esc(i.name)}<small>${r0(s.kcal)} kcal · P ${r0(s.p)} · H ${r0(s.c)} · G ${r0(s.f)}</small></span>
        <div class="inwrap"><input class="input" type="number" inputmode="decimal" data-g="${x}" value="${r0(i.grams)}" style="padding:8px 26px 8px 8px;text-align:right"><span>g</span></div>
        <button class="icon-btn" data-del="${x}" aria-label="Quitar">✕</button></div>`; }).join('')}
      ${res.notes ? `<p class="muted small">💡 ${esc(res.notes)}</p>` : ''}
      <div class="row gap" style="margin-top:10px"><input class="input" id="ai-fix" placeholder="¿Algo mal? Ej.: el arroz es integral y eran 150 g"><button class="btn soft" id="ai-fix-ok">Corregir</button></div>
      <label class="lbl">Añadir a</label>${slotTabs(st.slot)}
      <p class="muted xs">Estimación de IA: revisa las cantidades si quieres precisión.</p>
      <div class="sheet-foot"><button class="btn ghost" id="ai-cancel">Descartar</button><button class="btn primary lg grow" id="ai-save">Guardar</button></div>`;
    on(el, '[data-m]', 'click', b => { st.mult = +b.dataset.m; st.name = el.querySelector('#ai-name').value; draw(); });
    on(el, '[data-slot]', 'click', b => { st.slot = b.dataset.slot; st.name = el.querySelector('#ai-name').value; draw(); });
    on(el, '[data-g]', 'change', i => { st.items[+i.dataset.g].grams = Math.max(0, parseFloat(i.value) || 0); st.name = el.querySelector('#ai-name').value; draw(); });
    on(el, '[data-del]', 'click', b => { st.items.splice(+b.dataset.del, 1); st.name = el.querySelector('#ai-name').value; draw(); });
    on(el, '#ai-cancel', 'click', () => closeSheet());
    on(el, '#ai-fix-ok', 'click', () => {
      const fix = el.querySelector('#ai-fix').value.trim();
      if (!fix) return toast('Escribe qué hay que corregir');
      runAI(el, { ...input, text: [input.text, 'Corrección del usuario: ' + fix].filter(Boolean).join('. '), previous: { name: st.name, items: st.items.map(i => ({ name: i.name, grams: i.grams })) } }, date, st.slot);
    });
    on(el, '#ai-save', 'click', async () => {
      const t = total();
      const photo = input.image ? await thumbFrom(input.image, 160) : null;
      addEntry(date, { slot: st.slot, name: el.querySelector('#ai-name').value.trim() || 'Comida', g: r0(st.items.reduce((a, i) => a + (i.grams || 0), 0) * st.mult), ...t, ai: true, photo,
        items: st.items.map(i => ({ name: i.name, g: r0(i.grams * st.mult), ...Object.fromEntries(Object.entries(scaled(i)).map(([k, v]) => [k, v * st.mult])) })) });
      closeSheet(); toast(`Añadido a ${mealName(st.slot)}: ${r0(t.kcal)} kcal`);
    });
  };
  draw();
}

// ================= cardio y deportes =================
export function openCardio(date = today(), edit = null) {
  const st = edit ? { ...edit } : { type: 'futbol', min: 60, intensity: 'media' };
  let el;
  const draw = () => {
    const kcal = T.cardioKcal(st.type, st.min || 0, weightNow(), st.intensity);
    el.innerHTML = `<div class="sheet-head"><h3>${edit ? 'Editar actividad' : 'Cardio o deporte'}</h3><button class="icon-btn" data-c>✕</button></div>
      <div class="chips round">${T.CARDIO.map(a => `<button data-t="${a.id}" class="${st.type === a.id ? 'on' : ''}">${a.icon} ${esc(a.name)}</button>`).join('')}</div>
      <label class="lbl">Duración</label><div class="qty"><input class="input big grow" id="cd-min" type="number" inputmode="numeric" value="${st.min || ''}"><span class="muted">min</span></div>
      <label class="lbl">Intensidad</label><div class="chips">${[['suave', 'Suave'], ['media', 'Media'], ['intensa', 'Intensa']].map(([v, l]) => `<button data-i="${v}" class="${st.intensity === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <section class="card center" style="margin-top:14px"><small class="muted">Gasto estimado</small><div style="font-size:2rem;font-weight:800" id="cd-k">${n0(kcal)} kcal</div>
        <p class="muted xs">Estimación con tu peso y valores MET. No se suman a tu objetivo: el ajuste semanal ya cuenta tu gasto real.</p></section>
      <input class="input" id="cd-note" placeholder="Nota (opcional)" value="${esc(st.note || '')}">
      <div class="sheet-foot">${edit ? '<button class="btn danger" id="cd-del">Borrar</button>' : ''}<button class="btn primary lg grow" id="cd-ok">Guardar</button></div>`;
    on(el, '[data-c]', 'click', () => closeSheet());
    on(el, '[data-t]', 'click', b => { st.type = b.dataset.t; st.min = +el.querySelector('#cd-min').value || st.min; draw(); });
    on(el, '[data-i]', 'click', b => { st.intensity = b.dataset.i; st.min = +el.querySelector('#cd-min').value || st.min; draw(); });
    el.querySelector('#cd-min').addEventListener('input', e => { st.min = +e.target.value; el.querySelector('#cd-k').textContent = n0(T.cardioKcal(st.type, st.min || 0, weightNow(), st.intensity)) + ' kcal'; });
    on(el, '#cd-ok', 'click', () => {
      st.min = +el.querySelector('#cd-min').value;
      if (!(st.min > 0)) return toast('Pon los minutos');
      const a = T.CARDIO.find(x => x.id === st.type);
      const rec = { id: edit?.id || uid(), type: st.type, name: a.name, icon: a.icon, min: st.min, intensity: st.intensity, kcal: T.cardioKcal(st.type, st.min, weightNow(), st.intensity), note: el.querySelector('#cd-note').value.trim() };
      saveDay(date, d => { d.acts = d.acts.filter(x => x.id !== rec.id); d.acts.push(rec); });
      closeSheet(); toast(`${a.icon} ${a.name} · ${rec.min} min · ${rec.kcal} kcal`); rerender();
    });
    on(el, '#cd-del', 'click', () => { saveDay(date, d => { d.acts = d.acts.filter(x => x.id !== edit.id); }); closeSheet(); rerender(); });
  };
  sheet('<div id="cd"></div>', { onMount: (s) => { el = s.querySelector('#cd'); draw(); } });
}

// ================= peso =================
export function openWeight() {
  const last = S.weights().slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  sheet(`<div class="sheet-head"><h3>Registrar peso</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="qty"><input class="input big grow" id="w-kg" type="number" inputmode="decimal" step="0.1" value="${last ? last.kg : ''}"><span class="muted">kg</span></div>
    <label class="lbl">Fecha</label><input class="input" id="w-d" type="date" value="${today()}" max="${today()}">
    <p class="muted small">En ayunas y después de ir al baño. Lo que cuenta es la tendencia, no el dato de un día.</p>
    <button class="btn primary lg block" id="w-ok">Guardar</button>`, {
    onMount: (el, close) => {
      setTimeout(() => el.querySelector('#w-kg').select(), 250);
      el.querySelector('#w-ok').addEventListener('click', () => {
        const kg = parseFloat(el.querySelector('#w-kg').value), d = el.querySelector('#w-d').value;
        if (!(kg >= 30 && kg <= 300) || !d) return toast('Pon un peso válido');
        store.set('weights', [...S.weights().filter(w => w.date !== d), { date: d, kg }]);
        close(); toast(`⚖️ ${r1(kg)} kg guardado`); rerender();
      });
    },
  });
}

// ================= recetas =================
export function openRecipeEditor(recipe = null, prefillItems = null) {
  const r = recipe ? structuredClone(recipe) : { id: 'rec-' + uid(), name: '', servings: 1, items: prefillItems || [] };
  const exists = S.recipes().some(x => x.id === r.id);
  let el;
  const draw = () => {
    const custom = S.foods(); const m = N.recipeMacros(r, custom);
    el.innerHTML = `<div class="sheet-head"><h3>${exists ? 'Editar' : 'Nueva'} receta</h3><button class="icon-btn" data-c>✕</button></div>
      <label class="lbl">Nombre</label><input class="input" id="re-name" value="${esc(r.name)}" placeholder="Ej.: Lentejas de casa">
      <label class="lbl">Raciones que salen</label><input class="input" id="re-serv" type="number" inputmode="decimal" value="${r.servings}">
      <h4 class="sec">Ingredientes (en crudo)</h4>
      <div class="list">${r.items.map((it, i) => { const f = N.findFood(it.foodId, custom); return `<div class="li"><span class="grow"><b>${esc(f?.name || '¿?')}</b></span>
        <span class="row gap"><input class="input xs" type="number" inputmode="decimal" data-i="${i}" value="${r0(it.g)}"><span class="muted small">g</span><button class="icon-btn" data-del="${i}">✕</button></span></div>`; }).join('') || '<p class="muted small">Sin ingredientes todavía.</p>'}</div>
      <button class="btn soft block" id="re-add">+ Ingrediente</button>
      <div class="macro4"><div><b>${r0(m.kcal)}</b><small>kcal/ración</small></div><div><b>${r1(m.p)}</b><small>prot.</small></div><div><b>${r1(m.c)}</b><small>hidr.</small></div><div><b>${r1(m.f)}</b><small>grasa</small></div></div>
      <div class="sheet-foot">${exists ? '<button class="btn danger" id="re-del">Borrar</button>' : ''}<button class="btn primary lg grow" id="re-save">Guardar receta</button></div>`;
    const keep = () => { r.name = el.querySelector('#re-name').value; r.servings = parseFloat(el.querySelector('#re-serv').value) || 1; };
    on(el, '[data-c]', 'click', () => closeSheet());
    on(el, '[data-i]', 'change', i => { keep(); r.items[+i.dataset.i].g = parseFloat(i.value) || 0; draw(); });
    on(el, '[data-del]', 'click', b => { keep(); r.items.splice(+b.dataset.del, 1); draw(); });
    on(el, '#re-add', 'click', () => { keep(); pickIngredient(el, (food, g) => { r.items.push({ foodId: food.id, g }); draw(); }, draw); });
    on(el, '#re-save', 'click', () => {
      keep();
      if (!r.name.trim() || !r.items.length) return toast('Pon un nombre y al menos un ingrediente');
      store.set('recipes', [r, ...S.recipes().filter(x => x.id !== r.id)]);
      closeSheet(); toast('Receta guardada'); rerender();
    });
    on(el, '#re-del', 'click', async () => { if (await confirmSheet('¿Borrar esta receta?', 'Borrar')) { store.set('recipes', S.recipes().filter(x => x.id !== r.id)); rerender(); } });
  };
  sheet('<div id="re"></div>', { full: true, onMount: (s) => { el = s.querySelector('#re'); draw(); } });
}
// buscador de ingredientes dentro de la misma hoja
function pickIngredient(el, onPick, back) {
  let q = '', food = null;
  const draw = () => {
    if (food) {
      el.innerHTML = `<button class="linkbtn" id="pi-back">‹ Volver</button><h3>${esc(food.name)}</h3>
        <div class="qty"><input class="input big grow" id="pi-g" type="number" inputmode="decimal" value="${r0(defaultQty(food))}"><span class="muted">g</span></div>
        <button class="btn primary lg block" id="pi-ok">Añadir ingrediente</button>`;
      on(el, '#pi-back', 'click', () => { food = null; draw(); });
      on(el, '#pi-ok', 'click', () => { const g = parseFloat(el.querySelector('#pi-g').value) || 0; if (g <= 0) return toast('Pon los gramos'); onPick(food, g); });
      return;
    }
    el.innerHTML = `<button class="linkbtn" id="pi-back">‹ Volver a la receta</button><input class="input" id="pi-q" type="search" placeholder="Buscar ingrediente" value="${esc(q)}"><div class="list" id="pi-res"></div>`;
    const res = el.querySelector('#pi-res');
    const list = () => { res.innerHTML = N.searchFoods(q, S.foods()).map(f => `<button class="li" data-f="${esc(f.id)}"><span class="grow"><b>${esc(f.name)}</b><small>${r0(f.kcal)} kcal/100 g</small></span><span class="chev">›</span></button>`).join(''); on(res, '[data-f]', 'click', b => { food = N.findFood(b.dataset.f, S.foods()); draw(); }); };
    el.querySelector('#pi-q').addEventListener('input', e => { q = e.target.value; list(); });
    on(el, '#pi-back', 'click', back);
    list(); setTimeout(() => el.querySelector('#pi-q')?.focus(), 100);
  };
  draw();
}
export function saveMealAsRecipe(date, slotId) {
  const items = getDay(date).entries.filter(e => e.slot === slotId && e.foodId).map(e => ({ foodId: e.foodId, g: e.g }));
  if (!items.length) return toast('No hay alimentos de la base en esa comida');
  openRecipeEditor(null, items);
}

// ================= editar una entrada =================
export function editEntry(date, id) {
  const e = getDay(date).entries.find(x => x.id === id);
  if (!e) return;
  const food = e.foodId ? N.findFood(e.foodId, S.foods()) : null;
  sheet(`<div class="sheet-head"><h3>${esc(e.name)}</h3><button class="icon-btn" data-close>✕</button></div>
    ${e.photo ? `<img src="${e.photo}" alt="" style="width:100%;max-height:200px;object-fit:cover;border-radius:16px">` : ''}
    <div class="macro4"><div><b>${r0(e.kcal)}</b><small>kcal</small></div><div><b>${r1(e.p)}</b><small>prot.</small></div><div><b>${r1(e.c)}</b><small>hidr.</small></div><div><b>${r1(e.f)}</b><small>grasa</small></div></div>
    ${e.items ? `<p class="muted small">${e.items.map(i => `${esc(i.name)} (${r0(i.g)} g)`).join(' · ')}</p>` : ''}
    ${food ? `<label class="lbl">Gramos</label><input class="input" id="ee-g" type="number" inputmode="decimal" value="${r0(e.g)}">`
      : `<label class="lbl">Cantidad (multiplicador)</label><input class="input" id="ee-k" type="number" inputmode="decimal" step="0.25" value="1">`}
    <label class="lbl">Mover a</label><select class="input" id="ee-slot">${[...meals(), { id: 'extra', name: 'Picoteo' }].map(m => `<option value="${m.id}" ${m.id === e.slot ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
    <div class="sheet-foot"><button class="btn danger" id="ee-del">Borrar</button><button class="btn soft" id="ee-dup">Duplicar</button><button class="btn primary grow" id="ee-ok">Guardar</button></div>`, {
    onMount: (el, close) => {
      el.querySelector('#ee-del').addEventListener('click', () => { saveDay(date, d => { d.entries = d.entries.filter(x => x.id !== id); }); close(); toast('Borrado'); rerender(); });
      el.querySelector('#ee-dup').addEventListener('click', () => { saveDay(date, d => { d.entries.push({ ...e, id: uid(), t: Date.now() }); }); close(); toast('Duplicado'); rerender(); });
      el.querySelector('#ee-ok').addEventListener('click', () => {
        saveDay(date, d => {
          const x = d.entries.find(y => y.id === id);
          x.slot = el.querySelector('#ee-slot').value;
          if (food) { const g = parseFloat(el.querySelector('#ee-g').value) || 0; Object.assign(x, { g }, N.macros(food, g)); }
          else { const k = parseFloat(el.querySelector('#ee-k').value) || 1; if (k !== 1) { Object.assign(x, { g: (x.g || 0) * k, kcal: x.kcal * k, p: x.p * k, c: x.c * k, f: x.f * k }); if (x.servings) x.servings *= k; } }
        });
        close(); rerender();
      });
    },
  });
}
