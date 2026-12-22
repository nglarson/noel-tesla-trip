// node pool/shock-plan.test.js http://127.0.0.1:8765/pool/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/pool/index.html';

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

  assert(await page.locator('#shockdose').count() === 0, 'standalone shock dose card is still there');
  assert(await page.locator('#shocklog').count() === 0, 'standalone shock log card is still there');
  assert((await page.locator('header .ver').innerText()) === 'v18', 'version');

  await page.fill('#fc', '0');
  await page.fill('#cya', '40');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.8');
  const shock = page.locator('#steps .step', {hasText: 'Shock is needed'});
  const shockText = await shock.innerText();
  assert(await shock.locator('#shockprod').count() === 1, 'product select missing from shock step');
  assert(shockText.includes('Target shock FC'), 'target missing');
  assert(shockText.includes('Free chlorine is near 0'), 'reason missing');
  assert(shockText.includes('Fix pH to about 7.2'), 'pH reminder missing');
  assert(shockText.includes('Do not mix'), 'mix note missing');
  assert(!shockText.includes('Keep shock and peroxide hours apart'), 'peroxide warning on a normal shock');
  assert(!shockText.includes('Pump before'), 'redundant pump-before line');
  assert(!shockText.includes('While adding'), 'redundant while-adding line');
  assert(!shockText.includes('<b>Why.</b>') && !shockText.includes('Why.'), 'shock reason repeated under Why');
  const swimHits = shockText.split('4 ppm').length - 1;
  assert(swimHits === 1, 'swim line repeated: ' + swimHits);
  assert(shockText.includes('Broadcast'), 'how missing');
  assert(await shock.locator('[data-bags]').count() === 1, 'bag counter missing');
  assert(shockText.includes('Mark added'), 'mark added missing');
  assert(shockText.includes('Wait at least 4 hours'), 'wait missing');
  const hthBags = await shock.locator('[data-bags]').inputValue();
  await shock.locator('#shockprod').selectOption('cal73');
  const calBags = await page.locator('#steps .step', {hasText: 'Shock is needed'}).locator('[data-bags]').inputValue();
  assert(calBags !== hthBags, 'bag count did not change with product: ' + calBags);
  await page.locator('#steps .step', {hasText: 'Shock is needed'}).locator('[data-bags]').click();
  await page.locator('#steps .step', {hasText: 'Shock is needed'}).locator('[data-bags]').fill('2');
  await page.locator('#steps .step', {hasText: 'Shock is needed'}).locator('.markbtn').click();
  const logged = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history'))[0]);
  assert(logged.kind === 'chem' && logged.chem.amount === '2 bags', 'marked shock amount ' + JSON.stringify(logged));

  await page.evaluate(() => localStorage.setItem('pool_history', JSON.stringify([{
    id: 'oldshock', at: new Date().toISOString(), kind: 'shock',
    shock: {name: 'HTH Pool Care Shock Advanced (cal-hypo 56.44%, 1 lb bag)', amountText: '1 one-pound bag', fcRise: 3.4, mps: false}
  }])));
  await page.reload({waitUntil: 'domcontentloaded'});
  assert((await page.locator('#hist').innerText()).includes('1 one-pound bag'), 'old shock log missing from history');
  assert((await page.locator('#sincelist').innerText()).includes('1 one-pound bag'), 'old shock log missing from since list');

  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.fill('#fc', '3');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.4');
  await page.fill('#cya', '40');
  assert(await page.locator('#shockcalc').count() === 1, 'optional shock missing');
  assert(!(await page.locator('#shockcalc').evaluate(el => el.open)), 'optional shock should start closed');
  await page.locator('#shockcalc summary').click();
  const calc = await page.locator('#shockcalc').innerText();
  assert(calc.includes('Shock is not needed') || calc.includes('do not call for a shock'), 'optional verdict ' + calc.slice(0, 200));
  assert(!calc.includes('Fix pH to about 7.2'), 'pH reminder shown when pH is already in range');
  assert(!calc.includes('Keep shock and peroxide hours apart'), 'peroxide warning on optional weekly shock');
  assert(await page.locator('#shockcalc #shockprod').count() === 1, 'optional product select missing');
  assert(await page.locator('#shockcalc [data-bags="opt"]').count() === 1, 'optional bag counter missing');
  await page.locator('#shockcalc [data-bags="opt"]').click();
  await page.locator('#shockcalc [data-bags="opt"]').fill('2');
  await page.locator('#shockcalc .markbtn').click();
  const weekly = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history'))[0]);
  assert(weekly.chem && weekly.chem.amount === '2 bags', 'optional mark ' + JSON.stringify(weekly));

  await page.fill('#fc', '');
  assert((await page.locator('#shockcalc summary').innerText()).includes('Shock calculator'), 'blank FC summary');

  assert(errors.length === 0, errors.join('\n'));
  await page.locator('#plan').screenshot({path: '/opt/cursor/artifacts/pool_shock_in_plan.png'});
  console.log('SHOCK PLAN TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
