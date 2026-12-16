const $ = id => document.getElementById(id);
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
};
const SET = 'pool_settings';
const HIST = 'pool_history';

function read() {
  return {
    volume: $('vol').value,
    fc: $('fc').value,
    ph: $('ph').value,
    ta: $('ta').value,
    cya: $('cya').value,
    th: $('th').value,
    tc: $('tc').value,
    cloudy: $('cloudy').checked,
    peroxide: $('peroxide').checked,
    strength: chlorinePercent(),
    strengthChoice: $('str').value,
    customPct: $('strpct').value,
    half: $('half').checked
  };
}

function chlorinePercent() {
  if ($('str').value !== 'custom') return +$('str').value;
  const n = +$('strpct').value;
  if (!isFinite(n)) return 7.5;
  return Math.min(15, Math.max(1, n));
}

function syncStrength() {
  $('customrow').hidden = $('str').value !== 'custom';
}

function saveSettings() { LS.set(SET, read()); }

function loadSettings() {
  const s = LS.get(SET, null);
  if (!s) return;
  if (s.volume != null) $('vol').value = s.volume;
  ['fc', 'ph', 'ta', 'cya', 'th', 'tc'].forEach(k => { if (s[k] != null) $(k).value = s[k]; });
  $('cloudy').checked = !!s.cloudy;
  $('peroxide').checked = !!s.peroxide;
  if (s.strengthChoice) $('str').value = String(s.strengthChoice);
  else if (s.strength === 10 || s.strength === '10') $('str').value = '10';
  else if (s.strength === 12.5 || s.strength === '12.5') $('str').value = '12.5';
  else if (s.strength != null && s.strength !== '') { $('str').value = 'custom'; if (!$('strpct').value) $('strpct').value = s.strength; }
  if (s.customPct != null && s.customPct !== '') $('strpct').value = s.customPct;
  $('half').checked = !!s.half;
  syncStrength();
}

function tag(kind) {
  const label = kind === 'ok' ? 'OK' : kind === 'low' ? 'Low' : kind === 'high' ? 'High' : '—';
  return `<span class="tag ${kind}">${label}</span>`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

function amountLine(step) {
  let html = esc(step.amountMain || '');
  if (step.amountAlso) html += ` <span class="gray">(${esc(step.amountAlso)})</span>`;
  return html;
}

function render() {
  const plan = PoolCalc.build(read());
  const names = {fc: 'Free chlorine', ph: 'pH', ta: 'Alkalinity', cya: 'CYA', th: 'Hardness'};
  const vals = {fc: plan.readings.fc, ph: plan.readings.ph, ta: plan.readings.ta, cya: plan.readings.cya, th: plan.readings.th};
  $('pills').innerHTML = Object.keys(names).map(k => {
    const v = vals[k];
    const shown = isFinite(v) ? v : '—';
    return `<div class="pill"><span>${names[k]} <b>${esc(shown)}</b></span>${tag(plan.status[k])}</div>`;
  }).join('');
  let aim = `Chlorine target for this CYA: ${plan.aim.target} ppm (aim ${plan.aim.range}).`;
  if (plan.aim.warn) aim += ' CYA is above 50, so chlorine gets weak.';
  if (plan.combined != null) aim += ` Combined chlorine is about ${plan.combined} ppm (total minus free).`;
  $('aim').textContent = aim;
  const intro = `<div class="pre">Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal. One chemical at a time. Retest between steps. Everything after the first step is an estimate until you retest.</div>`;
  if (!plan.steps.length) {
    $('steps').innerHTML = intro + '<p>These readings are in range, and the water is not marked cloudy. No chemical dose right now. Keep the pump on its normal schedule and test again in a few days.</p>';
    return;
  }
  $('steps').innerHTML = intro + plan.steps.map(step => {
    const bits = [`<div class="step"><h3>${step.n}. ${esc(step.title)}</h3>`,
      `<div class="amt">${esc(step.chemical)} · ${amountLine(step)}</div>`,
      `<div class="gray">${esc(step.gray || '')}</div>`];
    if (step.hold) bits.push(`<div class="hold">${esc(step.hold)}</div>`);
    if (step.warn) bits.push(`<div class="warn">${esc(step.warn)}</div>`);
    if (step.note) bits.push(`<p class="gray">${esc(step.note)}</p>`);
    bits.push(`<p class="why"><b>Why.</b> ${esc(step.why)}</p>`);
    bits.push(`<p><b>How.</b> ${esc(step.how)}</p>`);
    if (step.pumpBefore) bits.push(`<p><b>Pump before.</b> ${esc(step.pumpBefore)}</p>`);
    if (step.pumpWhile) bits.push(`<p><b>While adding.</b> ${esc(step.pumpWhile)}</p>`);
    if (step.pumpAfter) bits.push(`<p><b>After.</b> ${esc(step.pumpAfter)}</p>`);
    bits.push('</div>');
    return bits.join('');
  }).join('');
}

function snapshotPlan(plan) {
  return plan.steps.map(s => ({
    n: s.n, title: s.title, chemical: s.chemical,
    amount: s.amountMain, also: s.amountAlso || '', gray: s.gray || '', hold: s.hold || ''
  }));
}

const trash = `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M8 7l1 12h6l1-12"/></svg>`;
function stamp(at) {
  return new Date(at).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
}
let undoTimer = null, undoRun = null;
function hideUndo() {
  clearTimeout(undoTimer);
  undoTimer = null;
  undoRun = null;
  $('toast').hidden = true;
  $('toast').innerHTML = '';
}
function showUndo(label, restore) {
  hideUndo();
  undoRun = restore;
  $('toast').hidden = false;
  $('toast').innerHTML = `${esc(label)} - <button type="button" class="undo">Undo</button>`;
  undoTimer = setTimeout(hideUndo, 6000);
}
function renderHist() {
  const list = LS.get(HIST, []);
  $('delall').hidden = !list.length;
  if (!list.length) { $('hist').innerHTML = '<p class="muted">No saved tests yet.</p>'; return; }
  $('hist').innerHTML = list.map(item => {
    const when = stamp(item.at);
    const r = item.readings;
    const doses = (item.plan || []).map(p => `${p.n}. ${esc(p.chemical === 'Alum' ? 'Aluminum Sulfate (alum)' : p.chemical)} ${esc(p.amount)}`).join('<br>');
    const via = item.scanned ? ' · scanned' : '';
    return `<div class="hist"><b>${esc(when)}</b>${via}<br>FC ${esc(r.fc)} · pH ${esc(r.ph)} · TA ${esc(r.ta)} · CYA ${esc(r.cya)} · TH ${esc(r.th)}${r.cloudy ? ' · cloudy' : ''}<div class="gray">${doses || 'No dose'}</div><button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
  }).join('');
}
function deleteOne(id) {
  const list = LS.get(HIST, []);
  const i = list.findIndex(x => x.id === id);
  if (i < 0) return;
  const item = list[i];
  const when = stamp(item.at);
  if (!confirm(`Delete the test from ${when}?`)) return;
  list.splice(i, 1);
  LS.set(HIST, list);
  renderHist();
  showUndo('Test deleted', () => {
    const cur = LS.get(HIST, []);
    cur.splice(Math.min(i, cur.length), 0, item);
    LS.set(HIST, cur);
    renderHist();
  });
}
function deleteAll() {
  const list = LS.get(HIST, []);
  if (!list.length) return;
  if (!confirm('Delete all saved tests?')) return;
  LS.set(HIST, []);
  renderHist();
  showUndo('All tests deleted', () => {
    LS.set(HIST, list);
    renderHist();
  });
}

function saveTest() {
  const input = read();
  const plan = PoolCalc.build(input);
  const list = LS.get(HIST, []);
  list.unshift({
    id: Date.now().toString(36),
    at: new Date().toISOString(),
    readings: plan.readings,
    volume: plan.volume,
    strength: plan.strength,
    half: plan.half,
    scanned: fromScan,
    plan: snapshotPlan(plan)
  });
  fromScan = false;
  LS.set(HIST, list.slice(0, 40));
  renderHist();
}

$('form').addEventListener('input', () => { syncStrength(); saveSettings(); render(); });
$('form').addEventListener('change', () => { syncStrength(); saveSettings(); render(); });
$('save').addEventListener('click', saveTest);
const SHARE_URL = 'https://nglarson.github.io/noel-tesla-trip/pool/';
let copyTimer = null;
function showLinkCopied() {
  const el = $('linktoast');
  el.hidden = false;
  el.textContent = 'Link copied';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { el.hidden = true; }, 2500);
}
async function copyShareLink() {
  try { await navigator.clipboard.writeText(SHARE_URL); }
  catch {
    const t = document.createElement('textarea');
    t.value = SHARE_URL;
    t.setAttribute('readonly', '');
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  showLinkCopied();
}
$('shareapp').addEventListener('click', async () => {
  if (navigator.share) {
    try {
      await navigator.share({title: 'Pool Care', text: 'Pool chemical calculator I use', url: SHARE_URL});
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  copyShareLink();
});
$('hist').addEventListener('click', e => {
  const b = e.target.closest('[data-del]');
  if (b) deleteOne(b.dataset.del);
});
$('delall').addEventListener('click', deleteAll);
$('toast').addEventListener('click', e => {
  if (!e.target.closest('.undo') || !undoRun) return;
  const restore = undoRun;
  hideUndo();
  restore();
});
let fromScan = false;
let scanStream = null, scanMarks = null, scanView = null;
const STRIP_KEY = 'pool_strip';
function stripType() { return PoolScan.STRIPS[$('striptype').value] || PoolScan.STRIPS['6']; }
function rememberStrip() { localStorage.setItem(STRIP_KEY, $('striptype').value); }
function loadStrip() {
  const id = localStorage.getItem(STRIP_KEY);
  if (id && PoolScan.STRIPS[id]) $('striptype').value = id;
}
function stopCam() {
  if (scanStream) scanStream.getTracks().forEach(t => t.stop());
  scanStream = null;
  $('scanvideo').hidden = true;
  $('snap').hidden = true;
}
function defaultEnds(w, h) {
  return {a: {x: w * 0.5, y: h * 0.12}, b: {x: w * 0.5, y: h * 0.88}};
}
function drawScan() {
  const canvas = $('scancanvas');
  const ctx = canvas.getContext('2d');
  ctx.drawImage(scanView.image, 0, 0, canvas.width, canvas.height);
  const dots = [scanMarks.a, scanMarks.b];
  dots.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = i ? '#7ee6f6' : '#fff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0b3a4a';
    ctx.stroke();
  });
  if (scanView.hits) {
    scanView.hits.forEach(h => {
      ctx.beginPath();
      ctx.arc(h.x, h.y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = h.confidence === 'low' ? '#b45309' : '#157347';
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  }
}
function showReview(hits) {
  scanView.hits = hits;
  drawScan();
  const rows = hits.map(h => {
    const low = h.confidence === 'low';
    return `<label class="padrow"><span>${esc(h.label)}</span><input class="${low ? 'conf-low' : ''}" data-read="${esc(h.field)}" inputmode="decimal" value="${esc(h.value)}"><span class="tag ${low ? 'low' : 'ok'}">${low ? 'Check' : h.confidence}</span></label>${low ? '<p class="warn">Low confidence. Check or edit this pad.</p>' : ''}`;
  }).join('');
  $('scanreview').hidden = false;
  $('scanreview').innerHTML = rows + '<p class="muted">Bromine is shown when the strip has that pad. Pool Care does not dose bromine.</p>';
  $('scanuse').hidden = false;
}
function readCanvasImage() {
  const canvas = $('scancanvas');
  const ctx = canvas.getContext('2d');
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const hits = PoolScan.scanStrip(frame.data, canvas.width, canvas.height, scanMarks, stripType());
  showReview(hits);
}
function loadBitmap(bmp) {
  const max = 1000;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(2, Math.round(bmp.width * scale));
  const h = Math.max(2, Math.round(bmp.height * scale));
  const canvas = $('scancanvas');
  canvas.width = w;
  canvas.height = h;
  canvas.hidden = false;
  scanView = {image: bmp};
  scanMarks = defaultEnds(w, h);
  $('scanhint').hidden = false;
  drawScan();
  readCanvasImage();
}
async function onPhoto(file) {
  const bmp = await createImageBitmap(file, {imageOrientation: 'from-image'});
  stopCam();
  loadBitmap(bmp);
}
function pointerPos(e) {
  const canvas = $('scancanvas');
  const r = canvas.getBoundingClientRect();
  const src = e.touches ? e.touches[0] : e;
  return {x: (src.clientX - r.left) * canvas.width / r.width, y: (src.clientY - r.top) * canvas.height / r.height};
}
let drag = null;
function hitMark(p) {
  const near = (m, name) => Math.hypot(p.x - m.x, p.y - m.y) < 28 ? name : null;
  return near(scanMarks.a, 'a') || near(scanMarks.b, 'b');
}
$('scanopen').addEventListener('click', () => { loadStrip(); $('scandlg').showModal(); });
$('scandone').addEventListener('click', () => { stopCam(); $('scandlg').close(); });
$('scanform').addEventListener('submit', e => e.preventDefault());
$('striptype').addEventListener('change', () => { rememberStrip(); if (scanView) readCanvasImage(); });
$('scancam').addEventListener('click', async () => {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('scanfile').click(); return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false});
    $('scanvideo').srcObject = scanStream;
    $('scanvideo').hidden = false;
    $('snap').hidden = false;
    $('scanguide').hidden = false;
  } catch (err) { $('scanfile').click(); }
});
$('snap').addEventListener('click', () => {
  const video = $('scanvideo');
  const c = document.createElement('canvas');
  c.width = video.videoWidth || 640;
  c.height = video.videoHeight || 480;
  c.getContext('2d').drawImage(video, 0, 0);
  c.toBlob(async blob => { if (blob) onPhoto(blob); });
});
$('scanpick').addEventListener('click', () => $('scanfile').click());
$('scanfile').addEventListener('change', () => { const f = $('scanfile').files && $('scanfile').files[0]; if (f) onPhoto(f); $('scanfile').value = ''; });
function scanPointer(e) {
  if (!scanMarks) return;
  const p = pointerPos(e);
  if (e.type === 'pointerdown') {
    drag = hitMark(p);
    if (!drag) drag = Math.hypot(p.x - scanMarks.a.x, p.y - scanMarks.a.y) > Math.hypot(p.x - scanMarks.b.x, p.y - scanMarks.b.y) ? 'b' : 'a';
  }
  if (!drag) return;
  scanMarks[drag] = p;
  scanView.hits = null;
  drawScan();
  if (e.type === 'pointerup' || e.type === 'pointercancel') { drag = null; readCanvasImage(); }
  e.preventDefault();
}
$('scancanvas').addEventListener('pointerdown', scanPointer);
$('scancanvas').addEventListener('pointermove', e => { if (drag) scanPointer(e); });
$('scancanvas').addEventListener('pointerup', scanPointer);
$('scanuse').addEventListener('click', () => {
  $('scanreview').querySelectorAll('[data-read]').forEach(input => {
    const field = input.dataset.read;
    if (field === 'br' || !$(field)) return;
    const v = input.value.trim();
    if (v === '') return;
    $(field).value = v;
  });
  fromScan = true;
  syncStrength();
  saveSettings();
  render();
  stopCam();
  $('scandlg').close();
  const plan = $('plan');
  if (plan && plan.scrollIntoView) plan.scrollIntoView({block: 'start'});
});
loadStrip();
loadSettings();
render();
renderHist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
