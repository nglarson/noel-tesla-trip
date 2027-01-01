// node chargers-ui.test.js http://127.0.0.1:8765/index.html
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

  assert((await page.locator('header .ver').innerText()) === 'v38', 'version');
  assert(await page.locator('#tripsc').evaluate(el => !el.open), 'saved trips collapsed');
  assert(await page.locator('#dep').getAttribute('type') === 'datetime-local', 'start date time picker');
  assert(await page.locator('#nontesla').count() === 1, 'non-tesla toggle');
  assert(!(await page.locator('#nontesla').isChecked()), 'non-tesla off by default');
  assert(/Include non-Tesla stations/.test(await page.locator('label.chk:has(#nontesla)').innerText()), 'non-tesla label');
  assert((await page.locator('header').innerText()).includes('EV Trip Planner'), 'renamed header');
  assert((await page.title()) === 'EV Trip Planner', 'renamed title');
  assert(await page.locator('header a[href="pool/"]').count() === 0, 'Pool Care link removed');
  assert(await page.locator('header a[href="usage/"]').count() === 0, 'Grok Usage link removed');
  assert(/Powered by/.test(await page.locator('header .by').innerText()) && /GitHub/.test(await page.locator('header .by').innerText()), 'GitHub credit remains');
  assert(await page.locator('table').count() === 0, 'no tables on mobile');

  await page.fill('#s', 'Baker, CA');
  await page.fill('#d', 'St. George, UT');
  await page.fill('#dep', '2026-12-28T22:30');
  await page.click('#go');
  await page.waitForFunction(() => {
    const msg = document.getElementById('msg');
    const along = document.getElementById('alongmsg');
    const done = document.getElementById('out') && document.getElementById('out').innerText.includes('Trip total');
    const searched = along && /station\(s\)|failed|unavailable/i.test(along.textContent || '');
    return done && searched && !(msg && /Planning/.test(msg.textContent || ''));
  }, {timeout: 120000});

  const alongText = await page.locator('#alongcard').innerText();
  assert(/Chargers along this route/.test(alongText), 'along card heading');
  assert(/Tesla/i.test(alongText), 'tesla stations listed');
  assert(/Electrify America|EVgo|ChargePoint|IONNA|Rivian|Non-Tesla|EVGateway/i.test(alongText), 'non-tesla stations listed: ' + alongText.slice(0, 400));
  assert(/Saved|Reported|Est\. network|Unlisted/.test(alongText), 'price source badge');
  assert(/Use this stop/.test(alongText), 'use this stop');
  assert(/PlugShare/.test(alongText) && /Google Maps/.test(alongText), 'live price check links');
  assert(/Save rate|Edit rate/.test(alongText), 'save rate button');
  assert(await page.locator('#along table').count() === 0, 'no tables in charger list');

  const rates = await page.locator('#along .stcard').evaluateAll(cards => cards.map(c => {
    const t = c.innerText;
    const m = t.match(/\$([0-9]+\.[0-9]{2})\/kWh/);
    return m ? +m[1] : ( /Free/.test(t) ? 0 : null);
  }));
  const known = rates.filter(x => x != null);
  for (let i = 1; i < known.length; i++) assert(known[i] + 1e-9 >= known[i - 1], 'cheapest first ' + known.join(','));

  await page.click('#netfilters [data-net="nontesla"]');
  const non = await page.locator('#along').innerText();
  assert(!/badge net\">Tesla/.test(await page.locator('#along').innerHTML()) || /Non-Tesla|Electrify|EVgo|ChargePoint|IONNA|Rivian|EVGateway/i.test(non), 'non-tesla filter');
  const teslaBadges = await page.locator('#along .badge.net', {hasText: 'Tesla'}).count();
  assert(teslaBadges === 0, 'tesla badges hidden on non-tesla filter');

  await page.click('#netfilters [data-net="tesla"]');
  const teslaOnly = await page.locator('#along .stcard').count();
  assert(teslaOnly > 0, 'tesla filter still lists stations');

  await page.click('#netfilters [data-net="all"]');
  const saveBtn = page.locator('#along button[data-id]').first();
  await saveBtn.click();
  assert(await page.locator('#dlg').evaluate(d => d.open), 'rate dialog opens');
  await page.click('#pcancel');

  await page.fill('#s', 'Valencia, CA');
  await page.fill('#d', 'Orem, UT');
  await page.check('#nontesla');
  await page.click('#go');
  await page.waitForFunction(() => {
    const msg = document.getElementById('msg');
    const out = document.getElementById('out');
    const along = document.getElementById('alongmsg');
    const done = out && /Trip total/.test(out.innerText || '');
    const searched = along && /station\(s\)|failed|unavailable/i.test(along.textContent || '');
    return done && searched && !(msg && /Planning|Searching/.test(msg.textContent || ''));
  }, {timeout: 120000});
  const planned = await page.locator('#out').innerText();
  assert(/Stop 1:/.test(planned), 'long trip still plans charging stops: ' + planned.slice(0, 300));
  assert(/Price not listed|\/kWh|\/min/.test(planned), 'planned stops show a price or Price not listed: ' + planned.slice(0, 400));
  assert(await page.locator('#alongcard').isVisible(), 'charger search still visible');
  assert(/Chargers along this route/.test(await page.locator('#sum').innerText()), 'charger search jump is easy to find');
  page.once('dialog', d => d.accept('Baker non-Tesla'));
  await page.click('#save');
  await page.waitForFunction(() => /Baker non-Tesla/.test(document.getElementById('trips').innerText || ''), {timeout: 5000});
  await page.reload({waitUntil: 'domcontentloaded'});
  assert(await page.locator('#nontesla').isChecked(), 'non-tesla remembered on the phone');
  await page.locator('#tripsc').evaluate(el => { el.open = true; });
  await page.click('#trips button[data-t="edit"]');
  assert(await page.locator('#nontesla').isChecked(), 'saved trip restored non-tesla toggle');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  assert(!overflow, 'mobile layout overflow');
  assert(errors.length === 0, 'page errors: ' + errors.join(' | '));
  await browser.close();
  console.log('chargers-ui.test.js ok');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
