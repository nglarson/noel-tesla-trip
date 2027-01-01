// node leg-order.test.js http://127.0.0.1:8765/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/index.html';

const HOME = {name: '22966 Garzota Dr, Valencia, CA 91354', lat: 34.436950854227, lon: -118.537373844891};
const SUE = {name: '4455 Sunnyhill St, Westlake Village, CA 91362', lat: 34.188825844283, lon: -118.813165856859};
const RIVER = {name: '3801 Mission Inn Ave, Riverside, CA', lat: 33.983601818413, lon: -117.37504921678};

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function seed(page) {
  await page.evaluate(async ({HOME, SUE, RIVER}) => {
    localStorage.clear();
    sessionStorage.clear();
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    localStorage.setItem('ttp_places', JSON.stringify({home: HOME, saved: []}));
    const geo = {};
    const put = (q, hit) => { geo['v3:' + q] = [hit]; geo['v2:' + q] = [hit]; };
    put('22966 garzota dr, valencia, ca 91354', HOME);
    put('4455 sunnyhill st, westlake village, ca 91362', SUE);
    put('3801 mission inn ave, riverside, ca', RIVER);
    localStorage.setItem('ttp_geo', JSON.stringify(geo));
  }, {HOME, SUE, RIVER});
}

async function plan(page, mode) {
  await page.fill('#s', SUE.name);
  for (const addr of [HOME.name, RIVER.name]) {
    await page.click('#addvia');
    await page.locator('#vias input[id^="via-"]').last().fill(addr);
  }
  if (mode === 'round') await page.check('#round');
  else await page.fill('#d', HOME.name);
  assert(/Sunnyhill|Westlake/i.test(await page.locator('#s').inputValue()), 'start stays at Sue & Berry: ' + await page.locator('#s').inputValue());
  await page.fill('#bat', '80');
  await page.fill('#dep', '2027-01-01T09:00');
  await page.click('#go');
  await page.waitForFunction(() => {
    const sum = document.getElementById('sum');
    const msg = document.getElementById('msg');
    return (sum && /Legs/.test(sum.innerText)) || (msg && msg.className === 'warnb' && msg.textContent);
  }, {timeout: 120000});
  const msg = await page.locator('#msg').innerText();
  assert(!/Error|not found|failed|No charging plan/i.test(msg), mode + ' plan error: ' + msg);
  const legs = await page.locator('#sum .leg b').allInnerTexts();
  const timeline = await page.locator('#sum .timeline').innerText();
  const start = await page.locator('#sum .startline').innerText();
  const miles = await page.locator('#sum .leg').evaluateAll(ns => ns.map(n => {
    const m = n.innerText.match(/([\d.]+) mi/);
    return m ? +m[1] : 0;
  }));
  return {legs, timeline, start, miles, dest: await page.locator('#d').inputValue(), round: await page.locator('#round').isChecked(), startField: await page.locator('#s').inputValue()};
}

function assertOrder(label, result) {
  const {legs, timeline, start, miles} = result;
  assert(/^Start:/.test(start) && /Westlake|Sunnyhill/i.test(start) && /leave 80%/.test(start), label + ' start header: ' + start);
  assert(!/^Leg /.test(start), label + ' start is not a leg');
  assert(legs.length === 3, label + ' should have 3 drive legs, got ' + legs.length + ': ' + legs.join(' | '));
  assert(/Leg 1:/.test(legs[0]) && /Westlake|Sunnyhill/i.test(legs[0]) && /Garzota|Valencia/.test(legs[0]), label + ' leg 1: ' + legs[0]);
  assert(/Leg 2:/.test(legs[1]) && /Garzota|Valencia/.test(legs[1]) && /Riverside/i.test(legs[1]), label + ' leg 2: ' + legs[1]);
  assert(/Leg 3:/.test(legs[2]) && /Riverside/i.test(legs[2]) && /Garzota|Valencia/.test(legs[2]), label + ' leg 3 should return Home last: ' + legs[2]);
  assert(!legs.some(l => /^Leg \d+:\s*(22966|Home)/i.test(l) && !/ to /.test(l)), label + ' no start-only Home leg');
  assert(miles.every(m => m >= 1), label + ' no 0-mile legs: ' + miles.join(','));
  const lines = timeline.split('\n').filter(Boolean);
  assert(lines.length === 3, label + ' timeline length ' + timeline);
  assert(/Leg 1:/.test(lines[0]) && /Westlake|Sunnyhill/i.test(lines[0]) && /Leg 2:/.test(lines[1]) && /Riverside/i.test(lines[1]) && /Leg 3:/.test(lines[2]) && /Garzota|Valencia/.test(lines[2]), label + ' timeline order: ' + timeline);
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('header .ver').innerText()) === 'v43', 'version');
  assert(/Garzota/.test(await page.locator('#s').inputValue()), 'empty new trip defaults Start to Home');

  const round = await plan(page, 'round');
  assert(round.round && /Garzota/.test(round.dest), 'round trip ends at Home');
  assert(/Sunnyhill|Westlake/i.test(round.startField), 'round trip does not change Start');
  assertOrder('round trip', round);
  console.log(round.start);
  console.log('round trip legs:\n' + round.legs.map(l => l).join('\n'));

  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  const explicit = await plan(page, 'dest');
  assert(!explicit.round && /Garzota/.test(explicit.dest), 'destination set to Home');
  assertOrder('destination Home', explicit);
  assert(explicit.legs.join('|') === round.legs.join('|'), 'round trip and destination Home should show the same legs');
  console.log('destination Home legs:\n' + explicit.legs.join('\n'));

  await page.locator('#sum').scrollIntoViewIfNeeded();
  await page.screenshot({path: '/opt/cursor/artifacts/leg_order_sue_start.png'});
  await browser.close();
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('leg order ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
