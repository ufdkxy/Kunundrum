'use strict';
// Construction fixtures from the tuned70 experiment; randomness is seeded only here.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const { Core, Codec } = new Function(read('engine.js') + '\n' + read('codec.js') + '\nreturn {Core,Codec};')();
const source = read('generator.js');
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// seed, width, height, family, attempts, board code, witness route
const cases = [
  [4127497576,10,10,'clumps',1,'K4.aa0b6a1qa6a9a3rv2a1a2b3a9a1v7b2a9a2a6a7op04131S2j6m','BdGlYlGrYdRdBlRuBdRlGdBduRdGuYuGrRlrBdGdYrBlYuRudYdRlYlRuYruBulYdBuYlBdYuGu'],
  [627241152,11,6,'clumps',2,'K4.b603ra16qu4asa2a5i1a2a5i1p2s1u3jo1jb25w3114030B1w32','BuGldRlBlRrYuruGurYrBrGdYdluRdYrRrlGlBdYlBuRdBlYdBdrGurBuYrRrurulGld'],
  [825918870,13,6,'clumps',1,'K4.d60q16a3a8b1b4a2rb1b3a3a1c1a2o1a4a4ap040L1r2A2G','BdYlRuGuRrYrBrGrBuRudrBrdGduRuGlruYlRuYuRrYrBldrlYu'],
  [2278030505,9,6,'rooms',2,'K4.9602a2c3a5oi1a10c1a1ra5a1qapa3a1940Z1I1R2U','RrdYdBdrGuYuGldRdrdBuYuRrGu'],
  [2017985178,10,6,'rooms',6,'K4.a61b1bk1a1pb2t1uv2b4atbv2qar2u5b6o1b2b010040O1u1z3d','RuGrdBruYldRldYrBuGrRlBlGulrRdYlBdGdlBrRuGurdrd'],
  [1620629742,10,6,'rooms',3,'K4.a60p2cuc4sr1a3d3q1ta1ctasau3s4o4a4a0212222124030E3g3j','BddRrYuRlGldRdYrRlBdGdBrGdrBdGrRuBlRrdGdBruRlYlRrYrBrYulBrduGlYdBlrdlu'],
  [764551261,10,6,'rooms',5,'K4.a61v1a4s3ua6u2a2qoz1bDbBfut2rp2xasa1t4u03121313210000040m1v1y3t','RuBrYdRdBuYrGdYuBlRrGrRuBrGrBuludrlGlBuYlGulrRlGuYdRdruBrGdl']
];
for (const [seed,w,h,style,attempts,code,route] of cases) {
  const math = Object.create(Math); math.random = rng(seed);
  const gen = new Function('Core','Codec','Math',source+'\nreturn Generator;')(Core,Codec,math);
  const c = gen.candidate(w,h);
  assert(c, 'candidate missing for seed '+seed); assert.equal(c.wallStyle,style); assert.equal(c.attempts,attempts);
  const b = Core.validateBoard(c.board); assert.equal(Codec.encodeBoard(b),code); assert.equal(c.route,route);
  const tokens = Core.parseSolution(c.route), resolve = Core.createResolver(); let state = Core.createInitialState(b);
  assert.equal(tokens.length,c.moves); assert(!state.balls.some(x=>x.locked));
  for (const t of tokens) { const r = Core.applyMove(state,b,resolve(state,t),t.direction,t.choices); assert.equal(r.kind,'ok'); state=r.state; }
  assert(Core.isComplete(state));
}
console.log('PASS '+cases.length+' tuned construction fixtures');
