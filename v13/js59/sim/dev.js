// Dev mode, for whoever builds the game: money, stages, any airplane, weather, seasons and trouble on demand. Reached through Game.dev(what, value).
// Nothing in here runs unless it is asked to; an airport that used it is marked with x.dev and plays on like any other.
import { AIRCRAFT, LEVELS, SPECIALS } from '../config.js';
import { useCalendar, isShowEve } from './calendar.js';
import { seasonOf, forceWeather } from './weather.js';
import { startEmergency } from './incident.js';
import { bring } from './flights.js';
import { goalsTick, adviceTick } from './economy.js';

export const FAST = [10, 20], PURSE = 50000000, FREE = 500000000; // FREE: what a free game that never runs out of money is kept at
const no = reason => ({ ok: false, reason }), yes = (say, more) => ({ ok: true, say, ...more });
const turn = (g, done) => { const st = g.state; for (let i = 0; i < 26; i++) { st.cal = (st.cal || 0) + 1; useCalendar(st.cal); if (done()) break; } const s = seasonOf(st.time), old = st.season; st.season = s; if (old && old.key !== s.key) g.emit({ type: 'season', key: s.key, name: s.name }); };
const DO = {
  cash(g, v) { g.state.cash = Math.max(0, Math.round(g.state.cash + +v)); return yes('Done'); },
  rich(g, on) { g.x.rich = on ? 1 : 0; if (on) g.state.cash = Math.max(g.state.cash, PURSE); return yes(on ? 'The money never runs out now' : 'Money is real again'); },
  stage(g, n) { n = +n; if (!LEVELS[n]) return no('No such stage'); g.state.level = n; g.x.inspect = 0; goalsTick(g); adviceTick(g); g.after(); return yes('You are now: ' + LEVELS[n].name); },
  bring(g, type) { const r = bring(g, type); return r.ok ? { ...r, say: AIRCRAFT[type].name + ' is on its way in' + (r.wait ? ', but its stands are all taken' : '') } : r; },
  weather(g, kind) { const r = forceWeather(g, kind); return r.ok ? yes('Done') : r; },
  season(g) { const k = g.state.season.key; turn(g, () => seasonOf(g.state.time).key !== k); return yes('It is ' + g.state.season.name.toLowerCase() + ' now'); },
  show(g) { turn(g, () => isShowEve(g.state.time)); return yes('The airshow is tomorrow'); },
  skip(g, hour) { const t = g.state.time, d = Math.floor(t / 1440) * 1440 + hour * 60; g.skipTo = d > t + 5 ? d : d + 1440; return yes('Skipping ahead'); },
  trouble(g, kind) {
    if (g.x.inc || g.state.aircraft.some(a => a.emerg)) return no('One emergency at a time'); const L = g.state.aircraft.filter(a => (a.kind === 'contract' || a.kind === 'freight') && a.phase === 'inbound' && !a.held);
    if (!L.length) return no('No airline flight is on its way in right now. Try again in a minute.'); const a = L.sort((p, q) => p.readyT - q.readyT)[0]; startEmergency(g, a, kind); return yes(kind === 'tires' ? a.flight + ' will blow its tires on landing' : a.flight + ' is in trouble', { id: a.id });
  },
  medevac(g) { const H = g.x.heli; if (!H || !['pad', 'heliport'].some(k => (g._byKind[k] || []).length)) return no('Build a helipad first'); H.med = g.state.time - 1; return yes('The air ambulance sets off'); },
  offer(g) { g.x.nextOffer = g.state.time; return yes('An airline calls within half an hour'); },
  unlock(g) { for (const t in SPECIALS) if (!g.state.unlocks[t]) g.state.unlocks[t] = Math.floor(g.state.time); for (const t in AIRCRAFT) if (!g.state.spotted[t]) g.state.spotted[t] = { first: Math.floor(g.state.time), count: 1 }; return yes('Every airplane is unlocked'); },
  away(g, hours) { const r = g.whileAway(+hours); return r ? yes('', { away: r }) : no('Nothing earned'); },
};
export function dev(g, what, v) { if (!DO[what]) return no('No such thing'); g.x.dev = 1; return DO[what](g, v); }
