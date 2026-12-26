// Days of weather, five of them known ahead, and what they do to the ground.
import { DAYS } from './config.js';
import { rnd, clamp } from './util.js';

const TEMP = [-13, -10, -3, 6, 13, 18, 21, 20, 14, 7, -3, -11];
export const normal = d => { const m = (d % DAYS) / 4 - .5, a = Math.floor(m), t = m - a; return TEMP[(a + 12) % 12] * (1 - t) + TEMP[(a + 13) % 12] * t; };
export const KIND = { sun: 'Sunny', cloud: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', heat: 'Hot and dry' };

export function makeDay(st, d) {
  const y = d % DAYS, hi = normal(d) + 5 + (rnd(st) - .5) * 9, dryYear = st.dry || 0, r = rnd(st) + dryYear; let k;
  if (y < 10 || y > 43) k = r < .36 ? 'snow' : r < .68 ? 'cloud' : 'sun';
  else if (y < 20) k = r < .24 ? 'rain' : r < .5 ? 'cloud' : 'sun';
  else if (y < 33) k = r < .20 ? 'rain' : r < .31 ? 'storm' : r < .46 ? 'cloud' : r < .84 ? 'sun' : 'heat';
  else k = r < .20 ? 'rain' : r < .48 ? 'cloud' : 'sun';
  if (k === 'rain' && hi < 3) k = 'snow';
  const from = .05 + rnd(st) * .45, long = k === 'storm' ? .22 + rnd(st) * .1 : .25 + rnd(st) * .35;
  return { d, k, hi: Math.round(hi + (k === 'heat' ? 6 : k === 'rain' ? -4 : 0)), lo: Math.round(hi - 8 - rnd(st) * 4 - (k === 'sun' ? 2 : 0)), from, to: Math.min(.98, from + long), wind: rnd(st) };
}
export function initWeather(st) { st.dry = 0; st.days = []; for (let i = 0; i < 6; i++) st.days.push(makeDay(st, Math.floor(st.t) + i)); st.water = .55; st.wet = 0; st.snow = 0; st.temp = 6; st.sky = 0; st.fall = 0; }
export function weatherDay(g) {
  const st = g.st, d = Math.floor(st.t); while (st.days.length && st.days[0].d < d) st.days.shift(); while (st.days.length < 6) st.days.push(makeDay(st, d + st.days.length)); if (d % DAYS === 12) st.dry = (rnd(st) - .45) * .16;
}
export const falling = st => { const w = st.days[0], f = st.t % 1; return (w.k === 'rain' || w.k === 'storm' || w.k === 'snow') && f > w.from && f < w.to; };
export function weatherStep(g, dd) {                       // dd: days gone by
  const st = g.st, w = st.days[0], f = st.t % 1, on = falling(st), sun = Math.sin(clamp((f - .2) / .65, 0, 1) * Math.PI); st.temp = w.lo + (w.hi - w.lo) * sun; const heavy = w.k === 'storm' ? 2 : 1;
  st.fall += ((on ? heavy * .5 : 0) - st.fall) * Math.min(1, dd * 30); const cl = w.k === 'sun' || w.k === 'heat' ? .08 : w.k === 'cloud' ? .75 : on ? 1 : .6; st.sky += (cl - st.sky) * Math.min(1, dd * 9);
  if (on && w.k === 'snow') { st.snow = Math.min(1, st.snow + dd * 1.5); } else if (on) { st.wet = Math.min(1, st.wet + dd * 1.7 * heavy); st.water = Math.min(1, st.water + dd * .75 * heavy); st.snow = Math.max(0, st.snow - dd * 2); }
  if (st.temp > 0) st.snow = Math.max(0, st.snow - dd * (.12 + st.temp * .09)); if (!on) st.wet = Math.max(0, st.wet - dd * (w.k === 'sun' ? 1.9 : w.k === 'heat' ? 2.6 : 1.05));
  const y = st.t % DAYS; if (y > 10 && y < 44) st.water = clamp(st.water - dd * (.028 + Math.max(0, st.temp) * .0033), 0, 1); else st.water += (.6 - st.water) * dd * .05;
}
