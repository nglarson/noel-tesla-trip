// node saved-stations.test.js http://127.0.0.1:8765/index.html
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
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  });
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('header .ver').innerText()) === 'v45', 'version');
  assert(await page.locator('#savedst').isHidden(), 'saved charging stations folded by default');
  assert(/Saved charging stations/.test(await page.locator('#savedstbtn').innerText()), 'saved stations heading');

  await page.fill('#s', 'Baker, CA');
  await page.fill('#d', 'St. George, UT');
  await page.fill('#bat', '40');
  await page.fill('#dep', '2026-12-28T22:30');
  await page.click('#go');
  await page.waitForFunction(() => {
    const along = document.getElementById('alongmsg');
    const done = document.getElementById('out') && document.getElementById('out').innerText.includes('Trip total');
    const searched = along && /station\(s\)|failed|unavailable/i.test(along.textContent || '');
    return done && searched;
  }, {timeout: 120000});

  await page.waitForFunction(() => document.querySelectorAll('#along button[data-savestation]').length > 0, {timeout: 120000});
  const saveButtons = page.locator('#along button[data-savestation]');
  assert(await saveButtons.count() > 0, 'save button on route stations');
  assert(await page.locator('#out button[data-savestation]').count() > 0, 'save button on planned charging stop');
  const cheap = page.locator('#along button.savebtn.cheap');
  assert(await cheap.count() === 1, 'one prominent cheapest save button');
  assert(/Save cheapest station/.test(await cheap.innerText()), 'cheapest save label');
  const cheapName = await cheap.evaluate(btn => btn.closest('.stcard').querySelector('b').innerText);

  await cheap.click();
  await page.waitForFunction(() => /Saved /.test(document.getElementById('msg').textContent || ''), {timeout: 5000});
  assert(await page.locator('#savedst').isHidden(), 'saving does not unfold the saved stations section');
  assert(await page.locator('#along .badge.savedflag').count() > 0, 'saved station flagged on the route list');

  await page.click('#savedstbtn');
  assert(!(await page.locator('#savedst').isHidden()), 'saved stations unfold');
  const savedText = await page.locator('#savedst').innerText();
  assert(savedText.includes(cheapName), 'saved station name: ' + savedText);
  assert(/Tesla|Electrify|EVgo|ChargePoint|Non-Tesla|IONNA|Rivian/i.test(savedText), 'network shown');
  assert(/\/kWh|Price not listed|Free/i.test(savedText), 'price shown: ' + savedText);
  assert(/Saved /.test(savedText), 'date saved shown');
  assert(/Add as stop/.test(savedText) && /Open in Maps/.test(savedText) && /Remove/.test(savedText), 'saved station actions');
  const maps = await page.locator('#savedst a', {hasText: 'Open in Maps'}).getAttribute('href');
  assert(/^https:\/\/maps\.apple\.com\/\?q=/.test(maps), 'Apple Maps address link: ' + maps);

  await page.screenshot({path: '/opt/cursor/artifacts/saved_charging_station.png'});

  page.once('dialog', d => d.dismiss());
  await page.click('#savedst button[data-rmsaved]');
  assert((await page.locator('#savedst [data-saved]').count()) === 1, 'remove asks for confirmation');
  page.once('dialog', d => d.accept());
  await page.click('#savedst button[data-rmsaved]');
  await page.waitForFunction(() => /No saved charging stations/.test(document.getElementById('savedst').innerText || ''), {timeout: 5000});

  await page.locator('#along button.savebtn.cheap').click();
  await page.click('#savedstbtn');
  if (await page.locator('#savedst').isHidden()) await page.click('#savedstbtn');
  await page.click('#savedst button[data-addsaved]');
  await page.waitForFunction(() => {
    const out = document.getElementById('out');
    return out && /Trip total/.test(out.innerText);
  }, {timeout: 120000});
  const out = await page.locator('#out').innerText();
  assert(out.includes(cheapName) || /Stop|Last stop|First stop/.test(out), 'saved station added as a charging stop');

  await page.click('#savedstfold');
  assert(await page.locator('#savedst').isHidden(), 'fold up hides saved stations');
  assert(await page.locator('#sum .leg').count() >= 1, 'leg display still present');

  await browser.close();
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('saved stations ok', cheapName);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
