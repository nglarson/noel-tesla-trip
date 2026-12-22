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
    half: $('half').checked,
    shockProduct: $('shockprod') ? $('shockprod').value : 'hth'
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

let shockChosen = false;
let logChosen = false;
function saveSettings() {
  const s = read();
  if ($('shockprod')) s.shockProd = $('shockprod').value;
  if ($('logtype')) s.logType = $('logtype').value;
  if ($('logunit')) s.logUnit = $('logunit').value;
  s.shockChosen = shockChosen;
  s.logChosen = logChosen;
  LS.set(SET, s);
}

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
  const products = {hth: 1, liquid: 1, cal65: 1, cal73: 1, dichlor: 1};
  shockChosen = !!s.shockChosen;
  logChosen = !!s.logChosen;
  if (shockChosen && s.shockProd && products[s.shockProd]) $('shockprod').value = s.shockProd;
  else $('shockprod').value = 'hth';
  if (logChosen && s.logType && (products[s.logType] || s.logType === 'mps')) $('logtype').value = s.logType;
  else $('logtype').value = 'hth';
  logFamily = '';
  syncLogUnits();
  if (s.logUnit) {
    const has = Array.from($('logunit').options).some(o => o.value === s.logUnit);
    if (has) $('logunit').value = s.logUnit;
  }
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

let logFamily = '';
function syncLogUnits() {
  const family = $('logtype').value === 'liquid' ? 'liquid' : 'dry';
  if (family === logFamily && $('logunit').options.length) return;
  logFamily = family;
  const units = family === 'liquid'
    ? [['floz', 'fl oz'], ['cups', 'cups'], ['gal', 'gallons']]
    : [['bag', '1-lb bags'], ['lb', 'lb'], ['oz', 'oz']];
  const cur = $('logunit').value;
  $('logunit').innerHTML = units.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  $('logunit').value = units.some(u => u[0] === cur) ? cur : units[0][0];
}
function nowLocal() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function liquidLabel() {
  return 'Liquid chlorine (sodium hypochlorite) ' + PoolCalc.chlorineSpec(chlorinePercent()).label;
}
function syncShockLabels() {
  const text = liquidLabel();
  const a = $('shockprod').querySelector('option[value="liquid"]');
  const b = $('logtype').querySelector('option[value="liquid"]');
  if (a) a.textContent = text;
  if (b) b.textContent = text;
}
function shockHow(product) {
  if (product && product.direct) return 'Add it in the evening, with the pump running. Broadcast it over a wide area in the deepest part of the pool. Do not pre-dissolve it. Do not mix it with other products, and do not put it in a floater or feeder. Brush any granules that settle until they dissolve.';
  if (product && product.granular) return 'Add at dusk. Pre-dissolve the granules in a bucket of pool water, then pour that in.';
  return 'Add at dusk. Pour it slowly around the pool.';
}
function swimLine(product, aim) {
  if (product && product.swimMax) return 'Do not swim until free chlorine is at or below ' + product.swimMax + ' ppm. Retest first.';
  const t = aim && aim.target ? aim.target : 3;
  return 'Swim when free chlorine is back at or below ' + t + ' ppm for this CYA. That is often the next day. Retest first.';
}
function shockNotes(advice) {
  const ph = advice.ph;
  let phLine = 'Fix pH to about 7.2–7.4 before you shock.';
  if (isFinite(ph) && (ph < 7.2 || ph > 7.4)) phLine = `pH is ${ph}. Fix pH to about 7.2–7.4 before you shock.`;
  const half = advice.half ? '<p>The half-dose checkbox does not change this shock estimate.</p>' : '';
  return `<div class="pre"><p>${esc(phLine)}</p>${pumpBlock(shockHow(advice.product))}<p>Never mix chemicals. Keep shock and peroxide hours apart.</p><p>${esc(swimLine(advice.product, advice.aim))}</p>${half}</div>`;
}
function pumpBlock(how) {
  return `<p>${esc(how)}</p><p><b>Pump before.</b> Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal.</p><p><b>While adding.</b> Keep pump running.</p><p><b>After.</b> Run pump at least 4 hours before retesting.</p>`;
}
function targetLine(advice) {
  let s = `Target shock FC: ${PoolCalc.ppmText(advice.target)} ppm. That is 40% of CYA`;
  if (advice.cyaKnown) s += ` (${PoolCalc.ppmText(advice.cya)} ppm)`;
  s += ', and at least 10 ppm.';
  if (!advice.cyaKnown) s += ' CYA was not entered, so the target stays at 10 ppm.';
  return `<p><b>${esc(s)}</b></p>`;
}
function raiseExplain(a) {
  const add = PoolCalc.ppmText(a.ppm);
  const toLevel = PoolCalc.ppmText(a.raiseTarget);
  const bp = PoolCalc.ppmText(a.breakpoint);
  const level = PoolCalc.ppmText(a.target);
  if (a.breakpoint > a.raiseTarget + 1e-6) {
    if (a.raiseTarget <= 1e-6) return `Free chlorine is already at the ${level} ppm shock level. Combined chlorine still needs ${add} ppm more, which is 10 times the combined chlorine.`;
    return `Add ${add} ppm. That is 10 times the combined chlorine, which is more than the ${toLevel} ppm to reach the shock level.`;
  }
  if (a.breakpoint > 0 && a.raiseTarget > a.breakpoint + 1e-6) return `Add ${add} ppm to reach the shock level. 10 times the combined chlorine would be ${bp} ppm, and the shock level is higher.`;
  if (a.breakpoint > 0) return `Add ${add} ppm. That reaches the shock level and is 10 times the combined chlorine.`;
  return `Add ${add} ppm to reach the shock level.`;
}
function sideEffect(product, ppm, advice) {
  if (!(ppm > 0)) return '';
  if (product.liquid) return '<p>Liquid chlorine raises pH slightly.</p>';
  if (product.cal) {
    let s = `Cal-hypo adds calcium hardness, about ${PoolCalc.ppmText(ppm * 0.7)} ppm for this dose (about 0.7 ppm per 1 ppm free chlorine).`;
    if (isFinite(advice.th) && advice.th > 400) s += ' Hardness is already high.';
    if (product.noCya) s += ' It does not add CYA.';
    return `<p>${esc(s)}</p>`;
  }
  if (product.cyaAdd) {
    let s = `Dichlor adds CYA, about ${PoolCalc.ppmText(ppm * 0.9)} ppm for this dose (about 0.9 ppm per 1 ppm free chlorine).`;
    if (advice.cyaKnown && advice.cya > 50) s += ' CYA is already high. Liquid chlorine or cal-hypo is a better shock.';
    return `<p>${esc(s)}</p>`;
  }
  return '';
}
function renderShock(plan) {
  syncShockLabels();
  const advice = PoolCalc.shockAdvice(read(), $('shockprod').value);
  const bits = [];
  if (advice.fcMissing && !advice.needed) {
    bits.push('<div class="verdict no">Enter free chlorine</div>');
    bits.push('<p>Enter a free chlorine reading to see if shock is recommended, and how much to add.</p>');
    bits.push(targetLine(advice));
    bits.push(shockNotes(advice));
    $('shockout').innerHTML = bits.join('');
    renderShockEffect();
    return;
  }
  if (advice.needed) {
    const why = [];
    if (advice.reasons.cc) why.push(`Combined chlorine is ${PoolCalc.ppmText(advice.cc)} ppm (0.5 ppm or more).`);
    if (advice.reasons.cloudy) why.push('The water is marked cloudy or green.');
    if (advice.reasons.fcNearZero) why.push(`Free chlorine is near 0 (${PoolCalc.ppmText(advice.fc)} ppm).`);
    bits.push('<div class="verdict yes">Shock is recommended</div>');
    bits.push('<ul class="reasons">' + why.map(w => `<li>${esc(w)}</li>`).join('') + '</ul>');
    if (advice.fcAssumed) bits.push('<p>Free chlorine was left blank, so this counts it as 0.</p>');
    if (advice.dose && advice.dose.amountMain && advice.dose.amountMain !== 'None') {
      bits.push(`<div class="amt">${amountLine(advice.dose)}</div>`);
      bits.push(`<p>${esc(advice.product.name)}</p>`);
      bits.push(`<div class="gray">${esc(advice.dose.gray || '')}</div>`);
    }
  } else if (advice.cloudy && advice.ppm <= 0) {
    bits.push('<div class="verdict no">Do not add more shock yet</div>');
    bits.push(`<p>The water is cloudy, but free chlorine is already at the shock level (${PoolCalc.ppmText(advice.target)} ppm). Run pump at least 4 hours before retesting.</p>`);
  } else {
    bits.push('<div class="verdict no">Shock is not needed</div>');
    const why = ['Free chlorine is not near 0.'];
    if (advice.cc != null && advice.cc >= 0) why.push(`Combined chlorine is ${PoolCalc.ppmText(advice.cc)} ppm.`);
    else if (advice.cc == null) why.push('Total chlorine was not entered.');
    why.push('The water is not marked cloudy.');
    bits.push(`<p>These readings do not call for a shock. ${esc(why.join(' '))}</p>`);
    if (advice.ppm > 0) bits.push('<p>A routine weekly shock is optional. If you still do one, the estimate is below.</p>');
  }
  if (advice.ccLow) bits.push('<div class="warn">Total chlorine is below free chlorine. Check those two readings.</div>');
  bits.push(targetLine(advice));
  if (advice.doseIsLabel || advice.ppm > 0) {
    if (!advice.doseIsLabel) {
      bits.push(`<p><b>ppm to raise:</b> ${esc(PoolCalc.ppmText(advice.ppm))}</p>`);
      bits.push(`<p>${esc(raiseExplain(advice))}</p>`);
    }
    if (!advice.needed) {
      if (advice.product.bags) {
        bits.push(`<div class="amt">${amountLine(advice.dose)}</div>`);
        bits.push(`<p>${esc(advice.product.name)}</p>`);
      } else {
        bits.push(`<div class="amt">${esc(advice.product.name)} · ${amountLine(advice.dose)}</div>`);
      }
      bits.push(`<div class="gray">${esc(advice.dose.gray || '')}</div>`);
    }
    if (advice.doseIsLabel) bits.push(`<p>This is the bag's weekly dose: 1 lb (1 bag) per 13,500 gallons, about ${esc(PoolCalc.ppmText(advice.dosePpm))} ppm free chlorine.</p>`);
    else if (advice.labelDose) bits.push(`<p>The bag's weekly dose for this pool is ${esc(advice.labelDose.amountMain)} (${esc(advice.labelDose.amountAlso)}). That is 1 lb per 13,500 gallons, about ${esc(PoolCalc.ppmText(advice.labelPpm))} ppm. These readings need the larger amount above.</p>`);
    if (advice.product.direct) bits.push('<p>Use the whole bag once it is opened. Do not save an opened bag.</p>');
    bits.push(`<div class="wait"><b>Wait at least 4 hours</b><span>Keep the pump running before any other chemical, then retest. Do not add shock and another chemical together. ${esc(swimLine(advice.product, advice.aim))}</span></div>`);
    bits.push('<p class="gray">Estimate only.</p>');
    bits.push(sideEffect(advice.product, advice.dosePpm != null ? advice.dosePpm : advice.ppm, advice));
    if (advice.needed && plan.steps.some(s => s.key === 'fc' && !s.info)) {
      bits.push('<div class="hold">Do this instead of the chlorine top-up in the plan. Do not add both.</div>');
    }
  } else if (!(advice.cloudy && advice.ppm <= 0)) {
    bits.push('<p>Free chlorine is already at or above the shock level. No shock to add.</p>');
  }
  bits.push(shockNotes(advice));
  $('shockout').innerHTML = bits.join('');
  renderShockEffect();
}
function renderShockEffect() {
  syncLogUnits();
  const effect = PoolCalc.shockEffect({
    type: $('logtype').value,
    amount: $('logamt').value,
    unit: $('logunit').value,
    volume: $('vol').value,
    strength: chlorinePercent(),
    cya: $('cya').value
  });
  if (!effect.ok) {
    $('shockeffect').innerHTML = '<p class="muted">Enter an amount to see the effect.</p>';
    return;
  }
  const bits = [`<p><b>${esc(effect.amountText)}</b></p>`];
  if (effect.mps) {
    bits.push('<p>No free chlorine rise. Non-chlorine shock does not add chlorine. It can read as combined chlorine on a DPD test or a strip for a while.</p>');
    bits.push('<p>You can usually swim about 15 minutes after, with the pump running.</p>');
    bits.push(pumpBlock(shockHow(effect.product)));
  } else {
    bits.push(`<p>Estimated free chlorine rise: ${esc(PoolCalc.ppmText(effect.fcRise))} ppm.</p>`);
    bits.push(sideEffect(effect.product, effect.fcRise, {th: +$('th').value, cya: +$('cya').value, cyaKnown: $('cya').value !== ''}));
    bits.push(`<p>${esc(swimLine(effect.product, effect.aim))}</p>`);
    bits.push(pumpBlock(shockHow(effect.product)));
  }
  bits.push('<p>Never mix chemicals. Keep shock and peroxide hours apart.</p>');
  $('shockeffect').innerHTML = bits.join('');
}
function saveShock() {
  const effect = PoolCalc.shockEffect({
    type: $('logtype').value,
    amount: $('logamt').value,
    unit: $('logunit').value,
    volume: $('vol').value,
    strength: chlorinePercent(),
    cya: $('cya').value
  });
  if (!effect.ok) {
    $('shockeffect').innerHTML = '<div class="warn">Enter how much you added.</div>';
    return;
  }
  const whenVal = $('logwhen').value;
  const parsed = whenVal ? new Date(whenVal) : new Date();
  const at = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  const note = $('lognote').value.trim();
  pushHistory({
    id: Date.now().toString(36),
    at: at,
    kind: 'shock',
    shock: {
      type: effect.product.id,
      name: effect.product.name,
      amountText: effect.amountText,
      fcRise: effect.mps ? 0 : PoolCalc.ppmRound(effect.fcRise),
      chRise: PoolCalc.ppmRound(effect.chRise),
      cyaRise: PoolCalc.ppmRound(effect.cyaRise),
      mps: !!effect.mps,
      note: note,
      volume: effect.volume
    }
  });
  $('lognote').value = '';
  $('logwhen').value = nowLocal();
  render();
  renderHist();
  renderShockEffect();
}

let shownSteps = [];
function doseLabel(step) {
  if (!step) return '';
  return step.amountAlso ? step.amountMain + ' (' + step.amountAlso + ')' : (step.amountMain || '');
}
function clock(at) {
  return new Date(at).toLocaleString('en-US', {hour: 'numeric', minute: '2-digit'});
}
function sinceLastTest() {
  const list = LS.get(HIST, []);
  const out = [];
  for (const item of list) {
    if (item.kind === 'chem' || item.kind === 'shock') out.push(item);
    else break;
  }
  return out;
}
function addedSince(step) {
  const name = step.chemical;
  const amount = doseLabel(step);
  return sinceLastTest().find(item => {
    if (item.kind !== 'chem' || !item.chem) return false;
    if (item.chem.stepKey) return item.chem.stepKey === step.key;
    return item.chem.name === name && item.chem.amount === amount;
  });
}
function pushHistory(item) {
  const list = LS.get(HIST, []);
  list.unshift(item);
  const dropped = list.slice(40);
  LS.set(HIST, list.slice(0, 40));
  dropped.forEach(old => { if (old.hasPhoto) deletePhoto(old.id); });
}
function logChem(name, amount, stepKey) {
  pushHistory({
    id: Date.now().toString(36),
    at: new Date().toISOString(),
    kind: 'chem',
    chem: {name: name, amount: amount, stepKey: stepKey || ''}
  });
  render();
  renderHist();
}
function bagText(n) {
  const num = Math.round(n * 100) / 100;
  const shown = Math.abs(num - Math.round(num)) < 0.001 ? String(Math.round(num)) : String(num);
  return shown + (Math.abs(num - 1) < 0.001 ? ' bag' : ' bags');
}
function bagWord(n) {
  return Number(n) === 1 ? 'bag' : 'bags';
}
let editingChem = null, editDraft = '';
function chemEntry(item, when) {
  const amount = item.chem && item.chem.amount || '';
  const name = item.chem && item.chem.name || '';
  if (editingChem === item.id) {
    return `<div class="hist"><b>${esc(when)}</b> · Added<br>${esc(name)}<div class="editrow"><input data-editamt value="${esc(editDraft)}" aria-label="Amount"><button type="button" class="sm" data-saveedit="${esc(item.id)}">Save</button><button type="button" class="ghost sm" data-canceledit>Cancel</button></div></div>`;
  }
  return `<div class="hist"><b>${esc(when)}</b> · Added<br>${esc(name)} · ${esc(amount)}<div class="rowbtns"><button type="button" class="ghost sm" data-edit="${esc(item.id)}">Edit</button><button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div></div>`;
}
function startChemEdit(id) {
  const item = LS.get(HIST, []).find(x => x.id === id);
  if (!item || item.kind !== 'chem' || !item.chem) return;
  editingChem = id;
  editDraft = item.chem.amount || '';
  renderSince();
  renderHist();
}
function saveChemEdit(id) {
  const amount = editDraft.trim();
  if (!amount) return;
  const list = LS.get(HIST, []);
  const item = list.find(x => x.id === id);
  if (!item || item.kind !== 'chem' || !item.chem) return;
  item.chem.amount = amount;
  LS.set(HIST, list);
  editingChem = null;
  editDraft = '';
  render();
  renderHist();
}
function onChemListClick(e) {
  const edit = e.target.closest('[data-edit]');
  if (edit) { startChemEdit(edit.dataset.edit); return true; }
  if (e.target.closest('[data-canceledit]')) {
    editingChem = null;
    editDraft = '';
    renderSince();
    renderHist();
    return true;
  }
  const save = e.target.closest('[data-saveedit]');
  if (save) { saveChemEdit(save.dataset.saveedit); return true; }
  return false;
}
function onChemListInput(e) {
  if (e.target.matches('[data-editamt]')) editDraft = e.target.value;
}
function renderSince() {
  const rows = sinceLastTest();
  if (!rows.length) {
    $('sincelist').innerHTML = '<p class="muted">Nothing added since the last test.</p>';
    return;
  }
  $('sincelist').innerHTML = rows.map(item => {
    if (item.kind === 'chem' && item.chem) return chemEntry(item, stamp(item.at));
    const name = item.shock && item.shock.name || '';
    const amount = item.shock && item.shock.amountText || '';
    return `<div class="hist"><b>${esc(stamp(item.at))}</b><br>${esc(name)} · ${esc(amount)}<button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
  }).join('');
}
function render() {
  const plan = PoolCalc.build(read());
  renderShock(plan);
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
  const hard = plan.status.th === 'low' || plan.status.th === 'high'
    ? ' Hardness is out of range. This plan does not dose it. If you add calcium increaser yourself, keep it at least 4 hours away from these chemicals.'
    : '';
  const intro = `<div class="pre">Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal. One chemical at a time. Each step says how long to wait before the next chemical. Retest before you add the next one.${hard}</div>`;
  shownSteps = plan.steps;
  if (!plan.steps.length) {
    $('steps').innerHTML = intro + '<p>These readings are in range, and the water is not marked cloudy. No chemical dose right now. Keep the pump on its normal schedule and test again in a few days.</p>';
    renderSince();
    return;
  }
  $('steps').innerHTML = intro + plan.steps.map(step => {
    const bits = [`<div class="step"><h3>${step.n}. ${esc(step.title)}</h3>`];
    if (step.bagsFirst) {
      bits.push(`<div class="amt">${amountLine(step)}</div>`);
      bits.push(`<p>${esc(step.chemical)}</p>`);
    } else {
      bits.push(`<div class="amt">${esc(step.chemical)} · ${amountLine(step)}</div>`);
    }
    bits.push(`<div class="gray">${esc(step.gray || '')}</div>`);
    if (step.waitHeadline) bits.push(`<div class="wait"><b>${esc(step.waitHeadline)}</b><span>${esc(step.waitDetail || '')}</span></div>`);
    if (step.hold) bits.push(`<div class="hold">${esc(step.hold)}</div>`);
    if (step.warn) bits.push(`<div class="warn">${esc(step.warn)}</div>`);
    if (step.note) bits.push(`<p class="gray">${esc(step.note)}</p>`);
    bits.push(`<p class="why"><b>Why.</b> ${esc(step.why)}</p>`);
    bits.push(`<p><b>How.</b> ${esc(step.how)}</p>`);
    if (step.pumpBefore) bits.push(`<p><b>Pump before.</b> ${esc(step.pumpBefore)}</p>`);
    if (step.pumpWhile) bits.push(`<p><b>While adding.</b> ${esc(step.pumpWhile)}</p>`);
    if (!step.info) {
      const added = addedSince(step);
      if (added) bits.push(`<p class="added">Added at ${esc(clock(added.at))}</p>`);
      else if (step.bagsFirst) {
        const bags = step.bags || 1;
        bits.push(`<div class="markrow"><div class="bagstep"><button type="button" class="sm" data-bag="-1" data-step="${step.n}" aria-label="Fewer bags">−</button><input data-bags="${step.n}" inputmode="decimal" value="${esc(String(bags))}" aria-label="Bags added"><button type="button" class="sm" data-bag="1" data-step="${step.n}" aria-label="More bags">+</button><span class="bagword">${bagWord(bags)}</span></div><button type="button" class="ghost markbtn" data-mark="${step.n}">Mark added</button></div>`);
      } else {
        bits.push(`<div class="markrow"><input class="amtin" data-amt="${step.n}" value="${esc(doseLabel(step))}" aria-label="Amount added"><button type="button" class="ghost markbtn" data-mark="${step.n}">Mark added</button></div>`);
      }
    }
    bits.push('</div>');
    return bits.join('');
  }).join('');
  renderSince();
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
let undoTimer = null, undoRun = null, undoPhotos = [];
function finishUndo(dropPhotos) {
  const photos = undoPhotos;
  undoPhotos = [];
  clearTimeout(undoTimer);
  undoTimer = null;
  undoRun = null;
  $('toast').hidden = true;
  $('toast').innerHTML = '';
  if (dropPhotos) photos.forEach(id => deletePhoto(id));
}
function showUndo(label, restore, photoIds) {
  finishUndo(true);
  undoRun = restore;
  undoPhotos = photoIds || [];
  $('toast').hidden = false;
  $('toast').innerHTML = `${esc(label)} - <button type="button" class="undo">Undo</button>`;
  undoTimer = setTimeout(() => finishUndo(true), 6000);
}
function renderHist() {
  const list = LS.get(HIST, []);
  $('delall').hidden = !list.length;
  if (!list.length) { $('hist').innerHTML = '<p class="muted">Nothing saved yet.</p>'; return; }
  $('hist').innerHTML = list.map(item => {
    const when = stamp(item.at);
    if (item.kind === 'chem' && item.chem) return chemEntry(item, when);
    if (item.kind === 'shock' && item.shock) {
      const s = item.shock;
      const rise = s.mps ? 'No free chlorine rise' : `Estimated free chlorine rise ${s.fcRise} ppm`;
      const note = s.note ? `<div class="gray">${esc(s.note)}</div>` : '';
      let extra = '';
      if (s.chRise) extra += `<div class="gray">Also about ${esc(s.chRise)} ppm calcium hardness</div>`;
      if (s.cyaRise) extra += `<div class="gray">Also about ${esc(s.cyaRise)} ppm CYA</div>`;
      return `<div class="hist"><b>${esc(when)}</b> · Shock<br>${esc(s.name)} · ${esc(s.amountText)}<br>${esc(rise)}${extra}${note}<button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
    }
    const r = item.readings || {};
    const doses = (item.plan || []).map(p => `${p.n}. ${esc(p.chemical === 'Alum' ? 'Aluminum Sulfate (alum)' : p.chemical)} ${esc(p.amount)}`).join('<br>');
    const via = item.scanned ? ' · scanned' : '';
    const thumb = item.hasPhoto ? `<button type="button" class="stripthumb" data-photo="${esc(item.id)}" aria-label="View scanned strip"><img alt="Scanned test strip"></button>` : '';
    return `<div class="hist"><b>${esc(when)}</b>${via}<br>FC ${esc(r.fc)} · pH ${esc(r.ph)} · TA ${esc(r.ta)} · CYA ${esc(r.cya)} · TH ${esc(r.th)}${r.cloudy ? ' · cloudy' : ''}<div class="gray">${doses || 'No dose'}</div>${thumb}<button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
  }).join('');
  fillThumbs();
}
function deleteOne(id) {
  const list = LS.get(HIST, []);
  const i = list.findIndex(x => x.id === id);
  if (i < 0) return;
  const item = list[i];
  const when = stamp(item.at);
  const noun = item.kind === 'shock' ? 'shock log' : item.kind === 'chem' ? 'chemical' : 'test';
  if (!confirm(`Delete the ${noun} from ${when}?`)) return;
  list.splice(i, 1);
  LS.set(HIST, list);
  render();
  renderHist();
  const undoLabel = item.kind === 'shock' ? 'Shock deleted' : item.kind === 'chem' ? 'Chemical deleted' : 'Test deleted';
  showUndo(undoLabel, () => {
    const cur = LS.get(HIST, []);
    cur.splice(Math.min(i, cur.length), 0, item);
    LS.set(HIST, cur);
    render();
    renderHist();
  }, item.hasPhoto ? [item.id] : []);
}
function deleteAll() {
  const list = LS.get(HIST, []);
  if (!list.length) return;
  if (!confirm('Delete all saved tests, shock logs, and chemicals?')) return;
  LS.set(HIST, []);
  render();
  renderHist();
  showUndo('All saved items deleted', () => {
    LS.set(HIST, list);
    render();
    renderHist();
  }, list.filter(item => item.hasPhoto).map(item => item.id));
}

async function saveTest() {
  const input = read();
  const plan = PoolCalc.build(input);
  const id = Date.now().toString(36);
  const scanned = fromScan;
  const photo = scanned ? pendingStrip : null;
  let hasPhoto = false;
  if (photo) hasPhoto = await putPhoto(id, photo);
  pendingStrip = null;
  fromScan = false;
  pushHistory({
    id: id,
    at: new Date().toISOString(),
    readings: plan.readings,
    volume: plan.volume,
    strength: plan.strength,
    half: plan.half,
    scanned: scanned,
    hasPhoto: hasPhoto,
    plan: snapshotPlan(plan)
  });
  render();
  renderHist();
}

$('form').addEventListener('input', () => { syncStrength(); saveSettings(); render(); });
$('form').addEventListener('change', () => { syncStrength(); saveSettings(); render(); });
$('save').addEventListener('click', saveTest);
$('steps').addEventListener('click', e => {
  const bagBtn = e.target.closest('[data-bag]');
  if (bagBtn) {
    const input = $('steps').querySelector('[data-bags="' + bagBtn.dataset.step + '"]');
    if (!input) return;
    let n = parseFloat(input.value);
    if (!isFinite(n)) n = 1;
    n = Math.round((n + Number(bagBtn.dataset.bag)) * 100) / 100;
    if (n < 1) n = 1;
    input.value = String(n);
    const word = input.parentElement.querySelector('.bagword');
    if (word) word.textContent = bagWord(n);
    return;
  }
  const b = e.target.closest('[data-mark]');
  if (!b) return;
  const step = shownSteps[Number(b.dataset.mark) - 1];
  if (!step || step.info) return;
  let amount = '';
  if (step.bagsFirst) {
    const input = $('steps').querySelector('[data-bags="' + step.n + '"]');
    const n = input ? parseFloat(input.value) : NaN;
    if (!isFinite(n) || n <= 0) return;
    amount = bagText(n);
  } else {
    const input = $('steps').querySelector('[data-amt="' + step.n + '"]');
    amount = input ? input.value.trim() : '';
    if (!amount) return;
  }
  logChem(step.chemical, amount, step.key);
});
$('steps').addEventListener('input', e => {
  const input = e.target.closest('[data-bags]');
  if (!input) return;
  const word = input.parentElement.querySelector('.bagword');
  if (word) word.textContent = bagWord(input.value);
});
$('sincelist').addEventListener('click', e => {
  if (onChemListClick(e)) return;
  const b = e.target.closest('[data-del]');
  if (b) deleteOne(b.dataset.del);
});
$('sincelist').addEventListener('input', onChemListInput);
$('logchemopen').addEventListener('click', () => { $('logchem').hidden = !$('logchem').hidden; });
$('chemname').addEventListener('change', () => { $('chemother').hidden = $('chemname').value !== 'Other'; });
$('chemadd').addEventListener('click', () => {
  const picked = $('chemname').value;
  const name = picked === 'Other' ? $('chemothername').value.trim() : picked;
  const amount = $('chemamt').value.trim();
  if (!name || !amount) { $('chemwarn').hidden = false; return; }
  $('chemwarn').hidden = true;
  $('chemamt').value = '';
  $('chemothername').value = '';
  $('logchem').hidden = true;
  logChem(name, amount);
});
$('shockprod').addEventListener('change', () => { shockChosen = true; saveSettings(); render(); });
$('logtype').addEventListener('change', () => { logChosen = true; logFamily = ''; syncLogUnits(); saveSettings(); renderShockEffect(); });
$('logunit').addEventListener('change', () => { saveSettings(); renderShockEffect(); });
$('logamt').addEventListener('input', renderShockEffect);
$('shocksave').addEventListener('click', saveShock);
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
  if (onChemListClick(e)) return;
  const photo = e.target.closest('[data-photo]');
  if (photo) { openPhoto(photo.dataset.photo); return; }
  const b = e.target.closest('[data-del]');
  if (b) deleteOne(b.dataset.del);
});
$('hist').addEventListener('input', onChemListInput);
$('delall').addEventListener('click', deleteAll);
$('toast').addEventListener('click', e => {
  if (!e.target.closest('.undo') || !undoRun) return;
  const restore = undoRun;
  finishUndo(false);
  restore();
});
let fromScan = false;
let pendingStrip = null;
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
function stripJpeg(image) {
  const max = 900;
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(image, 0, 0, w, h);
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/jpeg', 0.78));
}
function photoDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open('pool_photos', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('strips')) req.result.createObjectStore('strips');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function putPhoto(id, blob) {
  try {
    const db = await photoDb();
    const ok = await new Promise(resolve => {
      const tx = db.transaction('strips', 'readwrite');
      tx.objectStore('strips').put(blob, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
    db.close();
    return ok;
  } catch (e) { return false; }
}
async function getPhoto(id) {
  try {
    const db = await photoDb();
    const blob = await new Promise(resolve => {
      const tx = db.transaction('strips', 'readonly');
      const req = tx.objectStore('strips').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return blob;
  } catch (e) { return null; }
}
function deletePhoto(id) {
  photoDb().then(db => {
    const tx = db.transaction('strips', 'readwrite');
    tx.objectStore('strips').delete(id);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  }).catch(() => {});
}
let thumbGen = 0;
const thumbUrls = new Map();
async function fillThumbs() {
  const gen = ++thumbGen;
  thumbUrls.forEach(url => URL.revokeObjectURL(url));
  thumbUrls.clear();
  const buttons = [...$('hist').querySelectorAll('[data-photo]')];
  for (const btn of buttons) {
    const blob = await getPhoto(btn.dataset.photo);
    if (gen !== thumbGen || !blob) continue;
    const url = URL.createObjectURL(blob);
    thumbUrls.set(btn.dataset.photo, url);
    const img = btn.querySelector('img');
    if (img) img.src = url;
  }
}
let viewUrl = null;
async function openPhoto(id) {
  const blob = await getPhoto(id);
  if (!blob) return;
  if (viewUrl) URL.revokeObjectURL(viewUrl);
  viewUrl = URL.createObjectURL(blob);
  $('photoview').src = viewUrl;
  $('photodlg').showModal();
}
function closePhoto() {
  if ($('photodlg').open) $('photodlg').close();
  $('photoview').removeAttribute('src');
  if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
}
function loadBitmap(bmp) {
  pendingStrip = null;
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
$('photoclose').addEventListener('click', closePhoto);
$('scanuse').addEventListener('click', async () => {
  $('scanreview').querySelectorAll('[data-read]').forEach(input => {
    const field = input.dataset.read;
    if (field === 'br' || !$(field)) return;
    const v = input.value.trim();
    if (v === '') return;
    $(field).value = v;
  });
  fromScan = true;
  pendingStrip = null;
  if (scanView && scanView.image) {
    try { pendingStrip = await stripJpeg(scanView.image); }
    catch (e) { pendingStrip = null; }
  }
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
if (!$('logwhen').value) $('logwhen').value = nowLocal();
if (!$('logunit').options.length) syncLogUnits();
render();
renderHist();
if ('serviceWorker' in navigator) {
  let refreshing = false;
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }
  navigator.serviceWorker.register('sw.js');
}
