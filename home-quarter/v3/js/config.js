// Everything that is a number or a name. No DOM and no graphics here, so the simulation can run on its own.
export const N = 85;                 // the map is N x N tiles, one tile is a quarter acre
export const PITCH = 14;             // a road every 14 tiles, so a parcel is 13 x 13 inside its roads
export const BLOCKS = 6;
export const TOWN = [1, 4];          // block columns the town fills, in rows 0 and 1
export const HOME = [2, 3];          // the home parcel, column and row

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
  potato:  { name: 'Potatoes',     kind: 'veg', unit: 'crates', plant: [16, 21], grow: 16, stand: 6, yield: 13, price: 19, seed: 46, look: 'potato', demand: 900, spoil: .008 },
  corn:    { name: 'Sweet corn',   kind: 'veg', unit: 'crates', plant: [18, 22], grow: 13, stand: 4, yield: 11, price: 21, seed: 36, look: 'corn', demand: 600, spoil: .05 },
  pumpkin: { name: 'Pumpkins',     kind: 'veg', unit: 'crates', plant: [18, 22], grow: 17, stand: 6, yield: 9,  price: 27, seed: 40, look: 'pumpkin', demand: 420, spoil: .015 },
  carrot:  { name: 'Carrots',      kind: 'veg', unit: 'crates', plant: [16, 23], grow: 13, stand: 8, yield: 12, price: 22, seed: 44, look: 'carrot', demand: 650, spoil: .012 },
  berry:   { name: 'Strawberries', kind: 'fruit', unit: 'crates', plant: [16, 24], perennial: 1, season: [22, 27], yield: 10, price: 38, seed: 95, look: 'berry', demand: 380, spoil: .09 },
  sask:    { name: 'Saskatoons',   kind: 'fruit', unit: 'crates', plant: [15, 23], perennial: 1, season: [25, 30], yield: 9,  price: 41, seed: 120, look: 'sask', demand: 360, spoil: .07 },
  apple:   { name: 'Apples',       kind: 'fruit', unit: 'crates', plant: [15, 23], perennial: 2, season: [33, 38], yield: 14, price: 34, seed: 170, look: 'apple', demand: 520, spoil: .02 },
};
export const GRAINS = Object.keys(CROPS).filter(k => CROPS[k].kind === 'grain');
export const PRODUCE = Object.keys(CROPS).filter(k => CROPS[k].kind !== 'grain');

// ---- machines. job: what it can do. need: it has to be pulled by a tractor of at least this pull.
// wide: tiles per pass. pace: tiles a second in the field. hold: what it carries.
export const MACHINES = {
  tractorS: { name: 'Utility tractor', group: 'Tractors', price: 18000, pull: 1, pace: 1.45, road: 3, model: 'tractorS', note: 'Pulls light equipment' },
  tractorM: { name: 'Row tractor', group: 'Tractors', price: 58000, pull: 2, pace: 1.7, road: 3.2, model: 'tractorM', note: 'Pulls light and medium equipment' },
  tractorL: { name: 'Four-wheel-drive tractor', group: 'Tractors', price: 132000, pull: 3, pace: 1.9, road: 3.2, model: 'tractorL', note: 'Pulls anything' },
  cultS:  { name: 'Cultivator', group: 'Field work', price: 7500, need: 1, job: 'till', wide: 2, model: 'cultS' },
  cultL:  { name: 'Wide cultivator', group: 'Field work', price: 34000, need: 3, job: 'till', wide: 4, model: 'cultL' },
  drillS: { name: 'Seed drill', group: 'Field work', price: 11000, need: 1, job: 'seed', wide: 2, model: 'drillS', note: 'Seeds grain' },
  drillL: { name: 'Air drill', group: 'Field work', price: 72000, need: 3, job: 'seed', wide: 4, model: 'drillL', note: 'Seeds grain' },
  planter: { name: 'Row planter', group: 'Field work', price: 14000, need: 1, job: 'plant', wide: 2, model: 'planter', note: 'Plants vegetables, berries and trees' },
  sprayerS: { name: 'Sprayer', group: 'Field work', price: 9000, need: 1, job: 'spray', wide: 3, model: 'sprayerS', note: 'Keeps weeds down in June, for a bigger crop' },
  combineS: { name: 'Used combine', group: 'Harvest', price: 36000, self: true, job: 'reap', wide: 2, pace: 1.5, road: 2.6, hold: 500, side: .95, model: 'combineS', note: 'Harvests grain' },
  combineL: { name: 'Big combine', group: 'Harvest', price: 178000, self: true, job: 'reap', wide: 3, pace: 1.75, road: 2.7, hold: 900, side: 1.1, model: 'combineL', note: 'Harvests grain' },
  digger: { name: 'Vegetable harvester', group: 'Harvest', price: 26000, need: 1, job: 'dig', wide: 2, hold: 260, model: 'digger', note: 'Potatoes, corn, carrots and pumpkins' },
  picker: { name: 'Fruit picker', group: 'Harvest', price: 22000, need: 1, job: 'pick', wide: 2, hold: 220, model: 'picker', note: 'Strawberries, saskatoons and apples' },
  truckS: { name: 'Grain truck', group: 'Trucks', price: 16000, self: true, haul: 'grain', road: 3.9, pace: 1.5, hold: 1000, model: 'truckS', note: 'Takes grain from the combine to the bins, and from the bins to the elevators' },
  truckL: { name: 'Super B grain truck', group: 'Trucks', price: 84000, self: true, haul: 'grain', road: 3.7, pace: 1.3, hold: 2700, model: 'truckL', note: 'Hauls grain, nearly three loads in one' },
  van: { name: 'Produce truck', group: 'Trucks', price: 19000, self: true, haul: 'produce', road: 4, pace: 1.5, hold: 520, model: 'van', note: 'Takes fruit and vegetables to the market' },
};
export const SELL_BACK = .6;

// ---- buildings. w x h tiles before turning. The front is the +z side.
export const ITEMS = {
  house:   { name: 'Farmhouse', cat: 'Farm', w: 3, h: 3, cost: 24000, beds: 2, note: 'Room for 2 workers' },
  bunk:    { name: 'Bunkhouse', cat: 'Farm', w: 3, h: 2, cost: 16000, beds: 3, note: 'Room for 3 workers' },
  shop:    { name: 'Farm shop', cat: 'Farm', w: 3, h: 3, cost: 28000, limit: 1, park: 2, roof: true, note: 'Parks 2 inside. Workers work 10% faster' },
  shed:    { name: 'Machine shed', cat: 'Parking', w: 4, h: 3, cost: 15000, park: 4, roof: true, note: 'Parks 4 inside, out of the weather' },
  quonset: { name: 'Quonset', cat: 'Parking', w: 3, h: 4, cost: 19000, park: 5, roof: true, note: 'Parks 5 inside, out of the weather' },
  pad:     { name: 'Parking spots', cat: 'Parking', w: 3, h: 2, cost: 2200, park: 3, note: 'Parks 3 outside, where machines wear faster' },
  binS:    { name: 'Small grain bin', cat: 'Storage', w: 1, h: 1, cost: 4500, grain: 1500, note: 'Holds 1,500 bushels' },
  binL:    { name: 'Large grain bin', cat: 'Storage', w: 2, h: 2, cost: 14000, grain: 6000, note: 'Holds 6,000 bushels' },
  store:   { name: 'Produce shed', cat: 'Storage', w: 3, h: 2, cost: 9000, produce: 1200, note: 'Holds 1,200 crates' },
  cold:    { name: 'Cold store', cat: 'Storage', w: 3, h: 3, cost: 32000, produce: 3000, cool: true, note: 'Holds 3,000 crates. All produce keeps four times as long' },
  lane:    { name: 'Gravel lane', cat: 'Lanes', line: true, cost: 120, note: 'Drag to draw. Machines drive much faster on it' },
  barn:    { name: 'Red barn', cat: 'Yard', w: 3, h: 4, cost: 18000, produce: 400, note: 'Holds 400 crates, and looks the part' },
  tree:    { name: 'Spruce', cat: 'Yard', w: 1, h: 1, cost: 60, keep: true },
  poplar:  { name: 'Poplar', cat: 'Yard', w: 1, h: 1, cost: 60, keep: true },
  garden:  { name: 'Flower garden', cat: 'Yard', w: 2, h: 2, cost: 700, keep: true },
  mill:    { name: 'Windmill', cat: 'Yard', w: 1, h: 1, cost: 2400, keep: true },
  dugout:  { name: 'Dugout', cat: 'Yard', w: 3, h: 3, cost: 5200, note: 'Stored water. Takes the edge off dry spells' },
  flag:    { name: 'Flagpole', cat: 'Yard', w: 1, h: 1, cost: 400, keep: true },
};
export const CATS = ['Farm', 'Parking', 'Storage', 'Lanes', 'Yard'];
export const WAGE = 75, HIRE = 1500;                  // dollars a day, and once on hiring
export const TILL_COST = 1.6, SPRAY_COST = 4.5;        // fuel and product, per tile
export const ROAD_COST = .22;                          // fuel per tile driven
export const ELEVATORS = [
  { id: 0, name: 'Northgate Grain', colour: '#8d2f24', x: 33.6, z: 6.8, dock: [35, 9], cap: 14000 },
  { id: 1, name: 'Coulee Co-op', colour: '#2f6a58', x: 47.6, z: 6.8, dock: [49, 9], cap: 14000 },
];
export const MARKET = { name: 'Town market', x: 52.4, z: 24.5, dock: [49, 24] };
export const DEALER = { name: 'Dealer', x: 31.6, z: 24, dock: [35, 24] };
export const LOAN_MAX = 120000, LOAN_RATE = .0016;      // per day
export const NAMES = 'Aaron Abby Ali Amara Andre Anika Asha Ben Bev Blake Bonnie Brett Carla Carmen Cass Chloe Clint Cody Colleen Curtis Dale Dana Darcy Dev Diego Dot Duane Elena Elsie Emil Erik Farah Fern Gail Gord Grace Hank Harvey Hassan Hazel Ian Ines Iris Ivan Jade Jared Jo Joel June Kai Kara Kenji Kim Kofi Kyle Lena Leo Liam Lorne Lucia Mae Marcel Marv Mateo Maya Mei Milo Mona Murray Nadia Neil Nina Noah Omar Orest Owen Paula Pearl Pete Priya Quinn Rae Ravi Reid Rosa Ruth Sam Sana Sasha Shane Sienna Sven Tara Tess Theo Tomas Travis Uma Vera Vince Walt Wanda Wes Will Yara Zoe'.split(' ');
export const LAST = 'Adeyemi Andersen Arsenault Bains Baker Beaudry Bergen Blackwood Boyko Campbell Cardinal Chen Clarke Cruz Dhaliwal Doyle Dubois Erickson Evans Fedoruk Fehr Flores Fraser Friesen Garcia Gill Grant Hansen Harris Hughes Ibrahim Jensen Johal Kaur Kim Klassen Kowalchuk Kuzyk Laframboise Larsen Lavoie Lee MacLeod Makarenko Martens McKay Melnyk Mensah Morin Nakamura Neufeld Nguyen Novak Okafor Olsen Park Patel Penner Petrov Quist Rao Redcrow Reimer Rempel Reyes Romaniuk Santos Schmidt Sharma Singh Sinclair Stewart Suzuki Thiessen Tkachuk Tran Unger Vogel Walker Wiebe Wong Wozniak Yaremko Young Zacharias'.split(' ');
export const money = v => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-CA');
export const num = v => Math.round(v).toLocaleString('en-CA');
