// node pool/edit-amount.test.js http://127.0.0.1:8765/pool/index.html
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765/pool/index.html';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chemAmount(page, name) {
  return page.evaluate((name) => {
    const list = JSON.parse(localStorage.getItem('pool_history') || '[]');
    const item = list.find(row => row.kind === 'chem' && row.chem && row.chem.name === name);
    return item ? item.chem.amount : null;
  }, name);
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base, {waitUntil: 'domcontentloaded'});
  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});

  await page.fill('#fc', '0');
  await page.fill('#ph', '7.4');
  await page.fill('#ta', '100');
  await page.fill('#cya', '40');
  const bagInput = page.locator('#steps [data-bags]').first();
  await bagInput.waitFor();
  const start = Number(await bagInput.inputValue());
  assert(start > 1, 'shock bags not prefilled: ' + start);
  await page.locator('#steps [data-bag="1"]').first().click();
  const plus = Number(await bagInput.inputValue());
  assert(Math.abs(plus - (start + 1)) < 0.001, 'plus did not add one bag: ' + plus);
  await page.locator('#steps [data-bag="-1"]').first().click();
  await bagInput.click();
  await bagInput.fill('2');
  await page.locator('#steps .markbtn').first().click();
  const shockName = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('pool_history') || '[]');
    return list[0] && list[0].chem && list[0].chem.name;
  });
  assert((await chemAmount(page, shockName)) === '2 bags', 'typed bags not logged');
  assert((await page.locator('#steps').innerText()).includes('Added at'), 'shock step not marked');

  await page.fill('#fc', '3');
  await page.fill('#ta', '70');
  const soda = page.locator('#steps [data-amt]').first();
  await soda.waitFor();
  assert((await soda.inputValue()).includes('6 lb'), 'soda amount not prefilled');
  await soda.click();
  await soda.fill('2 lb');
  await page.locator('#steps .markbtn').first().click();
  assert((await chemAmount(page, 'Baking soda')) === '2 lb', 'edited soda amount not logged');

  const sinceEdit = page.locator('#sincelist [data-edit]').first();
  await sinceEdit.click();
  await page.locator('#sincelist [data-editamt]').click();
  await page.locator('#sincelist [data-editamt]').fill('3 lb');
  await page.locator('#sincelist [data-saveedit]').click();
  assert((await chemAmount(page, 'Baking soda')) === '3 lb', 'since-list edit did not save');
  assert((await page.locator('#sincelist').innerText()).includes('3 lb'), 'since list did not show edit');

  const histEdit = page.locator('#hist [data-edit]').first();
  await histEdit.click();
  await page.locator('#hist [data-editamt]').click();
  await page.locator('#hist [data-editamt]').fill('4 lb');
  await page.locator('#hist [data-canceledit]').click();
  assert((await chemAmount(page, 'Baking soda')) === '3 lb', 'cancel changed the amount');
  await page.locator('#hist [data-edit]').first().click();
  await page.locator('#hist [data-editamt]').click();
  await page.locator('#hist [data-editamt]').fill('4 lb');
  await page.locator('#hist [data-saveedit]').click();
  assert((await chemAmount(page, 'Baking soda')) === '4 lb', 'history edit did not save');
  assert((await page.locator('#hist').innerText()).includes('4 lb'), 'history did not show edit');

  assert(errors.length === 0, errors.join('\n'));
  await page.locator('#steps .step').first().screenshot({path: '/opt/cursor/artifacts/pool_bag_stepper.png'});
  console.log('EDIT AMOUNT TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
