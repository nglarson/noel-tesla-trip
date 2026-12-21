// node pool/units.test.js
const P = require('./calc.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function step(input, key) {
  const found = P.build(input).steps.find(s => s.key === key);
  if (!found) throw new Error('missing ' + key);
  return found;
}

const base = {volume: 20000, fc: 3, ph: 7.4, ta: 100, cya: 40, th: 250, strength: 12.5};

const sodaLb = step(Object.assign({}, base, {ta: 70}), 'ta');
assert(sodaLb.amountMain === '6 lb (12 1/2 cups)', 'soda pounds ' + sodaLb.amountMain);
assert(sodaLb.amountAlso === '', 'soda pounds should not add a second unit');
assert(!/\boz\b/.test(sodaLb.amountMain + sodaLb.gray), 'soda pounds shows ounces');
assert(sodaLb.cups === 12.5, 'soda cups from 2.1 per lb, got ' + sodaLb.cups);

const sodaCups = step(Object.assign({}, base, {volume: 4000, ta: 79}), 'ta');
assert(sodaCups.amountMain === '1 1/2 cups', 'soda cups ' + sodaCups.amountMain);
assert(sodaCups.pounds < 1, 'expected under 1 lb, got ' + sodaCups.pounds);
assert(!/\blb\b|\boz\b/.test(sodaCups.amountMain + sodaCups.gray), 'small soda shows weight ' + sodaCups.amountMain + ' / ' + sodaCups.gray);

const borax = step(Object.assign({}, base, {ph: 7.0}), 'ph');
assert(borax.amountMain === '7 cups', 'borax ' + borax.amountMain);
assert(borax.amountAlso === '', 'borax has a second unit');
assert(!/\blb\b|\boz\b/.test(borax.amountMain + ' ' + borax.gray), 'borax shows weight ' + borax.gray);
assert(borax.cups === 7, 'borax cups from 2.3 per lb, got ' + borax.cups);

const boraxSmall = step(Object.assign({}, base, {ph: 7.1, half: true}), 'ph');
assert(boraxSmall.amountMain === '2 1/2 cups', 'smaller borax ' + boraxSmall.amountMain);
assert(!/\blb\b|\boz\b|\(/.test(boraxSmall.amountMain), 'smaller borax is not cups only: ' + boraxSmall.amountMain);

const alum = P.build(Object.assign({}, base, {cloudy: true})).steps.find(s => s.key === 'alum');
assert(alum && /\blb\b/.test(alum.gray), 'alum still shows pounds');

// History stores amountMain, so the saved line matches the plan.
assert(sodaLb.amountMain.indexOf('lb') > -1 && sodaCups.amountMain.indexOf('cup') > -1, 'history source uses lb or cups');
assert(borax.amountMain.indexOf('cup') > -1, 'history source for borax is cups');

console.log('UNIT TESTS PASSED');
