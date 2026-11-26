// Utilidades pequeñas que necesitan los datos guardados (para no crear dependencias circulares).
import * as store from '../core/store.js';
export const workoutsOn = (date) => store.keys('wk:').some(k => store.get(k)?.date?.slice(0, 10) === date);
