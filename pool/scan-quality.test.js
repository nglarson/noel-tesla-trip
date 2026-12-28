// node pool/scan-quality.test.js
const S = require('./scan.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function fill(w, h, rgb) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
  }
  return data;
}

const ends = {a: {x: 40, y: 20}, b: {x: 40, y: 180}};
const washed = S.scanStrip(fill(80, 200, [245, 245, 242]), 80, 200, ends, S.STRIPS['5']);
const washedQ = S.assessScan(washed);
assert(washedQ.warnings.some(w => /washed out/i.test(w)), 'washed-out warning missing: ' + washedQ.warnings.join(' | '));
assert(washed.some(h => h.field === 'fc' && h.quality.issues.indexOf('bleached') >= 0), 'bleached FC pad not flagged');
assert(washedQ.warnings.some(w => /bleached/i.test(w)), 'bleached warning missing');

const uneven = fill(80, 200, [180, 80, 90]);
for (let y = 0; y < 200; y++) {
  for (let x = 0; x < 80; x++) {
    const o = (y * 80 + x) * 4;
    const shade = x < 40 ? 40 : 220;
    uneven[o] = shade; uneven[o + 1] = shade; uneven[o + 2] = shade;
  }
}
const unevenHits = S.scanStrip(uneven, 80, 200, ends, S.STRIPS['5']);
assert(unevenHits.some(h => h.quality.issues.indexOf('uneven') >= 0), 'uneven pad lighting not flagged');
assert(S.assessScan(unevenHits).warnings.some(w => /uneven/i.test(w)), 'uneven warning missing');

assert(S.stepChartValue('5', 'fc', 0, 1) === 1, 'FC step up from 0');
assert(S.stepChartValue('5', 'ph', 7.5, -1) === 7.2, 'pH step down from 7.5');
assert(S.swatchFor('cya', 150)[0] < 140, 'CYA 150 swatch should be dark');

const normal = S.paintBuffer(80, 200, ends, '5', {fc: 3, ph: 7.5, ta: 120, th: 200, cya: 40});
const normalHits = S.scanStrip(normal, 80, 200, ends, S.STRIPS['5']);
assert(normalHits.length === 5, 'painted strip pad count');
assert(!S.assessScan(normalHits).warnings.some(w => /washed out/i.test(w)), 'normal chart colors should not look washed out');

console.log('SCAN QUALITY TESTS PASSED');
