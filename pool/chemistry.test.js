// node pool/chemistry.test.js
const P = require('./calc.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const base = {volume: 20000, fc: 3, ph: 7.4, ta: 100, cya: 40, th: 250, strength: 12.5};

assert(P.fcAim(40).target === 3, 'CYA 40 target');
assert(P.fcAim(45).target === 4, 'CYA 45 target');
assert(P.fcAim(80).target === 6, 'CYA 80 scaled target ' + P.fcAim(80).target);
assert(P.fcAim(100).target === 8, 'CYA 100 scaled target ' + P.fcAim(100).target);
assert(P.fcAim(150).target === 11, 'CYA 150 scaled target ' + P.fcAim(150).target);
assert(P.fcAim(150).warn, 'high CYA still warns');

const drain = P.build(Object.assign({}, base, {fc: 0, ph: 7.5, ta: 40, th: 400, cya: 150}));
assert(drain.steps[0].key === 'cya' && drain.steps[0].chemical === 'Drain and refill', 'CYA > 100 drain is first: ' + drain.steps.map(s => s.key).join(','));
assert(drain.steps[0].n === 1, 'drain is priority 1');
const soda = drain.steps.find(s => s.key === 'ta');
assert(soda && soda.paused && /drain/i.test(soda.hold), 'baking soda paused until after drain');
const shock = drain.steps.find(s => s.key === 'shock' || s.key === 'fc');
assert(shock && shock.paused, 'chlorine or shock paused until after drain');
assert(drain.notes.some(n => /50\/50/.test(n.text)), 'strip FC 0 bleaching tip missing');
assert(drain.notes.some(n => /CYA pad tops out at 150/.test(n.text)), 'strip CYA upper limit missing');
assert(drain.aim.target === 11, 'plan uses scaled FC target');

const midCya = P.build(Object.assign({}, base, {ta: 70, cya: 80}));
assert(midCya.steps[0].key === 'ta', 'CYA 80 still fixes alkalinity first');
assert(midCya.steps.some(s => s.key === 'cya' && s.chemical === 'Drain and refill'), 'CYA 80 still recommends drain later');
assert(!midCya.steps.find(s => s.key === 'ta').paused, 'CYA 80 does not pause baking soda');

const highFc = P.build(Object.assign({}, base, {fc: 12, ph: 7.8, ta: 70}));
assert(highFc.notes.some(n => /unreliable above 10 ppm/.test(n.text)), 'high chlorine interference warning missing');
assert(highFc.steps.find(s => s.key === 'ta').paused, 'TA dose paused while FC > 10');
assert(highFc.steps.find(s => s.key === 'ph').paused, 'pH dose paused while FC > 10');
assert(highFc.notes.some(n => /tops out at 10 ppm/.test(n.text)), 'strip FC upper limit missing');

const accu = P.build(Object.assign({}, base, {ta: 50, cya: 90, testSource: 'accublue', taAdjusted: true}));
assert(accu.readings.taForDose === 80, 'raw TA ' + accu.readings.taForDose);
assert(accu.status.ta === 'ok', 'adjusted TA 50 with CYA 90 should dose as raw 80');
assert(!accu.steps.some(s => s.key === 'ta'), 'should not add baking soda for adjusted TA that is actually in range');
assert(accu.notes.some(n => /Estimated raw TA/.test(n.text)), 'raw TA note missing');

const accuOff = P.build(Object.assign({}, base, {ta: 50, cya: 90, testSource: 'accublue', taAdjusted: false}));
assert(accuOff.status.ta === 'low', 'unchecked AccuBlue TA stays as entered');
assert(accuOff.steps.some(s => s.key === 'ta'), 'unchecked AccuBlue still doses low TA');

const accuCap = P.build(Object.assign({}, base, {fc: 15, cya: 150, testSource: 'accublue'}));
assert(accuCap.notes.some(n => /AccuBlue free chlorine tops out at 15/.test(n.text)), 'AccuBlue FC cap missing');
assert(accuCap.notes.some(n => /AccuBlue CYA tops out at 150/.test(n.text)), 'AccuBlue CYA cap missing');
assert(!accuCap.notes.some(n => /50\/50/.test(n.text)), 'bleaching tip is for strips only');

const drop = P.build(Object.assign({}, base, {fc: 0, testSource: 'drop'}));
assert(!drop.notes.some(n => /50\/50/.test(n.text)), 'drop kit should not get the strip bleaching tip');

const scaledDose = P.build(Object.assign({}, base, {fc: 3, cya: 100}));
const fcStep = scaledDose.steps.find(s => s.key === 'fc' && !s.info);
assert(fcStep, 'CYA 100 with FC 3 should still raise chlorine toward 8');
assert(/8 ppm/.test(fcStep.why), 'scaled target missing from chlorine why: ' + fcStep.why);

console.log('CHEMISTRY TESTS PASSED');
