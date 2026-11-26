// Importación del historial de MyFitnessPal (exportación CSV de la web de MyFitnessPal).
import { parseCSV } from './training.js';
import { norm, iso } from './nutrition.js';

const col = (row, ...keys) => {
  for (const k of Object.keys(row)) { const n = norm(k); if (keys.some(x => n.startsWith(x))) return row[k]; }
  return undefined;
};
const num = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(x) ? 0 : x; };
const date = (v) => { if (!v) return null; const m = String(v).match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0]; const d = new Date(v); return isNaN(d) ? null : iso(d); };

// Detecta el tipo de archivo por sus columnas y devuelve lo que se puede importar
export function parseMFP(text) {
  const rows = parseCSV(text);
  if (!rows.length) return { type: null };
  const h = Object.keys(rows[0]).map(norm);
  if (h.some(x => x.startsWith('meal') || x.startsWith('comida')) && h.some(x => x.startsWith('calor'))) {
    return { type: 'nutrition', rows: rows.map(r => ({
      date: date(col(r, 'date', 'fecha')), meal: String(col(r, 'meal', 'comida') || ''),
      kcal: num(col(r, 'calor')), p: num(col(r, 'protein', 'proteina')), c: num(col(r, 'carbohydrates', 'carbohidratos', 'hidratos')), f: num(col(r, 'fat (g)', 'fat', 'grasa')),
    })).filter(r => r.date && r.kcal > 0) };
  }
  if (h.some(x => x.startsWith('weight') || x.startsWith('peso'))) {
    return { type: 'weight', rows: rows.map(r => ({ date: date(col(r, 'date', 'fecha')), kg: num(col(r, 'weight', 'peso')) })).filter(r => r.date && r.kg > 25 && r.kg < 300) };
  }
  if (h.some(x => x.startsWith('exercise') || x.startsWith('ejercicio'))) {
    return { type: 'exercise', rows: rows.map(r => ({ date: date(col(r, 'date', 'fecha')), name: String(col(r, 'exercise', 'ejercicio') || 'Ejercicio'), min: num(col(r, 'exercise minutes', 'minutos', 'minutes')), kcal: num(col(r, 'exercise calories', 'calor')) })).filter(r => r.date && (r.min > 0 || r.kcal > 0)) };
  }
  return { type: null };
}

// Asigna el nombre de comida de MyFitnessPal a una comida de la app
export function mapMeal(name, meals) {
  const n = norm(name);
  const find = (...keys) => meals.find(m => keys.some(k => norm(m.name).includes(k)))?.id;
  if (/breakfast|desayuno/.test(n)) return find('desayuno') || meals[0].id;
  if (/lunch|almuerzo|comida/.test(n)) return find('comida', 'almuerzo') || meals[Math.min(1, meals.length - 1)].id;
  if (/dinner|cena/.test(n)) return find('cena') || meals[meals.length - 1].id;
  return find('merienda', 'tentempie', 'media') || 'extra';
}
