// node copy-stations.test.js http://127.0.0.1:8765/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/index.html';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const stations = [
  {id: 2053, name: 'Las Vegas, NV - Grand Central Pkwy', address: '875 S Grand Central Pkwy, Las Vegas, NV 89106', network: 'Tesla', price: '$0.14/kWh', offpeak: 'Cheapest window: All day', saved: '2027-01-01T19:00:00.000Z', lat: 36.16591, lon: -115.15834, tesla: true},
  {id: 'ea1', name: 'Electrify America Baker', address: '72157 Baker Blvd, Baker, CA 92309', network: 'Electrify America', price: '$0.48/kWh', offpeak: '', saved: '2027-01-02T01:00:00.000Z', lat: 35.27, lon: -116.07, tesla: false}
];

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, permissions: ['clipboard-read', 'clipboard-write']});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await page.evaluate(async stations => {
    localStorage.clear();
    sessionStorage.clear();
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    localStorage.setItem('ttp_saved_stations', JSON.stringify(stations));
  }, stations);
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('header .ver').innerText()) === 'v47', 'version');
  assert(await page.locator('#savedst').isHidden(), 'saved stations start folded');
  await page.click('#savedstbtn');
  assert(await page.locator('#copyallst').count() === 1, 'copy all button');
  assert(await page.locator('#savedst button[data-copysaved]').count() === 2, 'copy button on each station');
  assert(await page.locator('#savedst button[data-addsaved]').count() === 2, 'add as stop remains');
  assert(await page.locator('#savedst a', {hasText: 'Open in Maps'}).count() === 2, 'maps remains');
  assert(await page.locator('#savedst button[data-rmsaved]').count() === 2, 'remove remains');

  const selectable = await page.locator('#savedst .copytext').first().evaluate(el => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect);
  assert(selectable === 'text', 'station text is selectable: ' + selectable);

  await page.click('#savedst button[data-copysaved="2053"]');
  await page.waitForFunction(() => document.querySelector('#savedst button[data-copysaved="2053"]').textContent === 'Copied', {timeout: 3000});
  const one = await page.evaluate(() => navigator.clipboard.readText());
  const expectOne = 'Las Vegas, NV - Grand Central Pkwy\n875 S Grand Central Pkwy, Las Vegas, NV 89106\nTesla\n$0.14/kWh\nCheapest window: All day';
  assert(one === expectOne, 'single copy text: ' + JSON.stringify(one));

  await page.click('#copyallst');
  await page.waitForFunction(() => document.getElementById('copyallst').textContent === 'Copied', {timeout: 3000});
  const all = await page.evaluate(() => navigator.clipboard.readText());
  const expectAll = expectOne + '\n\nElectrify America Baker\n72157 Baker Blvd, Baker, CA 92309\nElectrify America\n$0.48/kWh';
  assert(all === expectAll, 'copy all text: ' + JSON.stringify(all));
  console.log(all);

  await page.screenshot({path: '/opt/cursor/artifacts/copy_saved_stations.png'});
  await browser.close();
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('copy stations ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
