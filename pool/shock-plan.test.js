// node pool/shock-plan.test.js http://127.0.0.1:8765/pool/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/pool/index.html';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function visibleText(locator) {
  return locator.evaluate(el => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('details:not([open])').forEach(d => {
      d.querySelectorAll(':scope > :not(summary)').forEach(n => n.remove());
    });
    return clone.innerText;
  });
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
  assert((await page.locator('header .ver').innerText()) === 'v19', 'version');

  await page.fill('#fc', '2');
  await page.fill('#tc', '2.6');
  await page.fill('#cya', '25');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.8');
  await page.check('#cloudy');
  const shock = page.locator('#steps .step', {hasText: 'Shock is needed'});
  const shockText = await visibleText(shock);
  assert(await shock.locator('#shockprod').count() === 1, 'product select missing from shock step');
  assert(shockText.includes('Water Status: Shock Required'), 'status heading missing');
  assert(shockText.includes('Your water is marked cloudy/green, and Combined Chlorine is high (0.6 ppm). Your target shock level is 10 ppm.'), 'status sentence ' + shockText.slice(0, 280));
  assert(shockText.includes('What You Need'), 'what you need missing');
  assert(shockText.includes('How to Apply'), 'how to apply missing');
  assert(shockText.includes('Next Steps'), 'next steps missing');
  assert(shockText.includes('Adjust pH to 7.2'), 'pH reminder missing');
  assert(/do not mix/i.test(shockText), 'mix note missing');
  assert(shockText.includes('Trichlor tablets are for daily maintenance'), 'trichlor note missing');
  assert(!shockText.includes('Keep shock and peroxide hours apart'), 'peroxide warning on a normal shock');
  assert(!shockText.includes('Pump before'), 'redundant pump-before line');
  assert(!shockText.includes('While adding'), 'redundant while-adding line');
  assert(!shockText.includes('Why.') && !shockText.includes('How.'), 'old Why/How still on shock step');
  assert(await shock.locator('.wait').count() === 0, 'old wait box still on shock step');
  assert(await shock.locator('.gray').count() === 0, 'old gray line still on shock step');
  assert(!shockText.includes('Target shock FC'), 'math details leaked into the main shock step');
  assert(shockText.includes('Keep the pump running and wait at least 4 hours.'), 'wait missing');
  assert(shockText.includes('Retest your water.'), 'retest missing');
  assert(shockText.includes('If the water is still cloudy: You may need to add Aluminum Sulfate.'), 'alum next step missing');
  assert(shockText.includes('Broadcast'), 'how missing');
  assert(await shock.locator('[data-bags]').count() === 1, 'bag counter missing');
  assert(shockText.includes('Mark added'), 'mark added missing');
  assert(await shock.locator('details.shockmath').count() === 1, 'math details missing');
  assert(!(await shock.locator('details.shockmath').evaluate(el => el.open)), 'math details should start closed');
  await shock.locator('details.shockmath summary').click();
  const math = await shock.locator('details.shockmath').innerText();
  assert(math.includes('Target shock FC'), 'target missing from math details');
  assert(math.includes('40% of CYA'), 'CYA formula missing from math details');
  const amount = await shock.locator('.shockamt').innerText();
  assert(/bags \(/.test(amount) && /lbs|lb/.test(amount) && /level cup/.test(amount) && /oz/.test(amount), 'bag amount line ' + amount);
  const bagsNow = Number(await shock.locator('[data-bags]').inputValue());
  if (Math.abs(bagsNow - Math.round(bagsNow)) > 0.05) {
    const nth = Math.ceil(bagsNow - 1e-9);
    const ord = nth + (nth % 10 === 1 && nth % 100 !== 11 ? 'st' : nth % 10 === 2 && nth % 100 !== 12 ? 'nd' : nth % 10 === 3 && nth % 100 !== 13 ? 'rd' : 'th');
    assert(shockText.includes('full ' + ord + ' bag once opened'), 'fractional bag note missing for ' + bagsNow);
  } else {
    assert(shockText.includes('Use the whole bag once it is opened. Do not save an opened bag.'), 'whole bag note missing');
  }
  const hthBags = await shock.locator('[data-bags]').inputValue();
  await shock.locator('#shockprod').selectOption('cal73');
  const calShock = page.locator('#steps .step', {hasText: 'Shock is needed'});
  const calBags = await calShock.locator('[data-bags]').inputValue();
  assert(calBags !== hthBags, 'bag count did not change with product: ' + calBags);
  const calText = await visibleText(calShock);
  assert(calText.includes('Pre-dissolve the granules'), 'cal-hypo how-to did not switch');
  assert(!calText.includes('Broadcast'), 'HTH broadcast stayed after product change');
  await calShock.locator('#shockprod').selectOption('liquid');
  const liqShock = page.locator('#steps .step', {hasText: 'Shock is needed'});
  const liqText = await visibleText(liqShock);
  assert(liqText.includes('Pour slowly around the pool.'), 'liquid how-to missing');
  assert(!liqText.includes('Broadcast'), 'broadcast stayed on liquid shock');
  assert(await liqShock.locator('[data-amt]').count() === 1, 'liquid amount editor missing');
  await liqShock.locator('#shockprod').selectOption('hth');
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
  await page.fill('#fc', '0');
  await page.fill('#cya', '40');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.4');
  await page.uncheck('#cloudy');
  const lastShock = page.locator('#steps .step', {hasText: 'Shock is needed'});
  const lastText = await visibleText(lastShock);
  assert(lastText.includes('Free chlorine is near 0'), 'reason missing');
  assert(!lastText.includes('Adjust pH to 7.2'), 'pH reminder shown when pH is already in range');
  const swimHits = lastText.split('4 ppm').length - 1;
  assert(swimHits === 1, 'swim line repeated: ' + swimHits);
  assert(lastText.includes('Swim only when free chlorine is back at or below 4 ppm.'), 'swim next step missing');

  await page.fill('#fc', '0.4');
  await page.fill('#tc', '0.2');
  const warnText = await visibleText(page.locator('#steps .step', {hasText: 'Shock is needed'}));
  assert(warnText.includes('Total chlorine is below free chlorine'), 'ccLow warning missing');

  await page.check('#peroxide');
  const peroxText = await visibleText(page.locator('#steps .step', {hasText: 'Shock is needed'}));
  assert(peroxText.includes('Keep shock and peroxide hours apart'), 'peroxide warning missing when peroxide is in the plan');
  await page.uncheck('#peroxide');

  await page.fill('#fc', '3');
  await page.fill('#tc', '');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.4');
  await page.fill('#cya', '40');
  await page.uncheck('#cloudy');
  await page.locator('#cya').click();
  await page.locator('#shockcalc > summary').click();
  assert(await page.locator('#shockcalc').evaluate(el => el.open), 'first tap on optional shock was swallowed after editing a field');
  await page.locator('#shockcalc > summary').click();
  assert(await page.locator('#shockcalc').count() === 1, 'optional shock missing');
  assert(!(await page.locator('#shockcalc').evaluate(el => el.open)), 'optional shock should start closed');
  await page.locator('#shockcalc > summary').click();
  const calc = await visibleText(page.locator('#shockcalc'));
  assert(calc.includes('Water Status: Shock Not Required'), 'optional status heading ' + calc.slice(0, 200));
  assert(calc.includes('do not call for a shock'), 'optional verdict ' + calc.slice(0, 200));
  assert(calc.includes('What You Need') && calc.includes('How to Apply') && calc.includes('Next Steps'), 'optional layout missing sections');
  assert(!calc.includes('Adjust pH to 7.2'), 'pH reminder shown when pH is already in range');
  assert(!calc.includes('Keep shock and peroxide hours apart'), 'peroxide warning on optional weekly shock');
  assert(!calc.includes('Why.') && !calc.includes('How.'), 'old Why/How on optional shock');
  assert(await page.locator('#shockcalc #shockprod').count() === 1, 'optional product select missing');
  assert(await page.locator('#shockcalc [data-bags="opt"]').count() === 1, 'optional bag counter missing');
  const optBags = Number(await page.locator('#shockcalc [data-bags="opt"]').inputValue());
  assert(Math.abs(optBags - 1.5) < 0.05, 'expected 1.5 optional bags, got ' + optBags);
  assert(calc.includes('full 2nd bag once opened'), 'optional fractional bag note missing');

  await page.fill('#vol', '13500');
  if (!(await page.locator('#shockcalc').evaluate(el => el.open))) await page.locator('#shockcalc > summary').click();
  const whole = await visibleText(page.locator('#shockcalc'));
  const wholeBags = Number(await page.locator('#shockcalc [data-bags="opt"]').inputValue());
  assert(Math.abs(wholeBags - 1) < 0.05, 'expected 1 weekly bag at 13500 gal, got ' + wholeBags);
  assert(whole.includes('Use the whole bag once it is opened. Do not save an opened bag.'), 'whole bag note missing');

  await page.fill('#vol', '20000');
  if (!(await page.locator('#shockcalc').evaluate(el => el.open))) await page.locator('#shockcalc > summary').click();
  await page.locator('#shockcalc [data-bags="opt"]').click();
  await page.locator('#shockcalc [data-bags="opt"]').fill('2');
  await page.locator('#shockcalc .markbtn').click();
  const weekly = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history'))[0]);
  assert(weekly.chem && weekly.chem.amount === '2 bags', 'optional mark ' + JSON.stringify(weekly));

  await page.fill('#fc', '');
  assert((await page.locator('#shockcalc > summary').innerText()).includes('Shock calculator'), 'blank FC summary');

  assert(errors.length === 0, errors.join('\n'));
  await page.locator('#plan').screenshot({path: '/opt/cursor/artifacts/pool_shock_in_plan.png'});
  console.log('SHOCK PLAN TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
