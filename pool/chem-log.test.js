// node pool/chem-log.test.js http://127.0.0.1:8765/pool/index.html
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
  page.on('dialog', d => d.accept());
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});

  await page.fill('#fc', '15');
  await page.fill('#ph', '7.4');
  await page.fill('#ta', '100');
  const infoMarks = await page.locator('#steps .step .markbtn').count();
  assert(infoMarks === 0, 'info-only steps have Mark added: ' + infoMarks);

  await page.fill('#fc', '3');
  await page.fill('#ta', '70');
  await page.fill('#ph', '7.4');
  const soda = await page.locator('#steps .step').first().innerText();
  assert(soda.includes('6 lb (12 1/2 cups)'), 'plan dose ' + soda.slice(0, 180));
  await page.locator('#steps .markbtn').first().click();
  const marked = await page.locator('#steps .step').first().innerText();
  assert(marked.includes('Added at'), 'step status missing');
  assert(!(await page.locator('#steps .step').first().locator('.markbtn').count()), 'button stayed');
  let since = await page.locator('#sincelist').innerText();
  assert(since.includes('Baking soda') && since.includes('6 lb (12 1/2 cups)'), 'since list ' + since);

  await page.click('#logchemopen');
  await page.selectOption('#chemname', 'Borax');
  await page.fill('#chemamt', '2 cups');
  await page.click('#chemadd');
  since = await page.locator('#sincelist').innerText();
  assert(since.includes('Borax') && since.includes('2 cups'), 'custom chem ' + since);

  await page.click('#logchemopen');
  await page.selectOption('#chemname', 'HTH Shock Advanced');
  await page.locator('#chemamt').click();
  await page.fill('#chemamt', '1 bag');
  await page.click('#chemadd');
  since = await page.locator('#sincelist').innerText();
  assert(since.includes('HTH Shock Advanced') && since.includes('1 bag'), 'shock in since ' + since);
  assert(since.includes('Baking soda') && since.includes('Borax'), 'chems still in since');

  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history')));
  assert(before.filter(item => item.kind === 'chem').length === 3, 'three chem logs');
  assert(before.some(item => item.kind === 'chem' && item.chem && item.chem.name === 'HTH Shock Advanced'), 'shock log stored');

  await page.locator('#plan .step').first().screenshot({path: '/opt/cursor/artifacts/pool_mark_added.png'});
  await page.locator('#since').screenshot({path: '/opt/cursor/artifacts/pool_since_list.png'});
  await page.click('#save');
  since = await page.locator('#sincelist').innerText();
  assert(since.includes('Nothing added since the last test'), 'did not reset: ' + since);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history')));
  assert(after[0].readings, 'newest item is the test');
  assert(after.some(item => item.kind === 'chem' && item.chem.name === 'Baking soda'), 'history kept the chemical');
  assert(!(await page.locator('#steps .added').count()), 'plan still says added');

  const row = page.locator('#hist .hist', {hasText: 'Added'}).filter({hasText: 'Baking soda'});
  await row.locator('.delbtn').click();
  const gone = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history')).some(item => item.kind === 'chem' && item.chem && item.chem.name === 'Baking soda'));
  assert(!gone, 'delete failed');
  await page.click('#toast .undo');
  const back = await page.evaluate(() => JSON.parse(localStorage.getItem('pool_history')).some(item => item.kind === 'chem' && item.chem && item.chem.name === 'Baking soda'));
  assert(back, 'undo failed');

  assert(errors.length === 0, errors.join('\n'));
  await page.locator('#since').screenshot({path: '/opt/cursor/artifacts/pool_since_reset.png'});
  console.log('CHEM LOG TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
