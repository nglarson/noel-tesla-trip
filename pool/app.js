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
    strength: $('str').value,
    half: $('half').checked
  };
}

function saveSettings() { LS.set(SET, read()); }

function loadSettings() {
  const s = LS.get(SET, null);
  if (!s) return;
  if (s.volume != null) $('vol').value = s.volume;
  ['fc', 'ph', 'ta', 'cya', 'th', 'tc'].forEach(k => { if (s[k] != null) $(k).value = s[k]; });
  $('cloudy').checked = !!s.cloudy;
  $('peroxide').checked = !!s.peroxide;
  if (s.strength) $('str').value = String(s.strength);
  $('half').checked = !!s.half;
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

function renderHist() {
  const list = LS.get(HIST, []);
  if (!list.length) { $('hist').innerHTML = '<p class="muted">No saved tests yet.</p>'; return; }
  $('hist').innerHTML = list.map(item => {
    const when = new Date(item.at);
    const stamp = when.toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
    const r = item.readings;
    const doses = (item.plan || []).map(p => `${p.n}. ${esc(p.chemical)} ${esc(p.amount)}`).join('<br>');
    return `<div class="hist"><b>${esc(stamp)}</b><br>FC ${esc(r.fc)} · pH ${esc(r.ph)} · TA ${esc(r.ta)} · CYA ${esc(r.cya)} · TH ${esc(r.th)}${r.cloudy ? ' · cloudy' : ''}<div class="gray">${doses || 'No dose'}</div></div>`;
  }).join('');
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

$('form').addEventListener('input', () => { saveSettings(); render(); });
$('form').addEventListener('change', () => { saveSettings(); render(); });
$('save').addEventListener('click', saveTest);
loadSettings();
render();
renderHist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
