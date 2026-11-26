// Acceso a los datos y cálculos derivados que comparten todas las pantallas.
import * as store from './store.js';
import { DEFAULT_SETTINGS, DEFAULT_PROFILE, DEFAULT_GYM, mealLayout, defaultShake } from '../data/presets.js';
import * as N from '../logic/nutrition.js';
import * as T from '../logic/training.js';

export { store, N, T };

export const DEFAULT_REMINDERS = {
  enabled: false,
  meals: true, water: true, weigh: true, train: true,
  waterEvery: 2, // horas
  weighTime: '08:30', trainTime: '18:00', quietFrom: '23:00', quietTo: '08:00',
};

export const S = {
  profile: () => store.get('profile'),
  settings: () => {
    const s = { ...DEFAULT_SETTINGS, ...store.get('settings', {}) };
    if (!s.meals || !s.meals.length) s.meals = mealLayout(4, s.shake);
    s.reminders = { ...DEFAULT_REMINDERS, ...(s.reminders || {}) };
    s.ai = { url: '', token: '', ...(s.ai || {}) };
    return s;
  },
  gym: () => ({ ...DEFAULT_GYM, ...store.get('gym', {}) }),
  plan: () => store.get('plan'),
  weights: () => store.get('weights', []),
  measures: () => store.get('measures', []),
  foods: () => store.get('foods', []),
  recipes: () => store.get('recipes', []),
  routines: () => store.get('routines', []),
  customEx: () => store.get('exercises', []),
  exSettings: () => store.get('exsettings', {}),
  recent: () => store.get('recent', []),
  workouts: () => store.keys('wk:').map(k => store.get(k)).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)),
};

export const defaultProfile = () => structuredClone(DEFAULT_PROFILE);
export const today = () => N.iso();

export function prefs() {
  const s = S.settings();
  return { custom: S.foods(), dislikes: s.dislikes, allergens: s.allergens, diet: s.diet, shake: s.shake, shakeCfg: s.shake === false ? null : (s.shakeCfg || defaultShake(s.meals, s.diet, s.allergens)) };
}
// comidas del día con el reparto normalizado a 100 %
export function meals() {
  const ms = S.settings().meals;
  const t = ms.reduce((a, m) => a + (m.pct || 0), 0) || 1;
  return ms.map(m => ({ ...m, pct: (m.pct || 0) * 100 / t }));
}
export const mealName = (id) => meals().find(m => m.id === id)?.name || (id === 'extra' ? 'Picoteo' : 'Otra');

const EMPTY_DAY = { entries: [], water: 0, steps: null, acts: [], seeds: {}, swaps: {}, eaten: {} };
export function getDay(date) { return { ...structuredClone(EMPTY_DAY), ...store.get('day:' + date, {}) }; }
export function saveDay(date, fn) {
  const d = getDay(date);
  const r = fn(d);
  store.set('day:' + date, r === undefined ? d : r);
}

export function weightNow() {
  const p = S.profile();
  return N.currentWeight(S.weights(), p?.startWeight || 75);
}
export function targetsFor(date) { return N.dayTargets(S.profile(), S.plan(), weightNow(), date); }
export function dayTotals(date) { return N.sumMacros(getDay(date).entries); }
export const burnedOn = (date) => getDay(date).acts.reduce((a, x) => a + (x.kcal || 0), 0);

export function menuFor(date) {
  return N.buildDayMenu(meals(), targetsFor(date), date, getDay(date), prefs());
}

export function exercise(id) {
  const base = T.findExercise(id, S.customEx());
  if (!base) return { id, name: id, muscle: 'Otro', kind: 'i', eq: '', repMin: 8, repMax: 12, inc: 2.5, rest: 90, avoid: [] };
  return { ...base, ...(S.exSettings()[id] || {}) };
}

export function addRecent(id) {
  store.update('recent', [], r => [id, ...r.filter(x => x !== id)].slice(0, 30));
}

// kcal de los días con registro válido (para el ajuste semanal)
export function loggedKcal() {
  const out = {};
  for (const k of store.keys('day:')) {
    const d = store.get(k);
    if (!d?.entries?.length || d.excluded) continue;
    out[k.slice(4)] = N.sumMacros(d.entries).kcal;
  }
  return out;
}

// racha de días seguidos con comida registrada
export function streak() {
  let n = 0, d = today();
  if (!getDay(d).entries.length) d = N.addDays(d, -1);
  while (getDay(d).entries.length) { n++; d = N.addDays(d, -1); }
  return n;
}
