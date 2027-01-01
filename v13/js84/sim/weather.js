// Weather for a field on the lee side of the Rockies: west winds, chinooks, upslope snow, and a proper METAR.
import { valeOf } from './vale.js';
import { snowFalls } from './sweep.js';
import { SEASONS, SEASON_DAYS } from '../config.js';
import { REGIONS, regionOf } from '../regions.js';
import { icing } from './deice.js';
import { calDay, isShowDay } from './calendar.js';
import { clamp, lerp, rnd, rr, chance, pad2, angDiff } from './util.js';

const MON = [30, 31, 30, 31, 31, 30, 31, 30, 31, 31, 28, 31], MNAME = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
export function dateOf(day) { let d = (day - 1) % 365, m = 0; while (d >= MON[m]) d -= MON[m++]; return { d: d + 1, month: MNAME[m] }; }
// Four seasons of six days each: a whole year goes by in 24 game days. The game opens on the first day of spring.
const YEAR = SEASON_DAYS * 4, seasonDay = t => (80 + calDay(t) * 365 / YEAR) % 365;
export function seasonOf(t) { const d = Math.floor(calDay(t)), i = Math.floor(d / SEASON_DAYS) % 4; return { key: SEASONS[i].key, name: SEASONS[i].name, day: d % SEASON_DAYS + 1, days: SEASON_DAYS, year: Math.floor(d / YEAR) + 1, ...(isShowDay(t) ? { show: 1 } : {}) }; }
// Blue sky for the airshow, whatever was in the forecast.
export function fairWeather(g, until) { const X = g.x.wx; X.cur = { kind: 'clear', until, heavy: 0, dir: X.cur.dir, wind: 7, gust: 7, vis: 15, ceil: 0, alt: 30.2, warm: 1.5, spread: 10 }; X.nxt = plan(g, 'clear', until); X.cell = 0; X.vis = 15; X.ce = 0; const w = g.state.weather; w.kind = 'clear'; w.ceiling = null; w.visSM = 15; report(g); }
const clim = g => regionOf(g.state.region).clim, meanTemp = (t, g) => 4 + clim(g).t - clim(g).amp * Math.cos((seasonDay(t) - 15) / 365 * Math.PI * 2);
// A day and a half of deep cold somewhere in every winter, where that belongs to the climate.
const coldSnap = (t, g) => { const s = clim(g).snap; if (!s || seasonOf(t).key !== 'winter') return 0; t = calDay(t) * 1440; const W = SEASON_DAYS * 1440, y = Math.floor(t / W), h = Math.sin(y * 78.233 + 2.7) * 43758.5453, a = (.8 + (h - Math.floor(h)) * 2.6) * 1440, u = (t % W - a) / 2400; return u > 0 && u < 1 ? s * Math.min(1, Math.sin(u * Math.PI) * 1.6) : 0; };
const P = {
  clear: { vis: 15, cloud: ['FEW', 1], wind: [5, 14], dirs: [250, 320] }, cloud: { vis: 15, cloud: ['BKN', 1], wind: [6, 17], dirs: [260, 330] },
  chinook: { vis: 15, cloud: ['BKN', 2], wind: [18, 28], dirs: [230, 270] }, overcast: { vis: 12, cloud: ['OVC', 0], wind: [4, 14], dirs: [300, 380] },
  rain: { vis: 5, cloud: ['OVC', 0], wind: [6, 17], dirs: [320, 440] }, snow: { vis: 2, cloud: ['OVC', 0], wind: [5, 16], dirs: [340, 450] },
  fog: { vis: .4, cloud: ['VV', 0], wind: [0, 4], dirs: [40, 140] }, storm: { vis: 4, cloud: ['BKN', 0], wind: [12, 22], dirs: [220, 310] },
};
// Between mountains the wind blows up the valley or down it, and not as hard.
function plan(g, from, t, want) { const o = spell(g, from, t, want), v = valeOf(g.state); if (v) { const up = Math.cos((o.dir - 315) * Math.PI / 180) > 0 ? 315 : 135; o.dir = up + Math.sin(o.dir * 7.3) * 22; o.wind *= .72; o.gust *= .78; } return o; }
function spell(g, from, t, want) { // next spell of weather
  const C = clim(g), T = meanTemp(t, g), sd = seasonDay(t), early = t < 1440 * 1.6, hr = (t % 1440) / 60, w = { clear: C.t > 10 ? 7 : 5, cloud: 4 }; if (regionOf(g.state.region) === REGIONS.wcan) w.chinook = T < 9 ? 1.3 : .3;
  if (!early) { w.overcast = 2.2; if (T > 1.5) w.rain = 2.4 * (C.rain ?? 1); if (T < 6) w.snow = T < 0 ? 3.4 : .9; if (T < 0 && t - (g.x.wx && g.x.wx.lastSnow || 0) > 2200) w.snow *= 2.5; if (w.snow) w.snow *= C.snow; if (hr > 21 || hr < 7) w.fog = (sd > 240 && sd < 330 ? 1.3 : .6) * (C.fog ?? 1); if (sd > 140 && sd < 270 && hr > 11 && hr < 20) w.storm = 2.2 * (C.storm ?? 1); }
  if (from === 'clear' || from === 'chinook') { w.rain = (w.rain || 0) * .4; w.snow = (w.snow || 0) * .4; } if (from === 'overcast') { w.rain = (w.rain || 0) * 2; w.snow = (w.snow || 0) * 2; } if (from === 'storm' && w.rain) w.rain *= 4; w[from] = 0;
  let s = 0; for (const k in w) s += w[k]; let r = rnd(g) * s, kind = 'clear'; for (const k in w) { r -= w[k]; if (r <= 0) { kind = k; break; } }
  if (want) kind = want; const p = P[kind], dur = kind === 'fog' ? rr(g, 90, 260) : kind === 'storm' ? rr(g, 40, 80) : kind === 'clear' || kind === 'cloud' ? rr(g, 360, 1100) : rr(g, 200, 620);
  const heavy = rnd(g), wind = Math.min(28, rr(g, p.wind[0], p.wind[1]) * (C.wind ?? 1));
  return { kind, until: Math.ceil((t + dur) / 10) * 10, heavy, dir: rr(g, p.dirs[0], p.dirs[1]) - (g.state.weather && g.state.weather.rot || 0), wind, gust: kind === 'chinook' || kind === 'storm' ? wind * rr(g, 1.35, 1.7) : wind > 11 && chance(g, .55) ? wind * rr(g, 1.3, 1.55) : wind,
    vis: kind === 'snow' ? lerp(4, .5, heavy * heavy) : kind === 'rain' ? lerp(9, 3, heavy) : kind === 'fog' ? lerp(.75, .125, heavy) : p.vis,
    ceil: kind === 'clear' ? 0 : kind === 'cloud' ? rr(g, 4500, 9000) : kind === 'chinook' ? rr(g, 14000, 20000) : kind === 'overcast' ? rr(g, 1400, 4200) : kind === 'rain' ? rr(g, 900, 2800) : kind === 'snow' ? lerp(2400, 400, heavy) : kind === 'fog' ? lerp(300, 100, heavy) : rr(g, 2500, 4500),
    alt: kind === 'clear' ? rr(g, 30.0, 30.35) : kind === 'cloud' ? rr(g, 29.85, 30.15) : kind === 'chinook' ? rr(g, 29.35, 29.65) : rr(g, 29.5, 29.9),
    warm: kind === 'chinook' ? rr(g, 8, 14) : kind === 'snow' ? Math.min(-1, -T + rr(g, -6, 0)) : kind === 'rain' ? -2 : kind === 'clear' ? 1.5 : 0, spread: kind === 'fog' ? .4 : kind === 'rain' || kind === 'snow' ? 1.6 : kind === 'overcast' ? 5 : kind === 'chinook' ? 16 : 10 };
}
export function initWeather(g) {
  const t = g.state.time; g.x.wx = { cur: { kind: 'clear', until: t + 700, heavy: 0, dir: 280, wind: 8, gust: 8, vis: 15, ceil: 0, alt: 30.12, warm: 1, spread: 9 }, nxt: null, cell: 0 };
  g.x.wx.nxt = plan(g, 'clear', g.x.wx.cur.until);
  g.state.weather = { kind: 'clear', windDir: 280, windKt: 8, gust: 8, visSM: 15, ceiling: null, temp: 5, dew: -4, altim: 30.12, snowDepth: 0, metar: '', forecast: '' };
  const w = g.state.weather; w.temp = Math.round(meanTemp(t, g) + diurnal(t) + 1); w.dew = w.temp - 9; report(g);
}
// Under an open sky the air is driest in the afternoon and dampest before dawn; some nights nearly down to the dew point, others not.
const damp = t => { const d = Math.floor(t / 1440 - .5), r = Math.sin(d * 12.9898 + 4.1) * 43758.5453, f = r - Math.floor(r); return lerp(.6 + 5 * f, 13, (1 + diurnal(t) / 6) / 2); };
const diurnal = t => -6 * Math.cos(((t % 1440) / 60 - 4) / 24 * Math.PI * 2);
export function weatherTick(g, mins) { // every ten game minutes
  const X = g.x.wx, w = g.state.weather, t = g.state.time; let changed = false;
  if (t >= X.cur.until) { X.cur = X.nxt; X.nxt = plan(g, X.cur.kind, X.cur.until); changed = true; if (X.cur.kind === 'fog') { X.vis = X.cur.vis; X.ce = X.cur.ceil; } } // fog is as thick as it looks from the first minute
  if (X.cur.kind === 'storm' && X.cur.until > t + 80) X.cur.until = X.nxt ? Math.ceil((t + 80) / 10) * 10 : X.cur.until; X.cell = X.cur.kind === 'storm' ? X.cur.until : 0; tellAhead(g, X, t);
  const c = X.cur, a = clamp(mins / 70, 0, 1), dirNow = w.windDir + angDiff(w.windDir * Math.PI / 180, (c.dir + 12 * Math.sin(t / 173)) * Math.PI / 180) * 180 / Math.PI * a;
  X.kt = lerp(X.kt === undefined ? w.windKt : X.kt, c.wind + 2.5 * Math.sin(t / 97), a); X.gu = lerp(X.gu === undefined ? w.gust : X.gu, c.gust + 2.5 * Math.sin(t / 97), a);
  w.windDir = ((dirNow % 360) + 360) % 360; w.windDir = +w.windDir.toFixed(1); w.windKt = Math.max(0, Math.round(X.kt)); w.gust = Math.max(w.windKt, Math.round(X.gu));
  X.vis = lerp(X.vis === undefined ? 15 : X.vis, c.vis, Math.min(1, a * 1.6)); X.ce = c.ceil ? lerp(X.ce || c.ceil * 1.5, c.ceil, Math.min(1, a * 1.6)) : 0;
  const kindOut = c.kind === 'chinook' ? 'cloud' : c.kind; w.visSM = visStep(X.vis); w.ceiling = c.kind === 'clear' || !X.ce ? null : Math.max(100, Math.round(X.ce / 100) * 100);
  const T = meanTemp(t, g) - coldSnap(t, g) * (c.kind === 'chinook' ? 0 : 1) + c.warm + (c.kind === 'clear' || c.kind === 'chinook' ? 1 : .5) * diurnal(t); X.tp = lerp(X.tp === undefined ? w.temp : X.tp, T, a); if (c.kind === 'snow') X.tp = Math.min(X.tp, .4); if (c.kind === 'rain') X.tp = Math.max(X.tp, 1);
  X.sp = lerp(X.sp === undefined ? 9 : X.sp, c.kind === 'clear' || c.kind === 'cloud' ? damp(t) : c.spread, a); w.temp = Math.round(X.tp); w.dew = Math.min(w.temp, Math.round(X.tp - X.sp)); w.altim = +lerp(w.altim, c.alt, a * .5).toFixed(2);
  { const ice = icing(g); if (ice === 'frost' && X.ice !== 'frost' && g.state.level > 1) g.emit({ type: 'weather', kind: 'snow', text: 'Frost this morning. Departures need de-icing until it warms up.' }); X.ice = ice; }
  const fall = c.kind === 'snow' ? mins * (.0014 + .0030 * c.heavy) * (clim(g).heavy ?? 1) : 0, melt = c.kind === 'snow' ? 0 : mins * (clim(g).melt ?? 1) * (.0005 + Math.max(0, X.tp) * .0006 + (c.kind === 'rain' ? .002 : 0)); if (fall) X.lastSnow = t;
  w.snowDepth = clamp(w.snowDepth + fall - melt, 0, 1); let shut = null;
  for (const rw of g._rws) { // every runway carries its own snow until somebody clears it
    if (rw.user !== -1) rw.snow = clamp((rw.snow || 0) + fall - melt * 1.25, 0, 1); rw.snow = +rw.snow.toFixed(4); const s0 = rw.snowed; rw.snowed = rw.snowed ? rw.snow > .28 : rw.snow >= SHUT; if (rw.snowed && !s0) shut = rw;
    rw.crfi = +clamp((c.kind === 'rain' || c.kind === 'storm' ? .58 : .8) - rw.snow * 1.05, .12, .8).toFixed(2);
  }
  if (shut) { g.log('bad', 'Runway ' + shut.names.join('/') + ' is closed by snow. It needs plowing.'); g.emit({ type: 'alert', text: 'Runway ' + shut.names.join('/') + ' is closed by snow. It needs plowing.', id: shut.id }); }
  w.snowDepth = +w.snowDepth.toFixed(4); snowFalls(g, fall - melt * 1.15);
  if (changed && w.kind !== kindOut) { const was = w.kind; w.kind = kindOut; report(g); g.emit({ type: 'weather', kind: kindOut, text: notice(g, kindOut, was) }); return kindOut; }
  if (changed) report(g); else if (Math.floor(t / 60) !== X.hr) report(g); return null;
}
// Dev mode: this weather at once, for some hours.
export function forceWeather(g, kind) { const X = g.x.wx, t = g.state.time; if (!P[kind]) return { ok: false, reason: 'No such weather' }; X.nxt = plan(g, '', t, kind); X.nxt.until = t + 300; X.cur.until = t; weatherTick(g, 70); g.flags(); return { ok: true }; }
// What the weather means for the runways, in words, before it comes, when it does, and when it is over.
const ilsNames = g => g._rws.filter(r => r.ils && !r.closed).map(r => r.names.join('/')), low = c => c.vis < 1 || c.ceil > 0 && c.ceil < 400;
function notice(g, kind, was) {
  const L = ilsNames(g); if (kind === 'storm') return 'Thunderstorm over the field. Nothing lands or takes off until it has passed.';
  if (kind === 'fog') return low(g.x.wx.cur) ? L.length ? 'Fog on the field. Only runway ' + L.join(' and ') + ', with an ILS, can take landings.' : 'Fog on the field and no runway has an ILS. No landings until it lifts.' : 'Fog rolling in.';
  if (was === 'storm') return 'The storm has passed. Traffic is moving again.'; if (was === 'fog' && !L.length) return 'The fog has lifted. Landings can start again.'; return '';
}
function tellAhead(g, X, t) {
  const n = X.nxt, left = X.cur.until - t; if (!n || left > 30 || left < 5 || X.told === X.cur.until) return; X.told = X.cur.until; const m = Math.round(left / 5) * 5;
  if (n.kind === 'storm') g.emit({ type: 'weather', kind: 'storm', soon: m, text: 'Thunderstorm ' + m + ' minutes out. The field will close while it passes.' }); else if (n.kind === 'fog' && low(n) && !ilsNames(g).length) g.emit({ type: 'weather', kind: 'fog', soon: m, text: 'Fog in about ' + m + ' minutes. Without an ILS, landings will have to stop.' });
}
// The spells known so far in which nobody can land: { from, to, kind }, storm for everybody, low for a runway without an ILS.
export function shutSpells(g) { const { cur, nxt } = g.x.wx, t = g.state.time, L = [], add = (c, from, next) => { const k = c.kind === 'storm' ? 'storm' : low(c) ? 'low' : ''; if (k && from !== undefined) L.push({ from, to: c.until, kind: k, fog: c.kind === 'fog', next }); }; add(cur, t); if (nxt) add(nxt, cur.until, true); return L; }
// Will it be shut that many minutes from now? Asked before anybody is sent on its way.
export function shutIn(g, mins, ils) { const at = g.state.time + mins; for (const s of shutSpells(g)) if (at >= s.from - 2 && at < s.to && s.next && (s.kind === 'storm' || s.fog && !ils)) return s.kind; return null; }
export const SHUT = .5;                                    // snow at which a runway closes
const VIS = [.125, .25, .375, .5, .625, .75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15];
const visStep = v => { let b = VIS[0]; for (const k of VIS) if (Math.abs(k - v) < Math.abs(b - v)) b = k; return b; };
const FR = { .125: '1/8', .25: '1/4', .375: '3/8', .5: '1/2', .625: '5/8', .75: '3/4' };
export function visText(v) { const w = Math.floor(v), f = v - w; return (w ? w : '') + (w && f ? ' ' : '') + (f ? FR[f] : w ? '' : '0') + 'SM'; }
export function report(g) {
  const w = g.state.weather, X = g.x.wx, t = g.state.time; X.hr = Math.floor(t / 60); ZR = ZULU[g.state.region] ? g.state.region : 'wcan'; w.metar = metar(g.state.icao, w, t, X.cur); w.forecast = forecast(g);
}
// Hours to add for UTC, by region and time of year: daylight time from the second week of March to the first of November.
const ZULU = { wcan: 6, ccan: 4, ecan: 3, usnw: 7, ussw: 7, ussc: 5, usmw: 5, usse: 4, usne: 4 }; let ZR = 'wcan';
const zulu = t => { const d = dateOf(Math.floor(t / 1440) + 1), m = MNAME.indexOf(d.month), dst = m > 2 && m < 10 || m === 2 && d.d > 10; return ZULU[ZR] + (dst || ZR === 'ussw' ? 0 : 1); };
export function metar(icao, w, t, c) {
  const z = Math.floor(t) + zulu(t) * 60, dt = dateOf(Math.floor(z / 1440) + 1), hh = Math.floor(z / 60) % 24, onHour = z % 60 < 10, mm = onHour ? 0 : z % 60;
  const dir10 = Math.round(((w.windDir + (w.rot || 0)) % 360) / 10) % 36 || 36, wind = w.windKt < 1 ? '00000KT' : pad2(dir10).padStart(2, '0') + '0' + pad2(w.windKt) + (w.gust - w.windKt >= 5 ? 'G' + pad2(w.gust) : '') + 'KT';
  const v = w.visSM, k = w.kind; let wx = '', sky;
  if (k === 'rain') wx = v <= 3 ? 'RA' : '-RA'; else if (k === 'snow') wx = v <= .5 ? '+SN' : v <= 1.5 ? 'SN' : '-SN'; else if (k === 'fog') wx = v < .625 ? (w.temp < 0 ? 'FZFG' : 'FG') : v <= 6 ? 'BR' : ''; else if (k === 'storm') wx = 'TSRA';
  if ((k === 'rain' || k === 'overcast') && !wx && v < 7) wx = 'BR';
  if (k !== 'fog' && k !== 'snow' && k !== 'rain' && k !== 'storm' && v < 7) wx = v >= .625 ? 'BR' : 'FG';
  const h = ft => String(ft > 10000 ? Math.round(ft / 1000) * 10 : Math.round(ft / 100)).padStart(3, '0'), ce = w.ceiling;
  if (ce == null) sky = 'SKC'; else if (k === 'fog' && ce <= 300 && v < .625) sky = 'VV' + h(ce); else if (k === 'storm') sky = 'BKN' + h(ce) + 'CB OVC' + h(ce + 5000); else if (k === 'cloud') sky = ce > 12000 ? 'FEW090 BKN' + h(ce) : 'SCT' + h(ce * .6) + ' BKN' + h(ce); else sky = (ce > 1500 ? 'SCT' + h(ce * .5) + ' ' : '') + 'OVC' + h(ce);
  const tt = n => (n < 0 ? 'M' : '') + pad2(Math.abs(n)); return ['METAR', icao, pad2(dt.d) + pad2(hh) + pad2(mm) + 'Z', wind, visText(v), wx, sky, tt(w.temp) + '/' + tt(w.dew), 'A' + String(Math.round(w.altim * 100)).padStart(4, '0')].filter(Boolean).join(' ');
}
const SAY = { clear: 'clear skies', cloud: 'some cloud', chinook: 'a warm, gusty chinook', overcast: 'low grey overcast', rain: 'rain', snow: 'snow', fog: 'fog', storm: 'thunderstorms' };
const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function forecast(g) {
  const { cur, nxt } = g.x.wx, h = Math.round(cur.until / 60) % 24, sayDir = DIRS[Math.round((((nxt.dir % 360) + 360) % 360) / 45) % 8], s = SAY[cur.kind], far = cur.until - g.state.time > 1080;
  return s[0].toUpperCase() + s.slice(1) + (far ? ' holding for the rest of the day.' : ' until about ' + pad2(h) + ':00, then ' + SAY[nxt.kind] + (nxt.wind < 3 ? ' and calm wind.' : ', wind from the ' + sayDir + ' at ' + Math.round(nxt.wind) + (nxt.gust - nxt.wind > 5 ? ' gusting ' + Math.round(nxt.gust) : '') + '.'));
}
const MIN = { closed: null, ils: false, spacing: false, storm: false };
export function landingMinima(g) {
  const w = g.state.weather, m = MIN; m.closed = null; m.storm = false; m.ils = (w.ceiling != null && w.ceiling < 400) || w.visSM < 1;
  m.spacing = (w.visSM < 1 || (w.ceiling != null && w.ceiling < 400)) && !(g._byKind.tower_l && g._byKind.tower_l.length);
  if (w.kind === 'storm') { m.closed = 'Thunderstorm over the field'; m.storm = true; }
  return m;
}
