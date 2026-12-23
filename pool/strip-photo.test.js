// Run from the repo root while a static server serves this folder:
// node pool/strip-photo.test.js http://127.0.0.1:8765/pool/index.html
const {chromium} = require('playwright');
const path = require('path');
const fs = require('fs');

const base = process.argv[2] || 'http://127.0.0.1:8765/pool/index.html';
const red = process.argv[3] || '/tmp/strip-red.png';
const blue = process.argv[4] || '/tmp/strip-blue.png';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function photoInfo(page, id) {
  return page.evaluate(async (id) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('pool_photos', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const blob = await new Promise(resolve => {
      const tx = db.transaction('strips', 'readonly');
      const req = tx.objectStore('strips').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (!blob) return null;
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const dot = ctx.getImageData(Math.round(bmp.width * 0.5), Math.round(bmp.height * 0.12), 1, 1).data;
    return {w: bmp.width, h: bmp.height, type: blob.type, dot: [dot[0], dot[1], dot[2]]};
  }, id);
}

async function history(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('pool_history') || '[]'));
}

async function scan(page, file) {
  await page.click('#scanopen');
  await page.setInputFiles('#scanfile', file);
  await page.waitForSelector('#scanuse', {state: 'visible'});
  await page.click('#scanuse');
  await page.waitForSelector('#scandlg', {state: 'hidden'});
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

  await page.click('#scanopen');
  assert(await page.locator('#striptype').inputValue() === '5', 'fresh scanner default is not 5-pad');
  const options = await page.locator('#striptype option').evaluateAll(nodes => nodes.map(n => n.value));
  assert(options.includes('5') && options.includes('6') && options.includes('7'), 'strip options ' + options.join(','));
  await page.click('#scandone');

  await page.evaluate(() => {
    localStorage.setItem('pool_strip', '6');
    localStorage.removeItem('pool_strip_5pad');
  });
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.click('#scanopen');
  assert(await page.locator('#striptype').inputValue() === '5', 'saved 6-pad was not switched to 5-pad');
  assert(await page.evaluate(() => localStorage.getItem('pool_strip')) === '5', 'migrated pool_strip is not 5');
  await page.selectOption('#striptype', '6');
  await page.click('#scandone');
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.click('#scanopen');
  assert(await page.locator('#striptype').inputValue() === '6', 'later 6-pad choice was not remembered');
  await page.selectOption('#striptype', '5');
  await page.click('#scandone');

  await page.click('#scanopen');
  const scanCopy = await page.locator('#scandlg').innerText();
  assert(/gray or blue/i.test(scanCopy), 'scanner instructions missing gray or blue background');
  assert(!/white surface/i.test(scanCopy), 'scanner still says white surface');
  const wood = path.join(__dirname, 'fixtures', 'wood-5pad.png');
  await page.evaluate(() => localStorage.setItem('pool_strip', '6'));
  await page.setInputFiles('#scanfile', wood);
  await page.waitForSelector('#scanuse', {state: 'visible'});
  assert(await page.locator('#striptype').inputValue() === '5', 'wood photo was not read as 5-pad');
  const woodReads = await page.locator('#scanreview .padrow input').evaluateAll(nodes => nodes.map(n => Number(n.value)));
  assert(Math.abs(woodReads[0] - 1) <= 0.6, 'wood free chlorine ' + woodReads[0]);
  assert(Math.abs(woodReads[1] - 7.8) <= 0.3, 'wood pH ' + woodReads[1]);
  assert(Math.abs(woodReads[2] - 40) <= 15, 'wood alkalinity ' + woodReads[2]);
  assert(Math.abs(woodReads[3] - 400) <= 80, 'wood hardness ' + woodReads[3]);
  assert(Math.abs(woodReads[4] - 150) <= 40, 'wood cyanuric acid ' + woodReads[4]);
  const savedStrip = await page.evaluate(() => localStorage.getItem('pool_strip'));
  assert(savedStrip === '6', 'detection overwrote saved strip type: ' + savedStrip);
  const openCopy = await page.locator('#scandlg').innerText();
  const dragLines = (openCopy.match(/drag the (two )?dots/gi) || []).length;
  assert(dragLines === 1, 'scan dialog repeats the drag instruction: ' + dragLines);
  await page.click('#scandone');

  for (const deg of [15, 45]) {
    const rotated = await page.evaluate(async (deg) => {
      const img = new Image();
      img.src = 'fixtures/wood-5pad.png';
      await img.decode();
      const rad = deg * Math.PI / 180;
      const w = Math.ceil(Math.abs(img.width * Math.cos(rad)) + Math.abs(img.height * Math.sin(rad)));
      const h = Math.ceil(Math.abs(img.width * Math.sin(rad)) + Math.abs(img.height * Math.cos(rad)));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const wood = ctx.getImageData(16, 16, 1, 1).data;
      ctx.fillStyle = 'rgb(' + wood[0] + ',' + wood[1] + ',' + wood[2] + ')';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      return canvas.toDataURL('image/png');
    }, deg);
    const rotatedPath = path.join('/tmp', 'wood-rot-' + deg + '.png');
    fs.writeFileSync(rotatedPath, Buffer.from(rotated.split(',')[1], 'base64'));
    await page.click('#scanopen');
    await page.selectOption('#striptype', '5');
    await page.setInputFiles('#scanfile', rotatedPath);
    await page.waitForSelector('#scanuse', {state: 'visible'});
    assert(await page.locator('#striptype').inputValue() === '5', deg + ' degree photo left 5-pad');
    const reads = await page.locator('#scanreview .padrow input').evaluateAll(nodes => nodes.map(n => Number(n.value)));
    assert(reads.length === 5, deg + ' degree pad count ' + reads.length);
    assert(Math.abs(reads[0] - 1) <= 0.6, deg + ' degree free chlorine ' + reads[0]);
    assert(Math.abs(reads[1] - 7.8) <= 0.3, deg + ' degree pH ' + reads[1]);
    assert(Math.abs(reads[2] - 40) <= 15, deg + ' degree alkalinity ' + reads[2]);
    assert(Math.abs(reads[3] - 400) <= 80, deg + ' degree hardness ' + reads[3]);
    assert(Math.abs(reads[4] - 150) <= 40, deg + ' degree cyanuric acid ' + reads[4]);
    await page.click('#scandone');
  }

  await scan(page, red);
  await page.click('#save');
  await page.waitForSelector('.stripthumb img');
  const saved = (await history(page))[0];
  assert(saved && saved.hasPhoto && saved.scanned, 'saved test is missing hasPhoto');
  assert(!JSON.stringify(saved).includes('data:image'), 'photo was stored in localStorage');
  const info = await photoInfo(page, saved.id);
  assert(info && info.type === 'image/jpeg', 'stored file is not a jpeg');
  assert(Math.max(info.w, info.h) === 900, 'long edge is ' + (info && Math.max(info.w, info.h)));
  assert(info.dot[0] > 180 && info.dot[1] < 80 && info.dot[2] < 80, 'saved photo includes the guide dots ' + JSON.stringify(info.dot));

  await page.locator('#hist').screenshot({path: path.join('/opt/cursor/artifacts', 'pool_strip_history.png')});
  await page.click('.stripthumb');
  await page.waitForSelector('#photodlg', {state: 'visible'});
  const view = await page.locator('#photoview').evaluate(img => img.naturalWidth);
  assert(view === 900, 'viewer width ' + view);
  await page.click('#photoclose');
  await page.waitForSelector('#photodlg', {state: 'hidden'});

  await page.locator('#hist .delbtn').click();
  await page.waitForSelector('.stripthumb', {state: 'detached'});
  await page.click('#toast .undo');
  await page.waitForSelector('.stripthumb img');
  assert((await photoInfo(page, saved.id)) !== null, 'undo lost the photo');

  await page.locator('#hist .delbtn').click();
  await page.waitForTimeout(7000);
  assert(await photoInfo(page, saved.id) === null, 'photo remained after undo expired');

  await scan(page, blue);
  await page.evaluate(() => { indexedDB.open = () => { throw new Error('private'); }; });
  await page.click('#save');
  await page.waitForTimeout(200);
  const afterFail = (await history(page))[0];
  assert(afterFail && afterFail.scanned && !afterFail.hasPhoto, 'save failed when IndexedDB was blocked');
  assert(errors.length === 0, errors.join('\n'));

  await page.evaluate(() => location.reload());
  await page.waitForLoadState('domcontentloaded');
  await scan(page, red);
  await page.click('#save');
  await page.waitForSelector('.stripthumb img');
  const keep = (await history(page))[0];
  await page.evaluate((photo) => {
    const fillers = Array.from({length: 39}, (_, i) => ({id: 'fill' + i, at: new Date().toISOString(), readings: {fc: 1, ph: 7.4, ta: 100, cya: 40, th: 250}, plan: []}));
    localStorage.setItem('pool_history', JSON.stringify(fillers.concat([photo])));
  }, keep);
  await page.click('#save');
  await page.waitForTimeout(300);
  const left = await history(page);
  assert(left.length === 40, 'history cap ' + left.length);
  assert(!left.some(item => item.id === keep.id), 'old photo test was not trimmed');
  assert(await photoInfo(page, keep.id) === null, 'trimmed photo was kept');

  await page.screenshot({path: path.join('/opt/cursor/artifacts', 'pool_strip_history.png'), clip: {x: 0, y: 0, width: 390, height: 420}});
  console.log('STRIP PHOTO TESTS PASSED');
  await browser.close();
})().catch(err => {
  console.error('FAIL', err);
  process.exit(1);
});
