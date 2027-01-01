// Short Final user interface. Builds everything inside #ui. See SPEC.md for the contract.
import { Bay, towerPanel } from './bay.js';
import { cornersOf } from '../sim/geom.js';
import { everybody } from '../sim/util.js';
import { era, eraYear } from '../eras.js';
import { N, RWY_UPGRADES, ITEMS, CATS, FAMILIES, menuOf, LEVELS, AIRCRAFT, AIRLINES, SPECIALS, rwyFt, isHangar, showColours } from '../config.js';
import { h, set, cls, show, sty, keyed, btn, moneyS, cashText, clock, p3, wind10, clear, seasonOf } from './dom.js';
import { REGIONS } from '../regions.js';
import { drawPlane } from './plane.js';
import { view, rect, onView, screenFill } from '../view.js';
import { bindScroll } from './scroll.js';
import { icon, setIcon, iconsReady, hasIcon } from './icons.js';
import { Windows } from './windows.js';
import { flights, contracts, weather, log, kindName } from './panels_ops.js';
import { finance, goals, upgrades } from './panels_money.js';
import { airline } from './panels_airline.js';
import { settings, help, menu, airports, works, inspect } from './panels_misc.js';
import { dev } from './panels_dev.js';
import { paper, welcome, TIPS } from './news.js';
import { openRenew } from './panels_detail.js';

const SHORT = { // what it is for, in one breath; shown on the build cards. The full description is in config
  taxi: 'Lets aircraft roll between the runway and the stands', runway: 'For landing and taking off. Longer takes bigger aircraft', apron: 'Plain concrete. Trucks drive faster on it',
  stand_s: 'Parking for small turboprops and light jets', ramp_m: 'Parking for one big private jet, a Falcon or a G650', garamp: 'Six light airplanes or three light jets park themselves here', school: 'Two Cessnas and two Pipers fly circuits and lessons from here', ramp_l: 'Parking for a Hercules or a C-17 on a fuel stop', stand_m: 'Parking for airliners, Dash 8 up to A321. A gate when it touches a terminal', stand_l: 'Parking for wide bodies like the 787', cargo_m: 'Parking for smaller freighters. Needs a warehouse', cargo_l: 'Parking for 767 and 747 freighters. Needs a warehouse',
  pad: 'One helicopter at a time: air ambulance, private and sightseeing flights', heliport: 'Three spots, hangar and fuel. Brings the big crew helicopters too',
  ph_s: 'An owner keeps a small airplane here and pays by the night', ph_l: 'For an owner with a King Air or a big private jet',
  term_s: 'Passengers: 90 an hour. Brings a road to join yours to', term_m: 'Passengers: 320 an hour. Brings a road to join yours to', term_l: 'Passengers: 1,100 an hour, with customs. Brings its own road', concourse_s: 'Brick wing for the regional terminal, for more gates', concourse_c: 'Turns a corner in one sweep, gates on both sides', concourse_sc: 'The brick wing, curved', term_c: 'Passengers: 580 an hour. Brings a road on the inside of the curve', term_lc: 'Passengers: 1,500 an hour, with customs. Brings its own road', concourse_l: 'Passengers: 120 an hour, and gates for the biggest', concourse_lc: 'Passengers: 190 an hour, gates on both sides', apm: 'Trains to concourses that stand on their own', concourse: 'More gates, for the national and international terminals',
  tower: 'Up to 11 aircraft moving at once, not 2, and closer landings', deice: 'Goes over a taxiway. Trucks spray departures here, so gates stay free', base_m: 'Home of one of your own aircraft. The door needs a taxiway', base_l: 'Home of one of your wide bodies. The door needs a taxiway', lounge: 'Keeps the private ramps beside it for your own jets, at better fares. Needs a road', tower_l: '14 more moving at once, and close landings even in fog', fuel: 'Holds the fuel you sell to aircraft. Trucks start here', warehouse: 'Handles freight. Cargo stands need one', hangar: 'Keeps two aircraft of your own airline, and earns repair work', fire: 'Fire trucks and rescue. Bigger jets need it', snow: 'Plows the runways and de-ices aircraft',
  road: 'Joins terminals and parking to the highway', parking: 'Earns parking fees. 90 cars, needs a road', fbo: 'For private flyers. Stands within 8 tiles earn far more from them', parkade: 'Earns parking fees. 600 cars, needs a road', hotel: 'Earns from passengers staying over. Needs a road', corp: 'Rent from companies, more as the airport gets busier. Needs a road', station: 'Brings passengers by train. Counts as 900 parking spaces',
  taxi_g: 'Green lights down the middle. Drag over a plain one to light it', tarmac: 'Dark asphalt instead of concrete', brick: 'Red pavers for squares and forecourts', flowers: 'Rows of tulips in every colour', lawn: 'Grass mown in stripes',
  letters: 'Your airport code, big enough to read from the air', flags: 'Three tall flags in your colours', beacon: 'A turning light at night, white and green', prop: 'A great propeller on a stone', hill: 'For the people with long lenses', wtower: 'Checkered, so nobody flies into it', radar: 'A turning antenna, for looks', heli: 'An old one on a pad of its own, for looks', fount: 'A paved square with benches and blossom', globe: 'The world in steel, with an airliner around it',
  trees: 'Less noise for the neighbours, a little rating', park: 'A small garden, for looks', guardian: 'A retired jet on a pole. Spotters love it',
};
const HINT = {
  line: 'Drag on the map to lay it', runway: 'Drag it out any way you like, 20 to 72 tiles', rect: 'Drag over an area', place: 'Tap the map to place it',
  demolish: 'Tap or drag over what has to go', land: 'Tap a parcel outside your fence',
};
const WX = { rain: 'Rain moving in', snow: 'Snow moving in', fog: 'Fog rolling in', storm: 'Thunderstorm over the field. Nothing lands or takes off until it has passed.' };
const DEFAULTS = { volume: .5, music: .5, pauseAlerts: false, labels: true, news: true, sideways: false, tips: true, tipsSeen: [], welcomed: false };
const CATLABEL = { airfield: 'Airfield', stands: 'Stands', terminal: 'Terminal', services: 'Services', landside: 'Landside', decor: 'Scenery' };

export class UI {
  constructor(root, ctx) {
    this.root = root; this.ctx = ctx; this.tool = ctx.tool || { current: null, select() {}, rotate() {}, confirm() {}, cancel() {}, undo() {} }; this.audio = ctx.audio || null;
    this.settings = Object.assign({}, DEFAULTS, ctx.settings || {});
    this.panels = {
      flights: { title: 'Flight information', short: 'Flights', icon: 'flights', width: 600, build: b => flights(b, this), closed: () => { this.board = null; } },
      contracts: { title: 'Contracts', icon: 'contracts', width: 440, build: b => contracts(b, this) },
      airline: { title: 'Your airline', short: 'Airline', icon: 'airline', width: 460, build: b => airline(b, this) },
      finance: { title: 'Finance', icon: 'finance', width: 440, build: b => finance(b, this) },
      goals: { title: 'Goals', icon: 'goals', width: 400, build: b => goals(b, this) },
      upgrades: { title: 'Upgrades', icon: 'upgrades', width: 420, build: b => upgrades(b, this) },
      works: { title: 'Construction', icon: 'demolish', width: 420, build: b => works(b, this) },
      tower: { title: 'Tower', icon: 'tower', width: 400, build: b => towerPanel(b, this) },
      weather: { title: 'Weather', icon: 'weather', width: 400, build: b => weather(b, this) },
      log: { title: "Spotter's log", short: 'Spotting', icon: 'log', width: 440, build: b => log(b, this) },
      airports: { title: 'Airports', icon: 'globe', width: 400, build: b => airports(b, this) },
      settings: { title: 'Settings', icon: 'settings', width: 380, build: b => settings(b, this) },
    };
    this.panelIds = Object.keys(this.panels);
    this.panels.dev = { title: 'Dev menu', icon: 'upgrades', width: 460, build: b => dev(b, this) };
    this.panels.help = { title: 'How to play', icon: 'help', width: 420, build: b => help(b) };
    this.panels.menu = { title: 'Offices', icon: 'menu', build: b => menu(b, this) };
    this.trayCat = null; this.placement = null; this.queue = []; this.modal = null; this.acc = 0; this.pacc = 0; this.aacc = 0; this.real = 0; this.lastSpeed = 1; this.cashAt = 0; this.callT = 0; this.toasts = [];
    root.classList.add('ui'); root.setAttribute('lang', 'en-CA');
    this.buildTop(); this.buildTools(); this.buildPlace(); this.bay = new Bay(this); this.notices.prepend(this.bay.calls);
    this.winRoot = h('div', { class: 'wins' }); this.modalRoot = h('div', { class: 'modals' });
    root.append(this.mini, this.top, this.goal, this.notices, this.tray, this.placeEl, this.coach, this.bay.el, this.dock, this.tools, this.winRoot, this.modalRoot);
    this.wins = new Windows(this, this.winRoot);
    if (document.fonts && document.fonts.load) document.fonts.load("22px 'Jersey 15'").then(() => { this.cashW = 0; }, () => {}), ['900 30px', '700 15px'].forEach(f => document.fonts.load(f + " 'Playfair Display'").catch(() => {}));
    bindScroll(root); this.layout(); onView(() => this.layout());
    if (window.visualViewport) { // the keyboard rises from the bottom of the phone, which is the right of a turned stage
      const vv = window.visualViewport, f = () => { const typing = root.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), c = typing ? Math.max(0, Math.round((view.rot ? view.W : view.H) - vv.height - vv.offsetTop)) : 0; root.style.setProperty('--kb', (view.rot ? 0 : c) + 'px'); root.style.setProperty('--kr', (view.rot ? c : 0) + 'px'); };
      vv.addEventListener('resize', f); vv.addEventListener('scroll', f); root.addEventListener('focusin', f); root.addEventListener('focusout', () => setTimeout(f, 60));
    }
    this.tool.onChange = () => this.syncTool();
    this.listen();
    if (this.audio) { this.audio.setVolume(this.settings.volume); if (this.audio.setMusic) this.audio.setMusic(this.settings.music); }
    iconsReady().then(() => { clear(this.trayList); if (this.trayCat) this.fillTray(); this.pIc.__id = null; if (this.tool.current) this.paintPlace(); });
    this.numbers(); this.syncTool();
  }
  get game() { return this.ctx.game(); }

  // ---- building the chrome
  buildTop() {
    const cell = (c, fn, aria, ...k) => h('button', { type: 'button', class: 'cell ' + c, onclick: fn, 'aria-label': aria }, k);
    this.eCash = h('b'); this.eNet = h('small');
    this.eDay = h('small'); this.eTime = h('b'); this.eRate = h('b'); this.eWind = h('small');
    this.eArrow = h('i', { class: 'arrow', 'aria-hidden': 'true' }); this.eSeas = icon('spring', 28);
    this.bCash = cell('cash', () => this.toggle('finance'), 'Cash, open finance', this.eCash, this.eNet);
    this.bTime = cell('time', () => this.toggle('flights'), 'Time, open the flight board', this.eSeas, h('span', { class: 'dt' }, this.eDay, this.eTime));
    this.bRate = cell('rate', () => this.toggle('goals'), 'Rating, open goals', icon('star', 24), this.eRate);
    this.bWind = cell('wind', () => this.toggle('weather'), 'Wind, open weather', this.eArrow, this.eWind);
    this.spd = {}; const sp = h('div', { class: 'speeds', role: 'group', 'aria-label': 'Speed' });
    for (const [n, ic, t] of [[0, 'pause', 'Pause'], [1, 'play1', 'Normal speed'], [2, 'play2', 'Double speed'], [4, 'play4', 'Four times speed']]) {
      this.spd[n] = h('button', { type: 'button', class: 'sq s' + n, 'aria-label': t, title: t, onclick: () => this.speed(n === 0 && this.game.state.speed === 0 ? this.lastSpeed : n) }, icon(ic)); sp.append(this.spd[n]);
    }
    this.cycIc = icon('play1', 20); // the phone gets one button that steps 1, 2, 4
    this.cyc = h('button', { type: 'button', class: 'sq cyc', 'aria-label': 'Speed', onclick: () => { const s = this.game.state.speed; this.speed(s === 0 ? this.lastSpeed : s === 1 ? 2 : s === 2 ? 4 : 1); } }, this.cycIc, this.cycT = h('small', { text: '1x' })); sp.append(this.cyc);
    this.eName = h('b'); this.eClass = h('small');
    this.top = h('header', { class: 'top' }, h('div', { class: 'id' }, icon('terminal', 32), h('div', {}, this.eName, this.eClass)), this.bCash, this.bTime, this.bRate, this.bWind, sp);
    this.eGoal = h('span', { class: 'gt' }); this.goal = h('button', { type: 'button', class: 'goal', onclick: () => { const g = (this.game.state.goals || []).find(g => !g.done); if (g) this.goGoal(g); else this.toggle('goals'); }, 'aria-label': 'Current goal' }, icon('goals', 20), this.eGoal);
    this.alerts = h('div', { class: 'alerts' }); this.call = h('div', { class: 'callout', hidden: true, role: 'status' }, this.callT0 = h('span'), this.callB = btn('Plow', () => { show(this.call, false); if (this.callDo) this.callDo(); else this.plough(this.callR); }, { cls: 'primary' }), this.callC = btn('Keep topped up', () => { show(this.call, false); if (this.act('setAutoFuel', true).ok) this.toast('The tanks are kept topped up', 'good'); }));
    this.toastEl = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.notices = h('div', { class: 'notices' }, this.alerts, this.call, this.toastEl);
  }
  // The map alone: every panel steps aside until the corner button brings it back.
  setClean(on) {
    on = !!on && !this.desk; if (this.clean === on) return; this.clean = on; if (on) { this.openTray(null); if (this.tool.current) this.cancel(); } this.root.classList.toggle('clean', on); this.mini.hidden = !on; this.miniS = ''; screenFill(on);
  }
  buildTools() {
    const tb = (id, ic, label, fn, px = 32) => h('button', { type: 'button', class: 'tb t-' + id, onclick: fn, 'aria-label': label, title: label }, icon(ic, px), h('span', { text: label }));
    this.catB = {}; const cats = CATS.filter(c => !c[2]).map(([id], i) => (this.catB[id] = tb(id, id, CATLABEL[id], () => this.openTray(this.trayCat === id ? null : id)), this.catB[id].title = `${CATLABEL[id]} (${i + 1})`, this.catB[id]));
    this.bMenu = tb('menu', 'menu', 'Offices', () => this.toggle('menu')); this.mCount = h('span', { class: 'cnt', hidden: true }); this.bMenu.append(this.mCount);
    this.bDem = tb('dem', 'demolish', 'Demolish', () => this.pick('demolish'), 30); this.bLand = tb('land', 'land', 'Buy land', () => this.pick('land'), 30); this.bUndo = tb('undo', 'undo', 'Undo', () => this.undo(), 24);
    this.pal = h('div', { class: 'cats' }, cats, this.bMenu); this.tools = h('nav', { class: 'tools', 'aria-label': 'Tools' }, this.pal);
    this.bFull = tb('full', 'expand', 'Full view', () => this.setClean(true), 22); this.bArea = tb('area', 'area', 'Area map', () => { const A = this.ctx.area(); if (A.on) A.close(); else { this.openTray(null); if (this.tool.current) this.cancel(); this.wins.closeAll(); A.open(); } }, 30); this.bDev = h('button', { type: 'button', class: 'tb t-dev', 'aria-label': 'Dev menu', hidden: !this.settings.dev, onclick: () => this.toggle('dev') }, h('b', { text: 'DEV' })); this.dockIn = h('div', { class: 'dockin' }, this.bDev, this.bArea, this.bDem, this.bLand, this.bUndo, this.bFull); this.miniT = h('span', {}); this.mini = h('div', { class: 'mini', hidden: true }, this.miniT, tb('shrink', 'shrink', 'Show the panels', () => this.setClean(false), 22)); this.dock = h('div', { class: 'dock' });
    this.offB = {}; this.offices = h('div', { class: 'offices' }, this.panelIds.map(id => { const s = this.panels[id], b = tb('p-' + id, s.icon, s.short || s.title, () => this.toggle(id)); this.offB[id] = b; if (id === 'contracts') { this.oCount = h('span', { class: 'cnt', hidden: true }); b.append(this.oCount); } return b; }));
    this.trayBar = h('header', { class: 'wbar' }, this.trayIc = icon('airfield', 28), this.trayT = h('h2'), this.trayU = h('button', { type: 'button', class: 'wundo', hidden: true, onclick: () => { this.builtAt = -99; this.undo(); this.paintUndo(); } }, icon('undo', 20), h('span', { text: 'Undo' })), h('button', { type: 'button', class: 'wclose', 'aria-label': 'Close tray', onclick: () => this.openTray(null) }, icon('close')));
    this.trayList = h('div', { class: 'items' }); this.tray = h('section', { class: 'tray', hidden: true, 'aria-label': 'Build' }, this.trayBar, this.trayList);
    this.coach = h('aside', { class: 'coach', hidden: true });
  }
  buildPlace() {
    this.pIc = h('span', { class: 'pic' }); this.pT = h('b'); this.pC = h('span', { class: 'num pc' }); this.pR = h('p', { class: 'pr' });
    this.bOk = btn('Build', () => { if (this.placement && this.placement.wait) return this.tool.arm(); const was = this.tool.current, mv = this.tool.mv, r = this.tool.confirm(); this.afterBuild(was, r, mv); }, { cls: 'primary ok', icon: 'confirm' });
    this.bRot = btn('Rotate', () => this.tool.rotate(), { icon: 'rotate' }); this.bCan = btn('Clear', () => this.cancel(), { icon: 'clear' });
    // a taxiway is drawn with square corners or on the slant: a switch, not a turn
    const way = (n, ic, t) => h('button', { type: 'button', class: 'segb', 'aria-label': t, title: t, onclick: () => { if ((this.tool.rot || 0) % 2 !== n) this.tool.rotate(); this.paintPlace(); } }, icon(ic, 22), h('span', { text: t }));
    this.segB = [way(0, 'corner', 'Square corners'), way(1, 'slant', 'Diagonal')]; this.seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'How the taxiway runs' }, this.segB);
    this.pBtns = h('div', { class: 'pbtns' }, this.bOk, this.seg, this.bRot, this.bCan);
    this.pB = h('button', { type: 'button', class: 'pback', onclick: () => this.backToList() }, icon('back', 22), this.pBT = h('span')); this.pX = btn('Done', () => this.putAway(), { cls: 'pdone' });
    this.pU = h('button', { type: 'button', class: 'pback pundo', 'aria-label': 'Undo the last job', hidden: true, onclick: () => { this.builtAt = -99; this.undo(); this.paintUndo(); } }, icon('undo', 20), h('span', { text: 'Undo' }));
    this.placeEl = h('section', { class: 'place', hidden: true, 'aria-label': 'Placement' }, h('div', { class: 'ph' }, this.pB, this.pIc, h('div', { class: 'grow' }, h('div', { class: 'pl' }, this.pT, this.pC), this.pR), this.pU, this.pX), this.pBtns);
  }
  insets() { // notch and home bar, in stage pixels
    const p = this.probe || (this.probe = this.root.appendChild(h('div', { class: 'probe' }))), c = getComputedStyle(p), f = k => parseFloat(c['padding' + k]) || 0; return { t: f('Top'), r: f('Right'), b: f('Bottom'), l: f('Left') };
  }
  layout() {
    const m = view.mode, d = m === 'desk', was = this.mode; this.mode = m; this.desk = d; this.land = m === 'land'; this.root.dataset.layout = m;
    cls(this.root, 'wide', view.W >= 560); cls(this.root, 'roomy', view.W >= 720); cls(this.root, 'tiny', view.W < 360); if (d && this.clean) this.setClean(false); if (this.land) cls(this.root, 'roomy', view.W - this.insets().l - this.insets().r >= 720);
    if (d) this.tools.append(this.dockIn, this.offices); else { this.dock.append(this.dockIn); this.offices.remove(); }
    if (this.land) { this.top.insertBefore(this.goal, this.top.querySelector('.speeds')); } else { this.root.insertBefore(this.goal, this.notices); }
    this.pal.append(this.bMenu); // Offices stays last in the menu whichever way the phone is held
    if (was !== m) { clear(this.trayList); if (this.trayCat) this.fillTray(); }
    if (d && this.wins.get('menu')) this.wins.close('menu');
    this.wins.relayout();
  }

  // ---- input
  listen() {
    this.root.addEventListener('pointerdown', e => { if (this.audio) this.audio.unlock(); if (e.target.closest('button,label.toggle')) this.sound('click'); });
    addEventListener('pointerdown', () => this.audio && this.audio.unlock(), { capture: true });
    // a pressed button must not keep the space bar
    this.root.addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail > 0 && document.activeElement === b) b.blur(); });
    this.root.addEventListener('contextmenu', e => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
    addEventListener('keydown', e => this.key(e));
  }
  key(e) {
    const t = e.target, typing = t && (t.isContentEditable || (t.tagName === 'INPUT' && !/^(range|checkbox)$/.test(t.type)) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (this.modal) { if (e.key === 'Escape' && this.modal.fold) { e.preventDefault(); this.modal.fold(); } return; }
    if (typing) { if (e.key === 'Escape') t.blur(); return; }
    if (!e.key) return; if (e.metaKey || e.ctrlKey || e.altKey) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); } return; }
    const k = e.key.toLowerCase(); if (e.repeat && k !== 'r') return;
    if (k === ' ' && t && t.tagName === 'BUTTON') return;
    if (k >= '1' && k <= '6') this.openTray(CATS[+k - 1][0]);
    else if (k === 'escape') this.escape(); else if (k === 'enter') { if (!this.placement || (t && t.tagName === 'BUTTON')) return; if (!this.bOk.disabled) this.bOk.click(); } else if (k === 'r') { if (!this.tool.current) return; this.tool.rotate(); }
    else if (k === ' ') this.speed(this.game.state.speed ? 0 : this.lastSpeed);
    else if (k === 'x') this.pick('demolish'); else if (k === 'z') this.undo();
    else if (k === 'f') this.toggle('flights'); else if (k === 'c') this.toggle('contracts'); else if (k === 'm') this.toggle('finance');
    else return;
    e.preventDefault();
  }
  escape() {
    if (this.placement || this.tool.current) this.cancel(); else if (this.trayCat) this.openTray(null);
    else { const w = this.wins.top(); if (w) this.wins.done(w.id); }
  }
  putAway() { this.tool.cancel(); if (this.tool.current) this.tool.select(null); this.syncTool(); }
  // from the thing being placed back to the list it came from
  backToList() { const I = ITEMS[this.tool.current], mv = this.tool.mv; this.putAway(); if (mv) this.inspectObject(mv); else if (I) this.openTray(menuOf(I), true); }
  thingName(id) { const o = (this.game.state.objects || {})[id]; return !o ? 'it' : o.code ? (isHangar(o) ? 'Hangar ' : 'Stand ') + o.code : (ITEMS[o.type] || {}).name || o.type; }
  afterBuild(id, r, mv) {
    if (!r) return; if (r.ok === false) return this.toast(r.reason || 'Not possible here', r.same ? 'info' : 'bad'); if (mv) { this.toast(`${this.thingName(mv)} moved`, 'good'); return; } this.builtAt = this.real; this.paintUndo();
    if (!this.desk && !this.tool.current && ITEMS[id]) this.openTray(menuOf(ITEMS[id]), true); // placed one: the list is where the next one starts
  }
  paintUndo() { const on = this.real - (this.builtAt == null ? -99 : this.builtAt) < 50, i = this.game && this.game.undoInfo ? this.game.undoInfo() : null; show(this.trayU, on && i); show(this.pU, on && i && !this.placement); const t = i ? i.text + (i.cash ? ', ' + (i.cash > 0 ? moneyS(i.cash) + ' back' : 'costs ' + moneyS(-i.cash)) : '') : 'Nothing to undo'; if (this.undoT !== t) { this.undoT = t; for (const b of [this.trayU, this.pU, this.bUndo]) { b.title = t; b.setAttribute('aria-label', t); } } }
  cancel() { if (this.placement) this.tool.cancel(); else { this.tool.select(null); } this.syncTool(); }
  // Back after a while: what the airport earned meanwhile.
  whileAway(r) {
    if (this.awayBox) this.awayBox.remove(); const m = Math.round(r.hours * 60), t = m < 60 ? m + ' minutes' : r.hours < 48 ? Math.round(r.hours) + (Math.round(r.hours) === 1 ? ' hour' : ' hours') : Math.round(r.hours / 24) + ' days'; this.sound('cash');
    this.awayBox = h('div', { class: 'callout', role: 'status' }, h('span', { text: 'While you were away for ' + t + ', the airport earned ' + moneyS(r.amount) + (r.full ? '. It earns for up to ' + r.paid + ' hours at a time.' : '.') }), btn('OK', () => this.awayBox.remove(), { cls: 'primary' })); this.notices.prepend(this.awayBox); const b = this.awayBox; setTimeout(() => b.remove(), 30000);
  }
  // A newer version of the game is on the phone already: one tap saves and starts it.
  newVersion() {
    if (this.fresher) return; const go = btn('Update', async () => { go.disabled = true; let r = false; try { r = await this.ctx.saveNow(); } catch (_) { /* said below */ } if (r === false) { go.disabled = false; this.toast('Could not save, so nothing was changed', 'bad'); return; } location.reload(); }, { cls: 'primary' });
    this.fresher = h('div', { class: 'callout', role: 'status' }, h('span', { text: 'A new version is ready' }), go, btn('Later', () => this.fresher.remove())); this.notices.prepend(this.fresher);
  }
  undo() { const r = this.tool.undo(); if (r && r.ok === false) this.toast(r.reason || 'Nothing to undo', 'bad'); else if (r && r.cancelled) this.toast(r.name + ': called off', 'good'); else if (r && r.ok) this.toast(r.name ? r.name[0].toUpperCase() + r.name.slice(1) + ' is back' + (r.refund < 0 ? ', ' + moneyS(-r.refund) + ' paid back' : '') : r.item === 'land' ? 'Land given back, ' + moneyS(r.refund) + ' returned' : 'Undone' + (r.refund ? ', ' + moneyS(r.refund) + ' back' : ''), 'good'); }

  // ---- commands
  act(name, ...a) {
    let r; try { r = this.ctx.act(name, ...a); } catch (err) { console.error(err); r = { ok: false, reason: 'That did not work' }; }
    if (r == null) r = { ok: true };
    if (r.ok === false) { this.toast(r.reason || 'Not possible right now', 'bad'); this.sound('error'); }
    this.acc = 1; return r;
  }
  sound(n, at) { if (this.audio) this.audio.play(n, at); }
  setSetting(k, v) { this.settings[k] = v; if (this.ctx.setSetting) this.ctx.setSetting(k, v); if (k === 'volume' && this.audio) this.audio.setVolume(v); if (k === 'music' && this.audio && this.audio.setMusic) this.audio.setMusic(v); if (k === 'tips' && v) this.setSetting('tipsSeen', []); if (k === 'tips' && !v) show(this.coach, false); }
  setDev(on) { this.setSetting('dev', !!on); show(this.bDev, on); if (!on) { this.wins.close('dev'); if (this.game.state.speed > 4) this.speed(1); } this.toast(on ? 'Dev mode is on. The DEV button opens its menu.' : 'Dev mode is off', 'good'); }
  speed(n) { if (n) this.lastSpeed = n; this.act('setSpeed', n); this.numbers(); }
  open(id) {
    if (id === 'route' || !this.panels[id]) return;
    if (!this.desk) { this.openTray(null); if (this.tool.current && id !== 'inspect') this.tool.select(null); }
    this.wins.show(id, this.panels[id]);
  }
  openAirline(tab) { this.airlineTab = tab; if (this.wins.get('airline')) this.reopen('airline'); else this.open('airline'); }
  toggle(id) { const w = this.wins.get(id); if (w && (!this.desk || w === this.wins.top())) this.wins.close(id); else this.open(id); }
  reopen(id) { this.wins.rebuild(id); }
  refresh() { for (const w of this.wins.open.values()) if (w.update) w.update(true); this.numbers(); }
  onWindows() {
    if (!this.wins) return; const n = this.wins.open.size; cls(this.root, 'sheet', n > 0 && !this.desk);
    if (this.offB) for (const k in this.offB) cls(this.offB[k], 'on', this.wins.get(k));
    cls(this.bMenu, 'on', !this.desk && n && (this.wins.get('menu') || [...this.wins.open.values()][0].trail.some(q => q.id === 'menu')));
  }

  // ---- build tray and tools
  areaChanged(on) { setIcon(this.bArea.querySelector('.ic'), on ? 'airfield' : 'area'); this.bArea.setAttribute('aria-label', on ? 'Back to the airport' : 'Area map'); this.bArea.title = on ? 'Back to the airport' : 'Area map'; }
  areaBox() { const f = el => { const r = rect(el); return r; }, b = this.desk ? view.H - 14 : view.mode === 'land' ? view.H - 14 : f(this.tools).top - 12, l = this.desk || view.mode === 'land' ? f(this.tools).right + 14 : 14; return { l, b }; }
  openTray(cat, keep, item) {
    if (cat) this.ctx.area().close();
    if (cat && !this.desk) this.wins && this.wins.closeAll();
    if (cat && this.tool.current) { this.tool.select(null); }
    this.trayCat = cat; show(this.tray, cat); cls(this.root, 'trayopen', cat);
    const tab = c => (CATS.find(q => q[0] === c) || [])[2] || c; for (const k in this.catB) cls(this.catB[k], 'on', k === tab(cat) || (!cat && this.tool.current && ITEMS[this.tool.current] && tab(menuOf(ITEMS[this.tool.current])) === k));
    if (cat) { setIcon(this.trayIc, cat); set(this.trayT, CATS.find(c => c[0] === cat)[1]); this.fillTray(); this.paintUndo(); const at = keep && this.trayAt && this.trayAt[0] === cat ? this.trayAt : [cat, 0, 0]; this.trayList.scrollLeft = at[1]; this.trayList.scrollTop = at[2]; this.nudge(); for (const n of this.trayList.children) cls(n, 'want', n.item === item); if (item) { const n = [...this.trayList.children].find(n => n.item === item); if (n) n.scrollIntoView({ block: 'center', inline: 'center' }); } }
  }
  fillTray() {
    const s = this.game.state, F = era.id ? null : FAMILIES[this.trayCat], L = F ? F.flatMap(([t, l]) => [['> ' + t], ...l.map(id => [id, ITEMS[id]])]) : Object.entries(ITEMS).filter(([, i]) => menuOf(i) === this.trayCat && !i.off); const sub = !era.id && CATS.find(c => c[2] === this.trayCat); if (sub) L.unshift(['@' + sub[0], { name: sub[1], sub: sub[0] }]);
    keyed(this.trayList, L, e => era.id + e[0], ([id, I]) => {
      if (!I) { const n = h('h3', { class: 'fam' }, h('span', { text: id.slice(2) })); n.item = null; return n; }
      if (I.sub) { const n = h('button', { type: 'button', class: 'item', onclick: () => this.openTray(I.sub) }, h('span', { class: 'pic' }, h('span', { class: 'sprite' }, drawPlane('dc3', 96, 48, { c1: '#7a8794', c2: '#b3292c' }))), h('span', { class: 'itx' }, h('b', { text: I.name }), h('span', { class: 'ds', text: 'Fill a ramp with airplanes on display, from a Skyhawk to a 747' }), h('span', { class: 'side' }, h('span', { class: 'price', text: 'Show all' })))); n.item = id; return n; }
      const pr = h('span', { class: 'price' }), lk = h('span', { class: 'lk' }), sz = I.arc ? 'curved' : I.tool === 'place' ? `${I.w} by ${I.h}` : 'a tile';
      const n = h('button', { type: 'button', class: 'item', onclick: () => { if (I.still && !I.open && !this.game.state.spotted[I.still]) { this.toast(`Once a ${I.name} has landed here, you can park one`, 'info'); this.sound('error'); return; } if (s && this.game.state.level < I.lvl) { this.toast(`${I.name} opens at class ${I.lvl}, ${LEVELS[I.lvl].name.toLowerCase()}`, 'info'); this.sound('error'); return; } this.pick(id); } },
        h('span', { class: 'pic' }, this.itemPic(id, 96), lk), h('span', { class: 'itx' }, h('b', { text: I.name }), h('span', { class: 'ds', text: this.desk ? I.desc : I.short || SHORT[id] || (I.still ? AIRCRAFT[I.still].cls : I.desc) }), h('span', { class: 'side' }, pr, h('small', { text: sz }))));
      lk.append(icon('lock', 20)); n.pr = pr; n.lk = lk; n.item = id; return n;
    }, (n, [, I]) => { if (!I || I.sub) return; const un = I.still && !I.open && !s.spotted[I.still], lock = un || s.level < I.lvl; cls(n, 'locked', lock); show(n.lk, lock); set(n.pr, un ? 'Not seen yet' : lock ? LEVELS[I.lvl].short : moneyS(I.cost)); cls(n, 'poor', !lock && s.cash < I.cost); });
  }
  // a build picture: the rendered card, else the game's own sprite, else the plain icon
  itemPic(id, w) {
    id = era.pics[id] || id;
    const I = ITEMS[id]; if (I && I.still) { const [a, b] = showColours(I.still); return h('span', { class: 'sprite' }, drawPlane(I.still, w, Math.round(w * .5), { c1: a, c2: b })); }
    if (!hasIcon('item_' + id)) try { const k = this.ctx.itemIcon && this.ctx.itemIcon(id, w, Math.round(w * .68)); if (k) return h('span', { class: 'sprite' }, k); } catch (_) { /* fall through */ }
    return icon('item_' + id, hasIcon('item_' + id) ? w : Math.round(w * .5));
  }
  // a small push the first time a list runs past the edge, so nobody misses the rest
  nudge() { const L = this.trayList, more = L.scrollWidth > L.clientWidth + 8 || L.scrollHeight > L.clientHeight + 8; cls(this.tray, 'more', more); }
  pick(id) {
    if (this.ctx.area) this.ctx.area().close();
    if (this.tool.current === id) { this.tool.select(null); this.syncTool(); return; }
    if (!this.desk) this.wins.closeAll(); this.trayAt = [this.trayCat, this.trayList.scrollLeft, this.trayList.scrollTop];
    this.openTray(null); this.tool.select(id); this.syncTool();
  }
  syncTool() {
    const c = this.tool.current || null; cls(this.bDem, 'on', c === 'demolish'); cls(this.bLand, 'on', c === 'land');
    const tab = c => (CATS.find(q => q[0] === c) || [])[2] || c; for (const k in this.catB) cls(this.catB[k], 'on', k === tab(this.trayCat) || (c && ITEMS[c] && tab(menuOf(ITEMS[c])) === k));
    if (!c) this.placement = null; else if (this.trayCat) this.openTray(null);
    this.paintPlace();
  }
  setPlacement(p) { this.placement = p || null; this.paintPlace(); }
  paintPlace() {
    const p = this.placement, id = (p && p.item) || this.tool.current; show(this.placeEl, id); cls(this.root, 'placing', !!p); cls(this.root, 'armed', !!id); if (!id) return;
    const I = ITEMS[id], dem = id === 'demolish', land = id === 'land', r = p && p.res; show(this.coach, false);
    if (this.pIc.__id !== id) { this.pIc.__id = id; this.pIc.replaceChildren(I ? this.itemPic(id, 60) : icon(id, 40)); }
    const mv = (p && p.moving) || (I && this.tool.mv) || 0, way = !!(I && I.tool === 'line' && I.rots === 2), dir = (this.tool.rot || 0) % 2; show(this.seg, way); if (way) this.segB.forEach((b, i) => { cls(b, 'on', i === dir); b.setAttribute('aria-pressed', i === dir); });
    show(this.pB, I); if (mv) { set(this.pBT, 'Back'); this.pB.setAttribute('aria-label', 'Back to ' + this.thingName(mv)); } else if (I) { const c = CATS.find(c => c[0] === menuOf(I))[1]; set(this.pBT, c); this.pB.setAttribute('aria-label', 'Back to ' + c.toLowerCase()); } set(this.pT, mv ? 'Moving ' + this.thingName(mv) : dem ? 'Demolish' : land ? 'Buy land' : I ? I.name : id);
    cls(this.placeEl, 'full', !!p || way); set(this.pX.lastChild, mv ? 'Cancel' : 'Done'); show(this.pBtns, p || way); show(this.bOk, p); cls(this.pBtns, 'way', way); cls(this.pBtns, 'pre', !p); this.paintUndo();
    if (!p) { show(this.bRot, false); show(this.bCan, false); set(this.pC, I ? moneyS(I.cost) + (I.tool === 'place' ? '' : ' a tile') : ''); const t = dem ? HINT.demolish : land ? HINT.land : HINT[I ? I.tool : 'place']; set(this.pR, (I && SHORT[id] && I.tool === 'place' ? SHORT[id] + '. ' : '') + t + (!this.desk && t.startsWith('Drag') ? '. Two fingers pan' : '')); cls(this.pR, 'no', false); return; }
    const ok = !!(r && r.ok), cost = r && r.cost, v = r && r.preview;
    set(this.pC, dem ? (cost < 0 ? moneyS(-cost) + ' back' : cost > 0 ? moneyS(cost) : '') : cost != null ? moneyS(cost) : '');
    let t = '';
    if (!ok) t = (r && r.reason) || 'Not here';
    else if (v) t = [v.names && 'Runway ' + (Array.isArray(v.names) ? v.names.join('/') : v.names), r.w && I && I.tool === 'runway' && Math.round(r.len || Math.max(r.w, r.h)) + ' tiles, ' + rwyFt(r.len || Math.max(r.w, r.h)), v.gate && 'Gate with a jet bridge', v.ramps !== undefined && (v.ramps ? (v.ramps === 1 ? '1 private ramp becomes yours' : v.ramps + ' private ramps become yours') : 'No private ramp within 7 tiles yet'), v.nogate, v.kerb && (v.kerb.joined ? 'Connected, its own road comes with it' : 'Its own road comes with it. Join yours to it anywhere'), !v.kerb && v.connects === true && (v.spur ? 'Connected, with ' + (v.spur.n === 1 ? 'a bit' : v.spur.n + ' tiles') + ' of taxiway' : 'Connected'), !v.kerb && v.connects === false && (v.why ? v.why : isHangar(I) ? 'No taxiway at the door yet' : I && I.size ? 'No taxiway behind the tail yet' : 'Not connected yet')].filter(Boolean).join('. ');
    if (ok && dem && r.names && r.names.length) t = 'Comes down: ' + (r.names.length > 3 ? r.names.slice(0, 2).join(', ') + ' and ' + (r.names.length - 2) + ' more' : r.names.join(', '));
    if (!t) t = dem ? 'This comes down' : land ? 'More room to be ambitious in' : 'Drag to adjust';
    if (dem && r && r.jobs && !(r.count > 0)) t = r.jobs === 1 ? 'Takes one planned job off the list' : 'Takes ' + r.jobs + ' planned jobs off the list';
    if (p.wait) t = r.queue ? 'The crews build it once the old things here are gone' : r.split ? t : t + '. The crews start as soon as it is clear';
    const cut = dem && r && (ok || p.wait) ? this.game.strandText(r.cut) : ''; if (cut) t = cut + ' ' + t;
    set(this.pR, t); cls(this.pR, 'no', !!cut || !ok && !(r && r.same) && !p.wait);
    set(this.bOk.lastChild, p.wait ? 'Add to queue' : mv ? 'Move here' : dem ? 'Demolish' : land ? 'Buy' : cost != null && ok ? 'Build ' + moneyS(cost) : 'Build'); this.bOk.disabled = !ok && !p.wait; const turn = !way && (p.canRotate != null ? p.canRotate : I && I.rots > 1), wipe = !this.desk && (dem || (I && I.tool !== 'place')); show(this.bRot, turn); show(this.bCan, wipe); cls(this.pBtns, 'one', !turn && !wipe); cls(this.pBtns, 'two', !turn !== !wipe); cls(this.bOk, 'danger', dem);
  }

  // ---- per frame
  frame(dt) {
    this.real += dt; this.acc += dt; this.pacc += dt; this.aacc += dt;
    if (!this.started) { this.started = true; if (this.ctx.firstRun !== undefined ? this.ctx.firstRun : !this.settings.welcomed) this.showWelcome(); }
    if (this.acc >= .25) { this.acc = 0; this.numbers(); if (this.trayCat && this.real - (this.trayT0 || 0) > 1) { this.trayT0 = this.real; this.fillTray(); } this.paintUndo(); this.expire(); }
    this.bay.frame(dt); if (this.pacc >= .3) { this.pacc = 0; this.wins.update(); this.route(); if (this.fronted && !this.wins.get('inspect')) this.front({}); }
    if (this.board && this.board.el.isConnected && this.board.frame(dt)) { if ((this.flapT = (this.flapT || 0) - dt) <= 0) { this.flapT = .07; this.sound('flap'); } }
    if (this.aacc >= 1) { this.aacc = 0; const s = this.game.state; if (this.audio && this.audio.setAmbience) this.audio.setAmbience({ weather: s.weather, time: s.time, paused: s.speed === 0, season: seasonOf(s).key }); if (era.id && !this.game.x.told) { this.game.x.told = era.id; this.chapter(false); } this.tips(); this.watchPloughs(s); if (this.lvlEv && this.real - this.lvlAt > .5) this.levelPaper(); this.nextModal(); }
  }
  numbers() {
    const s = this.game && this.game.state; if (!s) return;
    { // measure once per layout: how many digits fit
      const w = this.bCash.clientWidth; if (w !== this.cashW && w) { this.cashW = w; const f = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(this.eCash); f.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const pc = getComputedStyle(this.bCash), pad = parseFloat(pc.paddingLeft) + parseFloat(pc.paddingRight); this.cashN = Math.floor((w - pad) / (f.measureText('$888,888,888').width / 12)); }
      set(this.eCash, cashText(s.cash, this.cashN || 10)); } cls(this.bCash, 'neg', s.cash < 0);
    if (this.clean) { const t = cashText(s.cash, 9) + '  ' + clock(s.time); if (t !== this.miniS) set(this.miniT, this.miniS = t); }
    const y = s.stats && s.stats.today; let net = 0; if (y && y.incomeTotal != null) net = y.incomeTotal - ((y.income || {}).grants || 0) - y.expenseTotal; else if (y) { const f = v => typeof v === 'number' ? v : Object.values(v || {}).reduce((a, b) => a + b, 0); net = f(y.income) - Math.abs(f(y.expense)); }
    set(this.eNet, (net > 0 ? '+' : '') + moneyS(net) + ' today'); cls(this.eNet, 'down', net < 0);
    { const q = seasonOf(s); set(this.eDay, q.show ? 'Airshow' : `${q.name} ${q.day}`); setIcon(this.eSeas, q.key); const t = q.show ? `Airshow day, ${q.name}, year ${q.year}` : `${q.name}, day ${q.day} of ${q.days}, ${era.id ? eraYear(q) : 'year ' + q.year}`; if (this.qt !== t) { this.qt = t; this.bTime.title = t; this.bTime.setAttribute('aria-label', t + ', open the flight board'); } } set(this.eTime, clock(s.time)); set(this.eRate, Math.round(s.rating));
    const w = s.weather; if (w) {
      // the arrow lies on the map: compass headings projected the way the ground is
      const a = w.windDir * Math.PI / 180, dx = -Math.sin(a), dy = Math.cos(a), ang = Math.atan2((dx + dy) * .5, dx - dy) * 180 / Math.PI;
      sty(this.eArrow, 'transform', `rotate(${ang.toFixed(0)}deg)`); cls(this.eArrow, 'calm', w.windKt < 1);
      set(this.eWind, w.windKt < 1 ? 'Calm' : `${p3(wind10(w.windDir + (w.rot || 0)))}/${Math.round(w.windKt)}`); const t = `${kindName(w.kind)}, wind ${w.windKt < 1 ? 'calm' : `from ${p3(wind10(w.windDir + (w.rot || 0)))} at ${Math.round(w.windKt)} knots`}`; if (this.wt !== t) { this.wt = t; this.bWind.title = t; this.bWind.setAttribute('aria-label', t + ', open weather'); }
    }
    if (s.speed) this.lastSpeed = s.speed; for (const k in this.spd) cls(this.spd[k], 'on', +k === s.speed); setIcon(this.cycIc, 'play' + Math.min(4, s.speed || this.lastSpeed)); set(this.cycT, (s.speed || this.lastSpeed) + 'x'); { const t = `Speed ${s.speed || this.lastSpeed} times, tap to change`; if (this.cyc.__a !== t) { this.cyc.__a = t; this.cyc.setAttribute('aria-label', t); } } cls(this.cyc, 'on', s.speed > 0);
    set(this.eName, s.name); set(this.eClass, `${s.icao}, ${era.id ? eraYear(seasonOf(s)) : LEVELS[s.level] ? LEVELS[s.level].name.toLowerCase() : ''}`); for (const k in this.offB) show(this.offB[k], !era.off.includes(k));
    const g = (s.goals || []).find(g => !g.done); set(this.eGoal, g ? g.text + (g.target > 100 ? `, ${Math.floor(Math.min(1, g.value / g.target) * 100)}%` : g.target > 1 ? ` (${Math.floor(Math.min(g.value, g.target))} of ${g.target})` : '') : 'All goals met');
    const o = (s.offers || []).length; for (const c of [this.mCount, this.oCount]) { show(c, o); set(c, o); }
    this.paintAlerts((s.advice || []).filter(a => !/^(snowed|plough)/.test(a.id) && !(a.id === 'twsnow' && a.sev === 'bad')));
  }
  paintAlerts(A) {
    const kinds = new Map(); for (const a of A) { const k = a.id.replace(/\d+$/, ''), l = kinds.get(k); if (l) l.push(a); else kinds.set(k, [a]); } const L = [...kinds].map(([k, l]) => ({ id: k, sev: l.some(a => a.sev === 'bad') ? 'bad' : 'warn', text: l[0].text, all: l })).sort((a, b) => (b.sev === 'bad') - (a.sev === 'bad')), S = Object.values(this.game.state.objects || {}).filter(r => r.type === 'runway' && r.snowed && (r.plough || 'none') === 'none'), max = this.desk ? 6 : this.land ? 3 : 4, vis = L.slice(0, L.length > max ? max - 1 : max), more = L.length - vis.length;
    const list = (this.game.x.closed ? [{ k: 'closed', c: 1 }] : []).concat(S.length ? S.slice(0, 1).map(r => ({ k: 'snow' + r.id, r })) : this.game.taxiShut() ? [{ k: 'snowtw', r: null, tw: 1 }] : [], (this.game.x.orders || []).length ? [{ k: 'works', w: this.game.x.orders.length }] : [],vis.map(a => ({ k: 'a' + a.id, a }))); if (more) list.push({ k: 'more', n: more });
    keyed(this.alerts, list, x => x.k, x => {
      if (x.k === 'more') { const n = h('button', { type: 'button', class: 'abtn', 'aria-label': 'More alerts', onclick: () => this.open('goals') }, h('b')); return n; }
      if (x.w) { const n = h('button', { type: 'button', class: 'abtn wbtn', onclick: () => this.open('works') }, icon('demolish', 28)); n.b = h('span', { class: 'cnt' }); n.append(n.b); return n; }
      if (x.c) { const t = h('span', {}), n = h('div', { class: 'schip', role: 'status' }, h('button', { type: 'button', class: 'schipt', onclick: () => this.open('works') }, t), btn('Open', () => { if (this.act('setClosed', false).ok) this.toast('Open again', 'good'); }, { cls: 'primary' })); n.t = t; return n; }
      if (x.tw) { const t = h('span', {}), p = btn('Plow', () => this.sweep(), { cls: 'primary' }), n = h('div', { class: 'schip', role: 'status' }, icon('plough', 32), t, p); n.t = t; n.p = p; return n; }
      if (x.r) { const id = x.r.id, t = h('span', {}), p = btn('Plow', () => this.plough(id), { cls: 'primary' }), n = h('div', { class: 'schip', role: 'status' }, icon('plough', 32), t, p); n.t = t; n.p = p; return n; }
      const ic = icon('warn', 26), c = h('span', { class: 'cnt' }), n = h('button', { type: 'button', class: 'abtn', onclick: () => { const l = n.a.all; n.i = ((n.i ?? -1) + 1) % l.length; this.jump(l[n.i], l.length > 1 ? n.i + 1 + ' of ' + l.length + '. ' : ''); } }, ic, c); n.ic = ic; n.c = c; return n;
    }, (n, x) => { if (x.k === 'more') set(n.firstChild, '+' + x.n); else if (x.w) { set(n.b, x.w); n.setAttribute('aria-label', x.w + ' construction jobs waiting'); } else if (x.c) { const C = this.game.x.closed, k = this.game.state.aircraft.filter(a => a.visible && !a.inH).length; set(n.t, C && C.clear ? 'Closed, field is clear' : 'Closed, ' + k + ' still to leave'); } else if (x.tw) { set(n.t, 'The taxiways are snowed in'); const c = this.game.sweepCost(); set(n.p.lastChild, c ? 'Plow ' + moneyS(c) : 'Plow'); } else if (x.r) { set(n.t, `${(x.r.names || []).join('/')} is snowed in`); const c = this.ploughCost(x.r.id); set(n.p.lastChild, c ? 'Plow ' + moneyS(c) : 'Plow'); } else { n.a = x.a; show(n.c, x.a.all.length > 1); set(n.c, x.a.all.length); setIcon(n.ic, x.a.sev === 'bad' ? 'bad' : 'warn'); if (n.__l !== x.a.text) { n.__l = x.a.text; n.setAttribute('aria-label', x.a.text); n.title = x.a.text; } } });
  }
  // ---- snow clearing
  ploughCost(id) { try { return (this.game.ploughCost && this.game.ploughCost(id)) || 0; } catch (_) { return 0; } }
  plough(id) {
    if (typeof this.game.plough !== 'function') return this.toast('No plow crews yet', 'info');
    const r = this.act('plough', id); if (r.ok) { this.sound('plough'); this.toast(r.cost ? `Contractor on the way, ${moneyS(r.cost)}` : 'Plow crew on the way', 'good'); } this.refresh(); return r;
  }
  sweep() { const r = this.act('sweep'); if (r.ok) { this.sound('plough'); this.toast(r.cost ? `Contractor on the way, ${moneyS(r.cost)}` : 'Plow crew on the way', 'good'); } this.refresh(); return r; }
  watchPloughs(s) { // once a second
    const W = this.ploughing || (this.ploughing = {}); for (const id in s.objects) { const o = s.objects[id]; if (o.type !== 'runway') continue; const on = o.plough === 'working'; if (on && s.speed) this.sound('plough', { x: o.x + o.w / 2, y: o.y + o.h / 2 }); if (W[id] && !on && !o.snowed) this.toast(`Runway ${(o.names || []).join('/')} is clear`, 'good'); W[id] = on; }
  }
  jump(a, lead = '') { if (!a) return; if (a.x != null && a.y != null) this.ctx.focus(a.x, a.y); set(this.callT0, lead + a.text); this.callFuel(a); { const m = /^(?:rwsnow|snowed)(\d+)$/.exec(a.id); this.callR = m ? +m[1] : 0; if (m) set(this.callB.lastChild, 'Plow'); show(this.callB, m || this.callDo); } show(this.call, true); this.callT = this.real + (this.callDo ? 12 : 6); if (!this.desk) this.wins.closeAll(); }
  // what can be done about it on the spot: a button in the note itself
  callFuel(a) {
    const F = this.game.state.fuel, room = Math.floor(F.cap - F.tonnes); this.callDo = null; const say = (t, f) => { this.callDo = f; set(this.callB.lastChild, t); };
    if (a.id === 'fuel' && room >= 1) { say('Fill, ' + moneyS(room * F.price), () => { if (this.act('buyFuel', room).ok) { this.sound('cash'); this.toast('The tanks are full', 'good'); } }); show(this.callC, !F.auto); } else show(this.callC, false);
    if (a.id === 'crowd' || a.id === 'crew') say('Upgrades', () => this.open('upgrades')); else if (a.id === 'hap' || a.id === 'over') say('Contracts', () => this.open('contracts')); else if (a.id === 'dusk' || a.id === 'ils') say('Upgrades', () => this.open('upgrades')); else if (a.id === 'nofuel' || a.id === 'tower' || a.id === 'snow') say('Build', () => this.openTray('services', false, a.id === 'nofuel' ? 'fuel' : a.id === 'tower' ? 'tower' : 'snow')); else if (a.id === 'noterm') say('Build', () => this.openTray('terminal', false, 'term_s')); else if (a.id === 'twsnow') { const c = this.game.sweepCost(); say(c ? 'Plow ' + moneyS(c) : 'Plow', () => this.sweep()); } else if (a.id === 'hold') say('Build', () => this.openTray('stands', false, 'stand_m'));
  }
  // a goal opens the place where it is done
  goGoal(g) {
    if (g.cat) { if (g.cat === 'contracts') this.open('contracts'); else this.openTray(g.cat, false, g.item); return; }
    const T = { stand: ['stands', 'stand_m'], link: ['airfield', 'taxi'], exits: ['airfield', 'taxi'], longer: ['airfield', 'runway'], long20: ['airfield', 'runway'], two: ['airfield', 'runway'], hangar: ['stands', 'ph_s'], owners: ['stands', 'ph_s'], ramp: ['stands', 'ramp_m'], runway: ['airfield', 'runway'], runways: ['airfield', 'runway'], stands: ['stands', 'stand_m'], fire: ['services', 'fire'], tower: ['services', 'tower'], term: ['terminal', 'term_s'], termM: ['terminal', 'term_m'], termL: ['terminal', 'term_l'], ware: ['services', 'warehouse'], heavy: ['stands', 'stand_l'], heavy1: ['stands', 'stand_l'], base: ['services', 'base_m'] }[g.id], P = { contract: 'contracts', three: 'contracts', lights: 'upgrades', ils: 'upgrades', ilsfit: 'upgrades', charter: 'contracts', shops: 'upgrades', own: 'airline', special: 'airline', plough: 'weather', fuel: 'finance', queen: 'contracts' }[g.id];
    if (T) { this.wins.closeAll(); return this.openTray(T[0], false, T[1]); } if (P) { if (g.id === 'fuel') this.finTab = 'fuel'; return this.open(P); } this.open('goals');
  }
  fillAdvice(el, A) {
    keyed(el, A, a => a.id, a => { const ic = icon('warn'), t = h('span', { class: 'grow' }), n = h('button', { type: 'button', class: 'adv', onclick: () => this.jump(n.a) }, ic, t); n.ic = ic; n.t = t; return n; }, (n, a) => { n.a = a; setIcon(n.ic, a.sev === 'bad' ? 'bad' : 'warn'); set(n.t, a.text); });
  }
  expire() {
    if (!this.call.hidden && this.real > this.callT) show(this.call, false);
    for (const t of this.toasts.slice()) if (this.real <= t.until) cls(t.el, 'out', this.real > t.until - .5); else { t.el.remove(); this.toasts.splice(this.toasts.indexOf(t), 1); }
  }
  // While the first copy for offline play comes in, a line on the screen says how far it is and to keep the game open.
  savingNote(o) { const t = h('span'), el = h('div', { class: 'saving', hidden: true, role: 'status' }, t), paint = () => { const on = o.busy && !o.ready; show(el, on); if (on) t.textContent = `Saving for offline: ${o.pct}%. Keep the game open.`; el.style.setProperty('--p', o.pct + '%'); }; this.notices.append(el); o.watch.add(paint); paint(); }
  toast(text, kind = 'info') {
    if (this.bay && this.bay.man && (kind === 'news' || kind === 'visitor')) return;   // the tower has no time for the paper
    if (!text) return; const old = this.toasts.find(t => t.text === text); if (old) { old.until = this.real + 4; cls(old.el, 'out', false); return; }
    const el = h('div', { class: 'toast ' + kind }, icon(/^(spring|summer|autumn|winter|visitor|wx_\w+)$/.test(kind) ? kind : kind === 'news' ? 'news' : kind === 'good' ? 'good' : kind === 'bad' ? 'bad' : kind === 'warn' ? 'warn' : 'info', 26), h('span', { text }));
    el.addEventListener('pointerdown', () => { const t = this.toasts.find(t => t.el === el); if (t) t.until = 0; }); el.style.pointerEvents = 'auto';
    this.toastEl.append(el); this.toasts.push({ text, el, until: this.real + 4 });
    while (this.toasts.length > (this.desk ? 3 : 2)) this.toasts.shift().el.remove();
  }

  // ---- inspect and follow
  showInspect(info) {
    if (!info) { this.wins.close('inspect'); return; }
    if (info.kind === 'ground' && !(info.actions || []).length && !(info.lines || []).length) return;
    const ic = info.kind === 'aircraft' ? 'arrival' : info.kind === 'parcel' ? 'land' : this.objIcon(info.id);
    this.card = info; this.front(info); const w$ = this.wins.show('inspect', { title: info.title || 'Inspect', icon: ic, width: 340, fresh: true, folds: info.kind === 'aircraft', build: inspect(this, info) }); this.route(); return w$;
  }
  // the way of the airplane whose card is open, and who is standing in it
  route() { const R = this.ctx.overlay && this.ctx.overlay(); if (!R) return; const w = this.wins.get('inspect'), id = w && this.card && this.card.kind === 'aircraft' ? this.card.id : 0; R.way = id ? this.game.wayOf(id) : null; if (!this.tool.current) { const o = w && this.card && this.card.kind === 'object' && this.game.state.objects[this.card.id], l = o && (o.type === 'fbo' || o.type === 'lounge') ? this.game.rampsFor(o) : null; R.ramps = l ? { o: o.type, l: l.concat(o).map(cornersOf) } : null; } R.block = id ? this.game.blocker(id) : null; }
  // a terminal without a road: its front is marked on the ground while the card is open
  front(info) { const o = info.kind === 'object' && this.game.state.objects[info.id]; if (this.tool.current || !this.tool.kerb) return; const R = this.ctx.overlay && this.ctx.overlay(); this.fronted = !!(o && o.ok === false); if (R) R.lines = o && o.ok === false && (ITEMS[o.type].terminal || o.type === 'school') ? this.tool.kerb(o) : []; }
  // a tile that really belongs to an object: a slanting runway does not fill its own corner
  tileOf(o) {
    const occ = this.game.state.occ, x = o.x + (o.w >> 1), y = o.y + (o.h >> 1); if (!occ || occ[y * N + x] === o.id) return [x, y];
    for (let j = o.y; j < o.y + o.h; j++) for (let i = o.x; i < o.x + o.w; i++) if (occ[j * N + i] === o.id) return [i, j]; return [x, y];
  }
  inspectObject(id) { const o = (this.game.state.objects || {})[id]; if (!o) return; const [x, y] = this.tileOf(o); this.ctx.focus(o.x + o.w / 2, o.y + o.h / 2); this.showInspect(this.game.inspect(x, y)); }
  objIcon(id) { const o = (this.game.state.objects || {})[id]; return (o && o.type) || 'info'; }
  // how far out and how high, from the area map
  skyLine(id) { const a = everybody(this.game.state).find(a => a.id === id); if (!a || !/^(inbound|hold|approach|goaround|climb|h_in|h_out)$/.test(a.phase)) return null; let w = null; try { w = this.ctx.area().place(a); } catch (_) { return null; } if (!w || !w.p) return null; let d = Math.hypot(w.p[0], w.p[1]) / 1.852; if ((a.phase === 'approach' || a.phase === 'flare') && a.u >= -46) { const r = Math.max(0, 5.2 - a.u); d = r * (.094 + .1 * Math.min(1, r / 51)); } /* to the touchdown point, and close in by the height, three degrees */ const alt = Math.round((w.alt || 0) / 100) * 100; return ['Where', (d < 10 ? d.toFixed(1) : Math.round(d)) + ' nm out, ' + (alt >= 18000 ? 'FL' + Math.round(alt / 100) : alt.toLocaleString('en-CA') + ' ft')]; }
  reinspect(info) {
    const s = this.game.state; let r = null;
    try {
      if (info.kind === 'aircraft') { const a = everybody(s).find(a => a.id === info.id); if (!a) return null; r = this.game.inspectAircraft ? this.game.inspectAircraft(a.id) : this.game.inspect(a.x, a.y); if (!r || r.id !== info.id) r = info; }
      else if (info.kind === 'object') { const o = s.objects[info.id]; if (!o) return null; r = this.game.inspect(...this.tileOf(o)); if (!r || r.id !== info.id) r = info; }
      else r = info;
    } catch (_) { r = info; }
    return r;
  }
  inspectAction(info, a) {
    const o = info.kind === 'object' && this.game.state.objects[info.id];
    if (this.ctx.inspectAction && this.ctx.inspectAction(info, a) === true) return this.refresh();
    if (a.id === 'plough') return this.plough(info.id);
    if (a.id === 'move') { this.wins.closeAll(); if (!this.tool.startMove || !this.tool.startMove(info.id)) this.toast('This one stays where it is', 'info'); this.syncTool(); return; }
    if (a.id === 'follow') return this.follow(a.who || (o ? o.aircraft : info.id));
    if (a.id === 'buyParcel') { if (this.act('buyParcel', info.px, info.py).ok) { this.wins.close('inspect'); this.sound('cash'); this.toast('The land is yours', 'good'); } return; }
    if (o && RWY_UPGRADES[a.id]) { if (this.act('upgradeRunway', info.id, a.id).ok) this.sound('build'); return this.refresh(); }
    if (a.id === 'demolish' && info.kind === 'ground') { const x = info.id % N, y = Math.floor(info.id / N); if (this.act('demolish', x, y, x, y).ok) this.wins.close('inspect'); return; }
    const [k, arg] = String(a.id).split(':'); if (k === 'show') return this.followFlight({ id: +arg });
    if (a.id === 'shut') { const r = this.act(a.act, ...a.args); if (r.ok) { this.sound('click'); this.toast(r.on ? 'Closed. The rest stays open' : 'Open again', 'good'); } else this.toast(r.reason, 'bad'); return this.refresh(); }
    if (this.panels[k]) return this.open(k);
    if (k === 'demolish' && o) { const [x, y] = this.tileOf(o), c = this.game.canDemolish(x, y, x, y); if (!c.ok && c.busy) { const q = this.act('order', 'demolish', x, y, 0, x, y); if (q.ok) { this.wins.done('inspect'); this.toast(q.queued ? q.name + ': in the queue' : q.name + ': done', 'good'); } return; } if (this.act('demolish', x, y, x, y).ok) { this.wins.done('inspect'); this.sound('demolish'); this.builtAt = this.real; this.paintUndo(); } return; }
    if (a.act) { const r = this.act(a.act, ...(a.args || [])); if (r.ok === false) this.toast(r.reason, 'bad'); else if (a.id === 'fill') this.sound('cash'); } else if (arg !== undefined) this.act(k, info.id, arg); else this.act(k, info.id);
    this.refresh();
  }
  demolishQuestion(info) {
    const o = this.game.state.objects[info.id]; let r = null; try { const [x, y] = this.tileOf(o); r = this.game.canDemolish(x, y, x, y); } catch (_) { r = null; }
const cut = r && (r.ok || r.busy) ? this.game.strandText(r.cut) : ''; return (cut ? cut + ' ' : '') + 'Take it down?' + (r && (r.ok || r.busy) && r.refund ? ` You get ${moneyS(r.refund)} back${r.busy ? ', as soon as it is clear' : ''}.` : '');
  }
  // The map keeps up with it. On a phone its card stays, as the strip, so that one can read along.
  follow(id) {
    const a = everybody(this.game.state).find(a => a.id === id); if (!a) return this.toast('That aircraft has left the area', 'info'); this.ctx.focus(a.x, a.y, a.id); if (this.desk) return this.refresh();
    const w = this.wins.get('inspect'); if (w && this.card && this.card.kind === 'aircraft' && this.card.id === id) { this.wins.fold(w, true); return this.refresh(); }
    this.wins.closeAll(); this.showInspect({ kind: 'aircraft', id: a.id, title: a.flight, lines: [], ...(this.game.inspectAircraft && this.game.inspectAircraft(a.id)) });
  }
  followed(id) { return !!this.ctx.following && this.ctx.following() === id; }
  followFlight(r) {
    const L = everybody(this.game.state), a = L.find(a => r.id != null ? a.id === r.id : a.flight === r.flight);
    if (!a) return this.toast(`${r.flight} is not in the area yet`, 'info'); this.ctx.focus(a.x, a.y, a.id);
    this.showInspect({ kind: 'aircraft', id: a.id, title: a.flight, lines: [], ...(this.game.inspectAircraft && this.game.inspectAircraft(a.id)) });
  }

  // ---- newspaper, welcome, tips
  showWelcome() {
    const sp = this.game.state.speed || 1; this.act('setSpeed', 0);
    this.pushModal(close => { const el = welcome(this, v => { if (v.region && v.region !== (this.game.state.region || 'wcan') || v.start && v.start !== 'field') this.ctx.newGame(v); else this.act('renameAirport', v.name, v.icao); this.setSetting('welcomed', true); if (this.ctx.started) this.ctx.started(); this.sound('chime'); this.act('setSpeed', sp); this.numbers(); close(); }); this.welcomeEl = el; el.shut = () => { this.act('setSpeed', this.game.state.speed || sp); close(); }; return el; }, true);
  }
  closeWelcome() { if (this.modal && this.modal === this.welcomeEl) this.modal.shut(); }
  // the front page at the start and at the end of a year in the story
  chapter(done) { const [headline, body] = done ? era.done : era.open; this.sound('fanfare'); this.showPaper({ headline, body, type: done ? 'ford' : 'c3b', clips: done ? [['What comes next', era.next]] : [['How it works', 'Offers from the mail lines are under Offices, Contracts. What has to be done this year is under the flag at the top left.']] }, true); }
  showPaper(e, must) {
    if (!this.settings.news && !must) { this.toast(e.headline || 'Day closed', 'news'); return; }
    if (this.queue.length > 1 && !must) return;
    this.pushModal(close => { const el = paper(this, e), sp = this.game.state.speed; this.held = sp; if (sp) this.act('setSpeed', 0); el.fold = () => { this.held = 0; if (sp && !this.game.state.speed) this.act('setSpeed', sp); close(); }; el.addEventListener('click', () => el.fold()); this.sound('paper'); return el; });
  }
  pushModal(make, now) { this.queue.push(make); if (now) this.nextModal(); }
  nextModal() {
    if (this.modal || !this.queue.length || this.placement) return; const make = this.queue.shift();
    const el = make(() => { el.remove(); this.modal = null; cls(this.root, 'modal', false); cls(this.root, 'welcoming', false); this.numbers(); }); this.modal = el; cls(this.root, 'modal', true); cls(this.root, 'welcoming', el === this.welcomeEl); this.modalRoot.append(el); if (el.fit) el.fit();
  }
  // A contract has run its term and the airline would like to stay: ask, as soon as nothing else is open. Once for each; closed without an answer it does not come back.
  renewals() {
    const L = this.game.state.contracts.filter(c => c.ask); if (!L.length || this.modal || this.queue.length || this.wins.open.size || this.trayCat || this.tool.current || this.placement) return;
    const S = this.rnSeen || (this.rnSeen = new Set()), k = c => c.id + ':' + Math.round(c.ends); if (L.every(c => S.has(k(c)))) return; for (const c of L) S.add(k(c)); this.sound('paper'); openRenew(this);
  }
  tips() {
    this.renewals();
    if (this.tip && !this.coach.hidden && !this.tip.when(this.game.state, this, this.real)) show(this.coach, false); // the moment has passed
    if (!this.settings.tips || this.modal || this.bay.man || !this.coach.hidden || this.wins.open.size || this.trayCat || this.tool.current || this.real < (this.tipAt || 0)) return;
    const seen = this.settings.tipsSeen || [], s = this.game.state, t = TIPS.find(t => !seen.includes(t.id) && t.when(s, this, this.real)); if (!t) return;
    this.tip = t; const done = () => { show(this.coach, false); this.tipAt = this.real + 14; const L = [...(this.settings.tipsSeen || []), t.id]; this.setSetting('tipsSeen', L); };
    clear(this.coach); this.coach.append(h('p', { text: this.desk && t.desk || t.text }), t.go ? btn(t.go[0], () => { done(); t.go[1](this); }, { cls: 'primary' }) : '', h('button', { type: 'button', class: 'wclose', 'aria-label': 'Got it', onclick: done }, icon('close'))); show(this.coach, true);
  }

  // ---- sim events
  onEvent(ev) {
    const at = ev.x != null ? ev : undefined;
    switch (ev.type) {
      case 'touchdown': this.sound('touchdown', at); break;
      case 'pushback': this.sound('radio', at); break; case 'boarding': this.sound('chime', at); break;
      case 'cash': if (ev.amount > 0 && this.real - this.cashAt > 1.2) { this.cashAt = this.real; this.sound('cash', at); } break;
      case 'order': this.toast(ev.all ? 'All construction jobs are done' : ev.ok ? ev.name + ': done' : ev.name + ' was called off', ev.ok ? 'good' : 'warn'); break;
      case 'closed': this.sound('chime'); this.toast('Everybody is gone. The field is yours', 'good'); break;
      case 'build': this.sound('build', at); break; case 'demolish': this.sound('demolish', at); break;
      case 'levelup': this.sound('fanfare'); this.lvlEv = ev; this.lvlAt = this.real; break; // the sim's own headline follows
      case 'news': this.news(ev); break;
      case 'special': if (ev.kind !== 'airshow') this.lastSpecial = ev.kind; this.toast(ev.text || 'A rare visitor is inbound', 'news'); break;
      case 'dayend': { const e = { report: ev.report || ev, clips: this.clips || [] }; this.clips = []; this.dayE = e; this.dayAt = this.real; if (this.settings.news) this.showPaper(e); break; }
      case 'offer': { const o = (this.game.state.offers || []).find(o => o.id === ev.id), A = o && AIRLINES[o.airline]; this.sound('paper'); this.toast(A ? `${A.name} has an offer for you` : 'New contract offer', 'news'); break; }
      case 'emergency': this.sound('alarm'); this.toast(ev.text || 'Emergency inbound', 'bad'); this.autopause(); break;
      case 'incident': this.toast(ev.text, ev.ok ? 'good' : 'warn'); break;
      case 'siren': this.sound('siren', at); break;
      case 'alert': this.sound('error'); if (!/closed by snow/.test(ev.text || '')) this.toast(ev.text, 'warn'); this.autopause(); break;
      case 'tower': if (!ev.good) this.round = this.real; this.toast(ev.text, ev.good ? 'good' : 'bad'); break;
      case 'goaround': this.sound('radio', at); if (!(this.real - this.round < .5)) { const a = (this.game.state.aircraft || []).find(a => a.id === ev.id); this.toast(`${a ? a.flight : 'Aircraft'} is going around`, 'warn'); } break;
      case 'weather': { const text = ev.text || WX[ev.kind]; if (text) this.toast(text, 'wx_' + (ev.kind === 'clear' ? 'cloud' : ev.kind)); break; }
      case 'season': { const q = ev.key; this.sound('paper'); this.toast(`${ev.name || 'A new season'}. ${REGIONS[this.game.state.region || 'wcan'].year[q] || ''}`, q); break; }
      case 'visitor': this.sound('radio', at); this.toast(ev.text || 'A private aircraft is stopping by', 'visitor'); break;
      case 'unlock': this.unlock(ev); break;
      case 'goal': this.toast(ev.text + ': done', 'good'); this.sound('chime'); break;
      case 'chapter': this.chapter(true); break;
      default:
    }
  }
  news(ev) {
    const e = { headline: ev.headline || ev.text, body: ev.body || '' };
    if (ev.topic === 'level' && this.lvlEv) { this.levelPaper(e); return; }
    if (/^(record|loss|profit|quiet)$/.test(ev.topic) && this.dayE && this.real - this.dayAt < 2) { Object.assign(this.dayE, e); if (!this.settings.news) this.toast(e.headline, 'news'); return; }
    if (ev.topic === 'unlock' && this.unlockE && this.real - this.unlockAt < 2) { this.unlockE.headline = e.headline; this.unlockE.body = `${e.body} ${this.game.state.own ? 'Look under Specials in your airline.' : 'Found an airline first, then look under Specials.'}`; return; }
    if (/^(spring|summer|autumn|winter)$/.test(ev.topic)) { (this.clips || (this.clips = [])).push([e.headline, e.body]); return; }
    const S = (this.game.state.spotted || {})[this.lastSpecial];
    if (ev.topic === 'special' && S && S.count === 1) { this.showPaper({ ...e, type: this.lastSpecial }); return; }
    if (ev.topic === 'founded' || ev.big) { this.showPaper(e); return; }
    this.toast(e.headline, 'news'); if (e.body && ev.topic !== 'quiet') { (this.clips || (this.clips = [])).push([e.headline, e.body]); if (this.clips.length > 6) this.clips.shift(); }
  }
  unlock(ev) {
    const t = ev.kind, A = AIRCRAFT[t], S = SPECIALS[t] || {}; if (!A) return; this.sound('fanfare');
    const e = { type: t, unlock: true, headline: `${A.name} is yours to fly`, body: `${S.blurb || ''} The owners have watched how you run the place and are ready to sell. ${this.game.state.own ? 'Look under Specials in your airline.' : 'Found an airline and look under Specials.'}` };
    this.unlockE = e; this.unlockAt = this.real; if (this.settings.news) this.showPaper(e, true); else this.toast(`${A.name} unlocked`, 'good');
  }
  levelPaper(e) {
    const l = this.lvlEv, L = LEVELS[l.level] || {}, g = l.grant || L.grant; this.lvlEv = null;
    this.showPaper({ headline: (e && e.headline) || `${this.game.state.name}: ${(L.name || '').toLowerCase()}`, body: `${(e && e.body) || L.blurb || ''}${g ? ` A grant of ${moneyS(g)} came with the letter.` : ''}` });
  }
  autopause() { if (this.settings.pauseAlerts && this.game.state.speed) this.speed(0); }
}
