// node leg-order.test.js http://127.0.0.1:8765/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/index.html';

const HOME = {name: '22966 Garzota Dr, Valencia, CA 91354', lat: 34.436950854227, lon: -118.537373844891};
const SUE = {name: '4455 Sunnyhill St, Westlake Village, CA 91362', lat: 34.188825844283, lon: -118.813165856859};
const RIVER = {name: '3801 Mission Inn Ave, Riverside, CA 92501', lat: 33.983601818413, lon: -117.37504921678};

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function seed(page) {
  await page.evaluate(async ({HOME, SUE, RIVER}) => {
    localStorage.clear();
    sessionStorage.clear();
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    localStorage.setItem('ttp_places', JSON.stringify({home: HOME, saved: []}));
    localStorage.setItem('ttp_defaults', JSON.stringify({rng: '300', bat: '81', kpm: '0.30', buf: '10', to: '80', mx: '90', finto: '80', fin: false}));
    localStorage.setItem('ttp_trips', JSON.stringify([{id: 'keep', name: "Sue & Berry's Riverside", inputs: {s: HOME.name, d: HOME.name}, summary: {stops: []}}]));
    const geo = {};
    const put = (q, hit) => { geo['v3:' + q] = [hit]; geo['v2:' + q] = [hit]; };
    put('22966 garzota dr, valencia, ca 91354', HOME);
    put('4455 sunnyhill st, westlake village, ca 91362', SUE);
    put('3801 mission inn ave, riverside, ca 92501', RIVER);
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
  assert(/Garzota/.test(await page.locator('#s').inputValue()), 'start stays Home');
  await page.fill('#rng', '300');
  await page.fill('#bat', '81');
  await page.fill('#dep', '2027-01-01T09:00');
  await page.click('#go');
  await page.waitForFunction(() => {
    const sum = document.getElementById('sum');
    const msg = document.getElementById('msg');
    return (sum && /Legs/.test(sum.innerText)) || (msg && msg.className === 'warnb' && msg.textContent);
  }, {timeout: 120000});
  const msg = await page.locator('#msg').innerText();
  assert(!/Error|not found|failed|No charging plan/i.test(msg), mode + ' plan error: ' + msg);
  const start = await page.locator('#sum .startline').innerText();
  const legs = await page.locator('#sum .leg').allInnerTexts();
  const timeline = await page.locator('#sum .timeline').innerText();
  return {start, legs, timeline, dest: await page.locator('#d').inputValue(), round: await page.locator('#round').isChecked()};
}

function assertOrder(label, result) {
  const {start, legs, timeline} = result;
  assert(/^Start: Home \(Valencia\), depart .+ leave 81%$/.test(start), label + ' start line: ' + start);
  assert(!/^Leg /.test(start), label + ' start is not a leg');
  assert(legs.length === 4, label + ' should have 4 drive legs, got ' + legs.length + ': ' + legs.join(' | '));
  assert(/^Leg 1: Home \(Valencia\) → Sue & Berry's/.test(legs[0]), label + ' leg 1: ' + legs[0]);
  assert(/^Leg 2: Sue & Berry's → Home \(Valencia\)/.test(legs[1]), label + ' leg 2: ' + legs[1]);
  assert(/^Leg 3: Home \(Valencia\) → Riverside/.test(legs[2]), label + ' leg 3: ' + legs[2]);
  assert(/^Leg 4: Riverside → Home \(Valencia\)/.test(legs[3]), label + ' leg 4: ' + legs[3]);
  legs.forEach(leg => {
    assert(/ mi/.test(leg) && /driving/.test(leg) && /Arrive /.test(leg) && /Leave at ~\d+%/.test(leg), label + ' leg details: ' + leg);
    const miles = +(leg.match(/([\d.]+) mi/) || [])[1];
    assert(miles >= 1, label + ' no zero-mile leg: ' + leg);
  });
  const arrive1 = +(legs[0].match(/Arrive .+ at ~(\d+)%/) || [])[1];
  const arrive2 = +(legs[1].match(/Arrive .+ at ~(\d+)%/) || [])[1];
  const leave2 = +(legs[1].match(/Leave at ~(\d+)%/) || [])[1];
  const arrive3 = +(legs[2].match(/Arrive .+ at ~(\d+)%/) || [])[1];
  assert(arrive1 < 81, label + ' first drive uses battery: ' + arrive1);
  assert(arrive2 < arrive1, label + ' return to Home uses battery: ' + arrive1 + ' then ' + arrive2);
  assert(leave2 >= arrive2, label + ' Home leave carries charge: ' + leave2);
  assert(arrive3 < leave2, label + ' Riverside carries Home departure: ' + arrive3);
  const lines = timeline.split('\n').filter(Boolean);
  assert(lines.length === 4, label + ' timeline length ' + timeline);
  assert(/^Leg 1: Home \(Valencia\) → Sue & Berry's/.test(lines[0]) && /^Leg 2: Sue & Berry's → Home \(Valencia\)/.test(lines[1]) && /^Leg 3: Home \(Valencia\) → Riverside/.test(lines[2]) && /^Leg 4: Riverside → Home \(Valencia\)/.test(lines[3]), label + ' timeline: ' + timeline);
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('header .ver').innerText()) === 'v46', 'version');
  assert(await page.evaluate(() => (JSON.parse(localStorage.getItem('ttp_trips') || '[]')[0] || {}).name) === "Sue & Berry's Riverside", 'saved trip kept');

  const round = await plan(page, 'round');
  assert(round.round && /Garzota/.test(round.dest), 'round trip ends at Home');
  assertOrder('round trip', round);
  console.log(round.start);
  console.log(round.timeline);

  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  const explicit = await plan(page, 'dest');
  assert(!explicit.round && /Garzota/.test(explicit.dest), 'destination set to Home');
  assertOrder('destination Home', explicit);
  assert(explicit.timeline === round.timeline, 'round trip and destination Home should show the same legs');

  await page.locator('#sum').scrollIntoViewIfNeeded();
  await page.screenshot({path: '/opt/cursor/artifacts/four_drive_legs.png'});
  await browser.close();
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('leg order ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
