// Shared constants and the data catalogue. No DOM, no rendering. Used by sim, renderer and UI.
export const N = 96;            // map is N x N tiles
export const BORDER = 8;        // scenery ring that can never be built on
export const PARCEL = 16;       // land is bought in 16x16 parcels, 5x5 of them inside the border
export const M_PER_TILE = 18;   // one tile is 18 metres
export const RWY_FT = 164;       // runway length is compressed: one tile of runway counts as 50 m, 164 ft
export const rwyFt = n => (Math.round(n * RWY_FT / 100) * 100).toLocaleString('en-CA') + ' ft';

// Isometric projection (art pixels). +x goes down-right, +y goes down-left, camera looks from (+,+,+).
export const TW = 96, TH = 48;  // tile diamond size in art pixels
export const ZP = 58.79;        // art pixels per tile-unit of height
export const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // rot 0..3. Compass: 0=East(090) 1=South(180) 2=West(270) 3=North(360)
export const RWY_HDG = [90, 180, 270, 360];

// Ground cover ids (state.ground, one byte per tile)
export const G = { GRASS: 0, TAXI: 1, ROAD: 2, APRON: 3, RUNWAY: 4, STAND: 5, WATER: 6, FIELD: 7, HIGHWAY: 8, BUILDING: 9 };

export const SIZE_NAME = { S: 'Light', M: 'Standard', L: 'Heavy' };

// Aircraft. len/span metres. stand: S (1x1) M (3x3) L (5x5). rwy: minimum runway length in tiles.
// taxi in tiles/s, turn: base turnaround in game minutes, fuel: tonnes uplift per typical turn.
// price: purchase price for the player's own airline. range in km. engines: prop|jet.
export const AIRCRAFT = {
  c208:  { name: '208 Caravan',      cls: 'Turboprop',     len: 12.7, span: 15.9, stand: 'S', rwy: 20, pax: 9,   cargo: 1,   turn: 45, fuel: 0.6, taxi: 1.88, range: 1200,  price: 0.55e6,  engines: 'prop', lvl: 1 },
  be20:  { name: 'King Air 200',     cls: 'Turboprop',     len: 13.4, span: 16.6, stand: 'S', rwy: 20, pax: 9,   cargo: 0.5, turn: 45, fuel: 0.9, taxi: 1.88, range: 2800,  price: 0.9e6,  engines: 'prop', lvl: 1 },
  c25b:  { name: 'Citation CJ3',     cls: 'Light jet',     len: 15.6, span: 16.3, stand: 'S', rwy: 22, pax: 8,   cargo: 0.4, turn: 50, fuel: 1.4, taxi: 2, range: 3700,  price: 1.6e6,    engines: 'jet',  lvl: 1 },
  dc3:   { name: 'DC-3',             cls: 'Classic',       len: 19.7, span: 29.0, stand: 'M', rwy: 23, pax: 28,  cargo: 3,   turn: 60, fuel: 1.6, taxi: 1.5, range: 2400,  price: 0,      engines: 'prop', lvl: 1, special: true },
  dh8d:  { name: 'Dash 8-400',       cls: 'Regional',      len: 32.8, span: 28.4, stand: 'M', rwy: 33, pax: 78,  cargo: 3,   turn: 55, fuel: 3,   taxi: 1.75, range: 2000,  price: 3.2e6,   engines: 'prop', lvl: 2 },
  e175:  { name: 'E175',             cls: 'Regional jet',  len: 31.7, span: 28.7, stand: 'M', rwy: 50, pax: 82,  cargo: 3,   turn: 60, fuel: 5,   taxi: 1.88, range: 3700,  price: 5.5e6,   engines: 'jet',  lvl: 2 },
  b738:  { name: '737-800',          cls: 'Narrow body',   len: 39.5, span: 35.8, stand: 'M', rwy: 51, pax: 178, cargo: 6,   turn: 70, fuel: 11,  taxi: 1.88, range: 5400,  price: 9.5e6,   engines: 'jet',  lvl: 3 },
  a321:  { name: 'A321neo',          cls: 'Narrow body',   len: 44.5, span: 35.8, stand: 'M', rwy: 44, pax: 210, cargo: 7,   turn: 75, fuel: 13,  taxi: 1.88, range: 6500,  price: 12.5e6,   engines: 'jet',  lvl: 3 },
  b763:  { name: '767-300F',         cls: 'Freighter',     len: 54.9, span: 47.6, stand: 'L', rwy: 59, pax: 0,   cargo: 52,  turn: 110, fuel: 32,  taxi: 1.62, range: 6000,  price: 15e6,  engines: 'jet',  lvl: 3, freighter: true },
  b789:  { name: '787-9',            cls: 'Wide body',     len: 62.8, span: 60.1, stand: 'L', rwy: 63, pax: 292, cargo: 18,  turn: 130, fuel: 48,  taxi: 1.62, range: 14100, price: 28e6,  engines: 'jet',  lvl: 3 },
  b744:  { name: '747-400',          cls: 'Wide body',     len: 70.7, span: 64.4, stand: 'L', rwy: 72, pax: 416, cargo: 25,  turn: 150, fuel: 90,  taxi: 1.5, range: 13400, price: 34e6,  engines: 'jet',  lvl: 4 },
  b377:  { name: '377 Stratocruiser',cls: 'Classic',       len: 33.6, span: 43.1, stand: 'M', rwy: 41, pax: 84,  cargo: 5,   turn: 85, fuel: 9,   taxi: 1.5, range: 6700,  price: 0,      engines: 'prop', lvl: 2, special: true },
  conc:  { name: 'Concorde',         cls: 'Supersonic',    len: 61.7, span: 25.6, stand: 'L', rwy: 72, pax: 100, cargo: 2,   turn: 130, fuel: 80,  taxi: 1.75, range: 7200,  price: 0,      engines: 'jet',  lvl: 4, special: true },
  c172:  { name: 'Skyhawk 172',      cls: 'Trainer',       len: 8.3,  span: 11.0, stand: 'S', rwy: 20, pax: 3,   cargo: 0.1, turn: 35, fuel: 0.1, taxi: 1.75, range: 1100,  price: 0.16e6, engines: 'prop', lvl: 1 },
  pa31:  { name: 'Navajo',           cls: 'Piston twin',   len: 9.94, span: 12.4, stand: 'S', rwy: 20, pax: 7,   cargo: 0.5, turn: 40, fuel: 0.3, taxi: 1.85, range: 1800,  price: 0.38e6, engines: 'prop', lvl: 1 },
  b350:  { name: 'King Air 350',     cls: 'Turboprop',     len: 14.2, span: 17.7, stand: 'S', rwy: 23, pax: 11,  cargo: 0.7, turn: 45, fuel: 1.1, taxi: 1.88, range: 3300,  price: 1.3e6,  engines: 'prop', lvl: 1 },
  pc12:  { name: 'PC-12',            cls: 'Turboprop',     len: 14.4, span: 16.3, stand: 'S', rwy: 20, pax: 9,   cargo: 0.6, turn: 45, fuel: 0.9, taxi: 1.88, range: 3300,  price: 1.1e6,  engines: 'prop', lvl: 1 },
  dhc6:  { name: 'Twin Otter',       cls: 'Turboprop',     len: 15.8, span: 19.8, stand: 'S', rwy: 20, pax: 19,  cargo: 1.2, turn: 45, fuel: 1.0, taxi: 1.75, range: 1400,  price: 1.0e6,  engines: 'prop', lvl: 1 },
  c501:  { name: 'Citation 501SP',   cls: 'Light jet',     len: 13.3, span: 14.4, stand: 'S', rwy: 23, pax: 7,   cargo: 0.3, turn: 50, fuel: 1.2, taxi: 2,    range: 2500,  price: 0.8e6,  engines: 'jet',  lvl: 1 },
  glf6:  { name: 'G650',             cls: 'Long range jet',len: 30.4, span: 30.4, stand: 'M', rwy: 40, pax: 14,  cargo: 1,   turn: 70, fuel: 12,  taxi: 1.88, range: 12900, price: 9e6,    engines: 'jet',  lvl: 2 },
  crj9:  { name: 'CRJ900',           cls: 'Regional jet',  len: 36.2, span: 24.9, stand: 'M', rwy: 43, pax: 76,  cargo: 3,   turn: 58, fuel: 5,   taxi: 1.88, range: 2900,  price: 5e6,    engines: 'jet',  lvl: 2 },
  bcs3:  { name: 'A220-300',         cls: 'Narrow body',   len: 38.7, span: 35.1, stand: 'M', rwy: 42, pax: 137, cargo: 5,   turn: 65, fuel: 9,   taxi: 1.88, range: 6300,  price: 9e6,    engines: 'jet',  lvl: 3 },
  b77w:  { name: '777-300ER',        cls: 'Wide body',     len: 73.9, span: 64.8, stand: 'L', rwy: 68, pax: 368, cargo: 24,  turn: 140,fuel: 80,  taxi: 1.55, range: 13600, price: 36e6,   engines: 'jet',  lvl: 4 },
  a388:  { name: 'A380-800',         cls: 'Super heavy',   len: 72.7, span: 79.8, stand: 'L', rwy: 66, pax: 525, cargo: 22,  turn: 170,fuel: 130, taxi: 1.45, range: 14800, price: 48e6,   engines: 'jet',  lvl: 4 },
  e50p:  { name: 'Phenom 100',       cls: 'Light jet',     len: 12.8, span: 12.3, stand: 'S', rwy: 22, pax: 6,   cargo: 0.3, turn: 45, fuel: 0.9, taxi: 2,    range: 2200,  price: 1.0e6,  engines: 'jet',  lvl: 1 },
  e55p:  { name: 'Phenom 300',       cls: 'Light jet',     len: 15.9, span: 16.2, stand: 'S', rwy: 22, pax: 8,   cargo: 0.4, turn: 50, fuel: 1.3, taxi: 2,    range: 3650,  price: 1.9e6,  engines: 'jet',  lvl: 1 },
  fa50:  { name: 'Falcon 50',        cls: 'Long range jet',len: 18.5, span: 18.9, stand: 'M', rwy: 33, pax: 9,   cargo: 0.6, turn: 60, fuel: 4,   taxi: 1.88, range: 5700,  price: 2.4e6,  engines: 'jet',  lvl: 2 },
  f900:  { name: 'Falcon 900',       cls: 'Long range jet',len: 20.2, span: 19.7, stand: 'M', rwy: 36, pax: 12,  cargo: 0.8, turn: 65, fuel: 6,   taxi: 1.88, range: 7400,  price: 4.2e6,  engines: 'jet',  lvl: 2 },
  fa7x:  { name: 'Falcon 7X',        cls: 'Long range jet',len: 23.4, span: 26.2, stand: 'M', rwy: 39, pax: 14,  cargo: 0.9, turn: 68, fuel: 9,   taxi: 1.88, range: 11000, price: 7e6,    engines: 'jet',  lvl: 2 },
  b722:  { name: '727-200',          cls: 'Narrow body',   len: 46.7, span: 32.9, stand: 'M', rwy: 57, pax: 155, cargo: 8,   turn: 75, fuel: 19,  taxi: 1.85, range: 4400,  price: 4e6,    engines: 'jet',  lvl: 3 },
  a20n:  { name: 'A320neo',          cls: 'Narrow body',   len: 37.6, span: 35.8, stand: 'M', rwy: 43, pax: 180, cargo: 6,   turn: 66, fuel: 10,  taxi: 1.88, range: 6300,  price: 10.5e6, engines: 'jet',  lvl: 3 },
  b38m:  { name: '737 MAX 8',        cls: 'Narrow body',   len: 39.5, span: 35.9, stand: 'M', rwy: 56, pax: 178, cargo: 6,   turn: 68, fuel: 10,  taxi: 1.88, range: 6500,  price: 11e6,   engines: 'jet',  lvl: 3 },
  b752:  { name: '757-200',          cls: 'Narrow body',   len: 47.3, span: 38.0, stand: 'M', rwy: 46, pax: 200, cargo: 9,   turn: 80, fuel: 17,  taxi: 1.85, range: 7200,  price: 7.5e6,  engines: 'jet',  lvl: 3 },
  dc10:  { name: 'DC-10-30',         cls: 'Wide body',     len: 55.5, span: 50.4, stand: 'L', rwy: 71, pax: 270, cargo: 20,  turn: 125,fuel: 62,  taxi: 1.6,  range: 10600, price: 12e6,   engines: 'jet',  lvl: 4 },
  l101:  { name: 'L-1011 TriStar',   cls: 'Wide body',     len: 54.2, span: 47.3, stand: 'L', rwy: 55, pax: 256, cargo: 18,  turn: 125,fuel: 58,  taxi: 1.6,  range: 7400,  price: 11e6,   engines: 'jet',  lvl: 3 },
  md11:  { name: 'MD-11F',           cls: 'Freighter',     len: 61.2, span: 51.7, stand: 'L', rwy: 66, pax: 0,   cargo: 85,  turn: 125,fuel: 64,  taxi: 1.6,  range: 7200,  price: 18e6,   engines: 'jet',  lvl: 4, freighter: true },
  a339:  { name: 'A330-900',         cls: 'Wide body',     len: 63.7, span: 64.0, stand: 'L', rwy: 61, pax: 287, cargo: 20,  turn: 130,fuel: 46,  taxi: 1.6,  range: 13300, price: 27e6,   engines: 'jet',  lvl: 3 },
  a359:  { name: 'A350-900',         cls: 'Wide body',     len: 66.8, span: 64.4, stand: 'L', rwy: 58, pax: 315, cargo: 22,  turn: 135,fuel: 47,  taxi: 1.6,  range: 15000, price: 31e6,   engines: 'jet',  lvl: 4 },
  b748:  { name: '747-8',            cls: 'Wide body',     len: 76.3, span: 68.4, stand: 'L', rwy: 69, pax: 467, cargo: 28,  turn: 160,fuel: 88,  taxi: 1.48, range: 14800, price: 42e6,   engines: 'jet',  lvl: 4 },
  rj85:  { name: 'Avro RJ85',        cls: 'Regional jet',  len: 28.6, span: 26.3, stand: 'M', rwy: 31, pax: 85,  cargo: 3,   turn: 58, fuel: 5.5, taxi: 1.85, range: 2900,  price: 3.6e6,  engines: 'jet',  lvl: 2 },
  rj1h:  { name: 'Avro RJ100',       cls: 'Regional jet',  len: 31.0, span: 26.3, stand: 'M', rwy: 34, pax: 97,  cargo: 4,   turn: 60, fuel: 6,   taxi: 1.85, range: 2700,  price: 4.1e6,  engines: 'jet',  lvl: 2 },
  sf50:  { name: 'Vision Jet',       cls: 'Light jet',     len: 9.4,  span: 11.8, stand: 'S', rwy: 22, pax: 5,   cargo: 0.2, turn: 40, fuel: 0.5, taxi: 1.9,  range: 2200,  price: 0.7e6,  engines: 'jet',  lvl: 1 },
  hdjt:  { name: 'HondaJet',         cls: 'Light jet',     len: 13.0, span: 12.1, stand: 'S', rwy: 27, pax: 6,   cargo: 0.3, turn: 45, fuel: 0.9, taxi: 2,    range: 2650,  price: 1.2e6,  engines: 'jet',  lvl: 1 },
  c750:  { name: 'Citation X',       cls: 'Long range jet',len: 22.05, span: 19.4, stand: 'M', rwy: 35, pax: 9,  cargo: 0.6, turn: 60, fuel: 5,   taxi: 2,    range: 6000,  price: 3.0e6,  engines: 'jet',  lvl: 2 },
  cl35:  { name: 'Challenger 350',   cls: 'Long range jet',len: 20.9, span: 21.0, stand: 'M', rwy: 33, pax: 10,  cargo: 0.7, turn: 62, fuel: 5,   taxi: 1.88, range: 5900,  price: 3.6e6,  engines: 'jet',  lvl: 2 },
  lj45:  { name: 'Learjet 45',       cls: 'Light jet',     len: 17.7, span: 14.6, stand: 'S', rwy: 32, pax: 8,   cargo: 0.4, turn: 50, fuel: 1.8, taxi: 2,    range: 3150,  price: 1.4e6,  engines: 'jet',  lvl: 1 },
  p180:  { name: 'Avanti',           cls: 'Turboprop',     len: 14.4, span: 14.0, stand: 'S', rwy: 22, pax: 8,   cargo: 0.4, turn: 45, fuel: 0.9, taxi: 1.9,  range: 2600,  price: 1.2e6,  engines: 'prop', lvl: 1 },
  sr22:  { name: 'Cirrus SR22',      cls: 'Piston single', len: 7.92, span: 11.7, stand: 'S', rwy: 20, pax: 3,   cargo: 0.1, turn: 35, fuel: 0.2, taxi: 1.8,  range: 1900,  price: 0.3e6,  engines: 'prop', lvl: 1 },
  b190:  { name: 'Beech 1900D',      cls: 'Commuter',      len: 17.6, span: 17.6, stand: 'S', rwy: 26, pax: 19,  cargo: 0.9, turn: 42, fuel: 1.3, taxi: 1.85, range: 2300,  price: 1.4e6,  engines: 'prop', lvl: 2 },
  pa28:  { name: 'Piper Archer', cls: 'Trainer', len: 7.32, span: 10.8, stand: 'S', rwy: 20, pax: 3, cargo: 0.1, turn: 35, fuel: 0.1, taxi: 1.75, range: 960, price: 0.17e6, engines: 'prop', lvl: 1 },
  pa46:  { name: 'Piper Malibu', cls: 'Piston single', len: 8.81, span: 13.1, stand: 'S', rwy: 20, pax: 5, cargo: 0.2, turn: 38, fuel: 0.25, taxi: 1.82, range: 2480, price: 0.45e6, engines: 'prop', lvl: 1 },
  tbm9:  { name: 'TBM 940', cls: 'Turboprop', len: 10.74, span: 12.8, stand: 'S', rwy: 20, pax: 5, cargo: 0.4, turn: 40, fuel: 0.6, taxi: 1.88, range: 3200, price: 0.9e6, engines: 'prop', lvl: 1 },
  cl60:  { name: 'Challenger 650', cls: 'Long range jet', len: 20.85, span: 19.6, stand: 'M', rwy: 39, pax: 12, cargo: 0.9, turn: 64, fuel: 8, taxi: 1.88, range: 7400, price: 4.6e6, engines: 'jet', lvl: 2 },
  g280:  { name: 'G280', cls: 'Long range jet', len: 20.37, span: 19.2, stand: 'M', rwy: 32, pax: 10, cargo: 0.8, turn: 62, fuel: 6, taxi: 1.88, range: 6670, price: 4e6, engines: 'jet', lvl: 2 },
  glf4:  { name: 'G-IV', cls: 'Long range jet', len: 26.92, span: 23.7, stand: 'M', rwy: 37, pax: 14, cargo: 1, turn: 66, fuel: 10, taxi: 1.88, range: 7800, price: 4.2e6, engines: 'jet', lvl: 2 },
  glf5:  { name: 'G550', cls: 'Long range jet', len: 29.39, span: 28.5, stand: 'M', rwy: 40, pax: 14, cargo: 1, turn: 70, fuel: 12, taxi: 1.88, range: 12500, price: 7e6, engines: 'jet', lvl: 2 },
  ga7c:  { name: 'G700', cls: 'Long range jet', len: 33.48, span: 31.4, stand: 'M', rwy: 42, pax: 16, cargo: 1.2, turn: 72, fuel: 13, taxi: 1.88, range: 14300, price: 11e6, engines: 'jet', lvl: 2 },
  at42:  { name: 'ATR 42-600', cls: 'Regional', len: 22.67, span: 24.6, stand: 'M', rwy: 26, pax: 48, cargo: 1.5, turn: 45, fuel: 1.8, taxi: 1.75, range: 1300, price: 2.2e6, engines: 'prop', lvl: 2 },
  dhc2:  { name: 'DHC-2 Beaver', cls: 'Bush plane', len: 9.22, span: 14.6, stand: 'S', rwy: 20, pax: 6, cargo: 0.5, turn: 35, fuel: 0.3, taxi: 1.7, range: 730, price: 0.4e6, engines: 'prop', lvl: 1 },
  be58:  { name: 'Baron 58', cls: 'Piston twin', len: 9.09, span: 11.5, stand: 'S', rwy: 20, pax: 5, cargo: 0.3, turn: 35, fuel: 0.4, taxi: 1.88, range: 2700, price: 0.6e6, engines: 'prop', lvl: 1 },
  pc24:  { name: 'PC-24', cls: 'Light jet', len: 16.85, span: 17, stand: 'S', rwy: 20, pax: 8, cargo: 0.8, turn: 50, fuel: 1.8, taxi: 2, range: 3700, price: 2.6e6, engines: 'jet', lvl: 1 },
  gl7t:  { name: 'Global 7500', cls: 'Long range jet', len: 33.9, span: 31.7, stand: 'M', rwy: 39, pax: 17, cargo: 1.2, turn: 72, fuel: 14, taxi: 1.88, range: 14200, price: 12e6, engines: 'jet', lvl: 2 },
  sf34:  { name: 'Saab 340', cls: 'Regional', len: 19.73, span: 21.4, stand: 'M', rwy: 29, pax: 34, cargo: 1.2, turn: 42, fuel: 1.3, taxi: 1.75, range: 1700, price: 1.5e6, engines: 'prop', lvl: 2 },
  e145:  { name: 'ERJ-145', cls: 'Regional jet', len: 29.87, span: 20, stand: 'M', rwy: 50, pax: 50, cargo: 1.8, turn: 50, fuel: 3.4, taxi: 1.88, range: 2800, price: 3.2e6, engines: 'jet', lvl: 2 },
  e295:  { name: 'E195-E2', cls: 'Narrow body', len: 41.5, span: 35.1, stand: 'M', rwy: 44, pax: 132, cargo: 4.5, turn: 62, fuel: 7.5, taxi: 1.88, range: 4800, price: 8.2e6, engines: 'jet', lvl: 3 },
  a319:  { name: 'A319', cls: 'Narrow body', len: 33.84, span: 35.8, stand: 'M', rwy: 41, pax: 138, cargo: 4.5, turn: 62, fuel: 9, taxi: 1.88, range: 6300, price: 7e6, engines: 'jet', lvl: 3 },
  dc93:  { name: 'DC-9', cls: 'Narrow body', len: 36.37, span: 28.5, stand: 'M', rwy: 47, pax: 105, cargo: 4.5, turn: 60, fuel: 9.5, taxi: 1.85, range: 2800, price: 2.4e6, engines: 'jet', lvl: 3 },
  b767:  { name: '767-300ER', cls: 'Wide body', len: 54.94, span: 47.6, stand: 'L', rwy: 54, pax: 218, cargo: 14, turn: 105, fuel: 38, taxi: 1.7, range: 11000, price: 14e6, engines: 'jet', lvl: 3 },
  a346:  { name: 'A340-600', cls: 'Wide body', len: 75.36, span: 63.5, stand: 'L', rwy: 70, pax: 360, cargo: 22, turn: 140, fuel: 95, taxi: 1.5, range: 14400, price: 24e6, engines: 'jet', lvl: 4 },
  b77f:  { name: '777F', cls: 'Freighter', len: 63.73, span: 64.8, stand: 'L', rwy: 63, pax: 0, cargo: 100, turn: 130, fuel: 72, taxi: 1.55, range: 9200, price: 33e6, engines: 'jet', lvl: 4, freighter: true },
  b703:  { name: '707-320', cls: 'Classic', len: 46.61, span: 44.4, stand: 'L', rwy: 68, pax: 147, cargo: 8, turn: 85, fuel: 34, taxi: 1.8, range: 9900, price: 0, engines: 'jet', lvl: 3, special: true },
  lanc:  { name: 'Avro Lancaster', cls: 'Warbird', len: 21.18, span: 31.1, stand: 'M', rwy: 32, pax: 8, cargo: 0, turn: 80, fuel: 4, taxi: 1.4, range: 4000, price: 0, engines: 'prop', lvl: 2, special: true },
  cl41:  { name: 'CL-415', cls: 'Water bomber', len: 19.82, span: 28.6, stand: 'M', rwy: 20, pax: 2, cargo: 0, turn: 45, fuel: 3.5, taxi: 1.7, range: 2400, price: 0, engines: 'prop', lvl: 1, special: true, mil: true },
  sr71:  { name: 'SR-71 Blackbird', cls: 'Reconnaissance', len: 32.74, span: 16.9, stand: 'M', rwy: 37, pax: 2, cargo: 0, turn: 75, fuel: 36, taxi: 1.7, range: 5400, price: 0, engines: 'jet', lvl: 3, special: true, mil: true },
  at7f:  { name: 'ATR 72-600F', cls: 'Freighter', len: 27.17, span: 27.1, stand: 'M', rwy: 29, pax: 0, cargo: 8.5, turn: 58, fuel: 2.4, taxi: 1.75, range: 1500, price: 2.9e6, engines: 'prop', lvl: 2, freighter: true },
  at72:  { name: 'ATR 72-600',       cls: 'Regional',      len: 27.2, span: 27.1, stand: 'M', rwy: 29, pax: 70,  cargo: 2,   turn: 52, fuel: 2.4, taxi: 1.75, range: 1500,  price: 2.9e6,  engines: 'prop', lvl: 2 },
  b732:  { name: '737-200',          cls: 'Narrow body',   len: 30.5, span: 28.4, stand: 'M', rwy: 41, pax: 112, cargo: 5,   turn: 60, fuel: 10,  taxi: 1.85, range: 3500,  price: 2.6e6,  engines: 'jet',  lvl: 3 },
  md83:  { name: 'MD-83',            cls: 'Narrow body',   len: 45.1, span: 32.9, stand: 'M', rwy: 54, pax: 155, cargo: 6,   turn: 68, fuel: 14,  taxi: 1.85, range: 4600,  price: 4.4e6,  engines: 'jet',  lvl: 3 },
  l188:  { name: 'L-188 Electra',    cls: 'Freighter',     len: 31.9, span: 30.2, stand: 'M', rwy: 32, pax: 0,   cargo: 15,  turn: 70, fuel: 7,   taxi: 1.7,  range: 3500,  price: 2.2e6,  engines: 'prop', lvl: 2, freighter: true },
  cv44:  { name: 'Convair 440',      cls: 'Classic airliner', len: 24.8, span: 32.1, stand: 'M', rwy: 30, pax: 52, cargo: 3,  turn: 55, fuel: 2.6, taxi: 1.7,  range: 2000,  price: 0.9e6,  engines: 'prop', lvl: 2 },
  cv58:  { name: 'Convair 580',      cls: 'Regional',      len: 24.8, span: 32.1, stand: 'M', rwy: 32, pax: 56,  cargo: 5,   turn: 52, fuel: 3,   taxi: 1.75, range: 2300,  price: 1.4e6,  engines: 'prop', lvl: 2 },
  dh8f:  { name: 'Dash 8-400F',      cls: 'Freighter',     len: 32.8, span: 28.4, stand: 'M', rwy: 33, pax: 0,   cargo: 9,   turn: 60, fuel: 3,   taxi: 1.75, range: 1900,  price: 3e6,    engines: 'prop', lvl: 2, freighter: true },
  dh7f:  { name: 'Dash 7 Cargo',     cls: 'Freighter',     len: 24.5, span: 28.4, stand: 'M', rwy: 20, pax: 0,   cargo: 6,   turn: 55, fuel: 2.2, taxi: 1.7,  range: 1700,  price: 1.5e6,  engines: 'prop', lvl: 2, freighter: true },
  b73f:  { name: '737-800F',         cls: 'Freighter',     len: 39.5, span: 35.8, stand: 'M', rwy: 51, pax: 0,   cargo: 23,  turn: 80, fuel: 11,  taxi: 1.88, range: 3700,  price: 7e6,    engines: 'jet',  lvl: 3, freighter: true },
  b75f:  { name: '757-200F',         cls: 'Freighter',     len: 47.3, span: 38.0, stand: 'M', rwy: 47, pax: 0,   cargo: 34,  turn: 95, fuel: 17,  taxi: 1.85, range: 5800,  price: 8e6,    engines: 'jet',  lvl: 3, freighter: true },
  cf18:  { name: 'CF-18 Hornet',     cls: 'Fighter',       len: 17.1, span: 12.3, stand: 'S', rwy: 31, pax: 1,   cargo: 0,   turn: 35, fuel: 4.8, taxi: 2,    range: 2000,  price: 0,      engines: 'jet',  lvl: 1, special: true, mil: true },
  f16:   { name: 'F-16 Falcon',      cls: 'Fighter',       len: 15.0, span: 10.0, stand: 'S', rwy: 29, pax: 1,   cargo: 0,   turn: 35, fuel: 3.2, taxi: 2,    range: 2200,  price: 0,      engines: 'jet',  lvl: 1, special: true, mil: true },
  f35a:  { name: 'F-35A Lightning',  cls: 'Fighter',       len: 15.7, span: 10.7, stand: 'S', rwy: 33, pax: 1,   cargo: 0,   turn: 40, fuel: 8,   taxi: 2,    range: 2200,  price: 0,      engines: 'jet',  lvl: 2, special: true, mil: true },
  ct14:  { name: 'CT-114 Tutor',     cls: 'Display team',  len: 9.75, span: 11.1, stand: 'S', rwy: 20, pax: 2,   cargo: 0,   turn: 35, fuel: 0.9, taxi: 1.9,  range: 1500,  price: 0,      engines: 'jet',  lvl: 1, special: true, mil: true },
  c295:  { name: 'CC-295 Kingfisher',cls: 'Search and rescue', len: 24.5, span: 25.8, stand: 'M', rwy: 20, pax: 8, cargo: 2, turn: 50, fuel: 4,   taxi: 1.75, range: 4500,  price: 0,      engines: 'prop', lvl: 1, special: true, mil: true },
  c130:  { name: 'C-130J Hercules',  cls: 'Transport',     len: 29.8, span: 40.4, stand: 'M', rwy: 27, pax: 20,  cargo: 12,  turn: 60, fuel: 14,  taxi: 1.7,  range: 5200,  price: 0,      engines: 'prop', lvl: 1, special: true, mil: true },
  // the first chapter of the story, 1928. old: not in the ordinary game
  jn4:   { name: 'Curtiss Jenny',    cls: 'Barnstormer',   len: 8.33, span: 13.3, stand: 'S', rwy: 20, pax: 1,   cargo: 0,   turn: 35, fuel: 0.08, taxi: 1.5, range: 800,  price: 0, engines: 'prop', lvl: 1, old: 1 },
  dh60:  { name: 'Gipsy Moth',       cls: 'Light biplane', len: 7.29, span: 9.1,  stand: 'S', rwy: 20, pax: 1,   cargo: 0,   turn: 35, fuel: 0.06, taxi: 1.5, range: 800,  price: 0, engines: 'prop', lvl: 1, old: 1 },
  c3b:   { name: 'Stearman C3B',     cls: 'Mail plane',    len: 7.32, span: 10.7, stand: 'S', rwy: 20, pax: 0,   cargo: 0.3, turn: 40, fuel: 0.15, taxi: 1.6, range: 1000, price: 0, engines: 'prop', lvl: 1, old: 1 },
  fksu:  { name: 'Fokker Super Universal', cls: 'Bush plane', len: 11.15, span: 15.4, stand: 'S', rwy: 20, pax: 6, cargo: 0.5, turn: 45, fuel: 0.3, taxi: 1.6, range: 1100, price: 0, engines: 'prop', lvl: 1, old: 1 },
  ford:  { name: 'Ford Trimotor',    cls: 'Airliner',      len: 15.19, span: 23.7, stand: 'M', rwy: 20, pax: 13, cargo: 0.7, turn: 55, fuel: 0.7,  taxi: 1.5, range: 900,  price: 0, engines: 'prop', lvl: 1, old: 1 },
  c17:   { name: 'C-17 Globemaster', cls: 'Transport',     len: 53.0, span: 51.8, stand: 'L', rwy: 38, pax: 30,  cargo: 50,  turn: 80, fuel: 38,  taxi: 1.55, range: 8000,  price: 0,      engines: 'jet',  lvl: 2, special: true, mil: true },
  r44:   { name: 'Robinson R44',     cls: 'Helicopter',    len: 11.7, span: 10.1, stand: 'H', rwy: 0,  pax: 3,   cargo: 0,   turn: 30, fuel: 0.1, taxi: 1,    range: 550,   price: 0,      engines: 'prop', lvl: 1, special: true, heli: 2 },
  as50:  { name: 'AS350 AStar',      cls: 'Helicopter',    len: 12.9, span: 10.7, stand: 'H', rwy: 0,  pax: 5,   cargo: 0,   turn: 30, fuel: 0.3, taxi: 1,    range: 650,   price: 0,      engines: 'prop', lvl: 1, special: true, heli: 3 },
  ec35:  { name: 'EC135',            cls: 'Helicopter', len: 12.2, span: 10.2, stand: 'H', rwy: 0,  pax: 6,   cargo: 0,   turn: 35, fuel: 0.4, taxi: 1,    range: 620,   price: 0,      engines: 'prop', lvl: 1, special: true, heli: 4 },
  a139:  { name: 'AW139',            cls: 'Helicopter', len: 16.7, span: 13.8, stand: 'H', rwy: 0,  pax: 12,  cargo: 0,   turn: 40, fuel: 1,   taxi: 1,    range: 1060,  price: 0,      engines: 'prop', lvl: 2, special: true, heli: 5 },
  s92:   { name: 'Sikorsky S-92',    cls: 'Helicopter',    len: 20.9, span: 17.2, stand: 'H', rwy: 0,  pax: 19,  cargo: 0,   turn: 45, fuel: 1.9, taxi: 1,    range: 1000,  price: 0,      engines: 'prop', lvl: 2, special: true, heli: 4 },
  l1049: { name: 'Super Constellation', cls: 'Classic',    len: 34.6, span: 37.5, stand: 'M', rwy: 39, pax: 95,  cargo: 4,   turn: 85, fuel: 9,   taxi: 1.5,  range: 8300,  price: 0,      engines: 'prop', lvl: 2, special: true },
  comet: { name: 'DH.106 Comet',     cls: 'Classic',       len: 34.0, span: 35.1, stand: 'M', rwy: 46, pax: 81,  cargo: 4,   turn: 75, fuel: 14,  taxi: 1.75, range: 5200,  price: 0,      engines: 'jet',  lvl: 2, special: true },
  cv88:  { name: 'Convair 880',      cls: 'Classic',       len: 39.4, span: 36.6, stand: 'M', rwy: 54, pax: 96,  cargo: 5,   turn: 75, fuel: 22,  taxi: 1.85, range: 5000,  price: 0,      engines: 'jet',  lvl: 3, special: true },
  cv99:  { name: 'Convair 990 Coronado', cls: 'Classic',   len: 42.5, span: 36.6, stand: 'M', rwy: 58, pax: 110, cargo: 6,   turn: 80, fuel: 26,  taxi: 1.85, range: 6100,  price: 0,      engines: 'jet',  lvl: 3, special: true },
  sgt:   { name: 'Super Guppy',      cls: 'Outsize',       len: 43.8, span: 47.6, stand: 'L', rwy: 40, pax: 0,   cargo: 24,  turn: 120,fuel: 14,  taxi: 1.4,  range: 3200,  price: 0,      engines: 'prop', lvl: 3, special: true, freighter: true },
  a225:  { name: 'An-225',           cls: 'Outsize',       len: 84.0, span: 88.4, stand: 'L', rwy: 72, pax: 0,   cargo: 250, turn: 200,fuel: 160, taxi: 1.25, range: 15400, price: 0,      engines: 'jet',  lvl: 4, special: true, freighter: true },
};
// How they really fly, for the smaller ones: speed over the threshold in knots, feet from touchdown until slow enough to turn off, feet to lift off.
// A Skyhawk is off at the first taxiway, some 1,700 ft down the runway, a King Air at 2,700. The airliners go by the runway they need.
const PERF = { jn4: [42, 550, 650], dh60: [40, 450, 550], c3b: [50, 750, 850], fksu: [55, 900, 1000], ford: [64, 1050, 1300], c172: [62, 740, 1000], pa31: [88, 1400, 1500], c208: [75, 950, 1400], dhc6: [70, 800, 1000], pc12: [85, 1300, 1700], be20: [100, 1600, 1950], b350: [104, 1850, 2300], sf50: [87, 1650, 2050], hdjt: [108, 1900, 2600], e50p: [100, 1900, 2400],
  c501: [105, 1850, 2500], e55p: [110, 2000, 2550], c25b: [108, 2000, 2550], ct14: [100, 1800, 1900], dc3: [78, 1400, 1700], dh7f: [83, 1250, 1600], c295: [95, 1500, 1900], c130: [115, 1700, 2600], dh8d: [118, 2500, 3100], dh8f: [118, 2500, 3100],
  rj85: [118, 2500, 3500], rj1h: [121, 2700, 3800], fa50: [112, 2200, 3400], f900: [112, 2300, 3600], fa7x: [108, 2200, 3800], glf6: [115, 2600, 4200],
  c750: [118, 2600, 4000], cl35: [112, 2200, 3700], lj45: [115, 2100, 3400], p180: [105, 1900, 2600], sr22: [77, 1100, 1300], b190: [108, 1900, 2800], at72: [112, 2200, 3300], l188: [120, 2700, 3400], cv44: [98, 2100, 2700], cv58: [104, 2200, 2900],
  pa28: [66, 900, 1100], pa46: [78, 1050, 1350], tbm9: [85, 1250, 1600], cl60: [118, 2500, 4200], g280: [115, 2200, 3600], glf4: [119, 2500, 4000], glf5: [113, 2400, 4300], ga7c: [116, 2500, 4500], at42: [104, 1900, 2700], at7f: [112, 2200, 3300],
  dhc2: [55, 700, 850], be58: [84, 1450, 1900], pc24: [94, 1750, 2400], gl7t: [109, 2500, 4700], sf34: [105, 2000, 3200], cl41: [88, 1500, 2300], lanc: [92, 2100, 3000], sr71: [155, 3600, 4400] };
const HIGH = 1.1; // rwy is the published takeoff length at sea level plus a tenth, for a field some 1,500 ft up. How they roll goes by the sea level figure.
export const vTd = t => PERF[t] ? 2.2 + PERF[t][0] * .045 : 5.8 + AIRCRAFT[t].rwy / HIGH * .062;       // tiles a second at touchdown
export const vRot = t => vTd(t) + .6;
export const landRoll = t => PERF[t] ? PERF[t][1] / RWY_FT : AIRCRAFT[t].rwy / HIGH * .46 - .5;           // tiles from touchdown to walking pace
export const takeRoll = t => PERF[t] ? PERF[t][2] / RWY_FT : AIRCRAFT[t].rwy / HIGH * (AIRCRAFT[t].engines === 'jet' ? .7 : .6);

// heli: how many blades the rotor has. Helicopters use a pad and nothing else, see sim/heli.js.
// Everything the player can build.
// tool: line (drag, 1 wide) | runway (drag, 3 wide) | rect (drag) | place (tap, w x h, rotates if rots>1)
// w,h are the footprint at rot 0 (x extent, y extent); rot 1/3 swap them. rot = the way the front faces.
// Terminals: the FRONT is the kerb (landside, road). The other three sides are airside and can hold gates.
// Stands: rot = the way the parked nose points. The taxiway joins at the middle tile behind the tail.
export const ITEMS = {
  taxi:     { name: 'Taxiway',             cat: 'airfield', tool: 'line', rots: 2,   cost: 4000,    upkeep: 6,    lvl: 1, desc: 'Links runways to stands. Drag straight or on the diagonal. Each one gets its own letter and signs.' },
  taxi_g:   { name: 'Lit taxiway',         cat: 'airfield', tool: 'line', rots: 2,   cost: 9000,    upkeep: 9,    lvl: 1, desc: 'The same taxiway with green lights down the middle, the way the big airports have it. Drag it over a plain taxiway to light that one.' },
  runway:   { name: 'Runway',              cat: 'airfield', tool: 'runway', cost: 19000,   upkeep: 22,   lvl: 1, min: 20, max: 72, desc: '20 to 72 tiles long, straight or diagonal. Longer runways take bigger aircraft. Runways may cross each other.' },
  apron:    { name: 'Apron',               cat: 'airfield', tool: 'rect',   cost: 1500,    upkeep: 1,    lvl: 1, desc: 'Plain concrete. It goes under anything: taxiways, roads, ramps and buildings. Ground vehicles drive faster on it.' },
  stand_s:  { name: 'Light stand',         cat: 'stands', tool: 'place', diag: true, w: 1, h: 1, rots: 4, cost: 25000,   upkeep: 60,  lvl: 1, size: 'S', kind: 'pax', desc: 'One tile. Turboprops and light jets.' },
  ramp_m:   { name: 'Private ramp',        cat: 'stands', tool: 'place', diag: true, w: 2, h: 2, rots: 4, cost: 60000,   upkeep: 110, lvl: 1, size: 'M', kind: 'ga', desc: 'Where a visiting private jet parks, up to a G650. Needs taxiway along its whole tail. Airlines do not use it. Within 8 tiles of a private terminal it earns premium rates. For owners who want to stay, build a private hangar.' },
  ramp_l:   { name: 'Large private ramp',  cat: 'stands', tool: 'place', diag: true, w: 3, h: 3, rots: 4, cost: 140000,  upkeep: 190, lvl: 2, size: 'L', kind: 'ga', desc: 'Room for a Hercules or a C-17 that drops in for fuel, or any private jet. Airlines do not use it.' },
  garamp:   { name: 'GA ramp',             cat: 'stands', tool: 'place', w: 7, h: 3, rots: 4, cost: 190000, upkeep: 210, lvl: 1, desc: 'Self parking for private flyers: six light airplanes or three light jets. Its long side goes against a taxiway: they pull in at one end, park, and roll out at the other, so nobody needs a tug. Best beside a private terminal.' },
  school:   { name: 'Flight school',       cat: 'stands', tool: 'place', w: 5, h: 4, rots: 4, cost: 360000, upkeep: 320, lvl: 1, charm: .3, desc: 'A school house, a hangar and a ramp in one, with two Cessnas and two Pipers. By day, in good weather, they fly circuits with touch and goes, lessons and cross-countries. The school pays rent every day, and a few dollars a landing. Its buildings need a road along their side, and the open side of its ramp a taxiway.' },
  schoolhouse: { name: 'Flight school', cat: 'none', tool: 'none', w: 1, h: 5, rots: 4, cost: 0, upkeep: 0, lvl: 1 },
  gaspot:   { name: 'GA ramp',             cat: 'none', tool: 'none', w: 1, h: 1, rots: 4, cost: 0, upkeep: 0, lvl: 1, size: 'S', kind: 'ga' },
  stand_m:  { name: 'Standard stand',      cat: 'stands', tool: 'place', diag: true, w: 3, h: 3, rots: 4, cost: 180000,  upkeep: 260, lvl: 2, size: 'M', kind: 'pax', desc: 'Dash 8 up to A321. Put the nose against a terminal or concourse to make it a gate with a jet bridge.' },
  stand_l:  { name: 'Heavy stand',         cat: 'stands', tool: 'place', diag: true, w: 5, h: 5, rots: 4, cost: 650000,  upkeep: 700, lvl: 3, size: 'L', kind: 'pax', desc: 'Wide bodies. Also takes anything smaller.' },
  cargo_m:  { name: 'Cargo stand',         cat: 'stands', tool: 'place', diag: true, w: 3, h: 3, rots: 4, cost: 160000,  upkeep: 220, lvl: 2, size: 'M', kind: 'cargo', desc: 'Freighters from the Dash 8 to the 757. Needs a cargo warehouse somewhere on the field, then freight airlines come asking.' },
  cargo_l:  { name: 'Heavy cargo stand',   cat: 'stands', tool: 'place', diag: true, w: 5, h: 5, rots: 4, cost: 560000,  upkeep: 600, lvl: 3, size: 'L', kind: 'cargo', desc: '767 and 747 freighters. Needs a cargo warehouse.' },
  term_s:   { name: 'Regional terminal',   cat: 'terminal', tool: 'place', diag: true, w: 3, h: 3, rots: 4, cost: 240000,  upkeep: 600,  lvl: 1, cap: 90,  terminal: true, desc: 'Passengers check in and wait here, 90 an hour. The front needs a road.' },
  concourse_s:{ name: 'Regional concourse', cat: 'terminal', tool: 'place', diag: true, w: 3, h: 2, rots: 2, cost: 160000, upkeep: 320, lvl: 2, cap: 40, concourse: true, desc: 'A brick wing to match the regional terminal, so more stands can have a jet bridge. Must touch a terminal, another concourse or a train station. Straight and angled ones join where their corners meet.' },
  term_m:   { name: 'National terminal',   cat: 'terminal', tool: 'place', diag: true, w: 5, h: 3, rots: 4, cost: 1200000, upkeep: 2600, lvl: 2, cap: 320, terminal: true, desc: 'Passengers check in and wait here, 320 an hour. The front needs a road.' },
  term_l:   { name: 'International terminal', cat: 'terminal', tool: 'place', diag: true, w: 7, h: 5, rots: 4, cost: 8000000, upkeep: 8200, lvl: 3, cap: 1100, terminal: true, desc: 'Passengers check in and wait here, 1,100 an hour, with customs. The front needs a road.' },
  concourse:{ name: 'National concourse',  cat: 'terminal', tool: 'place', diag: true, w: 3, h: 2, rots: 2, cost: 280000,  upkeep: 520,  lvl: 2, cap: 60, concourse: true, desc: 'Extends a terminal so more stands can have a jet bridge. Must touch a terminal, another concourse or a train station. Straight and angled ones join where their corners meet.' },
  concourse_c:{ name: 'Curved national concourse', cat: 'terminal', tool: 'place', arc: true, w: 5, h: 5, rots: 8, cost: 460000,  upkeep: 820,  lvl: 2, cap: 95, concourse: true, desc: 'An eighth of a circle. One end meets a straight wing, the other an angled one, so two of them turn a corner in one sweep. Gates go along both sides, and other concourses can run into it.' },
  concourse_sc:{ name: 'Curved regional concourse', cat: 'terminal', tool: 'place', arc: true, w: 5, h: 5, rots: 8, cost: 260000, upkeep: 500, lvl: 2, cap: 62, concourse: true, desc: 'The brick wing in an eighth of a circle. One end meets a straight wing, the other an angled one. Gates go along both sides.' },
  term_c:   { name: 'Curved national terminal', cat: 'terminal', tool: 'place', arc: true, w: 7, h: 7, rots: 8, cost: 3000000, upkeep: 4700, lvl: 2, cap: 580, terminal: true, desc: 'An eighth of a circle, 580 passengers an hour. Its own road comes with it, along the inside of the curve: join yours to it anywhere. Gates and concourses go on the outside. Two of them make a quarter circle.' },
  concourse_l:{ name: 'International concourse', cat: 'terminal', tool: 'place', diag: true, w: 3, h: 2, rots: 2, cost: 620000, upkeep: 980, lvl: 3, cap: 120, concourse: true, desc: 'The big glass wing to match the international terminal, 120 passengers an hour. Must touch a terminal, another concourse or a train station.' },
  concourse_lc:{ name: 'Curved international concourse', cat: 'terminal', tool: 'place', arc: true, w: 5, h: 5, rots: 8, cost: 990000, upkeep: 1550, lvl: 3, cap: 190, concourse: true, desc: 'The big glass wing in an eighth of a circle. One end meets a straight wing, the other an angled one. Gates go along both sides.' },
  apm:      { name: 'Train station',       cat: 'terminal', tool: 'place', diag: true, w: 3, h: 2, rots: 2, cost: 850000, upkeep: 900, lvl: 2, concourse: true, train: true, desc: 'An underground train between buildings. Put one station against a terminal and another out on the field, then build concourses onto that one: passengers ride there, under the taxiways. All stations are on the same line.' },
  term_lc:  { name: 'Curved international terminal', cat: 'terminal', tool: 'place', arc: true, w: 9, h: 9, rots: 8, cost: 11500000, upkeep: 11500, lvl: 3, cap: 1500, terminal: true, desc: 'An eighth of a circle, 1,500 passengers an hour, with customs. Its own road comes with it, along the inside of the curve: join yours to it anywhere. Gates and concourses go on the outside.' },
  tower:    { name: 'Control tower',       cat: 'services', tool: 'place', w: 1, h: 1, rots: 1, cost: 350000,  upkeep: 700,  lvl: 2, desc: 'Runs the traffic. Up to 11 aircraft can move at once instead of 2, and landings follow each other closely. Each extra tower adds 4.' },
  tower_l:  { name: 'Area control tower',  cat: 'services', tool: 'place', w: 2, h: 2, rots: 1, cost: 2400000, upkeep: 2200, lvl: 3, desc: 'For a big, busy field. 14 more aircraft can move at once, and its ground radar keeps landings close together even in fog.' },
  fuel:     { name: 'Fuel farm',           cat: 'services', tool: 'place', w: 2, h: 2, rots: 1, cost: 300000,  upkeep: 400,  lvl: 1, tonnes: 150, desc: 'Stores 150 tonnes of the fuel you sell to aircraft. Fuel trucks start here, so keep it near the stands.' },
  warehouse:{ name: 'Cargo warehouse',     cat: 'services', tool: 'place', w: 3, h: 2, rots: 4, cost: 700000,  upkeep: 800,  lvl: 2, cargoCap: 40, desc: 'Handles 40 tonnes of freight an hour. Cargo stands only work with one. The dock side faces the front.' },
  base_m:   { name: 'Airline hangar',      cat: 'services', tool: 'place', w: 3, h: 3, rots: 4, cost: 420000,  upkeep: 320,  lvl: 2, size: 'M', kind: 'base', desc: 'The home of one of your own aircraft, up to a 757. It taxies in for the night and is looked after there. The door needs a taxiway.' },
  base_l:   { name: 'Large airline hangar', cat: 'services', tool: 'place', w: 5, h: 5, rots: 4, cost: 1300000, upkeep: 850,  lvl: 3, size: 'L', kind: 'base', desc: 'Home for one of your own wide bodies, up to a 747. The door needs a taxiway.' },
  ph_s:     { name: 'Private hangar',      cat: 'services', menu: 'stands', tool: 'place', w: 1, h: 1, rots: 4, cost: 45000,   upkeep: 45,   lvl: 1, size: 'S', kind: 'ph', desc: 'One tile, for a small private airplane: a Skyhawk, a Cirrus, a Vision Jet. Within a day or so an owner rents it, keeps the airplane inside and flies it now and then. The door needs a taxiway.' },
  ph_l:     { name: 'Large private hangar', cat: 'services', menu: 'stands', tool: 'place', w: 2, h: 2, rots: 4, cost: 160000,  upkeep: 120,  lvl: 1, size: 'M', kind: 'ph', desc: 'Two by two tiles, for anything from a King Air to a G650 or a Global 7500. An owner rents it by the night, whether the airplane is home or not. The door needs a taxiway.' },
  lounge:   { name: 'Company lounge',      cat: 'services', tool: 'place', w: 2, h: 2, rots: 4, cost: 260000,  upkeep: 240,  lvl: 2, desc: 'The front door of your own airline for its private flyers. Private ramps within 7 tiles are kept for your own business jets and small aircraft, and their passengers pay 15% more. Needs a road.' },
  pad:      { name: 'Helipad',             cat: 'services', menu: 'stands', tool: 'place', w: 2, h: 2, rots: 1, cost: 90000,   upkeep: 90,   lvl: 1, pads: 1, desc: 'A landing spot for one helicopter: the air ambulance at any hour, private visitors by day, and sightseeing flights when the weather is nice. They keep off your runways.' },
  heliport: { name: 'Heliport',            cat: 'services', menu: 'stands', tool: 'place', w: 5, h: 3, rots: 4, cost: 600000,  upkeep: 520,  lvl: 2, pads: 3, desc: 'Three spots with a hangar, a small hall and fuel. Also brings the big crew helicopters to and from the work camps, and now and then a military one. Keep one side of it open.' },
  hangar:   { name: 'Maintenance hangar',  cat: 'services', tool: 'place', w: 3, h: 3, rots: 4, cost: 850000,  upkeep: 900,  lvl: 2, desc: 'Overnight maintenance work for the airlines. Your own aircraft are looked after faster too.' },
  fire:     { name: 'Emergency services',           cat: 'services', tool: 'place', w: 2, h: 2, rots: 1, cost: 320000,  upkeep: 850,  lvl: 2, desc: 'Fire trucks, an ambulance and a recovery tug. Required for jets above regional size.' },
  snow:     { name: 'Winter operations',   cat: 'services', tool: 'place', w: 2, h: 2, rots: 1, cost: 380000,  upkeep: 420,  lvl: 2, desc: 'Plows for the runways, taxiways and ramps, and trucks that de-ice aircraft at the stand. Without it snow slows every turnaround.' },
  deice:    { name: 'De-ice bay',          cat: 'services', tool: 'place', w: 3, h: 3, rots: 2, cost: 420000,  upkeep: 380,  lvl: 2, lane: true, desc: 'Build it over a taxiway on the way to the runway. Two trucks wait here and spray departures when it snows between 0 and 20 below, and on frosty mornings, so the gates are free sooner. Airlines pay for every aircraft. Without a bay, trucks from winter operations do it at the gate.' },
  road:     { name: 'Road',                cat: 'landside', tool: 'line', rots: 2,   cost: 1200,    upkeep: 2,    lvl: 1, desc: 'Connect terminals and parking to the highway.' },
  parking:  { name: 'Parking lot',         cat: 'landside', tool: 'place', w: 3, h: 2, rots: 2, cost: 90000,   upkeep: 80,   lvl: 1, spaces: 90, desc: 'Earns parking fees from passengers. Room for 90 cars. Must touch a road.' },
  parkade:  { name: 'Parkade',             cat: 'landside', tool: 'place', w: 3, h: 3, rots: 1, cost: 1100000, upkeep: 500,  lvl: 2, spaces: 600, desc: 'Earns parking fees from passengers. Room for 600 cars. Must touch a road.' },
  fbo:      { name: 'Private terminal',    cat: 'landside', tool: 'place', w: 2, h: 2, rots: 4, cost: 190000,  upkeep: 260,  lvl: 1, desc: 'A lounge, a crew car and good coffee. Stands and private ramps within 8 tiles belong to it: visiting private flights go there first, more of them come, the big jets too, and they pay far more.' },
  hotel:    { name: 'Airport hotel',       cat: 'landside', tool: 'place', w: 2, h: 2, rots: 1, cost: 1800000, upkeep: 900,  lvl: 3, desc: 'Earns room revenue from up to 2,000 passengers a day. Must touch a road.' },
  corp:     { name: 'Corporate offices',   cat: 'landside', tool: 'place', w: 2, h: 2, rots: 4, cost: 1400000, upkeep: 650,  lvl: 2, floors: 12, desc: 'Twelve floors of offices for companies that want to be near the airplanes. The busier the airport, the more floors are let. Must touch a road.' },
  station:  { name: 'Rail station',        cat: 'landside', tool: 'place', w: 3, h: 2, rots: 2, cost: 3200000, upkeep: 1100, lvl: 3, spaces: 1500, desc: 'Underground line to the city. Counts as 1,500 parking spaces.' },
  tarmac:   { name: 'Asphalt apron',       cat: 'airfield', tool: 'rect',   cost: 1600,    upkeep: 1,    lvl: 1, desc: 'An apron in dark asphalt. Works like concrete, goes under anything and can go over concrete.' },
  // only in the story, see eras.js
  shack:    { name: 'Operations shack',   cat: 'terminal', tool: 'place', w: 2, h: 2, rots: 4, cost: 55000, upkeep: 90, lvl: 1, cap: 40, terminal: true, hut: true, off: true, desc: 'Passengers wait here and the mail is sorted on the counter. The front needs a road.' },
  drums:    { name: 'Fuel drums',         cat: 'services', tool: 'place', w: 1, h: 1, rots: 1, cost: 30000, upkeep: 20, lvl: 1, tonnes: 12, off: true, desc: 'Gasoline in drums, and a hand pump.' },
  trees:    { name: 'Trees',               cat: 'decor', tool: 'rect',  cost: 300,     upkeep: 0,  lvl: 1, desc: 'Soften the noise for the neighbours. Adds a little rating.' },
  park:     { name: 'Garden',              cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 12000,  upkeep: 10, lvl: 1, green: true, desc: 'A small green space with a fountain.' },
  flowers:  { name: 'Flower beds',         cat: 'decor', tool: 'rect',   cost: 1800,    upkeep: 2,    lvl: 1, desc: 'Rows of tulips in every colour. Drag them as long as you like.' },
  lawn:     { name: 'Striped lawn',        cat: 'decor', tool: 'rect',   cost: 400,     upkeep: 1,    lvl: 1, desc: 'Grass, mown in stripes by somebody who takes it seriously.' },
  brick:    { name: 'Brick paving',        cat: 'decor', tool: 'rect',   cost: 2200,    upkeep: 1,    lvl: 1, desc: 'Red pavers for squares and forecourts. They go under anything, and vehicles may drive on them.' },
  letters:  { name: 'Airport letters',     cat: 'decor', tool: 'place', w: 8, h: 2, rots: 2, cost: 45000,  upkeep: 10, lvl: 1, green: true, charm: .8, desc: 'Your airport code in the grass, big enough to read from the air. It takes any colour.' },
  flags:    { name: 'Flags',               cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 14000,  upkeep: 6,  lvl: 1, green: true, charm: .3, desc: 'Three tall flags in the colours you pick.' },
  beacon:   { name: 'Airport beacon',      cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 60000,  upkeep: 15, lvl: 1, green: true, charm: .4, desc: 'A lattice tower with a light that turns at night, white and green.' },
  prop:     { name: 'Propeller memorial',  cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 26000,  upkeep: 5,  lvl: 1, green: true, charm: .4, desc: 'A great propeller on a stone, for the ones who flew here first.' },
  hill:     { name: 'Viewing hill',        cat: 'decor', tool: 'place', w: 2, h: 2, rots: 1, cost: 70000,  upkeep: 15, lvl: 1, green: true, charm: .8, desc: 'A path, a deck and a crowd with long lenses.' },
  wtower:   { name: 'Water tower',         cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 85000,  upkeep: 12, lvl: 2, green: true, charm: .4, desc: 'Checkered, so nobody flies into it.' },
  radar:    { name: 'Radar',               cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 160000, upkeep: 40, lvl: 2, green: true, charm: .4, desc: 'A turning antenna on a tower. For looks: the control tower has its own.' },
  heli:     { name: 'Retired helicopter',  cat: 'decor', tool: 'place', w: 2, h: 2, rots: 1, cost: 180000, upkeep: 40, lvl: 2, green: true, charm: .8, desc: 'An old helicopter on a pad of its own. It has not flown for years, and it is for looks only.' },
  fount:    { name: 'Grand fountain',      cat: 'decor', tool: 'place', w: 2, h: 2, rots: 1, cost: 130000, upkeep: 40, lvl: 2, charm: 1, desc: 'A paved square with a fountain, benches and blossom.' },
  globe:    { name: 'Globe',               cat: 'decor', tool: 'place', w: 1, h: 1, rots: 1, cost: 95000,  upkeep: 10, lvl: 2, green: true, charm: .5, desc: 'The world in steel, with an airliner on its way around.' },
  guardian: { name: 'Gate guardian',       cat: 'decor', tool: 'place', w: 2, h: 2, rots: 1, cost: 140000, upkeep: 20, lvl: 2, green: true, desc: 'A retired jet on a pole. Spotters love it.' },
};
// Airplanes that stand there for show: they never move, need no taxiway and cost nobody any time. The light ones can be had at once,
// the others once one of them has landed here. An object of this kind keeps rot 0 and has hd, the way the nose points in steps of 45 degrees.
export const SHOW = [['Light airplanes', ['c172', 'pa28', 'sr22', 'pa46', 'dhc2', 'be58', 'pa31', 'c208', 'tbm9', 'pc12', 'be20', 'b350', 'dhc6', 'p180', 'b190']], ['Private jets', ['sf50', 'hdjt', 'e50p', 'c501', 'c25b', 'pc24', 'e55p', 'lj45', 'fa50', 'f900', 'g280', 'cl35', 'cl60', 'c750', 'fa7x', 'glf4', 'glf5', 'glf6', 'ga7c', 'gl7t']],
  ['Regional', ['sf34', 'at42', 'dh8d', 'at72', 'cv58', 'e145', 'rj85', 'rj1h', 'e175', 'crj9']], ['Airliners', ['dc93', 'a319', 'e295', 'b732', 'b738', 'b38m', 'a20n', 'bcs3', 'a321', 'md83', 'b722', 'b752']], ['Wide bodies', ['b767', 'l101', 'dc10', 'a346', 'a339', 'a359', 'b789', 'b77w', 'b744', 'b748', 'a388']],
  ['Freighters', ['dh7f', 'dh8f', 'at7f', 'l188', 'b73f', 'b75f', 'b763', 'b77f', 'md11']], ['Classics', ['dc3', 'lanc', 'cv44', 'l1049', 'b377', 'comet', 'b703', 'cv88', 'cv99', 'sgt', 'conc', 'a225']], ['Military and rescue', ['ct14', 'cf18', 'f16', 'f35a', 'sr71', 'cl41', 'c295', 'c130', 'c17']]];
const OPEN = new Set(['c172', 'pa28', 'sr22', 'pa31', 'c208', 'pc12', 'be20', 'dhc2']);
for (const [, l] of SHOW) for (const t of l) { const T = AIRCRAFT[t], n = Math.max(1, Math.ceil(Math.max(T.len, T.span) / 18 - .13)), S = T.special ? 2 : 1;
  ITEMS['pk_' + t] = { name: T.name, cat: 'decor', menu: 'parked', tool: 'place', still: t, open: OPEN.has(t), w: n, h: n, rots: 8, cost: S * [12000, 45000, 90000, 160000, 220000][n - 1], upkeep: S * [4, 8, 14, 22, 30][n - 1], lvl: 1, charm: [.12, .2, .3, .4, .5][n - 1] * S, desc: T.cls + ', parked for good. For looks only: it needs no taxiway, you can turn it any way you like, and it takes any colour.' }; }
// What a tile looks like beyond what it is: number in state.look, and the ground it belongs to.
export const LOOK = { taxi_g: 1, tarmac: 2, brick: 3, flowers: 4, lawn: 5 }, LOOK_ON = [-1, 1, 3, 3, 0, 0];
// Tins of paint for buildings
export const PAINTS = [['White', '#f6f4ec'], ['Cream', '#ecdfc0'], ['Sand', '#cfae7c'], ['Silver', '#bcc5ca'], ['Slate', '#6b7780'], ['Charcoal', '#3b4046'], ['Red', '#d8362b'], ['Burgundy', '#8e2c3c'], ['Orange', '#ee7a26'], ['Gold', '#eab42e'], ['Lime', '#9cc544'], ['Green', '#3f9a58'], ['Forest', '#2c6650'], ['Teal', '#2b9c9c'], ['Sky', '#74bce4'], ['Blue', '#2c68bc'], ['Navy', '#24416f'], ['Purple', '#7c55ac'], ['Pink', '#ea8db0']];
// Hangars: base for the player's own airline, ph for private owners.
export const isHangar = o => !!o && (o.kind === 'base' || o.kind === 'ph');
// menu: the part of the build menu it is listed under, where that is not its cat (which also says how it is drawn)
export const menuOf = I => I.menu || I.cat;
// What goes together stands together in the build list, with a heading. Every item of that list has to be in here (t55 checks it).
// Only what has `diag` above can stand at 45 degrees: terminals, concourses, the train, stands and ramps. (13.60 to 13.64 everything could; the code still can.)
export const FAMILIES = { terminal: [['Regional', ['term_s', 'concourse_s', 'concourse_sc']], ['National', ['term_m', 'concourse', 'term_c', 'concourse_c']], ['International', ['term_l', 'concourse_l', 'term_lc', 'concourse_lc']], ['Train', ['apm']]], parked: SHOW.map(([t, l]) => [t, l.map(q => 'pk_' + q)]) };
// The colours a parked one comes in: those of somebody who flies the type, another one each time.
const HUES = [['#e9e6da', '#2f5d8a'], ['#f2efe6', '#8a2f2f'], ['#dfe4e8', '#2f6b4a'], ['#ece7d8', '#3b3b46'], ['#1f3350', '#d9c27a'], ['#c8322b', '#f2efe6']];
export const showColours = (t, n = 0) => { const s = MILITARY[t] || SPECIAL_OPERATORS[t]; if (s) return [s.c1, s.c2]; const l = Object.values(AIRLINES).filter(a => a.types.includes(t)).map(a => [a.c1, a.c2]), T = AIRCRAFT[t], L = T.stand === 'S' || T.pax && T.pax < 16 ? HUES : l.length ? l : HUES; return L[n % L.length]; };
export const CATS = [
  ['airfield', 'Airfield'], ['stands', 'Stands'], ['terminal', 'Terminals'],
  ['services', 'Services'], ['landside', 'Landside'], ['decor', 'Scenery'], ['parked', 'Parked airplanes', 'decor'], // the third: it has no button of its own, a card in that list opens it
];

// Runway equipment, bought per runway.
export const RWY_UPGRADES = {
  lights:  { name: 'Edge and approach lighting', cost: 90000, lvl: 1, desc: 'Allows night landings.' },
  ils:     { name: 'Instrument landing system',  cost: 650000, lvl: 2, desc: 'Allows landings in low cloud and fog.' },
};

// Airport-wide upgrades, each with levels. cost is per level.
export const UPGRADES = {
  retail:   { name: 'Shops and food',     lvl: 2, max: 4, cost: [120000, 480000, 1500000, 4200000], desc: 'Each level earns more from every passenger.' },
  baggage:  { name: 'Baggage system',     lvl: 2, max: 3, cost: [260000, 900000, 3000000],          desc: 'Each level loads and unloads 12% faster.' },
  security: { name: 'Security lanes',     lvl: 2, max: 3, cost: [150000, 700000, 2200000],          desc: 'Each level adds 20% terminal capacity.' },
  crew:     { name: 'Ground crews',       lvl: 1, max: 4, cost: [100000, 350000, 1100000, 3000000], desc: 'Each level adds trucks and tugs, so more turnarounds run at once.' },
  lounge:   { name: 'Business lounge',    lvl: 3, max: 2, cost: [1200000, 3500000],                 desc: 'Raises the airport rating, and every passenger spends more.' },
};

// Fictional airlines that offer contracts. c1 = main tail/body colour, c2 = accent. style is used by copy only.
export const AIRLINES = {
  PRL: { name: 'Prairie Link',     call: 'PRAIRIE',   c1: '#1f7a4d', c2: '#f2c230', lvl: 1, types: ['c208', 'pa31', 'be20', 'b350', 'dhc6', 'dh8d', 'rj85', 'b190', 'at42', 'at72', 'b732', 'cv58', 'dhc2', 'be58', 'sf34'] },
  CHK: { name: 'Chinook Air',      call: 'CHINOOK',   c1: '#c8322b', c2: '#f4f1e8', lvl: 2, types: ['dh8d', 'e175', 'crj9', 'rj85', 'rj1h', 'at42', 'at72', 'b732', 'sf34', 'e145'] },
  FOX: { name: 'Fox Charter',      call: 'FOXTROT',   c1: '#e0752a', c2: '#2b2f38', lvl: 1, types: ['be20', 'b350', 'c25b', 'pc12', 'e50p', 'e55p', 'sf50', 'hdjt', 'lj45', 'p180', 'sr22', 'cv44', 'pa46', 'tbm9', 'pc24', 'be58', 'dhc2'] },
  NOR: { name: 'Norlandair Cargo', call: 'NORLAND',   c1: '#23456e', c2: '#9fd3e6', lvl: 1, types: ['c208', 'dh7f', 'dh8f', 'b73f', 'b763', 'l188'] },
  MPL: { name: 'Mapleway',         call: 'MAPLEWAY',  c1: '#b3202e', c2: '#2a2a2e', lvl: 2, types: ['e175', 'bcs3', 'b738', 'a321', 'a20n', 'a339', 'e145', 'e295', 'a319', 'b767'] },
  BOR: { name: 'Borealis',         call: 'BOREALIS',  c1: '#12666b', c2: '#8fe0b0', lvl: 3, types: ['b738', 'a321', 'b789', 'b38m', 'a359', 'e295'] },
  SUN: { name: 'Sunhopper',        call: 'SUNHOP',    c1: '#f0a818', c2: '#d4452a', lvl: 3, types: ['b738', 'a20n', 'b752', 'md83', 'a319', 'dc93'] },
  TRL: { name: 'Trillium Air',     call: 'TRILLIUM',  c1: '#6a2748', c2: '#e9dcc0', lvl: 3, types: ['b722', 'dc10', 'l101'] }, // three petals, three engines
  LON: { name: 'Lonestar Pacific', call: 'LONESTAR',  c1: '#27408f', c2: '#c9ced8', lvl: 3, types: ['a321', 'b789', 'b77w', 'b752', 'b38m', 'md83', 'dc93', 'b767'] },
  HBX: { name: 'Hudson Express',   call: 'HUDSON',    c1: '#4c2a78', c2: '#f08a24', lvl: 3, types: ['b73f', 'b75f', 'b763', 'md11', 'b77f'], cargo: true },
  ALB: { name: 'Albion',           call: 'ALBION',    c1: '#16264d', c2: '#c33a3a', lvl: 3, types: ['b789', 'b744', 'a388', 'a359', 'b748', 'rj1h', 'a346', 'a319'] },
  SAK: { name: 'Sakura Orient',    call: 'SAKURA',    c1: '#d0577e', c2: '#f5e9ee', lvl: 3, types: ['b789', 'b77w', 'b744', 'a359'] },
  TIT: { name: 'Titan Freight',    call: 'TITAN',     c1: '#30343b', c2: '#e8c02c', lvl: 4, types: ['b75f', 'b763', 'b744', 'md11', 'b77f'], cargo: true },
};
// Specialty aircraft. Reach every need and the type joins your airline's market for good, with a premium on its fares.
// need keys: flights, pax, cargo (tonnes handled), rating, level, runway (tiles), spotted (types logged), own (flights by your own airline), visits (times this type has called here)
export const HELIS = { r44: { name: 'Private owners', c1: '#c8322b', c2: '#f2efe6' }, as50: { name: 'Sightseeing flights and private owners', c1: '#22426e', c2: '#f2efe6' }, ec35: { name: 'Air ambulance', c1: '#d3251f', c2: '#f4f5f5' }, a139: { name: 'Air ambulance', c1: '#d3251f', c2: '#f4f5f5' }, s92: { name: 'Crew flights', c1: '#1f3a5f', c2: '#e8b52c' } }; // who flies them
export const SPECIALS = {
  dc3:   { price: 0.9e6, fare: 1.5, need: { flights: 80, visits: 2 },                              blurb: 'Eighty years old and still on time.' },
  b377:  { price: 6e6,   fare: 1.7, need: { visits: 2, spotted: 11, pax: 15000 },                   blurb: 'Two decks, four big radials and a lounge downstairs.' },
  l1049: { price: 6.5e6, fare: 1.7, need: { visits: 2, own: 30, rating: 56 },                       blurb: 'Three fins, one dolphin back, no straight lines.' },
  comet: { price: 9e6,   fare: 2.0, need: { visits: 2, pax: 20000, runway: 46 },                   blurb: 'The first jet anybody could buy a ticket for.' },
  b703:  { price: 16e6,  fare: 2.1, need: { visits: 2, pax: 100000, runway: 68 },                  blurb: 'The one that made the ocean smaller.' },
  cv88:  { price: 12e6,  fare: 2.0, need: { visits: 2, pax: 60000, runway: 54 },                   blurb: 'The fastest way to lose money on an airliner, and the prettiest.' },
  cv99:  { price: 14e6,  fare: 2.1, need: { visits: 2, rating: 60, runway: 58 },                   blurb: 'Four spikes behind the wing, and in a hurry since 1961.' },
  sgt:   { price: 11e6,  fare: 1.3, need: { visits: 1, cargo: 3000, level: 3 },                     blurb: 'A Stratocruiser that swallowed a hangar.' },
  conc:  { price: 42e6,  fare: 3.6, need: { visits: 2, level: 4, rating: 60, runway: 72 },          blurb: 'London before you left, if you squint at the time zones.' },
  a225:  { price: 60e6,  fare: 1.1, need: { visits: 1, level: 4, cargo: 20000, runway: 72 },        blurb: 'Six engines and thirty-two wheels. There was only ever one.' },
};
export const SEASONS = [ // six game days each
  { key: 'spring', name: 'Spring' }, { key: 'summer', name: 'Summer' }, { key: 'autumn', name: 'Autumn' }, { key: 'winter', name: 'Winter' },
];
export const SEASON_DAYS = 6;
// Who flies the military visitors, in the colours they really wear, and what is painted on the tail.
export const MILITARY = {
  cf18: { name: 'Royal Canadian Air Force', c1: '#5f676d', c2: '#c9ced2', reg: [188701, 188938] },
  ct14: { name: 'RCAF Snowbirds', c1: '#c4252b', c2: '#23408a', reg: [114001, 114190] },
  c295: { name: 'Royal Canadian Air Force', c1: '#c4252b', c2: '#e9e4d6', reg: [295501, 295516] },
  c130: { name: 'Royal Canadian Air Force', us: 'US Air Force', c1: '#5f676d', c2: '#c9ced2', reg: [130601, 130617], usreg: ['04-31', '07-46', '08-31'] },
  c17:  { name: 'Royal Canadian Air Force', us: 'US Air Force', c1: '#5f676d', c2: '#c9ced2', reg: [177701, 177705], usreg: ['03-31', '05-51', '08-81'] },
  cl41: { name: 'Wildfire Service', c1: '#e6b41c', c2: '#c3241f', reg: [240, 299] },
  sr71: { name: 'US Air Force', us: 'US Air Force', c1: '#24272c', c2: '#8f2a26', usreg: ['61-79'] },
  f16:  { name: 'US Air Force', us: 'US Air Force', c1: '#5f676d', c2: '#c9ced2', usreg: ['88-04', '90-07', '91-03'] },
  f35a: { name: 'US Air Force', us: 'US Air Force', c1: '#6a7278', c2: '#aeb5ba', usreg: ['17-52', '19-54', '20-55'] },
};
export const SPECIAL_OPERATORS = {
  l1049:{ name: 'Triple Tail Society', call: 'CONNIE', c1: '#a3262a', c2: '#e6dfcc' },
  comet:{ name: 'First Jet Society', call: 'JETAGE', c1: '#1b2f5b', c2: '#c9a24a' },
  b703: { name: 'Stratoliner Club', call: 'STRATO', c1: '#b3262c', c2: '#1b2f5b' },
  lanc: { name: 'Bomber Heritage', call: 'BOMBER', c1: '#46553a', c2: '#6a5a41' },
  cv88: { name: 'Skylark Jet Museum', call: 'SKYLARK', c1: '#b8862b', c2: '#7a1f2b' },
  cv99: { name: 'Coronado Club', call: 'CORONADO', c1: '#b3262c', c2: '#1d2f5c' },
  sgt:  { name: 'Outsize Freight', call: 'GUPPY', c1: '#2f5f8f', c2: '#e0a92e' },
  a225: { name: 'Dream Lift', call: 'DREAMLIFT', c1: '#1f5fae', c2: '#f0c93a' },
  dc3:  { name: 'Skytrain Heritage', call: 'HERITAGE', c1: '#7a8794', c2: '#b3292c' },
  b377: { name: 'Strato Clipper Club', call: 'CLIPPER', c1: '#1f4e8c', c2: '#e8e4d8' },
  conc: { name: 'Mach Two Society', call: 'MACHTWO', c1: '#1c2c5e', c2: '#c2343c' },
};

// Destinations for the player's own airline and for contract routes. km from the field, demand = passengers a day.
export { DESTS } from './regions.js';

// The four classes of airport. need: every line must be met, then the inspector comes. rwy: the longest runway the class allows, in tiles, rwys: how many runways.
// need keys are read in sim/economy.js (CLASSNEED).
export const LEVELS = [
  null,
  { name: 'Private airfield',      short: 'Airfield',      blurb: 'A short runway, a few hangars and a windsock.', rwy: 30, rwys: 1 },
  { name: 'Regional airport',      short: 'Regional',      blurb: 'Scheduled flights: turboprops, regional jets and small freighters.', rwy: 50, rwys: 2, need: { flights: 100, owners: 4, runway: 26, lights: 1, term: 1, rating: 48 }, grant: 800000 },
  { name: 'International airport', short: 'International', blurb: 'The 737s and Airbuses may come now, big freighters, and the first wide bodies.', rwy: 66, rwys: 3, need: { flights: 500, pax: 30000, runway: 40, tower: 1, fire: 1, termM: 1, stands: 5, rating: 57 }, grant: 3000000 },
  { name: 'Major hub',             short: 'Hub',           blurb: 'The 747 and the A380 have you on their route.', rwy: 72, rwys: 9, need: { flights: 2500, pax: 300000, runways: 2, termL: 1, heavy: 2, ils: 1, rating: 62 }, grant: 12000000 },
];

export const TIME = {
  minPerSec: 2,          // game minutes per real second at speed 1 (a day is 12 real minutes)
  speeds: [0, 1, 2, 4],
};

// Airplanes on a tail wheel, and how steeply they sit on it (radians, as modelled in tools/bake).
export const TAIL = { jn4: .174, dh60: .1935, c3b: .213, fksu: .1634, ford: .156, dc3: .192, dhc2: .188, lanc: .205 };
