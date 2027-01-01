// node multistop.test.js http://127.0.0.1:8765/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/index.html';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});

  assert((await page.locator('header .ver').innerText()) === 'v44', 'version');
  assert(await page.locator('header a[href="pool/"]').count() === 0, 'Pool Care link removed');
  assert(await page.locator('header a[href="usage/"]').count() === 0, 'Grok Usage link removed');
  assert(await page.locator('#addvia').count() === 1, 'add stop button');
  assert(await page.locator('#round').count() === 1, 'round trip toggle');
  assert(await page.locator('table').count() === 0, 'no tables');

  const home = '22966 Garzota Dr, Valencia, CA 91354';
  await page.fill('#s', home);
  await page.click('[data-sethome="s"]');
  await page.waitForFunction(() => /Home saved/.test(document.getElementById('msg').textContent || ''), {timeout: 20000});
  assert((await page.locator('#s').inputValue()) === home, 'home field uses Valencia label: ' + await page.locator('#s').inputValue());
  assert(!/Rancho Santa Clarita/.test(await page.locator('#s').inputValue()), 'home field hides geocoder city');

  await page.click('#addvia');
  await page.click('#addvia');
  const inputs = page.locator('#vias input[id^="via-"]');
  assert(await inputs.count() === 2, 'two stop fields');
  await inputs.nth(0).fill('Thousand Oaks, CA');
  await inputs.nth(1).fill('Riverside, CA');
  await page.locator('#vias input[data-dwellh]').nth(0).fill('2');
  await page.locator('#vias input[data-dwellm]').nth(0).fill('0');
  await page.check('#round');
  await page.waitForFunction(() => document.getElementById('d').value === '22966 Garzota Dr, Valencia, CA 91354', {timeout: 5000});
  assert(await page.locator('#trips').isHidden(), 'saved trips collapsed');
  assert(await page.locator('label[for="dep"]').innerText() === 'Start date & time (leave at)', 'start time label');
  await page.fill('#dep', '2026-12-28T22:30');

  await page.click('#go');
  await page.waitForFunction(() => {
    const out = document.getElementById('out');
    const msg = document.getElementById('msg');
    return (out && /Trip total/.test(out.innerText)) || (msg && msg.className === 'warnb' && msg.textContent);
  }, {timeout: 120000});

  const msg = await page.locator('#msg').innerText();
  assert(!/Error|not found|failed/i.test(msg), 'plan error: ' + msg);
  const sum = await page.locator('#sum').innerText();
  assert(/Thousand Oaks/.test(sum) && /Riverside/.test(sum), 'legs missing: ' + sum.slice(0, 500));
  assert(/Leg 1: 22966 Garzota Dr, Valencia, CA 91354/.test(sum) && /Drive from 22966 Garzota Dr, Valencia, CA 91354/.test(sum) && /Thousand Oaks/.test(sum), 'first drive uses Home label: ' + sum.slice(0, 500));
  assert(!/Rancho Santa Clarita/.test(sum), 'route results hide geocoder city');
  assert(/Leg \d+: Riverside/.test(sum) && /Drive from .*Riverside|Drive from Thousand Oaks/.test(sum), 'second leg');
  assert(/Drive from Riverside/.test(sum), 'return leg');
  assert(/Arrive/.test(sum) && /battery/.test(sum), 'arrival and battery');
  assert(/10:30 PM/.test(sum), 'leave time uses chosen start: ' + sum.slice(0, 400));
  assert(/Stay 2 h/.test(sum), 'dwell shown');
  assert(await page.locator('table').count() === 0, 'no tables after plan');
  page.once('dialog', d => d.accept('Home loop'));
  await page.click('#save');
  await page.waitForFunction(() => /Home loop/.test(document.getElementById('trips').innerText || ''), {timeout: 5000});
  assert(/22966 Garzota Dr, Valencia, CA 91354/.test(await page.locator('#trips').innerText()), 'saved trip shows Valencia Home');
  assert(!/Rancho Santa Clarita/.test(await page.locator('#trips').innerText()), 'saved trip hides geocoder city');
  await page.click('#tripsbtn');
  await page.click('#trips button[data-t="edit"]');
  assert(await page.locator('#vias input[id^="via-"]').count() === 2, 'saved stops restored');
  const restored = await page.locator('#vias input[id^="via-"]').evaluateAll(ns => ns.map(n => n.value));
  assert(/Thousand Oaks/.test(restored[0]) && /Riverside/.test(restored[1]), 'stop order ' + restored.join(' | '));
  assert(await page.locator('#round').isChecked(), 'round trip restored');
  assert((await page.locator('#dep').inputValue()) === '2026-12-28T22:30', 'start time restored');
  await page.fill('#tname', 'Home loop evening');
  await page.click('#go');
  await page.waitForFunction(() => {
    const out = document.getElementById('out');
    const msg = document.getElementById('msg');
    return (out && /Trip total/.test(out.innerText)) || (msg && msg.className === 'warnb' && msg.textContent);
  }, {timeout: 120000});
  await page.click('[data-act="save"]');
  await page.waitForFunction(() => /Updated/.test(document.getElementById('trips').innerText || ''), {timeout: 5000});
  await page.click('#tripsbtn');
  assert(/Home loop evening/.test(await page.locator('#trips').innerText()), 'save changes kept the edited trip');

  await page.screenshot({path: '/opt/cursor/artifacts/multistop_plan_mobile.png', fullPage: false});
  await page.locator('#sum').scrollIntoViewIfNeeded();
  await page.screenshot({path: '/opt/cursor/artifacts/multistop_legs_mobile.png'});
  await browser.close();
  console.log('multistop plan ok');
  if (errors.length) throw new Error(errors.join(' | '));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
