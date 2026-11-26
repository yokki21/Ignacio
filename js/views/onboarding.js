// Onboarding paso a paso (estilo Cal AI) y edición posterior de cada bloque desde el perfil.
import { S, N, store, defaultProfile, weightNow } from '../core/state.js';
import { DEFAULT_SETTINGS, DEFAULT_GYM, mealLayout, defaultShake } from '../data/presets.js';
import { ALLERGENS, DIETS } from '../data/foods.js';
import { INJURIES, splitsFor, recommendedSplit, SPLITS } from '../data/exercises.js';
import { generateRoutines } from '../logic/routines.js';
import { esc, sheet, toast, n0, r0, r1, ring, fdate, confirmSheet } from '../core/ui.js';
import { rerender, on } from '../core/nav.js';
import * as sync from '../core/sync.js';

const COMMON_DISLIKES = ['Brócoli', 'Coliflor', 'Pescado', 'Champiñones', 'Cebolla', 'Pimiento', 'Espinacas', 'Aguacate', 'Lentejas', 'Garbanzos', 'Atún', 'Queso', 'Tofu', 'Plátano'];
const SUPPS = ['Creatina', 'Proteína en polvo', 'Multivitamínico', 'Omega 3', 'Cafeína', 'Vitamina D'];

const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
function set(o, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; }

// configuración del batido válida para las comidas actuales
function fixShake(cfg, meals, settings) {
  const c = { ...defaultShake(meals, settings.diet, settings.allergens || []), ...(cfg || {}) };
  if (!meals.some(m => m.id === c.slot)) c.slot = defaultShake(meals).slot;
  return c;
}

// ---------- piezas de formulario ----------
function pick(q, path, options, { multi = false, num = false, big = false, col = false } = {}) {
  const cur = get(q, path);
  const isOn = (v) => (multi ? (cur || []).includes(v) : cur === v);
  if (big) {
    return `<div class="bigpick" data-k="${path}" data-multi="${multi ? 1 : 0}" data-num="${num ? 1 : 0}">${options.map(([v, l, sub, e]) =>
      `<button type="button" data-v="${esc(String(v))}" class="${isOn(v) ? 'on' : ''}">${e ? `<span class="e">${e}</span>` : ''}<span><b>${esc(l)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`).join('')}</div>`;
  }
  return `<div class="chips ${col ? 'col' : ''}" data-k="${path}" data-multi="${multi ? 1 : 0}" data-num="${num ? 1 : 0}">${options.map(([v, l, sub]) =>
    `<button type="button" data-v="${esc(String(v))}" class="${isOn(v) ? 'on' : ''}">${esc(l)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('')}</div>`;
}
function num(q, path, label, { step = 1, ph = '', suffix = '', big = false } = {}) {
  const v = get(q, path);
  return `<div><label class="lbl">${esc(label)}</label><div class="inwrap"><input class="input ${big ? 'big' : ''}" type="number" inputmode="decimal" step="${step}" data-k="${path}" value="${v ?? ''}" placeholder="${esc(ph)}">${suffix ? `<span>${esc(suffix)}</span>` : ''}</div></div>`;
}
function tags(q, path, inputId, ph, exclude = []) {
  const arr = (get(q, path) || []).filter(x => !exclude.includes(x));
  return `<div class="row gap wrap" style="margin:8px 0">${arr.map(t => `<span class="tagx">${esc(t)}<button type="button" data-deltag="${path}" data-val="${esc(t)}">✕</button></span>`).join('')}</div>
    <div class="row gap"><input class="input" id="${inputId}" placeholder="${esc(ph)}"><button type="button" class="btn sm soft" data-addtag="${inputId}" data-path="${path}">Añadir</button></div>`;
}
function bindForm(el, q, redraw) {
  on(el, '[data-k] > button[data-v]', 'click', b => {
    const box = b.parentElement;
    const path = box.dataset.k, multi = box.dataset.multi === '1';
    const raw = b.dataset.v;
    const v = box.dataset.num === '1' ? +raw : raw === 'true' ? true : raw === 'false' ? false : raw;
    if (multi) { const arr = new Set(get(q, path) || []); arr.has(v) ? arr.delete(v) : arr.add(v); set(q, path, [...arr]); }
    else set(q, path, v);
    syncInputs(el, q); redraw();
  });
  on(el, '[data-addtag]', 'click', b => {
    const inp = el.querySelector('#' + b.dataset.addtag);
    const vals = inp.value.split(',').map(x => x.trim()).filter(Boolean);
    if (!vals.length) return;
    set(q, b.dataset.path, [...new Set([...(get(q, b.dataset.path) || []), ...vals])]);
    syncInputs(el, q); redraw();
  });
  on(el, '[data-all]', 'click', b => { const cur = get(q, b.dataset.all) || []; set(q, b.dataset.all, cur.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6]); syncInputs(el, q); redraw(); });
  on(el, '[data-deltag]', 'click', b => { set(q, b.dataset.deltag, (get(q, b.dataset.deltag) || []).filter(x => x !== b.dataset.val)); syncInputs(el, q); redraw(); });
}
function syncInputs(el, q) {
  el.querySelectorAll('input[data-k]').forEach(i => set(q, i.dataset.k, i.type === 'number' ? (i.value === '' ? null : parseFloat(i.value)) : i.value));
}

// ---------- pasos ----------
// g = bloque al que pertenece (para editar después); show = si se muestra; html; validate
const STEPS = [
  { id: 'nombre', g: 'persona', t: '¿Cómo te llamas?', html: q => `<input class="input big" data-k="profile.name" value="${esc(q.profile.name || '')}" placeholder="Tu nombre" autocomplete="given-name">` },
  { id: 'sexo', g: 'persona', t: 'Sexo', sub: 'Se usa para calcular tu gasto de energía.', html: q => pick(q, 'profile.sex', [['h', 'Hombre', '', '👨'], ['m', 'Mujer', '', '👩']], { big: true }) },
  { id: 'cuerpo', g: 'persona', t: 'Tu cuerpo', sub: 'Edad, altura y peso de hoy.', html: (q, ctx) => `<div class="grid3">${num(q, 'profile.age', 'Edad', { suffix: 'años' })}${num(q, 'profile.height', 'Altura', { suffix: 'cm' })}${ctx.onboarding ? num(q, 'weight', 'Peso', { step: 0.1, suffix: 'kg' }) : ''}</div>`,
    validate: (q, ctx) => {
      if (!(q.profile.age >= 14 && q.profile.age <= 100)) return 'Pon una edad entre 14 y 100';
      if (!(q.profile.height >= 120 && q.profile.height <= 230)) return 'Pon tu altura en cm';
      if (ctx.onboarding && !(q.weight >= 30 && q.weight <= 300)) return 'Pon tu peso en kg';
      return null;
    } },
  { id: 'grasa', g: 'persona', t: '¿Sabes tu % de grasa?', sub: 'Opcional. Con él, la proteína y el gasto se calculan con más precisión (báscula de bioimpedancia o medición).', html: q => num(q, 'profile.bodyFat', '% de grasa corporal', { step: 0.1, suffix: '%', ph: 'Déjalo vacío si no lo sabes' }),
    validate: q => (q.profile.bodyFat != null && (q.profile.bodyFat < 3 || q.profile.bodyFat > 60) ? 'El % de grasa no parece correcto' : null) },
  { id: 'objetivo', g: 'objetivo', t: '¿Cuál es tu objetivo?', html: q => pick(q, 'profile.goal', [['perder', 'Perder grasa', 'Déficit calórico manteniendo músculo', '🔥'], ['mantener', 'Mantenerme', 'Recomposición: mismo peso, mejor cuerpo', '⚖️'], ['ganar', 'Ganar músculo', 'Superávit controlado', '💪']], { big: true }) },
  { id: 'pesoobj', g: 'objetivo', show: q => q.profile.goal !== 'mantener', t: '¿A qué peso quieres llegar?', sub: 'Opcional. Sirve para estimar la fecha.', html: q => num(q, 'profile.goalWeight', 'Peso objetivo', { step: 0.5, suffix: 'kg', big: true }),
    validate: (q, ctx) => {
      const w = ctx.onboarding ? q.weight : weightNow(), g = q.profile.goalWeight;
      if (g == null) return null;
      if (q.profile.goal === 'perder' && g >= w) return 'Para perder grasa, el objetivo debe ser menor que tu peso actual';
      if (q.profile.goal === 'ganar' && g <= w) return 'Para ganar músculo, el objetivo debe ser mayor que tu peso actual';
      return null;
    } },
  { id: 'ritmo', g: 'objetivo', show: q => q.profile.goal !== 'mantener', t: '¿A qué ritmo?', html: (q, ctx) => {
      const g = q.profile.goal;
      const rates = g === 'ganar' ? [[0.25, 'Tranquilo', '0,25 % del peso por semana · menos grasa'], [0.5, 'Rápido', '0,5 % por semana']] : [[0.25, 'Suave', '0,25 % del peso por semana'], [0.5, 'Recomendado', '0,5 % por semana'], [0.75, 'Exigente', '0,75 % por semana'], [1, 'Agresivo', '1 % por semana · más hambre']];
      const w = ctx.onboarding ? q.weight : weightNow();
      const eta = q.profile.goalWeight && q.profile.rate ? Math.ceil(Math.abs(q.profile.goalWeight - w) / (w * q.profile.rate / 100)) : null;
      return pick(q, 'profile.rate', rates, { num: true, big: true }) + (eta ? `<p class="banner" style="margin-top:14px">🎯 Llegarías a ${r1(q.profile.goalWeight)} kg hacia el ${fdate(N.addDays(N.iso(), eta * 7))}</p>` : '');
    }, validate: q => (!q.profile.rate ? 'Elige un ritmo' : null) },
  { id: 'finde', g: 'objetivo', t: '¿Quieres más margen el fin de semana?', sub: 'El total semanal es el mismo: un poco menos entre semana y más sábado y domingo.', html: q => pick(q, 'profile.weekendBoost', [[0, 'No, igual todos los días'], [10, 'Algo', '+10 % sábado y domingo'], [15, 'Bastante', '+15 % sábado y domingo']], { num: true, big: true }) },
  { id: 'trabajo', g: 'actividad', t: 'En tu día a día pasas más tiempo…', html: q => pick(q, 'profile.job', [['sentado', 'Sentado', 'Oficina, estudio, conducir', '🪑'], ['depie', 'De pie o moviéndome', 'Tienda, docencia, sanidad', '🚶'], ['fisico', 'Haciendo esfuerzo físico', 'Obra, almacén, campo', '🏗️']], { big: true }) },
  { id: 'pasos', g: 'actividad', t: '¿Cuántos pasos das al día?', html: q => pick(q, 'profile.steps', [[4000, 'Menos de 5.000'], [6500, '5.000 – 8.000'], [9500, '8.000 – 11.000'], [12500, 'Más de 11.000']], { num: true, big: true }) },
  { id: 'deporte', g: 'actividad', t: '¿Haces otros deportes?', sub: 'Fútbol, pádel, correr… días por semana, sin contar el gimnasio.', html: q => pick(q, 'profile.sportDays', [0, 1, 2, 3, 4, 5].map(n => [n, String(n)]), { num: true }) },
  { id: 'comidas', g: 'comida', t: '¿Cuántas comidas haces al día?', html: q => pick(q, 'settings.mealsN', [2, 3, 4, 5, 6].map(n => [n, String(n)]), { num: true }) },
  { id: 'dieta', g: 'comida', t: 'Tipo de alimentación', html: q => pick(q, 'settings.diet', DIETS.map(([v, l]) => [v, l, '', { omnivora: '🍗', pescetariana: '🐟', vegetariana: '🥚', vegana: '🌱' }[v]]), { big: true }) },
  { id: 'alergias', g: 'comida', t: '¿Alergias o intolerancias?', sub: 'Nunca aparecerán en tu menú y te avisaré si las registras.', html: q => pick(q, 'settings.allergens', ALLERGENS, { multi: true }) },
  { id: 'nogusta', g: 'comida', t: '¿Algo que no te guste?', sub: 'Puedes añadir lo que quieras.', html: q => pick(q, 'settings.dislikes', COMMON_DISLIKES.map(d => [d, d]), { multi: true }) + tags(q, 'settings.dislikes', 'dl-in', 'Otros, separados por comas', COMMON_DISLIKES) },
  { id: 'batidos', g: 'comida', t: '¿Tomas batidos de proteína?', sub: 'Si lo tomas, entra fijo en tu menú y el resto de comidas se ajusta para que te cuadren las calorías.', html: q => {
      let h = pick(q, 'settings.shake', [[true, 'Sí', '', '🥤'], [false, 'No', '', '🚫']], { big: true });
      if (!q.settings.shake) return h;
      const ms = mealLayout(q.settings.mealsN || 4, true);
      const c = q.settings.shakeCfg = fixShake(q.settings.shakeCfg, ms, q.settings);
      const t = N.sumMacros(N.shakeItems(c));
      return h + `<label class="lbl">¿Qué días lo tomas?</label>${pick(q, 'settings.shakeCfg.days', [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']], { multi: true, num: true })}
        <button type="button" class="linkbtn small" data-all="settings.shakeCfg.days">${c.days.length === 7 ? 'Quitar todos' : 'Todos los días'}</button>
        <label class="lbl">¿En qué comida?</label>${pick(q, 'settings.shakeCfg.slot', ms.map(m => [m.id, m.name]))}
        <label class="lbl">Proteína</label>${pick(q, 'settings.shakeCfg.protein', [['whey', 'Whey (suero de leche)'], ['protveg', 'Vegetal']])}
        <label class="lbl">Cacitos</label>${pick(q, 'settings.shakeCfg.scoops', [[1, '1'], [1.5, '1,5'], [2, '2']], { num: true })}
        ${num(q, 'settings.shakeCfg.scoopG', 'Gramos por cacito (mira el bote)', { suffix: 'g' })}
        <label class="lbl">¿Con qué lo mezclas?</label>${pick(q, 'settings.shakeCfg.liquid', [['agua', 'Agua'], ['lechesemi', 'Leche semidesnatada'], ['lechedes', 'Leche desnatada'], ['lechesl', 'Leche sin lactosa'], ['bebsoja', 'Bebida de soja'], ['bebavena', 'Bebida de avena']])}
        ${c.liquid !== 'agua' ? `<label class="lbl">Cantidad</label>${pick(q, 'settings.shakeCfg.ml', [[200, '200 ml'], [250, '250 ml'], [300, '300 ml'], [400, '400 ml']], { num: true })}` : ''}
        <label class="lbl">¿Le añades algo?</label>${pick(q, 'settings.shakeCfg.extras', [['platano', 'Plátano'], ['avena', 'Copos de avena (30 g)'], ['crcacahuete', 'Crema de cacahuete (15 g)']], { multi: true })}
        <p class="banner" style="margin-top:14px">🥤 Tu batido: ${r0(t.kcal)} kcal · ${r0(t.p)} g de proteína</p>`;
    }, validate: q => (q.settings.shake && !q.settings.shakeCfg?.days?.length ? 'Elige al menos un día para el batido' : null) },
  { id: 'entrenas', g: 'gym', t: '¿Entrenas fuerza?', sub: 'Gimnasio o en casa.', html: q => pick(q, 'gym.trains', [[true, 'Sí', '', '🏋️'], [false, 'No, de momento no', '', '🙅']], { big: true }) },
  { id: 'dias', g: 'gym', show: q => q.gym.trains, t: '¿Cuántos días a la semana?', html: q => pick(q, 'gym.days', [1, 2, 3, 4, 5, 6].map(n => [n, String(n)]), { num: true }) + `<label class="lbl">Duración de cada sesión</label>` + pick(q, 'gym.sessionMin', [[30, '30 min'], [45, '45 min'], [60, '1 h'], [75, '1 h 15'], [90, '1 h 30']], { num: true }) },
  { id: 'donde', g: 'gym', show: q => q.gym.trains, t: '¿Dónde entrenas?', html: q => pick(q, 'gym.equipment', [['gym', 'Gimnasio', 'Máquinas, barras y mancuernas', '🏢'], ['casa_manc', 'En casa con mancuernas', '', '🏠'], ['corporal', 'Solo con mi peso', '', '🤸']], { big: true }) + (q.gym.equipment !== 'gym' ? `<label class="lbl">¿Tienes barra de dominadas?</label>${pick(q, 'gym.pullupBar', [[true, 'Sí'], [false, 'No']])}` : '') },
  { id: 'nivel', g: 'gym', show: q => q.gym.trains, t: 'Tu experiencia', html: q => pick(q, 'gym.experience', [['principiante', 'Principiante', 'Menos de 1 año', '🌱'], ['intermedio', 'Intermedio', '1 a 3 años', '💪'], ['avanzado', 'Avanzado', 'Más de 3 años', '🏆']], { big: true }) + `<label class="lbl">Objetivo del entreno</label>` + pick(q, 'gym.goal', [['hipertrofia', 'Ganar músculo'], ['fuerza', 'Ganar fuerza'], ['salud', 'Salud y forma']]) },
  { id: 'split', g: 'gym', show: q => q.gym.trains, t: 'Tipo de rutina', html: q => { const rec = recommendedSplit(q.gym.days); return pick(q, 'gym.split', [['', `Recomendada · ${SPLITS[rec].name}`], ...splitsFor(q.gym.days).filter(([k]) => k !== rec)], { col: true }); } },
  { id: 'lesiones', g: 'gym', show: q => q.gym.trains, t: '¿Lesiones o ejercicios a evitar?', html: q => pick(q, 'gym.injuries', INJURIES, { multi: true }) + `<label class="lbl">Ejercicios que no quieres hacer</label>` + tags(q, 'gym.avoid', 'av-in', 'Ej.: sentadilla, dominadas') },
  { id: 'habitos', g: 'habitos', t: 'Hábitos diarios', html: q => `<div class="grid2">${num(q, 'settings.waterGoal', 'Agua al día', { step: 250, suffix: 'ml' })}${num(q, 'settings.stepGoal', 'Objetivo de pasos', { step: 500 })}</div>
      <label class="lbl">Suplementos que tomas</label>${pick(q, 'suppNames', SUPPS.map(s => [s, s]), { multi: true })}${tags(q, 'suppNames', 'sp-in', 'Otros, separados por comas', SUPPS)}` },
];
export const SECTIONS = [['persona', 'Sobre ti'], ['objetivo', 'Objetivo'], ['actividad', 'Actividad'], ['comida', 'Alimentación'], ['gym', 'Entrenamiento'], ['habitos', 'Hábitos']];

function loadQ() {
  const profile = { ...defaultProfile(), ...(S.profile() || {}) };
  const settings = { ...DEFAULT_SETTINGS, ...store.get('settings', {}) };
  settings.mealsN = settings.meals?.length || 4;
  const gym = { ...DEFAULT_GYM, ...store.get('gym', {}) };
  gym.split = gym.split || '';
  return { profile, settings, gym, suppNames: (settings.supplements || []).map(s => s.name), weight: null };
}

// Guarda y recalcula todo lo que depende de las respuestas
export async function applyQ(q, { onboarding = false, changed = [] } = {}) {
  const prevGym = store.get('gym');
  const s = q.settings;
  const layout = mealLayout(s.mealsN || 4, s.shake !== false);
  const prevMeals = store.get('settings')?.meals;
  let meals = layout;
  if (!onboarding && prevMeals?.length) {
    if (!changed.includes('comida')) meals = prevMeals;
    else if (prevMeals.length === layout.length) meals = prevMeals.map((m, i) => ({ ...m, style: layout[i].style }));
  }
  const prevSettings = store.get('settings', {});
  if (s.shake) s.shakeCfg = fixShake(s.shakeCfg, meals, s);
  const settings = { ...prevSettings, ...s, meals, supplements: (q.suppNames || []).map(name => ({ id: N.norm(name).replace(/[^a-z0-9]+/g, '-'), name })) };
  delete settings.mealsN;
  store.set('settings', settings);
  const gym = { ...q.gym, split: q.gym.split || null };
  store.set('gym', gym);
  const profile = { ...q.profile, activity: N.activityFactor(q.profile, gym) };
  if (profile.goal === 'mantener') profile.rate = 0;
  else if (!profile.rate) profile.rate = 0.5;
  if (onboarding) { profile.startWeight = q.weight; profile.bfWeight = q.weight; profile.startDate = N.iso(); }
  else if (profile.bodyFat !== S.profile()?.bodyFat) profile.bfWeight = weightNow();
  store.set('profile', profile);
  const w = onboarding ? q.weight : weightNow();
  if (onboarding) {
    store.set('weights', [...S.weights().filter(x => x.date !== N.iso()), { date: N.iso(), kg: q.weight }]);
    store.set('plan', { tdee: N.initialTdee(profile, w), created: N.iso(), lastCheck: null, history: [] });
  } else {
    const plan = S.plan();
    if (!plan.history.length) store.set('plan', { ...plan, tdee: N.initialTdee(profile, w) });
  }
  const gymChanged = JSON.stringify(prevGym || {}) !== JSON.stringify(gym);
  if (gym.trains && (onboarding || (gymChanged && changed.includes('gym')))) {
    const has = S.routines().some(r => r.generated);
    if (onboarding || !has || await confirmSheet('Has cambiado tu entrenamiento. ¿Rehago tus rutinas automáticas con estas respuestas? Tus rutinas propias y el historial se mantienen.', 'Rehacer rutinas')) {
      const { routines, exSettings } = generateRoutines(gym);
      store.set('routines', [...S.routines().filter(r => !r.generated), ...routines]);
      store.update('exsettings', {}, o => Object.assign(o, exSettings));
    }
  }
  store.set('onboarded', 1);
}

// ---------- asistente ----------
export function openOnboarding() {
  const q = loadQ();
  if (!q.profile.name) q.profile.name = '';
  if (q.settings.waterGoal === DEFAULT_SETTINGS.waterGoal) q.settings.waterGoal = null;
  const ctx = { onboarding: true };
  let i = -1; // -1 = bienvenida
  const visible = () => STEPS.filter(s => !s.show || s.show(q));
  let el;
  const draw = () => {
    if (i === -1) {
      el.innerHTML = `<div class="ob center" style="padding-top:8vh">
        <img src="icons/icon.svg" alt="" width="88" height="88" style="border-radius:22px;box-shadow:0 8px 24px rgba(5,150,105,.25)"><h2 style="font-size:1.9rem;margin-top:12px">Comida y entreno,<br>en un solo sitio</h2>
        <p class="lead">Unas preguntas rápidas y te preparo tus calorías, macros, menú semanal y rutinas. Lo que no sepas, sáltalo: lo puedes completar después.</p>
        <div class="ob-nav" style="flex-direction:column;gap:10px"><button class="btn primary lg grow" id="ob-go" style="width:100%">Soy nuevo, empezar</button>
        ${sync.configured() ? '<button class="btn ghost lg" id="ob-login" style="width:100%">Ya tengo cuenta · Entrar con Google</button>' : ''}</div></div>`;
      on(el, '#ob-go', 'click', () => { i = 0; draw(); });
      on(el, '#ob-login', 'click', () => restore());
      return;
    }
    const steps = visible();
    const st = steps[i];
    el.innerHTML = `<div class="ob">
      <div class="ob-top"><button class="icon-btn" id="ob-back" aria-label="Atrás">‹</button><div class="ob-bar"><div style="width:${((i + 1) / (steps.length + 1)) * 100}%"></div></div></div>
      <h2>${st.t}</h2>${st.sub ? `<p class="lead">${st.sub}</p>` : '<div style="height:14px"></div>'}
      <div class="ob-body">${st.html(q, ctx)}</div>
      <div class="ob-nav"><button class="btn primary lg grow" id="ob-next">Continuar</button></div></div>`;
    if (st.id === 'habitos' && !q.settings.waterGoal) { q.settings.waterGoal = Math.round(((q.weight || 70) * 35) / 250) * 250; el.querySelector('[data-k="settings.waterGoal"]').value = q.settings.waterGoal; }
    bindForm(el, q, draw);
    on(el, '#ob-back', 'click', () => { syncInputs(el, q); i--; draw(); });
    on(el, '#ob-next', 'click', () => {
      syncInputs(el, q);
      const err = st.validate?.(q, ctx);
      if (err) return toast(err);
      if (i < steps.length - 1) { i++; draw(); el.parentElement.scrollTop = 0; } else planScreen(el, q, () => { i = steps.length - 1; draw(); });
    });
    el.querySelectorAll('input.input').forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') el.querySelector('#ob-next').click(); }));
  };
  const restore = async () => {
    el.innerHTML = `<div class="ai-loading" style="padding-top:25vh"><div class="spinner"></div><h3>Recuperando tus datos…</h3><p class="muted small">Inicia sesión en la ventana de Google</p></div>`;
    try {
      const wait = sync.whenSynced();
      await sync.login();
      await wait;
    } catch (e) {
      if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') toast('No se pudo iniciar sesión. Revisa tu conexión.');
      return draw();
    }
    if (S.profile() && store.get('onboarded') === 1) {
      document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
      location.hash = '#/hoy'; rerender();
      toast(`¡Hola de nuevo${S.profile().name ? ', ' + S.profile().name : ''}! Datos recuperados`);
    } else if (sync.currentUser()) {
      toast('Esta cuenta aún no tiene datos. Rellena el cuestionario y se guardará en ella.');
      i = 0; draw();
    } else draw();
  };
  sheet('<div id="ob"></div>', {
    full: true,
    onMount: (s) => {
      s.parentElement.querySelector('.sheet-bg').replaceWith(Object.assign(document.createElement('div'), { className: 'sheet-bg' }));
      s.style.height = '100vh'; s.style.maxHeight = '100vh'; s.style.borderRadius = '0';
      el = s.querySelector('#ob'); draw();
    },
  });
}

function planScreen(el, q, back) {
  el.innerHTML = `<div class="ai-loading" style="padding-top:20vh"><div class="spinner"></div><h3>Preparando tu plan…</h3><p class="muted small">Calculando gasto, macros, menú y rutinas</p></div>`;
  setTimeout(() => {
    const gym = { ...q.gym, split: q.gym.split || null };
    const prof = { ...q.profile, activity: N.activityFactor(q.profile, gym), bfWeight: q.weight };
    if (prof.goal === 'mantener') prof.rate = 0;
    const tdee = N.initialTdee(prof, q.weight);
    const base = N.baseTarget(prof, { tdee }, q.weight);
    const t = N.dayTargets({ ...prof, weekendBoost: 0 }, { tdee }, q.weight, '2026-01-07');
    const gen = gym.trains ? generateRoutines(gym) : null;
    const eta = prof.goalWeight && prof.rate ? Math.ceil(Math.abs(prof.goalWeight - q.weight) / (q.weight * prof.rate / 100)) : null;
    const pct = (g, k) => Math.round((g * k / Math.max(1, t.kcal)) * 100);
    el.innerHTML = `<div class="ob">
      <div class="plan-hero"><div style="font-size:2.4rem">🎉</div><h2>Tu plan está listo${q.profile.name ? ', ' + esc(q.profile.name) : ''}</h2>
        ${eta ? `<p class="lead">Objetivo: <b>${r1(prof.goalWeight)} kg</b> hacia el <b>${fdate(N.addDays(N.iso(), eta * 7))}</b></p>` : '<p class="lead">Se ajustará cada semana con tu peso real.</p>'}</div>
      <section class="card center"><small class="muted">Calorías diarias</small><div class="plan-hero"><div class="big num">${n0(base)}</div></div>
        <p class="muted small">Mantenimiento estimado: ${n0(tdee)} kcal</p></section>
      <div class="macros">
        <div class="macro">${ring(t.p, t.p, { size: 64, stroke: 7, color: 'var(--prot)', label: t.p + 'g' })}<small>Proteína · ${pct(t.p, 4)} %</small></div>
        <div class="macro">${ring(t.c, t.c, { size: 64, stroke: 7, color: 'var(--carb)', label: t.c + 'g' })}<small>Hidratos · ${pct(t.c, 4)} %</small></div>
        <div class="macro">${ring(t.f, t.f, { size: 64, stroke: 7, color: 'var(--fat)', label: t.f + 'g' })}<small>Grasa · ${pct(t.f, 9)} %</small></div>
      </div>
      ${gen ? `<section class="card"><b>Tus rutinas · ${gen.routines.length} días</b>${gen.routines.map(r => `<p class="small"><b>${esc(r.name)}</b> · ${r.items.length} ejercicios</p>`).join('')}</section>` : ''}
      <section class="card soft small">Cómo lo he calculado: tu metabolismo basal ${q.profile.bodyFat ? '(fórmula Katch-McArdle con tu % de grasa)' : '(fórmula Mifflin-St Jeor)'} × tu nivel de actividad${prof.rate ? `, menos el ${prof.goal === 'ganar' ? 'superávit' : 'déficit'} para un ${r1(prof.rate)} % semanal` : ''}. La proteína se fija ${q.profile.bodyFat ? 'por kilo de masa magra' : 'por kilo de peso de referencia'}.</section>
      <div class="ob-nav"><button class="btn ghost" id="ob-back">Revisar</button><button class="btn primary lg grow" id="ob-ok">Empezar</button></div></div>`;
    on(el, '#ob-back', 'click', back);
    on(el, '#ob-ok', 'click', async () => {
      await applyQ(q, { onboarding: true });
      document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
      document.body.classList.remove('noscroll');
      location.hash = '#/hoy';
      rerender();
    });
  }, 1400);
}

// ---------- editar un bloque desde el perfil ----------
export function editSection(group) {
  const q = loadQ();
  const ctx = {};
  let el;
  const draw = () => {
    const steps = STEPS.filter(s => s.g === group && (!s.show || s.show(q)));
    el.innerHTML = `<div class="sheet-head"><h3>${SECTIONS.find(s => s[0] === group)[1]}</h3><button class="icon-btn" id="sec-x">✕</button></div>
      ${steps.map(st => `<section class="card"><h4>${st.t}</h4>${st.sub ? `<p class="muted small">${st.sub}</p>` : ''}${st.html(q, ctx)}</section>`).join('')}
      <div class="sheet-foot"><button class="btn primary lg grow" id="sec-ok">Guardar</button></div>`;
    bindForm(el, q, draw);
    on(el, '#sec-x', 'click', () => document.querySelector('.sheet-bg')?.click());
    on(el, '#sec-ok', 'click', async () => {
      syncInputs(el, q);
      for (const st of steps) { const err = st.validate?.(q, ctx); if (err) return toast(err); }
      await applyQ(q, { changed: [group] });
      document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
      document.body.classList.remove('noscroll');
      toast('Guardado: calorías, menú y rutinas actualizados');
      rerender();
    });
  };
  sheet('<div id="sec"></div>', { full: true, onMount: (s) => { el = s.querySelector('#sec'); draw(); } });
}

export function sectionSummary(id) {
  const p = S.profile() || {}, s = S.settings(), g = S.gym();
  switch (id) {
    case 'persona': return `${p.age || '?'} años · ${p.height || '?'} cm${p.bodyFat ? ' · ' + r1(p.bodyFat) + ' % grasa' : ''}`;
    case 'objetivo': return `${{ perder: 'Perder grasa', mantener: 'Mantener', ganar: 'Ganar músculo' }[p.goal]}${p.goal !== 'mantener' ? ' · ' + r1(p.rate) + ' %/sem' : ''}${p.goalWeight ? ' · objetivo ' + r1(p.goalWeight) + ' kg' : ''}`;
    case 'actividad': return `${{ sentado: 'Sentado', depie: 'De pie', fisico: 'Físico' }[p.job] || '—'} · ~${n0(p.steps)} pasos · ${p.sportDays || 0} días de deporte`;
    case 'comida': return `${s.meals.length} comidas · ${DIETS.find(d => d[0] === s.diet)?.[1]}${s.allergens.length ? ' · ' + s.allergens.length + ' alergias' : ''}${s.dislikes.length ? ' · ' + s.dislikes.length + ' no le gustan' : ''}`;
    case 'gym': return g.trains ? `${g.days} días · ${{ gym: 'gimnasio', casa_manc: 'casa', corporal: 'peso corporal' }[g.equipment]} · ${g.experience}` : 'No entrena fuerza';
    case 'habitos': return `${r1(s.waterGoal / 1000)} L · ${n0(s.stepGoal)} pasos · ${s.supplements.length} suplementos`;
    default: return '';
  }
}
