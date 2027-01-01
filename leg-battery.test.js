// node leg-battery.test.js http://127.0.0.1:8765/index.html
// Reproduces Noel's v41 report: arrive Sue & Berry at 66%, then arrive Home still at 66%.
const {chromium, webkit} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/index.html';

const HOME = {name: '22966 Garzota Dr, Valencia, CA 91354', lat: 34.436950854227, lon: -118.537373844891};
const SUE = {name: '4455 Sunnyhill St, Westlake Village, CA 91362', lat: 34.188825844283, lon: -118.813165856859};
const RIVER = {name: '3801 Mission Inn Ave, Riverside, CA', lat: 33.983601818413, lon: -117.37504921678};

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function hav(a, b) {
  const R = Math.PI / 180, la1 = a[0] * R, la2 = b[0] * R;
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((b[1] - a[1]) * R / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

// v41 snapped every visit to the nearest route point. A later Home visit matched mile 0,
// so Westlake -> Home used 0 miles and the arrival battery stayed at 66%.
function oldHomeSnapMile(pts, cum, lat, lon) {
  const k = Math.cos(lat * Math.PI / 180);
  let bi = 0, bd = 1e18;
  pts.forEach((q, i) => {
    const v = (q[0] - lat) ** 2 + ((q[1] - lon) * k) ** 2;
    if (v < bd) { bd = v; bi = i; }
  });
  return cum[bi];
}

async function seed(page) {
  await page.evaluate(async ({HOME, SUE, RIVER}) => {
    localStorage.clear();
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    localStorage.setItem('ttp_places', JSON.stringify({home: HOME, saved: []}));
    localStorage.setItem('ttp_defaults', JSON.stringify({rng: '300', bat: '81', kpm: '0.30', buf: '10', to: '80', mx: '90', finto: '80', fin: false}));
    const geo = {};
    const put = (q, hit) => { geo['v3:' + q] = [hit]; geo['v2:' + q] = [hit]; };
    put('22966 garzota dr, valencia, ca 91354', HOME);
    put('4455 sunnyhill st, westlake village, ca 91362', SUE);
    put('3801 mission inn ave, riverside, ca', RIVER);
    localStorage.setItem('ttp_geo', JSON.stringify(geo));
  }, {HOME, SUE, RIVER});
}

async function planTrip(page, {chargeSue, dwell}) {
  await page.fill('#s', HOME.name);
  await page.fill('#rng', '300');
  await page.fill('#bat', '81');
  await page.fill('#kpm', '0.30');
  await page.fill('#buf', '10');
  await page.fill('#to', '80');
  const stops = [SUE.name, HOME.name, RIVER.name];
  for (const addr of stops) {
    await page.click('#addvia');
    await page.locator('#vias input[id^="via-"]').last().fill(addr);
  }
  await page.fill('#d', HOME.name);
  const sueCharge = page.locator('#vias input[data-chargehere]').nth(0);
  if (chargeSue) await sueCharge.check();
  else await sueCharge.uncheck();
  const homeCharge = page.locator('#vias input[data-chargehere]').nth(1);
  assert(await homeCharge.isChecked(), 'Home stop defaults to Charge here');
  await page.locator('#vias input[data-chargeto]').nth(1).fill('80');
  if (dwell) {
    await page.locator('#vias input[data-dwellh]').nth(0).fill(String(dwell.h));
    await page.locator('#vias input[data-dwellm]').nth(0).fill(String(dwell.m));
  }
  await page.fill('#dep', '2027-01-01T09:00');
  await page.click('#go');
  await page.waitForFunction(() => {
    const out = document.getElementById('out');
    const msg = document.getElementById('msg');
    return (out && /Trip total/.test(out.innerText)) || (msg && msg.className === 'warnb' && msg.textContent);
  }, {timeout: 120000});
  const msg = await page.locator('#msg').innerText();
  assert(!/Error|not found|failed|No charging plan/i.test(msg), 'plan error: ' + msg);
  return page.evaluate(() => (window.__legs = null, document.getElementById('sum').innerText));
}

function parseLegs(sum) {
  const blocks = sum.split(/\n(?=\S)/);
  const legs = [];
  const re = /Arrive .+ at ~(\d+)%/;
  const lines = sum.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const miles = lines[i].match(/^(-?[\d.]+) mi/);
    if (!miles) continue;
    const arrive = (lines[i + 1] || '').match(/at ~(\d+)%/);
    const leave = (lines[i + 2] || '').match(/Leave at ~(\d+)%/);
    legs.push({
      title: lines[i - 1],
      miles: +miles[1],
      arrive: arrive ? +arrive[1] : null,
      leave: leave ? +leave[1] : null,
      raw: lines.slice(i - 1, i + 4).join(' | ')
    });
  }
  return legs;
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('header .ver').innerText()) === 'v44', 'version');

  const sum = await planTrip(page, {chargeSue: false, dwell: {h: 1, m: 30}});
  console.log(sum);
  const legs = parseLegs(sum);
  assert(legs.length === 4, 'four legs: ' + JSON.stringify(legs));
  legs.forEach(l => assert(l.miles > 20, 'leg miles must be positive, got ' + l.miles + ' for ' + l.title));
  assert(legs[0].arrive === 66, 'Westlake arrival should match the reported 66%, got ' + legs[0].arrive + ' from ' + legs[0].raw);
  assert(legs[1].arrive < 60, 'Home after Westlake must be well below 66%, got ' + legs[1].arrive + ' from ' + legs[1].raw);
  assert(legs[1].arrive < legs[0].arrive - 8, 'Westlake -> Home must use battery: ' + legs[0].arrive + ' then ' + legs[1].arrive);
  assert(legs[1].leave === 80, 'Home charge to 80%, got leave ' + legs[1].leave);
  assert(legs[2].arrive < legs[1].leave, 'Riverside arrival carries the Home departure charge');
  assert(legs[3].arrive < legs[2].arrive, 'final Home arrival continues from Riverside');
  assert(legs.every(l => l.arrive >= 0 && l.arrive <= 100), 'arrival percent stays within 0-100');
  assert(/Stay 1.5 h/.test(sum), 'dwell hours and minutes feed the schedule: ' + sum);
  assert(/Leave at ~/.test(sum), 'departure percent shown');
  await page.locator('#sum').scrollIntoViewIfNeeded();
  await page.screenshot({path: '/opt/cursor/artifacts/leg_battery_legs_mobile.png'});

  const saved = await page.evaluate(() => {
    const raw = document.querySelector('#vias input[data-dwellh]').value + ':' + document.querySelector('#vias input[data-dwellm]').value;
    return raw;
  });
  assert(saved === '1:30', 'dwell fields stay editable: ' + saved);

  page.once('dialog', d => d.accept('Battery loop'));
  await page.click('#save');
  await page.waitForFunction(() => /Battery loop/.test(document.getElementById('trips').innerText || ''), {timeout: 5000});
  await page.click('#tripsbtn');
  await page.click('#trips button[data-t="edit"]');
  assert((await page.locator('#vias input[data-dwellh]').nth(0).inputValue()) === '1', 'saved hours restored');
  assert((await page.locator('#vias input[data-dwellm]').nth(0).inputValue()) === '30', 'saved minutes restored');
  assert(await page.locator('#vias input[data-chargehere]').nth(1).isChecked(), 'saved Home charge restored');
  assert((await page.locator('#vias input[data-chargeto]').nth(1).inputValue()) === '80', 'saved Home charge target restored');

  await page.screenshot({path: '/opt/cursor/artifacts/leg_battery_fixed_mobile.png', fullPage: true});
  await browser.close();

  const wk = await webkit.launch({headless: true});
  const phone = await wk.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await phone.goto(base, {waitUntil: 'domcontentloaded'});
  await phone.evaluate(() => localStorage.clear());
  await phone.reload({waitUntil: 'domcontentloaded'});
  await phone.tap('#addvia');
  const hours = phone.locator('#vias input[data-dwellh]');
  assert(await hours.getAttribute('disabled') == null, 'hours field is enabled');
  assert(await hours.getAttribute('readonly') == null, 'hours field is not readonly');
  assert((await hours.getAttribute('inputmode')) === 'numeric', 'hours uses numeric keypad');
  await hours.tap();
  await hours.type('2');
  assert((await hours.inputValue()) === '2', 'hours accepts typing');
  assert(await phone.evaluate(() => document.activeElement && document.activeElement.dataset.dwellh), 'hours keeps focus while typing');
  await phone.locator('#vias input[data-dwellm]').tap();
  await phone.locator('#vias input[data-dwellm]').type('15');
  assert((await phone.locator('#vias input[data-dwellm]').inputValue()) === '15', 'minutes accepts typing');
  await wk.close();

  // Document the v41 snap failure with a there-and-back polyline.
  const pts = [[HOME.lat, HOME.lon], [SUE.lat, SUE.lon], [HOME.lat, HOME.lon]];
  const cum = [0, hav(pts[0], pts[1]), hav(pts[0], pts[1]) + hav(pts[1], pts[2])];
  const oldMile = oldHomeSnapMile(pts, cum, HOME.lat, HOME.lon);
  assert(oldMile < 1, 'v41 Home snap returns to the start, mile ' + oldMile);
  const used = Math.max(0, oldMile - cum[1]);
  assert(used === 0, 'v41 Westlake -> Home distance collapses to 0');
  const roadSue = legs[0].miles;
  const arriveSue = Math.round(81 - roadSue / 300 * 100);
  const arriveHomeBroken = Math.round(arriveSue - used / 300 * 100);
  assert(arriveSue === 66, 'reported Westlake arrival is 66%');
  assert(arriveHomeBroken === 66, 'v41 Home arrival stays at 66%');
  console.log('v41 reproduction: Westlake', arriveSue + '%', 'then Home', arriveHomeBroken + '%', 'because return miles were', used);
  console.log('fixed legs', legs.map(l => `${l.title}: ${l.miles} mi, arrive ${l.arrive}%, leave ${l.leave}`).join(' || '));
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('leg battery ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
