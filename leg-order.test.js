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
  await page.fill('#s', HOME.name);
  for (const addr of [SUE.name, HOME.name, RIVER.name]) {
    await page.click('#addvia');
    await page.locator('#vias input[id^="via-"]').last().fill(addr);
  }
  if (mode === 'round') await page.check('#round');
  else await page.fill('#d', HOME.name);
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
  const cards = await page.locator('#out .card .opt.best b').allInnerTexts();
  return {legs, timeline, cards, dest: await page.locator('#d').inputValue(), round: await page.locator('#round').isChecked()};
}

function assertOrder(label, legs, timeline) {
  assert(legs.length === 4, label + ' should have 4 legs, got ' + legs.length + ': ' + legs.join(' | '));
  assert(/Westlake Village$/i.test(legs[0]) && /Garzota|Valencia/.test(legs[0]), label + ' leg 1: ' + legs[0]);
  assert(/Westlake Village to /.test(legs[1]) && /Garzota|Valencia/.test(legs[1]), label + ' leg 2: ' + legs[1]);
  assert(/to RIVERSIDE|to Riverside/.test(legs[2]), label + ' leg 3: ' + legs[2]);
  assert(/Riverside to |RIVERSIDE to /.test(legs[3]) && /Garzota|Valencia/.test(legs[3]), label + ' leg 4 should return Home last: ' + legs[3]);
  assert(!/to 22966 Garzota.*to /.test(legs[0]), label + ' first leg should not be the return Home');
  const lines = timeline.split('\n').filter(Boolean);
  assert(lines.length === 4, label + ' timeline length ' + timeline);
  assert(/Westlake/.test(lines[0]) && /Home|Garzota|Valencia/.test(lines[1]) && /Riverside|RIVERSIDE/.test(lines[2]) && /Home|Garzota|Valencia/.test(lines[3]), label + ' timeline order: ' + timeline);
  assert(lines[3].startsWith('4.'), label + ' return Home is last: ' + lines[3]);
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

  const round = await plan(page, 'round');
  assert(round.round && /Garzota/.test(round.dest), 'round trip ends at Home');
  assertOrder('round trip', round.legs, round.timeline);
  console.log('round trip legs:\n' + round.legs.map((l, i) => (i + 1) + '. ' + l).join('\n'));

  await page.evaluate(() => localStorage.clear());
  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  const explicit = await plan(page, 'dest');
  assert(!explicit.round && /Garzota/.test(explicit.dest), 'destination set to Home');
  assertOrder('destination Home', explicit.legs, explicit.timeline);
  assert(explicit.legs.join('|') === round.legs.join('|'), 'round trip and destination Home should show the same legs');
  console.log('destination Home legs:\n' + explicit.legs.map((l, i) => (i + 1) + '. ' + l).join('\n'));

  await page.evaluate(() => localStorage.clear());
  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.fill('#s', HOME.name);
  for (const addr of [SUE.name, HOME.name, RIVER.name, HOME.name]) {
    await page.click('#addvia');
    await page.locator('#vias input[id^="via-"]').last().fill(addr);
  }
  await page.check('#round');
  await page.fill('#dep', '2027-01-01T09:00');
  await page.click('#go');
  await page.waitForFunction(() => /Legs/.test(document.getElementById('sum').innerText || ''), {timeout: 120000});
  const dup = await page.locator('#sum .leg b').allInnerTexts();
  assert(dup.length === 4, 'trailing Home stop plus round trip should not add a fifth Home leg: ' + dup.join(' | '));
  assertOrder('no duplicate Home', dup, await page.locator('#sum .timeline').innerText());

  await page.locator('#sum .leg').first().scrollIntoViewIfNeeded();
  await page.screenshot({path: '/opt/cursor/artifacts/leg_order_home_last.png'});
  await browser.close();
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('leg order ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
