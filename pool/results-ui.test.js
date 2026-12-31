// node pool/results-ui.test.js http://127.0.0.1:8765/pool/index.html
const {chromium} = require('playwright');
const path = require('path');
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

  assert((await page.locator('header .ver').innerText()) === 'v23', 'version');
  assert(await page.locator('#source').inputValue() === 'strip', 'default test source');
  assert(await page.locator('#taadjrow').isHidden(), 'AccuBlue TA toggle hidden for strips');

  await page.fill('#fc', '0');
  await page.fill('#ph', '7.5');
  await page.fill('#ta', '40');
  await page.fill('#th', '400');
  await page.fill('#cya', '150');

  const show = page.locator('#showall');
  const showStyle = await show.evaluate(el => {
    const s = getComputedStyle(el);
    return {color: s.color, deco: s.textDecorationLine, text: el.textContent};
  });
  assert(/Show all solutions & recommendations/.test(showStyle.text), 'show-all label ' + showStyle.text);
  assert(showStyle.deco.includes('underline'), 'show-all is not underlined');
  assert(showStyle.color === 'rgb(208, 0, 0)' || showStyle.color === 'rgb(208, 0, 0)', 'show-all color ' + showStyle.color);

  const cards = page.locator('#pads .padcard');
  assert(await cards.count() === 5, 'expected 5 pad cards');
  const fcCard = await cards.nth(0).innerText();
  assert(fcCard.includes('Free Available Chlorine (FAC)'), 'FAC name missing');
  assert(fcCard.includes('LOW'), 'FAC should be LOW');
  assert(fcCard.includes('+ Get recommendations'), 'FAC toggle missing');
  const phCard = await cards.nth(1).innerText();
  assert(phCard.includes('NORMAL') && phCard.includes('+ Learn more'), 'pH card ' + phCard);
  const taCard = await cards.nth(2).innerText();
  assert(taCard.includes('LOW') && taCard.includes('+ Get recommendations'), 'TA card ' + taCard);
  const cyaCard = await cards.nth(4).innerText();
  assert(cyaCard.includes('HIGH') && cyaCard.includes('+ Get recommendations'), 'CYA card ' + cyaCard);
  assert(await cards.nth(0).locator('.paddetail').isHidden(), 'pad details start closed');
  assert(await page.locator('#pills').isHidden(), 'old readings pills should stay hidden');
  await page.locator('#meters').screenshot({path: '/opt/cursor/artifacts/pool_hth_pad_cards_collapsed.png'});

  await cards.nth(0).locator('.padtoggle').click();
  assert(!(await page.locator('#pads .padcard').nth(0).locator('.paddetail').isHidden()), 'Get recommendations did not expand');
  const fcDetail = await page.locator('#pads .padcard').nth(0).locator('.paddetail').innerText();
  assert(/chlorine/i.test(fcDetail), 'FAC details ' + fcDetail);

  await page.locator('#cya').click();
  await page.locator('#showall').click();
  assert(await page.locator('#pads .paddetail:not([hidden])').count() === 5, 'show all did not expand every pad');
  const planText = await page.locator('#plan').innerText();
  assert(planText.includes('Priority Action Plan'), 'priority heading missing');
  assert(/priority 1/i.test(planText), 'priority 1 missing: ' + planText.slice(0, 240));
  assert(/Drain and refill/.test(planText), 'drain step missing');
  const firstStep = await page.locator('#steps .step').first().innerText();
  assert(/priority 1/i.test(firstStep) && /Drain and refill/.test(firstStep), 'drain is not first: ' + firstStep.slice(0, 180));
  assert(/Paused until after drain/.test(planText), 'paused chemical note missing');
  assert(/Wait|Paused/.test(planText), 'wait times missing');
  assert(await page.locator('#steps .step.paused .markbtn').count() === 0, 'paused steps still have Mark added');

  await page.locator('#meters').screenshot({path: '/opt/cursor/artifacts/pool_hth_pad_cards.png'});
  await page.locator('#plan').screenshot({path: '/opt/cursor/artifacts/pool_priority_plan.png'});

  await page.fill('#cya', '40');
  await page.fill('#ta', '70');
  await page.fill('#fc', '3');
  await page.fill('#ph', '7.4');
  await page.fill('#th', '250');
  const soda = page.locator('#steps .step').first();
  assert((await soda.innerText()).includes('Baking soda'), 'normal low TA still starts with baking soda');
  assert(await soda.locator('.markbtn').count() === 1, 'Mark added missing on active soda step');
  await soda.locator('[data-amt]').fill('2 lb');
  await soda.locator('.markbtn').click();
  assert((await page.locator('#sincelist').innerText()).includes('2 lb'), 'edited amount did not log');

  await page.selectOption('#source', 'accublue');
  assert(!(await page.locator('#taadjrow').isHidden()), 'AccuBlue TA toggle missing');
  assert(await page.locator('#taadj').isChecked(), 'AccuBlue TA adjust should default on');
  await page.fill('#ta', '50');
  await page.fill('#cya', '90');
  await page.fill('#fc', '15');
  const accuNotes = await page.locator('#notes').innerText();
  assert(/Estimated raw TA/.test(accuNotes), 'raw TA note missing in UI');
  assert(/tops out at 15/.test(accuNotes), 'AccuBlue FC cap missing in UI');
  await page.click('#save');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history'))[0]);
  assert(saved.testSource === 'accublue', 'history missing test source');
  assert(saved.taAdjusted === true, 'history missing TA adjusted flag');
  assert((await page.locator('#hist').innerText()).includes('Leslie\'s AccuBlue'), 'history did not show AccuBlue');

  await page.selectOption('#source', 'strip');
  await page.fill('#fc', '12');
  await page.fill('#ph', '7.8');
  await page.fill('#ta', '70');
  await page.fill('#cya', '40');
  const highNotes = await page.locator('#notes').innerText();
  assert(/unreliable above 10 ppm/.test(highNotes), 'high chlorine warning missing in UI');
  const highPlan = await page.locator('#plan').innerText();
  assert(/Paused until free chlorine is below 10 ppm/.test(highPlan), 'pH/TA not paused in UI');

  await page.fill('#fc', '0');
  await page.fill('#cya', '40');
  await page.fill('#ta', '100');
  await page.fill('#ph', '7.4');
  assert(/50\/50/.test(await page.locator('#notes').innerText()), 'bleaching tip missing in UI');

  await page.click('#scanopen');
  await page.setInputFiles('#scanfile', path.join(__dirname, 'fixtures', 'wood-5pad.png'));
  await page.waitForSelector('#scanuse', {state: 'visible'});
  assert(await page.locator('#scanreview [data-scanstep]').count() >= 10, 'per-pad adjust buttons missing');
  const before = Number(await page.locator('#scanreview [data-read="fc"]').inputValue());
  await page.locator('#scanreview [data-scanstep="1"][data-field="fc"]').click();
  const after = Number(await page.locator('#scanreview [data-read="fc"]').inputValue());
  assert(after !== before, 'FC pad + did not change the reading');
  await page.locator('#scandlg').screenshot({path: '/opt/cursor/artifacts/pool_scan_adjust.png'});
  await page.click('#scanuse');
  assert(await page.locator('#fc').inputValue() === String(after), 'adjusted scan value was not applied');
  assert(await page.locator('#source').inputValue() === 'strip', 'scan should set test source to Test Strip');

  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.fill('#fc', '3');
  await page.fill('#ph', '7.4');
  await page.fill('#ta', '100');
  await page.fill('#cya', '40');
  await page.check('#cloudy');
  const cloudyPlan = await page.locator('#plan').innerText();
  assert(cloudyPlan.includes('Aluminum Sulfate'), 'cloudy plan missing Aluminum Sulfate');
  assert(!/\bAlum\b/.test(cloudyPlan), 'cloudy plan still shows standalone Alum: ' + cloudyPlan);
  await page.evaluate(() => {
    localStorage.setItem('pool_history', JSON.stringify([
      {id: 'oldchem', at: new Date().toISOString(), kind: 'chem', chem: {name: 'Aluminum Sulfate (alum)', amount: '5 lb', stepKey: 'alum'}},
      {id: 'oldalum', at: new Date().toISOString(), readings: {fc: 3, ph: 7.4, ta: 100, cya: 40, th: 250, cloudy: true}, plan: [{n: 1, chemical: 'Alum', amount: '5 lb'}]}
    ]));
  });
  await page.reload({waitUntil: 'domcontentloaded'});
  const histText = await page.locator('#hist').innerText();
  const sinceText = await page.locator('#sincelist').innerText();
  assert(histText.includes('Aluminum Sulfate'), 'history did not rename saved Alum');
  assert(!/\bAlum\b/.test(histText), 'history still shows standalone Alum: ' + histText);
  assert(sinceText.includes('Aluminum Sulfate'), 'since list did not rename saved Aluminum Sulfate (alum)');
  assert(!/\bAlum\b/.test(sinceText), 'since list still shows standalone Alum: ' + sinceText);
  await page.locator('#plan').screenshot({path: '/opt/cursor/artifacts/pool_aluminum_sulfate_plan.png'});

  assert(errors.length === 0, errors.join('\n'));
  await page.screenshot({path: '/opt/cursor/artifacts/pool_v23_mobile.png', fullPage: true});
  console.log('RESULTS UI TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
