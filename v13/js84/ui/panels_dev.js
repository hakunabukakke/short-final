// The dev menu. Turned on in Settings by tapping the version number seven times.
import { h, btn, chips, toggle } from './dom.js';
import { AIRCRAFT, LEVELS, SHOW } from '../config.js';
import { FAST } from '../sim/dev.js';

export function dev(body, ui) {
  const go = (what, v, then) => { const r = ui.act('dev', what, v); if (!r.ok) ui.toast(r.reason || 'That did not work', 'bad'); else { if (r.say) ui.toast(r.say, 'good'); if (then) then(r); } ui.refresh(); return r; };
  const st = () => ui.game.state, sec = t => h('h3', { class: 'sec', text: t }), row = (...k) => h('div', { class: 'row wrap' }, k), one = (t, what, v, then) => btn(t, () => go(what, v, then));
  const fast = v => { ui.act('dev', 'cash', 0); ui.speed(v); }, sp = chips([1, 2, 4, ...FAST].map(n => [n, n + 'x']), () => st().speed, fast, 'Speed');
  const lv = chips(LEVELS.map((l, i) => l && [i, l.short]).filter(Boolean), () => st().level, v => go('stage', v), 'Stage');
  const rich = toggle('Endless money', !!ui.game.x.rich, v => go('rich', v), 'Never drops below $50 million.');
  // every airplane, by group: one tap and it is on its way
  let group = SHOW[0][0]; const grid = h('div', { class: 'row wrap' }), fill = () => grid.replaceChildren(...SHOW.find(q => q[0] === group)[1].map(t => btn(AIRCRAFT[t].name, () => go('bring', t)))), gr = chips(SHOW.map(q => [q[0], q[0]]), () => group, v => { group = v; fill(); }, 'Kind of airplane'); fill();
  body.append(h('p', { class: 'mut', text: 'For trying things out. An airport that used this plays on like any other.' }),
    sec('Money'), row(one('+$1M', 'cash', 1e6), one('+$10M', 'cash', 1e7), one('+$100M', 'cash', 1e8), one('Empty', 'cash', -1e12)), rich,
    sec('Stage'), lv, sec('Speed'), sp,
    sec('Bring in an airplane'), gr, grid,
    sec('Weather'), row(...[['clear', 'Clear'], ['overcast', 'Overcast'], ['rain', 'Rain'], ['snow', 'Snow'], ['fog', 'Fog'], ['storm', 'Storm'], ['chinook', 'Chinook']].map(([k, t]) => one(t, 'weather', k))),
    sec('Time'), row(one('Skip to 7:00', 'skip', 7), one('Skip to 19:00', 'skip', 19), one('Skip to midnight', 'skip', 24), one('Next season', 'season'), one('Airshow tomorrow', 'show')),
    sec('Make something happen'), row(one('Engine fire', 'trouble', 'engine'), one('Blown tires', 'trouble', 'tires'), one('Medical landing', 'trouble', 'light'), one('Air ambulance', 'medevac'), one('Charter or airline offer', 'offer')),
    sec('Other'), row(one('Unlock every airplane', 'unlock'), one('8 hours away', 'away', 8, r => { ui.wins.closeAll(); ui.whileAway(r.away); }), btn('Turn dev mode off', () => { ui.setDev(false); }, { cls: 'quiet' })));
  return () => { sp.paint(); lv.paint(); rich.set(!!ui.game.x.rich); };
}
