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
    shockProduct: shockProduct,
    testSource: $('source').value || 'strip',
    taAdjusted: $('source').value === 'accublue' ? $('taadj').checked : false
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
function syncSource() {
  const accu = $('source').value === 'accublue';
  $('taadjrow').hidden = !accu;
  if (accu) $('sourcenote').textContent = 'Leslie\'s AccuBlue often prints TA with an asterisk after subtracting about CYA/3. Leave the box checked if your report has that mark.';
  else if ($('source').value === 'drop') $('sourcenote').textContent = 'Liquid drop kits read true total alkalinity. Enter the numbers as measured.';
  else $('sourcenote').textContent = 'Test strips are the default. Pick Leslie\'s AccuBlue or a liquid drop kit if that is how you tested.';
}

let shockChosen = false;
let shockProduct = 'hth';
let shockDetailsOpen = false;
let shockMathOpen = false;
function saveSettings() {
  const s = read();
  s.shockProd = shockProduct;
  s.shockChosen = shockChosen;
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
  if (s.testSource === 'accublue' || s.testSource === 'drop' || s.testSource === 'strip') $('source').value = s.testSource;
  if (s.taAdjusted === false) $('taadj').checked = false;
  else $('taadj').checked = true;
  syncStrength();
  syncSource();
  const products = {hth: 1, liquid: 1, cal65: 1, cal73: 1, dichlor: 1};
  shockChosen = !!s.shockChosen;
  if (shockChosen && s.shockProd && products[s.shockProd]) shockProduct = s.shockProd;
  else shockProduct = 'hth';
}

function tag(kind) {
  const label = kind === 'ok' ? 'OK' : kind === 'low' ? 'Low' : kind === 'high' ? 'High' : '—';
  return `<span class="tag ${kind}">${label}</span>`;
}
function badge(kind) {
  const label = kind === 'ok' ? 'NORMAL' : kind === 'low' ? 'LOW' : kind === 'high' ? 'HIGH' : '—';
  return `<span class="badge ${kind}">${label}</span>`;
}
const PAD_META = {
  fc: {name: 'Free Available Chlorine (FAC)', ideal: 'Ideal is about 2–4 ppm when CYA is 30–50. Above CYA 50 the target scales to about 7.5% of CYA.'},
  ph: {name: 'pH', ideal: 'Ideal is 7.2–7.6.'},
  ta: {name: 'Total Alkalinity (TA)', ideal: 'Ideal is 80–120 ppm.'},
  th: {name: 'Total Hardness (TH)', ideal: 'Ideal is 200–400 ppm.'},
  cya: {name: 'Cyanuric Acid (CYA)', ideal: 'Ideal is 30–50 ppm.'}
};
let openPads = {};
let showAllOpen = false;
function swatchCss(field, value) {
  const rgb = (window.PoolScan && PoolScan.swatchFor) ? PoolScan.swatchFor(field, value) : [220, 220, 220];
  return 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
}
function padMeaning(key, plan) {
  const st = plan.status[key];
  const r = plan.readings;
  const v = key === 'ta' ? r.ta : r[key];
  const shown = isFinite(v) ? v : '—';
  if (key === 'fc') {
    if (st === 'low') return 'Free chlorine is ' + shown + ' ppm, below the ' + plan.aim.target + ' ppm target for this CYA. Raise it with liquid chlorine or shock after alkalinity and pH are in range.';
    if (st === 'high') return 'Free chlorine is ' + shown + ' ppm, which is high. Do not add more chlorine. Let the sun bring it down, then retest.';
    return 'Free chlorine is ' + shown + ' ppm, in the working range for this CYA (target ' + plan.aim.target + ' ppm).';
  }
  if (key === 'ph') {
    if (st === 'low') return 'pH is ' + shown + '. Low pH can etch surfaces and sting eyes. Raise it with borax after alkalinity is in range.';
    if (st === 'high') return 'pH is ' + shown + '. High pH makes chlorine weak and can cloud the water. Lower it with a small dose of muriatic acid.';
    return 'pH is ' + shown + ', in the ideal 7.2–7.6 range.';
  }
  if (key === 'ta') {
    const dose = isFinite(r.taForDose) ? r.taForDose : r.ta;
    const extra = r.taAdjusted ? ' Leslie\'s printed ' + shown + '; estimated raw TA is ' + dose + ' ppm, and that is the number used for dosing.' : '';
    if (st === 'low') return 'Alkalinity is low, so pH will bounce around. Raise it with baking soda.' + extra;
    if (st === 'high') return 'Alkalinity is high. Lower it with muriatic acid, then retest pH.' + extra;
    return 'Alkalinity is in the ideal 80–120 ppm range.' + extra;
  }
  if (key === 'cya') {
    if (st === 'low') return 'CYA is ' + shown + ' ppm. Without enough stabilizer, sunlight burns chlorine off in a few hours. Add cyanuric acid granules.';
    if (st === 'high') return 'CYA is ' + shown + ' ppm. No chemical removes it. Drain and refill to dilute it back toward 40 ppm.';
    return 'CYA is ' + shown + ' ppm, in the ideal 30–50 ppm range.';
  }
  if (st === 'low') return 'Hardness is ' + shown + ' ppm. Low hardness can etch plaster. A calcium increaser is the usual fix. This plan does not dose it.';
  if (st === 'high') return 'Hardness is ' + shown + ' ppm. High hardness can scale. Drain and refill is the usual fix. This plan does not dose it.';
  return 'Hardness is ' + shown + ' ppm, in the ideal 200–400 ppm range.';
}
function renderPads(plan) {
  const keys = ['fc', 'ph', 'ta', 'th', 'cya'];
  $('pads').innerHTML = keys.map(k => {
    const v = plan.readings[k];
    const shown = isFinite(v) ? v : '—';
    const st = plan.status[k];
    const open = !!openPads[k] || showAllOpen;
    const toggle = (st === 'ok' || st === 'none') ? (open ? '− Learn more' : '+ Learn more') : (open ? '− Get recommendations' : '+ Get recommendations');
    return `<article class="padcard" data-pad="${k}">
      <div class="swatchwrap"><div class="swatch" style="background:${swatchCss(k, v)}"></div><div class="swatchval">${esc(shown)}</div></div>
      <div class="padbody">
        <div class="padname">${esc(PAD_META[k].name)}</div>
        <div class="padstatus">${badge(st)}<button type="button" class="padtoggle" data-padtoggle="${k}">${toggle}</button></div>
        <div class="paddetail"${open ? '' : ' hidden'}><p>${esc(PAD_META[k].ideal)}</p><p>${esc(padMeaning(k, plan))}</p></div>
      </div>
    </article>`;
  }).join('');
}
function renderNotes(plan) {
  const notes = plan.notes || [];
  $('notes').innerHTML = notes.map(n => `<div class="note ${n.kind === 'warn' ? 'warn' : 'info'}">${esc(n.text)}</div>`).join('');
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}
function chemDisplayName(name) {
  const raw = String(name || '').trim();
  if (/^(alum|aluminum sulfate(?:\s*\(alum\))?)$/i.test(raw)) return 'Aluminum Sulfate';
  return raw;
}

function amountLine(step) {
  let html = esc(step.amountMain || '');
  if (step.amountAlso) html += ` <span class="gray">(${esc(step.amountAlso)})</span>`;
  return html;
}

function liquidLabel() {
  return 'Liquid chlorine (sodium hypochlorite) ' + PoolCalc.chlorineSpec(chlorinePercent()).label;
}
function productSelectHtml() {
  const opts = [
    ['hth', 'HTH Pool Care Shock Advanced (cal-hypo 56.44%, 1 lb bag)'],
    ['liquid', liquidLabel()],
    ['cal65', 'Calcium hypochlorite (cal-hypo) 65%'],
    ['cal73', 'Calcium hypochlorite (cal-hypo) 73%'],
    ['dichlor', 'Dichlor 56%']
  ];
  return `<select id="shockprod" aria-label="Shock product">${opts.map(([v, label]) => `<option value="${v}"${v === shockProduct ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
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
function shockAdviceNow() {
  return PoolCalc.shockAdvice(read(), shockProduct);
}
function joinPhrases(parts) {
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] + ', and ' + parts[1];
  return parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1];
}
function lbsAmt(lb) {
  const r = Math.round(lb * 10) / 10;
  const num = Math.abs(r - Math.round(r)) < 0.05 ? String(Math.round(r)) : r.toFixed(1);
  return num + (Math.abs(+num - 1) < 0.05 ? ' lb' : ' lbs');
}
function ozAmt(oz) {
  const r = Math.round(oz * 10) / 10;
  return (Math.abs(r - Math.round(r)) < 0.05 ? String(Math.round(r)) : r.toFixed(1)) + ' oz';
}
function levelCupsText(cups) {
  const c = PoolCalc.roundQuarter(cups);
  const whole = Math.floor(c + 1e-9);
  const rem = Math.round((c - whole) * 4);
  const parts = ['', '1/4', '1/2', '3/4'];
  let label;
  let n = c;
  if (rem === 4) { label = String(whole + 1); n = whole + 1; }
  else if (rem === 0) label = String(whole);
  else if (whole === 0) label = parts[rem];
  else label = whole + ' ' + parts[rem];
  return label + (Math.abs(n - 1) < 0.001 ? ' level cup' : ' level cups');
}
function bagsAmt(n) {
  const num = Math.round(n * 10) / 10;
  const shown = Math.abs(num - Math.round(num)) < 0.05 ? String(Math.round(num)) : String(num);
  return shown + (Math.abs(num - 1) < 0.05 ? ' bag' : ' bags');
}
function bagAmountText(bags, pounds, cups, ounces) {
  return bagsAmt(bags) + ' (' + lbsAmt(pounds) + ' / approx. ' + levelCupsText(cups) + ' / ' + ozAmt(ounces) + ')';
}
function shockAmountText(advice) {
  const dose = advice.dose || {};
  const product = advice.product || {};
  if (product.bags && dose.bags) {
    return bagAmountText(dose.bags, dose.pounds, dose.cups, dose.ounces);
  }
  if (product.liquid) {
    let s = dose.amountMain || '';
    if (dose.amountAlso) s += ' (' + dose.amountAlso + ')';
    if (dose.gray) s += (s ? ' / ' : '') + dose.gray;
    return s;
  }
  if (product.granular && dose.pounds) {
    return lbsAmt(dose.pounds) + ' (approx. ' + levelCupsText(dose.cups) + ' / ' + ozAmt(dose.ounces) + ')';
  }
  return doseLabel(dose);
}
function calculatedShockAmountText(advice) {
  const dose = advice.dose || {};
  if (!(dose.calculatedBags > 0)) return '';
  return bagAmountText(dose.calculatedBags, dose.calculatedPounds, dose.calculatedCups, dose.calculatedOunces);
}
function bagOpenNote(advice) {
  const dose = (advice && advice.dose) || {};
  if (!(dose.bags > 0)) return '';
  const calculated = dose.calculatedBags != null ? dose.calculatedBags : dose.bags;
  if (Math.abs(calculated - dose.bags) < 0.05) {
    return 'Use the whole bag once it is opened. Do not save an opened bag.';
  }
  return 'The calculated dose is ' + bagsAmt(calculated) + '. Round up to ' + bagsAmt(dose.bags) + ', because an opened bag cannot be saved. Use every bag you open.';
}
function shockHasDose(advice) {
  return !!(advice && advice.dose && advice.dose.amountMain && advice.dose.amountMain !== 'None' && (advice.doseIsLabel || advice.ppm > 0 || advice.needed));
}
function phNeedsFix(advice) {
  const ph = advice && advice.ph;
  return !isFinite(ph) || ph < 7.2 || ph > 7.4;
}
function shockStatusHeading(advice) {
  if (advice.needed) return '🔴 Water Status: Shock Required';
  if (advice.fcMissing) return '⚪ Water Status: Free chlorine needed';
  return '🟢 Water Status: Shock Not Required';
}
function shockStatusSentence(advice) {
  const target = PoolCalc.ppmText(advice.target);
  if (advice.needed) {
    const parts = [];
    if (advice.reasons && advice.reasons.cloudy) parts.push('Your water is marked cloudy/green');
    if (advice.reasons && advice.reasons.cc) parts.push('Combined Chlorine is high (' + PoolCalc.ppmText(advice.cc) + ' ppm)');
    if (advice.fcAssumed) parts.push('Free chlorine was left blank, so it is counted as 0 ppm');
    else if (advice.reasons && advice.reasons.fcNearZero) parts.push('Free chlorine is near 0 (' + PoolCalc.ppmText(advice.fc) + ' ppm)');
    const lead = parts.length ? joinPhrases(parts) + '. ' : '';
    return lead + 'Your target shock level is ' + target + ' ppm.';
  }
  if (advice.fcMissing) return 'Enter a free chlorine reading to see if shock is recommended, and how much to add.';
  if (advice.cloudy && !(advice.ppm > 0)) {
    return 'Your water is marked cloudy/green, but free chlorine is already at the shock level (' + target + ' ppm).';
  }
  let s = 'These readings do not call for a shock.';
  if (shockHasDose(advice)) s += ' A weekly shock is optional.';
  s += ' Your target shock level is ' + target + ' ppm.';
  return s;
}
function shockStatusHtml(advice) {
  const kind = advice.needed ? 'need' : 'ok';
  const bits = ['<section class="shocksec shockstatus ' + kind + '"><h4>' + shockStatusHeading(advice) + '</h4>'];
  bits.push('<p>' + esc(shockStatusSentence(advice)) + '</p>');
  if (advice.ccLow) bits.push('<div class="warn">Total chlorine is below free chlorine. Check those two readings.</div>');
  bits.push('</section>');
  return bits.join('');
}
function shockNeedHtml(advice) {
  const bits = ['<section class="shocksec"><h4>📦 What You Need</h4><ul class="shockneed">'];
  bits.push('<li><b>Product:</b> ' + productSelectHtml() + '</li>');
  bits.push('<li><b>Amount:</b> <span class="shockamt">' + esc(shockAmountText(advice)) + '</span></li>');
  if (advice.product && advice.product.bags && advice.dose && advice.dose.bags) {
    bits.push('<li><b>Note:</b> ' + esc(bagOpenNote(advice)) + '</li>');
  }
  bits.push('</ul></section>');
  return bits.join('');
}
function shockApplySteps(advice, plan) {
  const product = advice.product || {};
  const steps = [];
  if (phNeedsFix(advice)) {
    steps.push(isFinite(advice.ph)
      ? 'Adjust pH to 7.2–7.4 before shocking. pH is ' + advice.ph + ' right now.'
      : 'Adjust pH to 7.2–7.4 before shocking.');
  }
  steps.push('Wait until evening to add the shock, and ensure your pool pump is running.');
  if (product.direct) {
    steps.push('Do not pre-dissolve the shock, do not mix it with other products, and do not put it in a floater or feeder. (Note: Trichlor tablets are for daily maintenance, not for shocking.)');
    steps.push('Broadcast (scatter) the granules over a wide area in the deepest part of the pool.');
    steps.push('Brush any granules that settle on the bottom until they are fully dissolved.');
  } else if (product.mps) {
    steps.push('Do not mix it with other products. (Note: Trichlor tablets are for daily maintenance, not for shocking.)');
    steps.push('Follow the label. Pre-dissolve the granules in a bucket of pool water if the label says to, then pour slowly around the pool.');
    steps.push('Non-chlorine shock does not raise free chlorine. Keep a chlorine residual for sanitizing.');
  } else if (product.granular) {
    steps.push('Do not mix it with other products. (Note: Trichlor tablets are for daily maintenance, not for shocking.)');
    steps.push('Pre-dissolve the granules in a bucket of pool water.');
    steps.push('Pour slowly around the pool.');
  } else {
    steps.push('Do not mix it with other products. (Note: Trichlor tablets are for daily maintenance, not for shocking.)');
    steps.push('Pour slowly around the pool.');
  }
  if (plan && plan.steps && plan.steps.some(s => s.key === 'h2o2')) {
    steps.push('Keep shock and peroxide hours apart.');
  }
  return steps;
}
function shockApplyHtml(advice, plan) {
  return '<section class="shocksec"><h4>🛠️ How to Apply</h4><ol class="shockhow">' +
    shockApplySteps(advice, plan).map(s => '<li>' + esc(s) + '</li>').join('') +
    '</ol></section>';
}
function nextChemName(step) {
  if (!step) return 'the next chemical';
  if (step.key === 'alum') return 'Aluminum Sulfate';
  if (step.key === 'h2o2') return 'hydrogen peroxide';
  if (step.key === 'cya' && step.info) return 'the drain and refill';
  if (step.key === 'fc' && step.info) return 'more chlorine';
  return step.chemical || 'the next chemical';
}
function shockNextFollow(advice, plan, optional) {
  const swimMax = (advice.product && advice.product.swimMax) || 4;
  if (!optional && plan && plan.steps) {
    const i = plan.steps.findIndex(s => s.key === 'shock');
    const next = i >= 0 ? plan.steps[i + 1] : null;
    if (next && next.key === 'alum') {
      return 'If the water is still cloudy: You may need to add Aluminum Sulfate. Wait to see your new test results before adding this.';
    }
    if (next) return 'Wait until you retest before adding ' + nextChemName(next) + '.';
  }
  return 'Swim only when free chlorine is back at or below ' + swimMax + ' ppm.';
}
function shockNextHtml(advice, plan, optional) {
  return '<section class="shocksec"><h4>⏱️ Next Steps</h4><ul class="shocknext">' +
    '<li>Keep the pump running and wait at least 4 hours.</li>' +
    '<li>Retest your water.</li>' +
    '<li>' + esc(shockNextFollow(advice, plan, optional)) + '</li>' +
    '</ul></section>';
}
function shockMathHtml(advice) {
  const bits = ['<details class="shockmath"' + (shockMathOpen ? ' open' : '') + '><summary>Math &amp; chemistry details</summary><div class="why">'];
  bits.push(targetLine(advice));
  if (!advice.fcMissing && (advice.doseIsLabel || advice.ppm > 0)) {
    if (!advice.doseIsLabel && advice.ppm > 0) bits.push('<p>' + esc(raiseExplain(advice)) + '</p>');
    if (advice.doseIsLabel) bits.push('<p>This is the bag\'s weekly dose: 1 lb (1 bag) per 13,500 gallons, about ' + esc(PoolCalc.ppmText(advice.dosePpm)) + ' ppm free chlorine.</p>');
    else if (advice.labelDose) bits.push('<p>The bag\'s weekly dose for this pool is ' + esc(advice.labelDose.amountMain) + ' (' + esc(advice.labelDose.amountAlso) + '). That is 1 lb per 13,500 gallons, about ' + esc(PoolCalc.ppmText(advice.labelPpm)) + ' ppm.</p>');
    const calculated = calculatedShockAmountText(advice);
    if (calculated) bits.push('<p>Calculated dose: ' + esc(calculated) + '.</p>');
    bits.push(sideEffect(advice.product, advice.dosePpm != null ? advice.dosePpm : advice.ppm, advice));
  }
  if (advice.half) bits.push('<p>The half-dose checkbox does not change this shock estimate.</p>');
  bits.push('</div></details>');
  return bits.join('');
}
function shockSectionsHtml(advice, plan, optional) {
  const bits = [shockStatusHtml(advice)];
  if (advice.fcMissing && !advice.needed) return bits.join('');
  if (shockHasDose(advice) || advice.needed) {
    bits.push(shockNeedHtml(advice));
    bits.push(shockApplyHtml(advice, plan));
    bits.push(shockNextHtml(advice, plan, optional));
  } else if (!advice.needed) {
    bits.push(shockNextHtml(advice, plan, optional));
  }
  return bits.join('');
}
function markControls(stepKey, bagsFirst, bags, amount) {
  if (bagsFirst) {
    const n = bags || 1;
    return '<div class="markrow"><div class="bagstep"><button type="button" class="sm" data-bag="-1" data-step="' + stepKey + '" aria-label="Fewer bags">−</button><input data-bags="' + stepKey + '" inputmode="decimal" value="' + esc(String(n)) + '" aria-label="Bags added"><button type="button" class="sm" data-bag="1" data-step="' + stepKey + '" aria-label="More bags">+</button><span class="bagword">' + bagWord(n) + '</span></div><button type="button" class="ghost markbtn" data-mark="' + stepKey + '">Mark added</button></div>';
  }
  return '<div class="markrow"><input class="amtin" data-amt="' + stepKey + '" value="' + esc(amount) + '" aria-label="Amount added"><button type="button" class="ghost markbtn" data-mark="' + stepKey + '">Mark added</button></div>';
}
function optionalShockHtml(advice, plan) {
  const bits = ['<details id="shockcalc"' + (shockDetailsOpen ? ' open' : '') + '><summary>' + (advice.fcMissing && !advice.needed ? 'Shock calculator' : 'Optional weekly shock') + '</summary>'];
  bits.push('<div class="shockstep">');
  bits.push(shockSectionsHtml(advice, plan, true));
  if (!advice.needed && shockHasDose(advice)) {
    const added = sinceLastTest().find(item => item.kind === 'chem' && item.chem && item.chem.stepKey === 'shock');
    if (added) bits.push('<p class="added">Added at ' + esc(clock(added.at)) + '</p>');
    else if (advice.product.bags) bits.push(markControls('opt', true, advice.dose.bags || 1, ''));
    else bits.push(markControls('opt', false, 0, doseLabel(advice.dose)));
  }
  bits.push(shockMathHtml(advice));
  bits.push('</div></details>');
  return bits.join('');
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
    return chemDisplayName(item.chem.name) === chemDisplayName(name) && item.chem.amount === amount;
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
  const name = chemDisplayName(item.chem && item.chem.name || '');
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
  const open = $('shockcalc');
  if (open) shockDetailsOpen = open.open;
  const math = document.querySelector('#steps details.shockmath');
  if (math) shockMathOpen = math.open;
  const plan = PoolCalc.build(read());
  const advice = shockAdviceNow();
  const names = {fc: 'Free chlorine', ph: 'pH', ta: 'Alkalinity', cya: 'CYA', th: 'Hardness'};
  const vals = {fc: plan.readings.fc, ph: plan.readings.ph, ta: plan.readings.ta, cya: plan.readings.cya, th: plan.readings.th};
  $('pills').innerHTML = Object.keys(names).map(k => {
    const v = vals[k];
    const shown = isFinite(v) ? v : '—';
    return `<div class="pill"><span>${names[k]} <b>${esc(shown)}</b></span>${tag(plan.status[k])}</div>`;
  }).join('');
  renderPads(plan);
  renderNotes(plan);
  $('showall').textContent = showAllOpen ? 'Hide all solutions & recommendations' : 'Show all solutions & recommendations';
  let aim = `Chlorine target for this CYA: ${plan.aim.target} ppm (aim ${plan.aim.range}).`;
  if (plan.aim.warn) aim += ' CYA is above 50, so chlorine gets weak. Drain and dilute CYA back to 30–50 ppm when you can.';
  if (plan.combined != null) aim += ` Combined chlorine is about ${plan.combined} ppm (total minus free).`;
  $('aim').textContent = aim;
  const hard = plan.status.th === 'low' || plan.status.th === 'high'
    ? ' Hardness is out of range. This plan does not dose it. If you add calcium increaser yourself, keep it at least 4 hours away from these chemicals.'
    : '';
  const intro = `<div class="pre">Run the pump at least 30 minutes before the first chemical (1–2 hours is ideal). Add one chemical at a time and retest before the next step. Never mix acid with chlorine or baking soda.${hard}</div>`;
  shownSteps = plan.steps;
  if (!plan.steps.length) {
    $('steps').innerHTML = intro + '<p>These readings are in range, and the water is not marked cloudy. No chemical dose right now. Keep the pump on its normal schedule and test again in a few days.</p>' + optionalShockHtml(advice, plan);
    renderSince();
    return;
  }
  $('steps').innerHTML = intro + plan.steps.map(step => {
    const pausedClass = step.paused ? ' paused' : '';
    if (step.key === 'shock') {
      const bits = [`<div class="step shockstep${pausedClass}"><p class="priority">Priority ${step.n}</p><h3>${step.n}. ${esc(step.title)}</h3>`];
      if (step.hold) bits.push(`<div class="hold">${esc(step.hold)}</div>`);
      bits.push(shockSectionsHtml(advice, plan, false));
      if (!step.paused) {
        const added = addedSince(step);
        if (added) bits.push(`<p class="added">Added at ${esc(clock(added.at))}</p>`);
        else if (step.bagsFirst) bits.push(markControls(String(step.n), true, step.bags || 1, ''));
        else bits.push(markControls(String(step.n), false, 0, doseLabel(step)));
      }
      bits.push(shockMathHtml(advice));
      bits.push('</div>');
      return bits.join('');
    }
    const bits = [`<div class="step${pausedClass}"><p class="priority">Priority ${step.n}</p><h3>${step.n}. ${esc(step.title)}</h3>`];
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
    if (step.why) bits.push(`<p class="why"><b>Why.</b> ${esc(step.why)}</p>`);
    bits.push(`<p><b>How.</b> ${esc(step.how)}</p>`);
    if (!step.info && !step.paused) {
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
  }).join('') + (plan.steps.some(s => s.key === 'shock') ? '' : optionalShockHtml(advice, plan));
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
    const doses = (item.plan || []).map(p => `${p.n}. ${esc(chemDisplayName(p.chemical))} ${esc(p.amount)}`).join('<br>');
    const via = item.scanned ? ' · scanned' : '';
    const sourceLabel = item.testSource === 'accublue' ? 'Leslie\'s AccuBlue' : item.testSource === 'drop' ? 'Liquid Drop Kit' : 'Test Strip';
    const thumb = item.hasPhoto ? `<button type="button" class="stripthumb" data-photo="${esc(item.id)}" aria-label="View scanned strip"><img alt="Scanned test strip"></button>` : '';
    return `<div class="hist"><b>${esc(when)}</b>${via} · ${esc(sourceLabel)}<br>FC ${esc(r.fc)} · pH ${esc(r.ph)} · TA ${esc(r.ta)} · CYA ${esc(r.cya)} · TH ${esc(r.th)}${r.cloudy ? ' · cloudy' : ''}<div class="gray">${doses || 'No dose'}</div>${thumb}<button type="button" class="delbtn" data-del="${esc(item.id)}">${trash} Delete</button></div>`;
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
    testSource: input.testSource || 'strip',
    taAdjusted: !!input.taAdjusted,
    plan: snapshotPlan(plan)
  });
  render();
  renderHist();
}

let planPointer = false;
$('form').addEventListener('input', () => { syncStrength(); syncSource(); saveSettings(); render(); });
$('form').addEventListener('change', () => {
  syncStrength();
  syncSource();
  saveSettings();
  if (planPointer || resultsPointer) return;
  const active = document.activeElement;
  if (active && !$('form').contains(active)) return;
  render();
});
$('showall').addEventListener('click', () => {
  showAllOpen = !showAllOpen;
  if (showAllOpen) openPads = {fc: true, ph: true, ta: true, th: true, cya: true};
  else openPads = {};
  render();
  if (showAllOpen && $('plan') && $('plan').scrollIntoView) $('plan').scrollIntoView({block: 'start'});
});
$('pads').addEventListener('click', e => {
  const btn = e.target.closest('[data-padtoggle]');
  if (!btn) return;
  const key = btn.dataset.padtoggle;
  openPads[key] = !openPads[key];
  if (!openPads[key]) showAllOpen = false;
  render();
});
let resultsPointer = false;
$('plan').addEventListener('pointerdown', () => { planPointer = true; });
$('meters').addEventListener('pointerdown', () => { resultsPointer = true; });
document.addEventListener('pointerup', () => { planPointer = false; resultsPointer = false; });
document.addEventListener('pointercancel', () => { planPointer = false; resultsPointer = false; });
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
  if (b.dataset.mark === 'opt') {
    const advice = shockAdviceNow();
    let amount = '';
    if (advice.product.bags) {
      const input = $('steps').querySelector('[data-bags="opt"]');
      const n = input ? parseFloat(input.value) : NaN;
      if (!isFinite(n) || n <= 0) return;
      amount = bagText(n);
    } else {
      const input = $('steps').querySelector('[data-amt="opt"]');
      amount = input ? input.value.trim() : '';
      if (!amount) return;
    }
    logChem(advice.product.name, amount, 'shock');
    return;
  }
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
$('plan').addEventListener('change', e => {
  if (e.target.id !== 'shockprod') return;
  shockProduct = e.target.value;
  shockChosen = true;
  saveSettings();
  render();
});
$('plan').addEventListener('toggle', e => {
  if (e.target.id === 'shockcalc') shockDetailsOpen = e.target.open;
  if (e.target.classList && e.target.classList.contains('shockmath')) shockMathOpen = e.target.open;
}, true);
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
const STRIP_DEFAULT = '5';
const STRIP_MIGRATED = 'pool_strip_5pad';
function stripType() { return PoolScan.STRIPS[$('striptype').value] || PoolScan.STRIPS[STRIP_DEFAULT]; }
function rememberStrip() { localStorage.setItem(STRIP_KEY, $('striptype').value); }
function loadStrip() {
  let id = localStorage.getItem(STRIP_KEY);
  if (!localStorage.getItem(STRIP_MIGRATED)) {
    if (!id || id === '6') id = STRIP_DEFAULT;
    if (id && PoolScan.STRIPS[id]) localStorage.setItem(STRIP_KEY, id);
    localStorage.setItem(STRIP_MIGRATED, '1');
  }
  if (id && PoolScan.STRIPS[id]) $('striptype').value = id;
  else $('striptype').value = STRIP_DEFAULT;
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
  const quality = PoolScan.assessScan ? PoolScan.assessScan(hits) : {warnings: []};
  const warnHtml = (quality.warnings || []).map(text => `<div class="warn scanwarn">${esc(text)}</div>`).join('');
  const stripId = $('striptype').value || '5';
  const rows = hits.map(h => {
    const low = h.confidence === 'low';
    const issues = h.quality && h.quality.issues && h.quality.issues.length ? h.quality.issues.join(', ') : '';
    const rgb = h.rgb || PoolScan.swatchFor(h.field, h.value);
    return `<div class="scanpad"><label class="padrow"><span class="scanswatch" style="background:rgb(${rgb[0]},${rgb[1]},${rgb[2]})"></span><span>${esc(h.label)}</span><input class="${low ? 'conf-low' : ''}" data-read="${esc(h.field)}" inputmode="decimal" value="${esc(h.value)}"><span class="tag ${low ? 'low' : 'ok'}">${low ? 'Check' : h.confidence}</span></label><div class="scanadj"><button type="button" class="sm" data-scanstep="-1" data-field="${esc(h.field)}" aria-label="Lower ${esc(h.label)}">−</button><button type="button" class="sm" data-scanstep="1" data-field="${esc(h.field)}" aria-label="Raise ${esc(h.label)}">+</button><span class="muted">Tap to adjust this pad</span></div>${low ? '<p class="warn">Low confidence. Check or edit this pad.</p>' : ''}${issues ? '<p class="warn">This pad looks ' + esc(issues) + '. Tap − or + to correct it.</p>' : ''}</div>`;
  }).join('');
  $('scanreview').hidden = false;
  $('scanreview').innerHTML = warnHtml + rows + '<p class="muted">Tap − or + to step a pad through the chart values, or type the number. Bromine is shown when the strip has that pad. Pool Care does not dose bromine.</p>';
  $('scanuse').hidden = false;
  scanView.stripId = stripId;
}
function readCanvasImage() {
  const canvas = $('scancanvas');
  const ctx = canvas.getContext('2d');
  if (scanView && scanView.image) ctx.drawImage(scanView.image, 0, 0, canvas.width, canvas.height);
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
  const frameCanvas = $('scancanvas');
  frameCanvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const frame = frameCanvas.getContext('2d').getImageData(0, 0, w, h);
  const found = PoolScan.findStrip(frame.data, w, h);
  if (found && found.reliable) {
    scanMarks = found.ends;
    if (PoolScan.STRIPS[String(found.padCount)]) $('striptype').value = String(found.padCount);
  } else if (found && String(found.padCount) === $('striptype').value) {
    scanMarks = found.ends;
  }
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
$('scanreview').addEventListener('click', e => {
  const btn = e.target.closest('[data-scanstep]');
  if (!btn) return;
  const field = btn.dataset.field;
  const input = $('scanreview').querySelector('[data-read="' + field + '"]');
  if (!input) return;
  const next = PoolScan.stepChartValue($('striptype').value || '5', field, +input.value, Number(btn.dataset.scanstep));
  input.value = String(next);
  const swatch = btn.closest('.scanpad') && btn.closest('.scanpad').querySelector('.scanswatch');
  if (swatch && PoolScan.swatchFor) {
    const rgb = PoolScan.swatchFor(field, next);
    swatch.style.background = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
  }
});
$('scanreview').addEventListener('input', e => {
  const input = e.target.closest('[data-read]');
  if (!input) return;
  const swatch = input.closest('.scanpad') && input.closest('.scanpad').querySelector('.scanswatch');
  if (swatch && PoolScan.swatchFor) {
    const rgb = PoolScan.swatchFor(input.dataset.read, +input.value);
    swatch.style.background = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
  }
});
$('scanuse').addEventListener('click', async () => {
  $('scanreview').querySelectorAll('[data-read]').forEach(input => {
    const field = input.dataset.read;
    if (field === 'br' || !$(field)) return;
    const v = input.value.trim();
    if (v === '') return;
    $(field).value = v;
  });
  $('source').value = 'strip';
  syncSource();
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
syncSource();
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
