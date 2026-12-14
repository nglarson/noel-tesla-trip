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
  const intro = `<div class="pre">Before you test or add the first chemical, run the pump at least 30 minutes. One to two hours is better. One chemical at a time. Retest between steps. Everything after the first step is an estimate until you retest.</div>`;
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
    return `<div class="hist"><b>${esc(when)}</b><br>FC ${esc(r.fc)} · pH ${esc(r.ph)} · TA ${esc(r.ta)} · CYA ${esc(r.cya)} · TH ${esc(r.th)}${r.cloudy ? ' · cloudy' : ''}<div class="gray">${doses || 'No dose'}</div><button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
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
    plan: snapshotPlan(plan)
  });
  LS.set(HIST, list.slice(0, 40));
  renderHist();
}

$('form').addEventListener('input', () => { syncStrength(); saveSettings(); render(); });
$('form').addEventListener('change', () => { syncStrength(); saveSettings(); render(); });
$('save').addEventListener('click', saveTest);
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
loadSettings();
render();
renderHist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
