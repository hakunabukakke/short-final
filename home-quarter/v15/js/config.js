// Everything that is a number or a name. No DOM and no graphics here, so the simulation can run on its own.
export { N } from './map.js';           // tiles across; one tile is a quarter acre

// ---- time: 12 months of 4 days, each day standing for about a week
export const DAYS = 48, DAY_SEC = 32; // seconds of play per day at normal speed
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateText = d => { d = ((Math.floor(d) % DAYS) + DAYS) % DAYS; return MONTHS[d >> 2].slice(0, 3) + ', week ' + (d % 4 + 1); };
export const longDate = d => { d = ((Math.floor(d) % DAYS) + DAYS) % DAYS; return MONTHS[d >> 2] + ', week ' + (d % 4 + 1); };
export const seasonOf = d => { d = d % DAYS; return d < 10 || d >= 44 ? 'Winter' : d < 20 ? 'Spring' : d < 33 ? 'Summer' : 'Fall'; };

// ---- what a tile is
export const T = { GRASS: 0, GRAVEL: 1, PAVED: 2, WATER: 3, FIELD: 4, YARD: 5, LANE: 6, RAIL: 7, TOWN: 8, BUILD: 9 };
// ---- how far a field tile has come
export const S = { STUBBLE: 0, TILLED: 1, SOWN: 2, CUT: 3 };

// kind: grain goes to the elevators, produce goes to town.
// plant: first and last day of the window. grow: days from seed to ripe. ripe: how long it stands before it spoils.
// yield: per tile (bushels or crates). seed: cost per tile. look: how it is drawn. perennial crops stay in the ground.
export const CROPS = {
  wheat:   { name: 'Spring wheat', kind: 'grain', unit: 'bu', plant: [13, 20], grow: 15, stand: 8, yield: 22, price: 8.2,  seed: 17, look: 'grain', hue: ['#5f8a35', '#d9b25a'], tall: .30 },
  barley:  { name: 'Barley',       kind: 'grain', unit: 'bu', plant: [14, 21], grow: 13, stand: 7, yield: 31, price: 5.5,  seed: 14, look: 'grain', hue: ['#6f9a45', '#e2cd87'], tall: .26 },
  canola:  { name: 'Canola',       kind: 'grain', unit: 'bu', plant: [15, 20], grow: 15, stand: 5, yield: 16, price: 14.2, seed: 27, look: 'grain', hue: ['#4c7f3a', '#a98f55'], tall: .36, bloom: '#f3d51e' },
  oats:    { name: 'Oats',         kind: 'grain', unit: 'bu', plant: [13, 22], grow: 14, stand: 7, yield: 37, price: 4.3,  seed: 11, look: 'grain', hue: ['#729c50', '#dcc79a'], tall: .29 },
  flax:    { name: 'Flax',         kind: 'grain', unit: 'bu', plant: [16, 22], grow: 15, stand: 9, yield: 11.5, price: 15.4, seed: 13, look: 'grain', hue: ['#5d8f55', '#9a7440'], tall: .24, bloom: '#7fa6e8' },
  winter:  { name: 'Winter wheat', kind: 'grain', unit: 'bu', plant: [32, 37], grow: 0, ripeOn: 29, stand: 7, yield: 24, price: 7.6, seed: 16, look: 'grain', hue: ['#5a8a3c', '#d3a850'], tall: .31 },
  potato:  { name: 'Potatoes',     kind: 'veg', unit: 'lb', plant: [16, 21], grow: 16, stand: 6, yield: 325, price: 0.76, seed: 46, look: 'potato', demand: 22500, spoil: .008 },
  corn:    { name: 'Sweet corn',   kind: 'veg', unit: 'lb', plant: [18, 22], grow: 13, stand: 4, yield: 275, price: 0.84, seed: 36, look: 'corn', demand: 15000, spoil: .05 },
  pumpkin: { name: 'Pumpkins',     kind: 'veg', unit: 'lb', plant: [18, 22], grow: 17, stand: 6, yield: 225,  price: 1.08, seed: 40, look: 'pumpkin', demand: 10500, spoil: .015 },
  carrot:  { name: 'Carrots',      kind: 'veg', unit: 'lb', plant: [16, 23], grow: 13, stand: 8, yield: 300, price: 0.88, seed: 44, look: 'carrot', demand: 16250, spoil: .012 },
  berry:   { name: 'Strawberries', kind: 'fruit', unit: 'lb', plant: [16, 24], perennial: 1, season: [22, 27], yield: 250, price: 1.52, seed: 95, look: 'berry', demand: 9500, spoil: .06, fresh: 1 },
  sask:    { name: 'Saskatoons',   kind: 'fruit', unit: 'lb', plant: [15, 23], perennial: 1, season: [25, 30], yield: 225,  price: 1.64, seed: 120, look: 'sask', demand: 9000, spoil: .07 },
  apple:   { name: 'Apples',       kind: 'fruit', unit: 'lb', plant: [15, 23], perennial: 2, season: [33, 38], yield: 350, price: 1.36, seed: 170, look: 'apple', demand: 13000, spoil: .02 },
  // cut green and chopped into the silage pit: feed for cattle and sheep, never sold
  silage:  { name: 'Barley silage', kind: 'feed', unit: 'tonnes', plant: [14, 22], grow: 9, stand: 6, yield: 1, price: 170, seed: 12, look: 'grain', hue: ['#5f9140', '#86a04c'], tall: .3 },
  // from the greenhouses, all year. cycle: weeks from planting to picking. crop: pounds from one house each time
  rasp:    { name: 'Raspberries',  kind: 'glass', unit: 'lb', price: 2.6,  demand: 7000,  spoil: .07, fresh: 1 },
  blue:    { name: 'Blueberries',  kind: 'glass', unit: 'lb', price: 2.3,  demand: 8000,  spoil: .05, fresh: 1 },
  tomato:  { name: 'Tomatoes',     kind: 'glass', unit: 'lb', price: 1.3,  demand: 14000, spoil: .05, fresh: 1 },
  pepper:  { name: 'Peppers',      kind: 'glass', unit: 'lb', price: 1.9,  demand: 9000,  spoil: .04, fresh: 1 },
  cuke:    { name: 'Cucumbers',    kind: 'glass', unit: 'lb', price: .95,  demand: 13000, spoil: .05, fresh: 1 },
  // from the barns
  eggs:    { name: 'Eggs',  kind: 'barn', unit: 'lb', price: 1.6,  demand: 9000,  spoil: .012 },
  milk:    { name: 'Milk',  kind: 'barn', unit: 'L',  price: .98,  demand: 16000, spoil: .03, tank: 1 },
  beef:    { name: 'Beef',  kind: 'barn', unit: 'lb', price: 4.2,  demand: 7000,  spoil: .01 },
  wool:    { name: 'Wool',  kind: 'barn', unit: 'lb', price: 3.2,  demand: 5000,  spoil: 0 },
  lamb:    { name: 'Lamb',  kind: 'barn', unit: 'lb', price: 5.4,  demand: 4500,  spoil: .01 },
  pork:    { name: 'Pork',  kind: 'barn', unit: 'lb', price: 2.1,  demand: 13000, spoil: .01 },
};
export const GRAINS = Object.keys(CROPS).filter(k => CROPS[k].kind === 'grain');
export const PRODUCE = Object.keys(CROPS).filter(k => CROPS[k].kind === 'veg' || CROPS[k].kind === 'fruit');
export const PALLET = 1000;
export const kindOf = c => { const C = CROPS[c]; return C.tank ? 'milk' : C.kind === 'grain' || C.kind === 'feed' ? C.kind : 'produce'; };   // where it is kept
export const hauls = (type, kind) => !!MACHINES[type].haul && MACHINES[type].haul.includes(kind);                                            // can it carry this kind
export const holdOf = (type, c) => { const M = MACHINES[type]; return c && CROPS[c].kind === 'feed' ? M.feed || M.hold * .03 : M.hold; };         // silage goes by the tonne
export const GLASS = { berry: { cycle: 6, crop: 1150, seed: 230 }, rasp: { cycle: 8, crop: 900, seed: 260 }, blue: { cycle: 8, crop: 1000, seed: 270 }, tomato: { cycle: 6, crop: 1350, seed: 190 }, pepper: { cycle: 7, crop: 1080, seed: 210 }, cuke: { cycle: 4, crop: 1230, seed: 170 } };
// Animals. sil: tonnes of silage a week for a full barn, in place of the grain. each: price of one. feed: bushels a week for a full barn. makes: pounds a week from one animal. on: the weeks it is brought out, if not every week
const every = (n, a) => Array.from({ length: Math.floor(48 / n) }, (_, i) => (a + i * n) % 48);
export const HERDS = {
  hen:   { one: 'hen',   many: 'hens',   cap: 400, lot: 100, each: 8,   feed: 8,  makes: { eggs: .55 }, on: {} },
  sheep: { one: 'sheep', many: 'sheep',  cap: 60,  lot: 10,  each: 160, feed: 7,  sil: .3,  makes: { wool: .4, lamb: .95 }, on: { wool: [17], lamb: every(12, 10) }, when: { wool: 'Shorn every May', lamb: 'Every 12 weeks' } },
  pig:   { one: 'pig',   many: 'pigs',   cap: 80,  lot: 10,  each: 120, feed: 16, makes: { pork: 2.6 }, on: { pork: every(6, 3) }, when: { pork: 'Every 6 weeks' } },
  cow:   { one: 'cow',   many: 'cattle', cap: 30,  lot: 5,   each: 800, feed: 20, sil: .85, makes: { milk: 14, beef: 2.4 }, on: { beef: every(8, 6) }, when: { beef: 'Every 8 weeks' } },
};
export const FEED = ['barley', 'oats', 'winter', 'wheat'], FEED_PRICE = 7.5, HEAT = 30; // what they eat from your bins, best first; bought feed a bushel; heating a greenhouse, a cold week

// ---- machines. job: what it can do. need: it has to be pulled by a tractor of at least this pull.
// wide: tiles per pass. pace: tiles a second in the field. hold: what it carries. haul: the kinds of load it takes to town or home.
// cart: takes grain from a combine on the move. For it, in tiles: at = where the grain should fall, reach and spout = how far out and forward its own auger lets go.
// tows: the kind of trailer it pulls. trail: a trailer of that kind. For these, in tiles: mid = from the hitch to the middle of the body, pin = how far behind the truck's own point it hooks on, axle, at = where it is loaded, drop = where it lets go, rear = the back end.
const T3 = { group: 'Tractors' }, F3 = { group: 'Field work' }, H3 = { group: 'Harvest' }, S3 = { group: 'Trucks', self: true }, L3 = { group: 'Trailers', trail: 'semi' }, P3 = { ...S3, tows: 'pickup', haul: ['produce'], load: 'van', hold: 2000, rear: .25, back: .25, pace: 1.5 };
export const MACHINES = {
  tractorU: { name: 'Old chore tractor', ...T3, price: 9500, pull: 1, pace: 1.2, road: 2.5, back: .47, nose: 0.31, note: 'Pulls light equipment, slowly' },
  tractorS: { name: 'Utility tractor', ...T3, price: 18000, pull: 1, pace: 1.45, road: 3, back: .47, nose: 0.44, note: 'Pulls light equipment' },
  tractorM: { name: 'Row tractor', ...T3, price: 58000, pull: 2, pace: 1.7, road: 3.2, back: .5, nose: 0.51, note: 'Pulls light and medium equipment' },
  tractorD: { name: 'Big row tractor', ...T3, price: 104000, pull: 3, pace: 1.75, road: 3.3, back: .5, nose: 0.56, note: 'Pulls all but the very widest equipment' },
  tractorL: { name: 'Four-wheel-drive tractor', ...T3, price: 132000, pull: 3, pace: 1.95, road: 3.2, back: .62, nose: 0.61, note: 'The same pull as the big row tractor, and faster in the field' },
  tractorB: { name: 'Two-track tractor', ...T3, price: 189000, pull: 4, pace: 1.75, road: 2.9, back: .5, nose: 0.59, note: 'Pulls anything' },
  tractorQ: { name: 'Four-track tractor', ...T3, price: 268000, pull: 4, pace: 2.15, road: 3, back: .64, nose: 0.7, note: 'Pulls anything, and pulls it fast' },
  cultS:  { name: 'Cultivator', ...F3, price: 7500, need: 1, job: 'till', wide: 2, note: 'Works the soil before planting' },
  cultM:  { name: 'Folding cultivator', ...F3, price: 19000, need: 2, job: 'till', wide: 3, note: 'Works the soil before planting' },
  cultL:  { name: 'Wide cultivator', ...F3, price: 34000, need: 3, job: 'till', wide: 4, note: 'Works the soil before planting' },
  discL:  { name: 'High-speed disc', ...F3, price: 92000, need: 4, job: 'till', wide: 6, note: 'Works the soil before planting' },
  drillS: { name: 'Seed drill', ...F3, price: 11000, need: 1, job: 'seed', wide: 2, note: 'Seeds grain and silage' },
  drillM: { name: 'Disc drill', ...F3, price: 36000, need: 2, job: 'seed', wide: 3, note: 'Seeds grain and silage' },
  drillL: { name: 'Air drill', ...F3, price: 72000, need: 3, job: 'seed', wide: 4, note: 'Seeds grain and silage' },
  drillX: { name: 'Big air drill', ...F3, price: 168000, need: 4, job: 'seed', wide: 6, note: 'Seeds grain and silage' },
  planter: { name: 'Row planter', ...F3, price: 14000, need: 1, job: 'plant', wide: 2, note: 'Plants vegetables, berries and trees' },
  planterL: { name: 'Wide planter', ...F3, price: 48000, need: 2, job: 'plant', wide: 4, note: 'Plants vegetables, berries and trees' },
  sprayerS: { name: 'Sprayer', ...F3, price: 9000, need: 1, job: 'spray', wide: 3, note: 'Keeps weeds down in June, for a bigger crop' },
  sprayerL: { name: 'High-clearance sprayer', ...F3, price: 126000, self: true, job: 'spray', wide: 6, pace: 2.3, road: 3.4, note: 'Keeps weeds down in June. Drives itself, no tractor needed' },
  combineS: { name: 'Used combine', ...H3, price: 36000, self: true, job: 'reap', wide: 2, pace: 1.5, road: 2.6, hold: 500, side: 0.78, tip: 1.1, note: 'Harvests grain' },
  combineM: { name: 'Mid-size combine', ...H3, price: 88000, self: true, job: 'reap', wide: 2, pace: 1.95, road: 2.7, hold: 700, side: 0.78, tip: 1.1, note: 'Harvests grain, a third faster than the used one' },
  combineL: { name: 'Big combine', ...H3, price: 178000, self: true, job: 'reap', wide: 3, pace: 1.85, road: 2.7, hold: 900, side: 0.92, tip: 1.1, note: 'Harvests grain' },
  combineX: { name: 'Tracked combine', ...H3, price: 345000, self: true, job: 'reap', wide: 5, pace: 1.9, road: 2.7, hold: 1400, side: 0.82, tip: 1.1, note: 'Harvests grain, a very wide strip at a time' },
  cartS: { name: 'Grain cart', ...H3, price: 27000, need: 2, cart: 1, hold: 1000, at: -.02, reach: .97, spout: .6, note: 'Takes grain from the combine while it keeps cutting, then fills a truck at the edge of the field or drives home' },
  cartL: { name: 'Big grain cart', ...H3, price: 74000, need: 3, cart: 1, hold: 2000, at: -.06, reach: 1.03, spout: .66, note: 'The same, twice the load' },
  chopper: { name: 'Forage harvester', ...H3, price: 34000, self: true, job: 'chop', blow: 1, wide: 3, pace: 1.5, road: 2.6, note: 'Cuts and chops barley silage straight into a truck driving beside it. Takes two workers' },
  chopperL: { name: 'Big forage harvester', ...H3, price: 118000, self: true, job: 'chop', blow: 1, wide: 4, pace: 1.8, road: 2.8, note: 'The same, wider and faster. Keep a big truck beside it' },
  digger: { name: 'Vegetable harvester', ...H3, price: 26000, need: 1, job: 'dig', wide: 2, hold: 6000, note: 'Potatoes, corn, carrots and pumpkins' },
  diggerL: { name: 'Self-propelled vegetable harvester', ...H3, price: 98000, self: true, job: 'dig', wide: 3, pace: 1.7, road: 2.7, hold: 11000, side: 1.05, note: 'Potatoes, corn, carrots and pumpkins. No tractor needed' },
  picker: { name: 'Fruit picker', ...H3, price: 22000, need: 1, job: 'pick', wide: 2, hold: 5000, note: 'Strawberries, saskatoons and apples' },
  pickerL: { name: 'Self-propelled fruit picker', ...H3, price: 86000, self: true, job: 'pick', wide: 3, pace: 1.65, road: 2.6, hold: 9000, side: 1.0, note: 'Strawberries, saskatoons and apples. No tractor needed' },
  truckS: { name: 'Old grain truck', ...S3, price: 16000, haul: ['grain', 'feed'], load: 'tip', road: 3.9, pace: 1.5, hold: 1000, rear: 0.681, at: 0.333, nose: 0.67, note: 'Grain from the combine to the bins, and on to the elevators. Also silage' },
  truckT: { name: 'Tandem grain truck', ...S3, price: 38000, haul: ['grain', 'feed'], load: 'tip', road: 4, pace: 1.5, hold: 1500, rear: 0.806, at: 0.361, nose: 0.86, note: 'Grain and silage, half as much again' },
  van: { name: 'Produce truck', ...S3, price: 19000, haul: ['produce'], load: 'van', road: 4, pace: 1.5, hold: 12000, rear: 0.764, note: 'Takes everything on pallets to town' },
  pickupO: { name: 'Old farm pickup', ...P3, price: 8000, road: 3.7, mid: 0.225, note: 'Two pallets in the box. Pulls the pickup flatbeds, and fetches new equipment so your tractors can keep working' },
  pickupC: { name: 'Crew-cab pickup', ...P3, price: 37000, road: 4.3, mid: 0.275, note: 'The same, and quicker' },
  pickupD: { name: 'One-ton dually', ...P3, price: 61000, road: 4.7, mid: 0.275, note: 'The same, and the quickest' },
  semiD: { name: 'Used day cab', ...S3, tows: 'semi', price: 26000, road: 3.6, pace: 1.3, mid: 0.319, nose: 0.88, note: 'A semi truck. Pulls any semi trailer' },
  semiH: { name: 'Highway semi', ...S3, tows: 'semi', price: 58000, road: 4.1, pace: 1.3, mid: 0.48, nose: 1.21, note: 'A semi truck. Pulls any semi trailer, faster' },
  semiL: { name: 'Long-nose semi', ...S3, tows: 'semi', price: 82000, road: 4.5, pace: 1.3, mid: 0.53, nose: 1.32, note: 'A semi truck. Pulls any semi trailer, and nothing passes it' },
  hopper: { name: 'Grain hopper trailer', ...L3, price: 20000, haul: ['grain'], load: 'hop', hold: 1900, mid: -0.75, axle: 1.389, at: 0.736, drop: 1.125, rear: 1.611, note: 'Hauls grain' },
  superb: { name: 'Super B grain trailers', ...L3, price: 40000, haul: ['grain'], load: 'hop', hold: 3000, mid: -1, axle: 0.903, hitch2: 0.938, axle2: 0.986, at: 0.375, drop: 1.52, rear: 2.118, note: 'Two in a row, for the biggest loads of grain' },
  silage: { name: 'Silage trailer', ...L3, price: 26000, haul: ['feed'], load: 'floor', hold: 2000, feed: 60, mid: -0.806, axle: 1.389, at: 0.792, drop: 1.722, rear: 1.722, note: 'Twice what the old grain truck takes' },
  flatS: { name: 'Small flatbed', ...L3, trail: 'pickup', price: 3800, haul: ['produce'], load: 'van', hold: 6000, mid: -0.514, pin: 0.255, axle: 0.514, at: 0.806, drop: 1.222, rear: 1.222, note: 'For pallets, behind any pickup' },
  flatG: { name: 'Gooseneck flatbed', ...L3, trail: 'pickup', price: 11000, haul: ['produce'], load: 'van', hold: 12000, mid: -0.903, axle: 1.195, at: 0.972, drop: 1.82, rear: 1.82, note: 'For pallets, behind any pickup' },
  flatL: { name: 'Semi flatbed', ...L3, price: 18000, haul: ['produce'], load: 'van', hold: 20000, mid: -0.875, axle: 1.5, at: 0.903, drop: 1.861, rear: 1.861, note: 'For pallets, behind any semi truck' },
  milk: { name: 'Milk trailer', ...L3, price: 14000, haul: ['milk'], load: 'tank', hold: 9000, mid: -0.75, axle: 1.333, at: 0.764, drop: 1.556, rear: 1.597, note: 'Takes milk from the cattle barn to the dairy in town' },
  milkB: { name: 'Long milk trailer', ...L3, price: 30000, haul: ['milk'], load: 'tank', hold: 18000, mid: -0.945, axle: 1.625, at: 0.945, drop: 1.945, rear: 2.014, note: 'The same, twice the load. For several cattle barns' },
  reefer: { name: 'Refrigerated trailer', ...L3, price: 27000, haul: ['produce'], load: 'van', hold: 26000, mid: -0.861, axle: 1.528, at: 0.903, drop: 1.82, rear: 1.82, note: 'Pallets to town, twice what the produce truck takes' },
};
export const low = n => n.toLowerCase().replace('super b', 'Super B');
export const PULLS = { 2: 'Needs a row tractor or bigger', 3: 'Needs a big row tractor or a four-wheel drive', 4: 'Needs a tractor on tracks' };
export const SELL_BACK = .6;

// ---- buildings. w x h tiles before turning. The front is the +z side.
export const ITEMS = {
  house:   { name: 'Farmhouse', cat: 'Farm', w: 3, h: 3, cost: 24000, beds: 2, note: 'Room for 2 workers' },
  bunk:    { name: 'Bunkhouse', cat: 'Farm', w: 3, h: 2, cost: 16000, beds: 3, note: 'Room for 3 workers' },
  shop:    { name: 'Farm shop', cat: 'Farm', w: 3, h: 3, cost: 28000, limit: 1, park: 2, roof: true, note: 'Parks 2 inside. Workers work 10% faster' },
  shed:    { name: 'Machine shed', cat: 'Parking', w: 4, h: 3, cost: 15000, park: 4, roof: true, note: 'Parks 4 inside, out of the weather' },
  quonset: { name: 'Quonset', cat: 'Parking', w: 3, h: 4, cost: 19000, park: 5, roof: true, note: 'Parks 5 inside, out of the weather' },
  pad:     { name: 'Parking spots', cat: 'Parking', w: 3, h: 2, cost: 2200, park: 3, note: 'Parks 3 outside, where machines wear faster' },
  coop:    { name: 'Chicken barn', cat: 'Barns', w: 5, h: 3, cost: 14000, herd: 'hen', produce: 4000, note: 'Up to 400 hens, for eggs every week' },
  fold:    { name: 'Sheep barn', cat: 'Barns', w: 5, h: 4, cost: 17000, herd: 'sheep', produce: 4000, note: 'Up to 60 sheep, for wool and lamb' },
  sty:     { name: 'Pig barn', cat: 'Barns', w: 5, h: 4, cost: 22000, herd: 'pig', produce: 5000, note: 'Up to 80 pigs, for pork' },
  dairy:   { name: 'Cattle barn', cat: 'Barns', w: 7, h: 5, cost: 28000, herd: 'cow', produce: 4000, milk: 4500, note: 'Up to 30 cattle, for beef, and milk every week. Its tank holds 4,500 litres' },
  glass:   { name: 'Greenhouse', cat: 'Barns', w: 3, h: 4, cost: 22000, glass: 1, produce: 3000, note: 'Berries and vegetables all year round' },
  binS:    { name: 'Small grain bin', cat: 'Storage', w: 1, h: 1, cost: 4500, grain: 1500, note: 'Holds 1,500 bushels' },
  binL:    { name: 'Large grain bin', cat: 'Storage', w: 2, h: 2, cost: 14000, grain: 6000, note: 'Holds 6,000 bushels' },
  pit:     { name: 'Silage pit', cat: 'Storage', w: 4, h: 6, cost: 9000, feed: 100, note: 'Holds 100 tonnes of silage. Cattle and sheep eat it before grain or bought feed' },
  store:   { name: 'Produce shed', cat: 'Storage', w: 3, h: 2, cost: 9000, produce: 30000, note: 'Holds 30 pallets of anything but grain' },
  cold:    { name: 'Cold store', cat: 'Storage', w: 3, h: 3, cost: 32000, produce: 75000, cool: true, note: 'Holds 75 pallets. Food keeps four times as long' },
  grass:   { name: 'Grass', cat: 'Ground', area: true, cost: 0, note: 'Drag over leftover field or lane to turn it back into grass' },
  lane:    { name: 'Gravel lane', cat: 'Ground', line: true, cost: 120, note: 'Drag to draw. Machines drive much faster on it' },
  barn:    { name: 'Red barn', cat: 'Yard', w: 3, h: 4, cost: 18000, produce: 10000, note: 'Holds 10 pallets, and looks the part' },
  tree:    { name: 'Spruce', cat: 'Yard', w: 1, h: 1, cost: 60, keep: true },
  poplar:  { name: 'Poplar', cat: 'Yard', w: 1, h: 1, cost: 60, keep: true },
  garden:  { name: 'Flower garden', cat: 'Yard', w: 2, h: 2, cost: 700, keep: true },
  mill:    { name: 'Windmill', cat: 'Yard', w: 1, h: 1, cost: 2400, keep: true },
  dugout:  { name: 'Dugout', cat: 'Yard', w: 3, h: 3, cost: 5200, note: 'Stored water. Takes the edge off dry spells' },
  flag:    { name: 'Flagpole', cat: 'Yard', w: 1, h: 1, cost: 400, keep: true },
};
export const CATS = ['Farm', 'Barns', 'Parking', 'Storage', 'Ground', 'Yard'];
export const WAGE = 75, HIRE = 1500;                  // dollars a day, and once on hiring
export const TILL_COST = 1.6, SPRAY_COST = 4.5;        // fuel and product, per tile
export const ROAD_COST = .22;                          // fuel per tile driven
export const ELEVATORS = [
  { id: 0, name: 'Northgate Grain', town: 0, colour: '#8d2f24', x: 33.6, z: 6.8, dock: [35, 9], cap: 14000, pay: 1.05 },
  { id: 1, name: 'Coulee Co-op', town: 1, colour: '#2f6a58', x: 117.6, z: 6.8, dock: [119, 9], cap: 11000, pay: .97 },
];
// Where goods on pallets are sold. The town pays more, but the truck has to get through its streets and stop three times.
export const MARKETS = {
  market: { town: 0, name: 'Northgate', x: 52.4, z: 24.5, pay: 1.2, demand: 1, stops: [[56, 23], [49, 24], [42, 18]], says: '3 stops in busy streets', milk: [63, 11], dairy: 'Northgate Dairy', msays: '1 stop, but busy streets' },
  hamlet: { town: 1, name: 'Coulee Bend', x: 110.5, z: 17, pay: .95, demand: .4, stops: [[112, 18]], says: '1 stop, quiet roads', milk: [126, 11], dairy: 'Coulee Bend Cheese', msays: '1 stop, quiet roads' },
};
// Or the buyer sends a truck to the farm: the price in Northgate, less a fee. No truck or worker needed.
export const PICKUP = { name: 'Buyer picks up', fee: .25, says: 'No truck or worker needed' };
export const DEALER = { name: 'Dealer', x: 31.6, z: 24, dock: [35, 24] };
export const LOAN_MAX = 120000, LOAN_RATE = .0016;      // per day
export const NAMES = 'Aaron Abby Ali Amara Andre Anika Asha Ben Bev Blake Bonnie Brett Carla Carmen Cass Chloe Clint Cody Colleen Curtis Dale Dana Darcy Dev Diego Dot Duane Elena Elsie Emil Erik Farah Fern Gail Gord Grace Hank Harvey Hassan Hazel Ian Ines Iris Ivan Jade Jared Jo Joel June Kai Kara Kenji Kim Kofi Kyle Lena Leo Liam Lorne Lucia Mae Marcel Marv Mateo Maya Mei Milo Mona Murray Nadia Neil Nina Noah Omar Orest Owen Paula Pearl Pete Priya Quinn Rae Ravi Reid Rosa Ruth Sam Sana Sasha Shane Sienna Sven Tara Tess Theo Tomas Travis Uma Vera Vince Walt Wanda Wes Will Yara Zoe'.split(' ');
export const LAST = 'Adeyemi Andersen Arsenault Bains Baker Beaudry Bergen Blackwood Boyko Campbell Cardinal Chen Clarke Cruz Dhaliwal Doyle Dubois Erickson Evans Fedoruk Fehr Flores Fraser Friesen Garcia Gill Grant Hansen Harris Hughes Ibrahim Jensen Johal Kaur Kim Klassen Kowalchuk Kuzyk Laframboise Larsen Lavoie Lee MacLeod Makarenko Martens McKay Melnyk Mensah Morin Nakamura Neufeld Nguyen Novak Okafor Olsen Park Patel Penner Petrov Quist Rao Redcrow Reimer Rempel Reyes Romaniuk Santos Schmidt Sharma Singh Sinclair Stewart Suzuki Thiessen Tkachuk Tran Unger Vogel Walker Wiebe Wong Wozniak Yaremko Young Zacharias'.split(' ');
export const money = v => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-CA');
export const num = v => Math.round(v).toLocaleString('en-CA');
