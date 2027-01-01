// The story: one field through the years. An era says which airplanes fly, what can be built, what it costs and what has to be done before the next one begins.
// The airport of the player and the ready-made ones have no era: for them everything here is empty and the whole game is open.
import { ITEMS, AIRCRAFT, AIRLINES } from './config.js';

const c3b = g => (g.state.spotted.c3b || {}).count || 0, ford = g => (g.state.spotted.ford || {}).count || 0, linked = (g, f) => g._stands.some(s => f(s) && s.linked) ? 1 : 0;
export const ERAS = {
  e28: {
    look: 'y28', icons: 'y28_', /* the interface of the time: css .y28, and the icons that go with it */ name: '1928', year: 1928, last: 1935, money: .02, cash: 150000, rating: 45, title: 'Dirt strip', dirt: 1, fee: 2.5, offers: 2, contracts: 6, rwy: 30, rwys: 2, traffic: .4, top: 9000, /* feet: as high as anybody goes in an open cockpit */
    blurb: 'A hay field, a shack and a windsock. Airplanes fly by day, when they can see the ground, and the mail pays for everything.',
    open: ['1928: council buys a hay field', 'It has a dirt strip, a shack with a stove and a man with a telephone. The Post Office says it will send an airplane. Pilots are asked to close the gate behind them, because of the cows.'],
    done: ['The Trimotor stays', 'Thirteen seats, three engines, and a boy selling sandwiches. Nobody calls it a hay field any more. What comes next is paved, lit and a good deal faster.'],
    next: 'The next chapter is 1936. It is being built, and your field comes along. Until then it is yours to run as you like.',
    // what there is to build, under the names of the day
    items: {
      runway: { name: 'Dirt strip', cost: 6000, upkeep: 8, short: 'For landing and taking off. Grade it, roll it, chase the cows off it', desc: 'Graded, rolled and staked out, 20 to 30 tiles long. Two that cross mean somebody can always land into the wind.' },
      taxi: { name: 'Taxi track', cost: 1500, upkeep: 2, short: 'Keeps airplanes out of the long grass', desc: 'A rolled track from the strip to where the airplanes stand.' },
      apron: { name: 'Packed ground', cost: 700, upkeep: 0, short: 'Trucks drive here instead of over the grass', desc: 'Gravel, rolled flat. It goes under anything.' },
      stand_s: { name: 'Tie-down', cost: 12000, upkeep: 25, short: 'Two pegs and a rope for one small airplane', desc: 'One tile with pegs and ropes. Enough for anything with one engine.' },
      stand_m: { name: 'Large tie-down', lvl: 1, cost: 75000, upkeep: 90, short: 'For the Trimotor, with its three engines', desc: 'Level ground for a big airplane like the Ford Trimotor.' },
      ph_s: { name: 'Hangar', cost: 50000, upkeep: 30, short: 'An owner keeps an airplane here and pays by the night', desc: 'Within a day or so an owner rents it, keeps the airplane inside and flies it when the weather is good. The door needs a taxi track.' },
      shack: { off: false, cost: 55000, short: 'Office, waiting room and stove. Needs a road', desc: 'Passengers wait here and the mail is sorted on the counter. The front needs a road.' },
      drums: { off: false, short: 'Gasoline in drums. The tank truck fills up here', desc: 'Twelve tonnes of gasoline in drums, and a hand pump.' },
      road: { name: 'Gravel road', cost: 700, upkeep: 1, short: 'Joins the shack to the highway', desc: 'Joins the shack to the highway.' },
      beacon: { name: 'Airway beacon', cost: 90000, short: 'Shows the mail pilots the way home at dusk', desc: 'A turning light on a tower. The airway is a string of them, one every few miles.' },
      wtower: { name: 'Water tower', lvl: 1, cost: 60000 }, trees: {}, lawn: {}, flowers: {}, flags: {}, park: { name: 'Garden', cost: 9000 },
    },
    pics: { runway: 'e_runway', taxi: 'e_taxi', stand_s: 'e_stand_s', stand_m: 'e_stand_m', apron: 'e_apron', road: 'e_road' },
    must: g => linked(g, s => s.size === 'M' && s.kind === 'pax') && !g.state.contracts.some(c => c.type === 'ford') && !g.state.offers.some(o => o.type === 'ford') ? ['TPL', 'ford'] : null,   // who calls first, once there is room
    planes: ['jn4', 'dh60', 'c3b', 'fksu', 'ford'],
    lines: {
      WMS: { name: 'Western Mail Service', call: 'MAIL', c1: '#1f5f3c', c2: '#f2c230', lvl: 1, types: ['c3b'] },
      FHA: { name: 'Foothills Airways', call: 'FOOTHILL', c1: '#b3262c', c2: '#f4e9cf', lvl: 1, types: ['fksu', 'c3b'] },
      NBF: { name: 'Northern Bush Freight', call: 'NORTHERN', c1: '#e0752a', c2: '#26324a', lvl: 1, types: ['fksu'] },
      TPL: { name: 'Trans-Prairie Air Lines', call: 'PRAIRIE', c1: '#1c3a78', c2: '#c8322b', lvl: 1, types: ['ford'] },
    },
    visit: ['jn4', 'jn4', 'jn4', 'dh60', 'dh60', 'dh60', 'fksu', 'c3b'],
    people: {
      jn4: ['a barnstormer selling rides at a dollar a minute', 'a wing walker and her very calm pilot', 'a war pilot who will loop anything for lunch'], dh60: ['a flying club secretary with a thermos', 'a bank clerk who learned to fly on weekends', 'two sisters racing the train'],
      c3b: ['an oil man who bought the fastest thing there was', 'a newspaper flyer with the evening edition'], fksu: ['a prospector and eleven crates', 'a doctor, two dogs and a stove', 'a trapper paying in furs'],
    },
    owners: [['dh60', 'the flying club'], ['dh60', 'a doctor who hates the roads'], ['dh60', 'two brothers who sold the cows'], ['dh60', 'a schoolteacher'], ['jn4', 'a barnstormer'], ['jn4', 'a retired war pilot'], ['c3b', 'an oil man in a hurry'], ['c3b', 'a newspaper owner'], ['fksu', 'a mining company']],
    veh: { car: 'oldcar', taxi: 'oldcar', van: 'oldtruck', bus: 'oldcar', fuel: 'oldfuel', cater: 'oldtruck', tug: 'oldtruck', pushback: 'oldcar', plough: 'oldtruck', blower: 'oldtruck' },
    cars: ['#25241f', '#25241f', '#2b2a26', '#25241f', '#3b2b22', '#1f3a2c', '#25241f', '#4a1f1c'],
    off: ['airline', 'upgrades', 'tower', 'deice'],
    goals: [
      ['mail', 'Sign an air mail contract', g => Math.min(1, g.state.contracts.filter(c => c.type === 'c3b').length + c3b(g)), 1, 'contracts'],
      ['owner', 'Build a hangar and let an owner move in', g => (g.state.based || []).some(b => b.came) ? 1 : 0, 1, 'stands', 'ph_s'],
      ['mails', 'Bring in the mail 20 times', c3b, 20, 'contracts'],
      ['cross', 'Grade a second strip, across the first', g => g._rws.some(a => g._rws.some(b => b !== a && a.axis !== b.axis)) ? 1 : 0, 1, 'airfield', 'runway'],
      ['beacon', 'Put up an airway beacon', g => g._byKind.beacon ? 1 : 0, 1, 'decor', 'beacon'],
      ['large', 'Level a large tie-down', g => linked(g, s => s.size === 'M' && s.kind === 'pax'), 1, 'stands', 'stand_m'],
      ['ford', 'Bring in the Trimotor 8 times', ford, 8, 'contracts'],
    ],
    minor: [['Letters to the editor', 'A reader writes that his hens have stopped laying. He would like the Post Office to go back to trains.'], ['Lost and found', 'One leather helmet, one goggle and a live goose await their owners at the shack.'], ['Notice', 'Persons flying kites near the strip are asked to stop, or at least to let go.'], ['From the kitchen', 'The stove at the shack now makes coffee. Pilots call it a fuel.'], ['Price of hay', 'Up two cents. The council does not wish to discuss it.']],
    news: {
      firstFlight: [['First mail arrives by air', '{flight} landed at {name} with two sacks of letters. One was a gas bill.'], ['It came down where it meant to', '{flight} is the first airplane to call at {name} on purpose.']],
      firstType: [['{type} seen over town', 'The first {type} to land at {name} emptied the school, the barber shop and one wedding.'], ['New shape in the sky', 'A {type} came down at {name}. Farmers a mile away have asked for the next one to be quieter.']],
      contract: [['{airline} says yes', 'The {type} will fly to {dest}, {n} a day, weather and nerves permitting.'], ['{dest} before supper', '{airline} starts flying to {dest}. The stagecoach company had no comment.']],
      more: [['{airline} wants to fly more', 'One more a day to {dest}. The postmaster has bought a bigger hat.']],
      pullout: [['{airline} moves on', 'It says it has found a flatter field. The sandwiches are on sale.']],
      delay: [['{flight} late by {min} minutes', 'The pilot followed the wrong railway line. He waved at the station to apologise.'], ['Mail late, blames wind', '{flight} left {min} minutes behind. The wind has been spoken to.']],
      divert: [['{flight} lands in a pasture', 'Reason given: {why}. The cows have been counted and all are present.']],
      snow: [['Snow on the strip', 'Mechanics are heating engine oil on the kitchen stove.'], ['Open cockpits, closed mouths', 'Pilots report it is colder up there than down here.']],
      fog: [['Fog. Nobody flies', 'You cannot follow a railway you cannot see.']], storm: [['Thunder rolls over {name}', 'All airplanes are tied down twice. So is the privy.']],
      chinook: [['Chinook eats the snow', 'The strip went from ice to soup before lunch.']],
      spring: [['Spring, and the strip is mud', 'Rubber boots are on sale at the hardware store.']], summer: [['Barnstormers are back', 'A dollar a minute, and the view is free.']], autumn: [['Harvest dust on the wind', 'Pilots can smell the threshing crews before they see them.']], winter: [['Winter flying begins', 'Hot bricks will be issued to all mail pilots.']],
      fuelUp: [['Gasoline gets dear', 'Pilots are asked to glide where possible.']], fuelDown: [['Gasoline cheaper this week', 'A good time to fill the drums.']],
      record: [['{pax} fly in a single day', 'A record for {name}. Two of them did it on purpose.']], loss: [['Field loses {amount}', 'The council has asked whether hay paid better.']], profit: [['Field clears {amount}', 'The council now says it was their idea.']],
      quiet: [['Nothing lands, cow pleased', '{name} had a calm day. The cow has gone back to the strip.'], ['Windsock points {sock}', '{windline} The barber said so before the windsock did.'], ['Letters to the editor', 'A reader asks if the airplanes could fly round her washing.']],
    },
  },
};
// The one that is on now. `id` is empty in the ordinary game.
const NONE = { id: '', money: 1, pics: {}, veh: {}, off: [] };
export const era = { ...NONE };
export const withOld = l => l.filter(t => era.id ? era.planes.includes(t) : !AIRCRAFT[t].old);
const was = {}, lines = { ...AIRLINES };
export function useEra(id) {
  if (!ERAS[id]) id = ''; if (era.id === id) return id || undefined;
  for (const k in was) { const I = ITEMS[k]; for (const p in I) if (!(p in was[k])) delete I[p]; Object.assign(I, was[k]); delete was[k]; }
  for (const k in era) delete era[k]; Object.assign(era, NONE, id ? ERAS[id] : {}, { id });
  for (const k in AIRLINES) delete AIRLINES[k]; Object.assign(AIRLINES, id ? era.lines : lines);
  if (id) for (const k in ITEMS) { was[k] = { ...ITEMS[k] }; const o = era.items[k]; if (o) Object.assign(ITEMS[k], o); else ITEMS[k].off = true; } return id || undefined;
}
export const eraYear = s => Math.min(era.last, era.year + (s.year || 1) - 1);
