// Pool dose math. Amounts are for 20,000 gallons, then scaled by volume/20000.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const BASE = 20000;
  const CUP_FLOZ = 8;
  const CUPS_PER_GAL = 16;
  const DENSITY = {soda: 2.1, borax: 2.3, alum: 2.0, cya: 2.0};

  function roundQuarter(n) {
    if (!isFinite(n) || n <= 0) return 0;
    const q = n * 4;
    // Exactly halfway rounds down so 63 fl oz (7.875 cups) shows as 7 3/4 cups.
    const nearest = Math.floor(q + 0.5 - 1e-8);
    return nearest / 4;
  }

  function fracCups(n) {
    const c = roundQuarter(n);
    const whole = Math.floor(c + 1e-9);
    const rem = Math.round((c - whole) * 4);
    const parts = ['', '1/4', '1/2', '3/4'];
    if (rem === 4) return String(whole + 1);
    if (rem === 0) return String(whole);
    if (whole === 0) return parts[rem];
    return whole + ' ' + parts[rem];
  }

  function cupWords(cups) {
    const c = roundQuarter(cups);
    if (c === 0) return '0 cups';
    const label = fracCups(c);
    return label + (c === 1 ? ' cup' : ' cups');
  }

  function volumeText(cups) {
    const c = roundQuarter(cups);
    const cupsOnly = cupWords(c);
    if (c + 1e-9 < CUPS_PER_GAL) return {main: cupsOnly, also: ''};
    const gals = Math.floor((c + 1e-9) / CUPS_PER_GAL);
    const rem = roundQuarter(c - gals * CUPS_PER_GAL);
    const gal = gals + ' gal' + (rem > 0 ? ' + ' + cupWords(rem) : '');
    return {main: cupsOnly, also: gal};
  }

  function lbText(lb) {
    const rounded = Math.round(lb * 10) / 10;
    const txt = (Math.abs(rounded - Math.round(rounded)) < 0.05 ? String(Math.round(rounded)) : rounded.toFixed(1)) + ' lb';
    return txt;
  }

  function ozText(oz) {
    const rounded = Math.round(oz * 10) / 10;
    return (Math.abs(rounded - Math.round(rounded)) < 0.05 ? String(Math.round(rounded)) : rounded.toFixed(1)) + ' oz';
  }

  function powderAmount(lb) {
    const cups = lb * (arguments.length > 1 ? arguments[1] : 1);
    return {lb: lb, cups: cups};
  }

  function scaleOf(volume, half) {
    const g = Math.max(0, +volume || 0);
    return (g / BASE) * (half ? 0.5 : 1);
  }

  function fcAim(cya) {
    const c = +cya;
    if (!isFinite(c)) return {target: 3, range: '2–4', warn: false, scaled: false};
    if (c > 50) {
      // About 7.5% of CYA, rounded to a whole ppm, and never below the old 5 ppm floor.
      const target = Math.max(5, Math.round(c * 0.075));
      return {target: target, range: 'about ' + target, warn: true, scaled: true};
    }
    if (c >= 41) return {target: 4, range: '3–5', warn: false, scaled: false};
    return {target: 3, range: '2–4', warn: false, scaled: false};
  }

  function band(value, lo, hi) {
    if (value == null || value === '' || !isFinite(+value)) return 'none';
    const n = +value;
    if (n < lo) return 'low';
    if (n > hi) return 'high';
    return 'ok';
  }

  function fcBand(fc, cya) {
    if (fc == null || fc === '' || !isFinite(+fc)) return 'none';
    const n = +fc;
    const aim = fcAim(cya);
    if (n > 10) return 'high';
    if (aim.scaled) {
      if (n < aim.target - 0.5) return 'low';
      if (n > aim.target + 2) return 'high';
      return 'ok';
    }
    const lo = aim.target <= 3 ? 2 : 3;
    const hi = aim.target <= 3 ? 4 : 5;
    return band(n, lo, hi);
  }

  function statuses(r) {
    const ta = r && r.taForDose != null && isFinite(+r.taForDose) ? r.taForDose : (r && r.ta);
    return {
      fc: fcBand(r && r.fc, r && r.cya),
      ph: band(r && r.ph, 7.2, 7.6),
      ta: band(ta, 80, 120),
      cya: band(r && r.cya, 30, 50),
      th: band(r && r.th, 200, 400)
    };
  }

  function testSourceOf(input) {
    const s = input && input.testSource;
    if (s === 'accublue' || s === 'drop' || s === 'strip') return s;
    return 'strip';
  }

  function taAdjustedOf(input, source) {
    if (source !== 'accublue') return false;
    if (input && input.taAdjusted === false) return false;
    return true;
  }

  function rawTaFromAdjusted(ta, cya) {
    if (!isFinite(+ta) || !isFinite(+cya)) return NaN;
    return Math.round(+ta + (+cya) / 3);
  }

  function sourceNotes(r) {
    const notes = [];
    const source = r.testSource || 'strip';
    if (source === 'accublue' && r.taAdjusted && isFinite(r.taEntered) && isFinite(r.cya)) {
      notes.push({
        kind: 'info',
        text: 'Leslie\'s TA ' + r.taEntered + ' is CYA-adjusted. Estimated raw TA is ' + r.taEntered + ' + ' + r.cya + '/3 = ' + r.taForDose + ' ppm. Doses use the raw TA.'
      });
    }
    if (source === 'accublue' && isFinite(r.fc) && r.fc >= 15) {
      notes.push({kind: 'warn', text: 'Leslie\'s AccuBlue free chlorine tops out at 15 ppm. The actual value may be higher.'});
    }
    if (source === 'accublue' && isFinite(r.cya) && r.cya >= 150) {
      notes.push({kind: 'warn', text: 'Leslie\'s AccuBlue CYA tops out at 150 ppm. The actual value may be higher.'});
    }
    if (source === 'strip' && isFinite(r.fc) && r.fc >= 10) {
      notes.push({kind: 'warn', text: 'This test strip\'s free chlorine pad tops out at 10 ppm. The actual value may be higher.'});
    }
    if (source === 'strip' && isFinite(r.cya) && r.cya >= 150) {
      notes.push({kind: 'warn', text: 'This test strip\'s CYA pad tops out at 150 ppm. The actual value may be higher.'});
    }
    if (isFinite(r.fc) && r.fc > 10) {
      notes.push({kind: 'warn', text: 'Free chlorine is over 10 ppm. pH and Total Alkalinity readings are unreliable above 10 ppm chlorine. Hold off on pH and alkalinity chemicals until chlorine drops below 10 ppm and you retest.'});
    }
    if (source === 'strip' && isFinite(r.fc) && r.fc === 0) {
      notes.push({kind: 'info', text: 'If you recently shocked, mix pool water 50/50 with plain tap water and dip a fresh strip. If chlorine appears, the pad was bleached white, not truly zero.'});
    }
    if (isFinite(r.cya) && r.cya > 50) {
      notes.push({kind: 'info', text: 'CYA is above 50 ppm, so the chlorine target is scaled to about ' + fcAim(r.cya).target + ' ppm. Draining and diluting CYA back to 30–50 ppm is the real fix.'});
    }
    return notes;
  }

  function closeEnough(r, aim) {
    const ta = r.taForDose != null && isFinite(+r.taForDose) ? +r.taForDose : +r.ta;
    const ph = +r.ph, fc = +r.fc;
    return ta >= 70 && ta <= 140 && ph >= 7.0 && ph <= 7.8 && fc >= 1 && fc <= Math.max(5, aim.target + 1);
  }

  function build(input) {
    const volume = Math.max(0, +input.volume || BASE);
    const half = !!input.half;
    const scale = scaleOf(volume, half);
    const chlorine = chlorineSpec(input.strength);
    const testSource = testSourceOf(input);
    const taAdjusted = taAdjustedOf(input, testSource);
    const taEntered = num(input.ta);
    const cyaNow = num(input.cya);
    const taForDose = taAdjusted ? rawTaFromAdjusted(taEntered, cyaNow) : taEntered;
    const r = {
      fc: num(input.fc),
      tc: num(input.tc),
      ph: num(input.ph),
      ta: taEntered,
      taEntered: taEntered,
      taForDose: isFinite(taForDose) ? taForDose : taEntered,
      taAdjusted: taAdjusted,
      cya: cyaNow,
      th: num(input.th),
      cloudy: !!input.cloudy,
      peroxide: !!input.peroxide,
      testSource: testSource
    };
    const aim = fcAim(r.cya);
    const st = statuses(r);
    const taBad = st.ta === 'low' || st.ta === 'high';
    const phBad = st.ph === 'low' || st.ph === 'high';
    const taDose = isFinite(r.taForDose) ? r.taForDose : r.ta;
    const steps = [];
    const notes = sourceNotes(r);

    if (st.ta === 'low') {
      const ppm = 90 - taDose;
      const lb = (ppm / 10) * 3 * scale;
      steps.push(powderStep({
        key: 'ta', title: 'Alkalinity is low', chemical: 'Baking soda',
        lb: lb, density: DENSITY.soda, unit: 'soda',
        why: 'Baking soda raises total alkalinity so pH can hold steady.',
        how: 'Sprinkle it slowly over the pool with the pump running.',
        after: 'Run pump at least 4 hours before retesting and doing the next step.',
        note: 'Target is 90 ppm.'
      }));
    } else if (st.ta === 'high') {
      const ppm = taDose - 110;
      const floz = (ppm / 10) * 52 * scale;
      steps.push(liquidStep({
        key: 'ta', title: 'Alkalinity is high', chemical: 'Muriatic acid (31%)',
        floz: floz,
        why: 'Acid lowers alkalinity and also pulls pH down. Retest before you fix pH.',
        how: 'Pour it slowly into the deep end with the pump running. Never add water to acid. Never mix acid with chlorine or baking soda. Gloves and goggles.',
        after: 'Run pump at least 4 hours before retesting and doing the next step.'
      }));
    }

    if (st.ph === 'low') {
      const lb = ((7.4 - r.ph) / 0.2) * 1.5 * scale;
      const step = powderStep({
        key: 'ph', title: 'pH is low', chemical: 'Borax',
        lb: lb, density: DENSITY.borax, unit: 'borax',
        why: 'Borax raises pH without pushing alkalinity up the way soda ash does.',
        how: 'Dissolve it in a bucket of pool water first, then pour it in with the pump running.',
        after: 'Run pump at least 4 hours before retesting and doing the next step.'
      });
      if (taBad) provisional(step, 'Do after alkalinity is fixed and retested.');
      steps.push(step);
    } else if (st.ph === 'high') {
      const fullCups = ((r.ph - 7.4) / 0.2) * scale;
      // First dose is half of "1 cup per 0.2 above 7.4", and never more than 2 cups at 20,000 gal before scaling.
      const cap = 2 * (volume / BASE) * (half ? 0.5 : 1);
      const cups = Math.min(Math.max(0, fullCups / 2), Math.max(cap, 0));
      const floz = cups * CUP_FLOZ;
      const step = liquidStep({
        key: 'ph', title: 'pH is high', chemical: 'Muriatic acid (31%)',
        floz: floz, cupsExact: cups,
        why: 'A small shot of acid lowers pH. Retest instead of adding a big dose.',
        how: 'Pour it slowly into the deep end with the pump running. Never add water to acid. Never mix acid with chlorine or baking soda. Gloves and goggles.',
        after: 'Run pump at least 4 hours before retesting and doing the next step. Only add more acid if pH is still high.',
        note: 'First dose is about half of 1 cup per 0.2 above 7.4, and not more than 2 cups on a 20,000-gallon pool. 7.8 starts at 1 cup, then retest.'
      });
      if (taBad) provisional(step, 'Do after alkalinity is fixed and retested.');
      steps.push(step);
    }

    if (st.cya === 'low') {
      const oz = ((40 - r.cya) / 10) * 13 * scale;
      const lb = oz / 16;
      const step = powderStep({
        key: 'cya', title: 'Stabilizer (CYA) is low', chemical: 'Cyanuric acid granules',
        lb: lb, density: DENSITY.cya, ounces: oz,
        why: 'CYA is sunscreen for chlorine. Without it, the sun burns free chlorine off in a few hours.',
        how: 'Pre-dissolve the granules in warm water, then pour them in with the pump running. Stabilizer is bought separately, not in the 6-way strip kit.',
        after: 'Run pump at least 24–48 hours before retesting CYA and doing the next step.',
        waitKind: 'cya'
      });
      steps.push(step);
    } else if (st.cya === 'high') {
      const pct = (1 - 40 / r.cya) * 100;
      steps.push({
        key: 'cya', title: 'Stabilizer (CYA) is high', chemical: 'Drain and refill',
        info: true,
        amountMain: Math.round(pct) + '% of the water',
        amountAlso: '',
        gray: 'Replace about ' + Math.round(volume * pct / 100).toLocaleString('en-US') + ' gal, then rebalance.',
        why: 'CYA protects chlorine, but too much CYA makes chlorine weak. No chemical removes it.',
        how: (r.cya > 100 ? 'Do this first. ' : '') + 'Drain and refill until CYA is near 40, then retest and rebalance alkalinity, pH, and chlorine.',
        pumpBefore: 'Run the pump at least 30 minutes before you test.',
        pumpAfter: 'Run pump at least 4 hours before retesting and adding chemicals.',
        warn: r.cya > 50 ? 'Chlorine gets weak at this CYA. Aim near ' + aim.target + ' ppm until you dilute. Draining CYA back to 30–50 ppm is the real fix.' : ''
      });
    }

    if (isFinite(r.fc) && r.fc > 10) {
      steps.push({
        key: 'fc', title: 'Free chlorine is very high', chemical: 'Wait, or hydrogen peroxide',
        info: true,
        amountMain: 'No chlorine dose',
        amountAlso: '',
        gray: 'Sunlight and time will bring it down.',
        why: 'Extra chlorine is already in the water. Adding more will not help. pH and alkalinity readings are unreliable above 10 ppm chlorine.',
        how: 'Leave the cover open if you can, and let the sun work. Hold off on pH and alkalinity chemicals until chlorine is below 10 ppm and you retest. Or use hydrogen peroxide later, never with chlorine.',
        pumpBefore: 'Run the pump at least 30 minutes so the reading is mixed.',
        pumpAfter: 'Run pump at least 4 hours before retesting.'
      });
    } else if (isFinite(r.fc) && r.fc < aim.target) {
      const floz = (aim.target - r.fc) * chlorine.per * scale;
      const step = liquidStep({
        key: 'fc', title: 'Free chlorine is below the CYA target', chemical: 'Liquid chlorine / bleach ' + chlorine.label,
        floz: floz,
        why: 'Liquid chlorine raises free chlorine. CYA decides how much you need: this water is aiming for ' + aim.target + ' ppm (' + aim.range + ').',
        how: 'Add it in the evening. Pour it slowly around the pool with the pump running.',
        after: 'Run pump at least 4 hours before retesting and doing the next step.',
        note: 'Only after alkalinity and pH are OK.'
      });
      if (taBad || phBad) provisional(step, 'Only after TA and pH are OK. Retest, then use this estimate.');
      if (aim.warn) step.warn = ((step.warn ? step.warn + ' ' : '') + 'CYA is above 50, so chlorine gets weak. The target is about ' + aim.target + ' ppm until you dilute. Draining CYA back to 30–50 ppm is the real fix.');
      steps.push(step);
    }

    if (r.cloudy) {
      const lb = 5 * scale;
      const ready = closeEnough(r, aim) && !taBad && !phBad;
      const step = powderStep({
        key: 'alum', title: ready ? 'Water is cloudy' : 'Water is cloudy — later',
        chemical: 'Aluminum Sulfate (alum)',
        lb: lb, density: DENSITY.alum,
        why: 'Aluminum sulfate grabs fine particles and drops them to the floor so you can vacuum them out.',
        how: 'pH should be about 7.0–7.4. Dissolve the aluminum sulfate in a bucket and pour it evenly around the pool. Start around 5 lb on a 20,000-gallon pool (4–6 lb is normal, up to 8 lb if it is very cloudy).',
        after: 'Run the pump 1–2 hours, then turn the pump OFF. Wait at least 8–12 hours before vacuuming to waste, refilling, and rebalancing.',
        waitKind: 'alum'
      });
      if (!ready) provisional(step, 'Fix alkalinity, pH, and chlorine first. Add aluminum sulfate only if it is still cloudy after those retests.');
      steps.push(step);
    }

    if (r.peroxide || (isFinite(r.fc) && r.fc > 10)) {
      steps.push({
        key: 'h2o2', title: 'Hydrogen peroxide', chemical: 'Hydrogen peroxide (12% or 35%)',
        info: true,
        amountMain: 'Follow the bottle',
        amountAlso: '',
        gray: 'No fixed dose. Start very small and retest.',
        why: 'Peroxide can knock down a very high chlorine reading, or bridge a switch away from chlorine. It is not a routine sanitizer here.',
        how: 'Read the label for 12% or 35%. Add a small amount with the pump running. NEVER at the same time as chlorine.',
        pumpBefore: 'Run the pump so the water is mixed.',
        pumpAfter: 'Run pump at least 4 hours before retesting and before any chlorine.'
      });
    }

    applyShockStep(steps, input);
    applySafetyHolds(steps, r);
    steps.forEach((s, i) => { s.n = i + 1; });
    assignWaits(steps, aim);
    return {volume: volume, half: half, scale: scale, strength: chlorine.pct, readings: r, aim: aim, status: st, steps: steps,
      notes: notes, testSource: testSource,
      combined: isFinite(r.fc) && isFinite(r.tc) ? Math.round((r.tc - r.fc) * 10) / 10 : null};
  }

  function pauseStep(step, text) {
    if (!step) return;
    step.paused = true;
    step.provisional = true;
    step.hold = text;
  }

  function applySafetyHolds(steps, r) {
    const majorDrain = isFinite(r.cya) && r.cya > 100;
    const highFc = isFinite(r.fc) && r.fc > 10;
    if (majorDrain) {
      const drainAt = steps.findIndex(s => s.key === 'cya' && s.info);
      if (drainAt > 0) {
        const drain = steps.splice(drainAt, 1)[0];
        steps.unshift(drain);
      }
      steps.forEach(step => {
        if (step.key === 'cya' && step.info) return;
        const sodaOrAcid = step.key === 'ta' || step.key === 'ph';
        const neutralizer = step.key === 'h2o2';
        const chlorine = step.key === 'fc' || step.key === 'shock';
        if (sodaOrAcid || neutralizer || chlorine || step.key === 'alum') {
          pauseStep(step, 'Paused until after drain, refill, and retest. Do not add this to water you are about to drain.');
        }
      });
    }
    if (highFc) {
      steps.forEach(step => {
        if (step.key === 'ta' || step.key === 'ph') {
          pauseStep(step, 'Paused until free chlorine is below 10 ppm and you retest. pH and Total Alkalinity readings are unreliable above 10 ppm chlorine.');
        }
      });
    }
  }

  function chlorineSpec(strength) {
    const s = +strength;
    const pct = isFinite(s) ? Math.min(15, Math.max(1, s)) : 12.5;
    let per = 21 * (12.5 / pct);
    if (Math.abs(pct - 10) < 0.001) per = 26;
    else if (Math.abs(pct - 12.5) < 0.001) per = 21;
    const label = (Math.round(pct * 100) / 100).toString() + '%';
    return {pct: Math.round(pct * 100) / 100, per: per, label: label};
  }

  function num(v) {
    if (v == null || v === '') return NaN;
    const n = +v;
    return isFinite(n) ? n : NaN;
  }

  function provisional(step, text) {
    step.provisional = true;
    step.hold = text;
  }

  function addedName(step) {
    if (!step) return 'the next chemical';
    if (step.key === 'ta') return /baking/i.test(step.chemical) ? 'baking soda' : 'muriatic acid';
    if (step.key === 'ph') return /borax/i.test(step.chemical) ? 'borax' : 'muriatic acid';
    if (step.key === 'cya') return step.info ? 'the drain and refill' : 'stabilizer';
    if (step.key === 'fc') return step.info ? 'more chlorine' : 'liquid chlorine';
    if (step.key === 'shock') return 'shock';
    if (step.key === 'alum') return 'aluminum sulfate';
    if (step.key === 'h2o2') return 'hydrogen peroxide';
    return 'the next chemical';
  }

  function isAcid(step) {
    return !!step && /muriatic/i.test(step.chemical || '');
  }

  // Every gap is at least 4 hours with the pump running. CYA and aluminum sulfate keep their longer waits.
  function assignWaits(steps, aim) {
    const swimAt = aim && aim.target ? aim.target : 3;
    steps.forEach((step, i) => {
      const next = steps[i + 1] || null;
      const wait = describeWait(step, next, steps.length === 1, swimAt);
      step.waitHeadline = wait.headline;
      step.waitDetail = wait.detail;
      step.pumpAfter = wait.headline + '. ' + wait.detail;
    });
  }

  function describeWait(step, next, only, swimAt) {
    if (step.paused) {
      return {
        headline: 'Paused',
        detail: step.hold || 'Hold off until you retest.'
      };
    }
    if (step.key === 'alum') {
      const headline = 'Wait at least 8–12 hours';
      let detail = 'Run the pump 1–2 hours, then turn the pump OFF. Vacuum to waste, refill, and retest before any other chemical.';
      if (next) detail += ' Do that before ' + addedName(next) + '.';
      else detail += (only ? ' This is the only step.' : ' This is the last step.') + ' Do not swim until the water is clear and you have retested.';
      return {headline: headline, detail: detail};
    }
    if (step.waitKind === 'cya') {
      const headline = 'Wait at least 24–48 hours';
      let detail = 'Keep the pump running, then retest CYA.';
      if (next) detail += ' Wait that long before ' + addedName(next) + '. That next amount is an estimate until you retest.';
      else detail += (only ? ' This is the only chemical.' : ' This is the last chemical.') + ' Retest before you swim.';
      return {headline: headline, detail: detail};
    }
    if (step.key === 'cya' && step.info) {
      let detail = 'Run the pump before you retest and before any chemical.';
      if (next) detail += ' That includes ' + addedName(next) + '.';
      return {headline: 'Wait at least 4 hours after refill', detail: detail};
    }
    if (step.key === 'fc' && step.info) {
      if (next && next.key === 'h2o2') {
        return {
          headline: 'Wait at least 4 hours',
          detail: 'Do not add chlorine and hydrogen peroxide together. Keep the pump running before hydrogen peroxide. Retest before you swim.'
        };
      }
      return {
        headline: 'Wait at least 4 hours',
        detail: 'Do not add more chlorine. Keep the pump running, then retest. Swim only when free chlorine is at or below ' + swimAt + ' ppm.'
      };
    }
    if (step.key === 'h2o2') {
      return {
        headline: 'Wait at least 4 hours',
        detail: 'Keep the pump running before you retest, and before any chlorine. Retest before you swim.'
      };
    }
    // Baking soda and borax do not react with each other. Acid, chlorine, and peroxide still wait 4 hours.
    if (next && /baking/i.test(step.chemical || '') && /borax/i.test(next.chemical || '')) {
      return {
        headline: 'Wait about 15–30 minutes',
        detail: 'You can add baking soda and borax in the same session. Keep the pump running, then broadcast the borax separately. Do not mix the dry chemicals in the same bucket. Baking soda also nudges pH up a little. If pH is only a little low, retest first so you do not overshoot.'
      };
    }
    const headline = 'Wait at least 4 hours';
    if (!next) {
      let detail = 'Keep the pump running, then retest before you swim or add anything else.';
      if (step.key === 'shock') detail = 'Keep the pump running, then retest. Swim only when free chlorine is at or below ' + (step.swimMax || 4) + ' ppm.';
      else if (step.key === 'fc') detail = 'Keep the pump running, then retest. Swim only when free chlorine is at or below ' + swimAt + ' ppm.';
      else if (step.key === 'ph') detail = 'Keep the pump running, then retest. Swim only when pH is about 7.2–7.6.';
      else if (isAcid(step)) detail = 'Keep the pump running, then retest alkalinity and pH before you swim or add anything else.';
      const lead = only ? 'This is the only chemical. ' : 'This is the last chemical. ';
      return {headline: headline, detail: lead + detail};
    }
    const name = addedName(next);
    let detail = 'Keep the pump running before adding ' + name + '.';
    if (next.key === 'shock') {
      detail = (isAcid(step) ? 'Do not add acid and shock together. ' : 'Do not add this and shock together. ') + 'Keep the pump running before adding shock.';
    } else if (next.info && next.key === 'cya') detail = 'Keep the pump running, then retest, before you drain and refill.';
    else if (next.info && next.key === 'fc') detail = 'Keep the pump running, then retest. Do not add more chlorine.';
    else if (isAcid(step) && next.key === 'fc' && !next.info) detail = 'Do not add acid and chlorine together. Keep the pump running before adding ' + name + '.';
    else if (/baking/i.test(step.chemical || '') && isAcid(next)) detail = 'Do not add baking soda and acid together. Keep the pump running before adding ' + name + '.';
    else if (isAcid(step) && /borax/i.test(next.chemical || '')) detail = 'Do not add acid and borax together. Keep the pump running before adding ' + name + '.';
    else if (step.key === 'fc' && !step.info) detail = 'Do not add chlorine and ' + name + ' together. Keep the pump running before adding ' + name + '.';
    if (!next.info && (next.key === 'ph' || next.key === 'fc' || next.key === 'alum' || next.provisional)) {
      detail += ' Retest first. That next amount is an estimate until you do.';
    }
    if (next.key === 'alum') detail += ' Add aluminum sulfate only if it is still cloudy.';
    return {headline: headline, detail: detail};
  }

  function powderStep(o) {
    const cups = o.lb * o.density;
    const cupLabel = cupWords(cups);
    let amountMain, amountAlso, gray;
    if (o.unit === 'soda') {
      // 2.1 cups per pound. Under 1 lb the dose is cups. At 1 lb or more it is pounds, with cups beside them.
      amountMain = o.lb < 1 ? cupLabel : lbText(o.lb) + ' (' + cupLabel + ')';
      amountAlso = '';
      gray = 'cups are approximate, level measuring cups';
    } else if (o.unit === 'borax') {
      // 2.3 cups per pound. Cups only.
      amountMain = cupLabel;
      amountAlso = '';
      gray = 'cups are approximate, level measuring cups';
    } else {
      const vol = volumeText(cups);
      const grayBits = [lbText(o.lb)];
      if (o.ounces != null) grayBits.unshift(ozText(o.ounces));
      grayBits.push('cups are approximate, level measuring cups');
      amountMain = vol.main;
      amountAlso = vol.also;
      gray = grayBits.join(' · ');
    }
    return {
      key: o.key, title: o.title, chemical: o.chemical,
      amountMain: amountMain, amountAlso: amountAlso, gray: gray,
      pounds: o.lb, cups: roundQuarter(cups), floz: null,
      why: o.why, how: o.how,
      pumpBefore: 'Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal.',
      pumpWhile: 'Keep pump running.',
      pumpAfter: o.after,
      warn: o.warn || '', note: o.note || '', waitKind: o.waitKind || 'normal'
    };
  }

  // 1 ppm of free chlorine in 20,000 gallons is 2.6688 oz of available chlorine
  // (20,000 gal × 8.34 lb/gal × 16 oz/lb / 1,000,000).
  const LB_PER_GAL = 8.34;
  const AVCL_OZ = BASE * LB_PER_GAL * 16 / 1000000;
  const CH_PER_FC = 0.7;
  const CYA_PER_FC = 0.9;
  const SHOCK_FC_FRACTION = 0.4;
  const SHOCK_FC_MIN = 10;
  const CC_SHOCK_MIN = 0.5;
  const BREAKPOINT_FACTOR = 10;
  const FC_NEAR_ZERO = 1;
  const CUPS_PER_LB = 2;
  // HTH Pool Care Shock Advanced, EPA Reg. No. 1258-1343. The bag photo cuts off the last
  // digit; HTH and the EPA listing give calcium hypochlorite 56.44%.
  const HTH_PCT = 56.44;
  const HTH_GAL_PER_BAG = 13500;

  function ppmRound(n) {
    if (!isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
  }

  function ppmText(n) {
    const r = ppmRound(n);
    if (Math.abs(r - Math.round(r)) < 0.05) return String(Math.round(r));
    return r.toFixed(1);
  }

  function positiveVolume(v) {
    const n = +v;
    if (!isFinite(n) || n <= 0) return BASE;
    return n;
  }

  function flozLabel(floz) {
    const flozShow = Math.round(floz * 10) / 10;
    return (Math.abs(flozShow - Math.round(flozShow)) < 0.05 ? String(Math.round(flozShow)) : flozShow.toFixed(1)) + ' fl oz';
  }

  function bagText(lb) {
    const n = Math.round(lb * 10) / 10;
    const label = Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
    return 'about ' + label + (Math.abs(n - 1) < 0.05 ? ' one-pound bag' : ' one-pound bags');
  }

  function bagHeadline(lb) {
    const n = Math.round(lb * 10) / 10;
    const whole = Math.abs(n - Math.round(n)) < 0.05;
    const num = whole ? String(Math.round(n)) : n.toFixed(1);
    const main = num + (Math.abs(n - 1) < 0.05 ? ' bag' : ' bags');
    let frac = '';
    const halves = Math.round(n * 2) / 2;
    if (!whole && Math.abs(n - halves) < 0.06) {
      const w = Math.floor(halves + 1e-9);
      if (Math.abs(halves - w - 0.5) < 0.01) {
        frac = (w ? String(w) : '') + '½ 1 lb ' + (halves <= 1.01 ? 'bag' : 'bags');
      }
    }
    return {main: main, also: frac ? frac + ' · ' + lbText(lb) : lbText(lb), n: n, partial: !whole};
  }

  function resolveProduct(id, strength) {
    if (id === 'cal65') return dryProduct('cal65', 'Calcium hypochlorite (cal-hypo) 65%', 65, {cal: true, bags: true});
    if (id === 'cal73') return dryProduct('cal73', 'Calcium hypochlorite (cal-hypo) 73%', 73, {cal: true, bags: true});
    if (id === 'dichlor') return dryProduct('dichlor', 'Dichlor 56%', 56, {cyaAdd: true, bags: true});
    if (id === 'mps') return {id: 'mps', mps: true, granular: true, name: 'Non-chlorine shock (potassium monopersulfate)'};
    if (id === 'liquid') {
      const spec = chlorineSpec(strength);
      return {id: 'liquid', liquid: true, pct: spec.pct, per: spec.per, name: 'Liquid chlorine (sodium hypochlorite) ' + spec.label};
    }
    return dryProduct('hth', 'HTH Pool Care Shock Advanced (cal-hypo 56.44%, 1 lb bag)', HTH_PCT, {
      cal: true, bags: true, direct: true, noCya: true, swimMax: 4, labelGalPerBag: HTH_GAL_PER_BAG
    });
  }

  function dryProduct(id, name, pct, extra) {
    return Object.assign({
      id: id, granular: true, pct: pct, name: name,
      ozPerPpm: AVCL_OZ / (pct / 100)
    }, extra);
  }

  function liquidAmount(floz) {
    const cups = floz / CUP_FLOZ;
    const vol = volumeText(cups);
    return {
      amountMain: vol.main, amountAlso: vol.also, gray: flozLabel(floz),
      floz: floz, pounds: null, ounces: null, cups: roundQuarter(cups)
    };
  }

  function dryAmount(lb) {
    const cups = lb * CUPS_PER_LB;
    const vol = volumeText(cups);
    const oz = lb * 16;
    return {
      amountMain: vol.main, amountAlso: vol.also,
      gray: [ozText(oz), lbText(lb), bagText(lb), 'cups are approximate, level measuring cups'].join(' · '),
      floz: null, pounds: lb, ounces: oz, cups: roundQuarter(cups)
    };
  }

  function bagAmount(lb) {
    const cups = lb * CUPS_PER_LB;
    const vol = volumeText(cups);
    const bags = bagHeadline(lb);
    const cupBit = vol.main + (vol.also ? ' (' + vol.also + ')' : '');
    return {
      amountMain: bags.main, amountAlso: bags.also,
      gray: [ozText(lb * 16), cupBit, 'cups are approximate, level measuring cups'].join(' · '),
      floz: null, pounds: lb, ounces: lb * 16, cups: roundQuarter(cups),
      bags: bags.n, partialBag: bags.partial
    };
  }

  function wholeBagsToAdd(bags) {
    const n = Math.round((+bags || 0) * 10) / 10;
    if (!(n > 0)) return 0;
    if (Math.abs(n - Math.round(n)) < 0.05) return Math.round(n);
    return Math.ceil(n - 1e-9);
  }

  // Bagged shock cannot be saved once opened, so the amount to add is the next whole bag.
  // Keep the calculated bag, pound, cup, and ounce values for the chemistry details.
  function applyWholeBags(dose) {
    if (!dose || !(dose.bags > 0)) return dose;
    const calculatedBags = dose.bags;
    const applyBags = wholeBagsToAdd(calculatedBags);
    const applied = bagAmount(applyBags);
    return Object.assign({}, applied, {
      calculatedBags: calculatedBags,
      calculatedPounds: dose.pounds,
      calculatedOunces: dose.ounces,
      calculatedCups: dose.cups,
      calculatedAmountMain: dose.amountMain,
      calculatedAmountAlso: dose.amountAlso || '',
      calculatedGray: dose.gray || '',
      partialBag: Math.abs(calculatedBags - applyBags) > 0.05
    });
  }

  function bagCountText(n) {
    const num = Math.round(n * 10) / 10;
    const shown = Math.abs(num - Math.round(num)) < 0.05 ? String(Math.round(num)) : String(num);
    return shown + (Math.abs(num - 1) < 0.05 ? ' bag' : ' bags');
  }

  function bagApplyNote(dose) {
    if (!dose || !(dose.bags > 0)) return '';
    const calculated = dose.calculatedBags != null ? dose.calculatedBags : dose.bags;
    const apply = dose.bags;
    if (Math.abs(calculated - apply) < 0.05) {
      return 'Use the whole bag once it is opened. Do not save an opened bag.';
    }
    return 'The calculated dose is ' + bagCountText(calculated) + '. Round up to ' + bagCountText(apply) + ', because an opened bag cannot be saved. Use every bag you open.';
  }

  function doseAmount(product, ppm, volume) {
    if (!(ppm > 0)) {
      return {amountMain: 'None', amountAlso: '', gray: 'No shock to add.', floz: 0, pounds: 0, ounces: 0, cups: 0, bags: 0};
    }
    const scale = volume / BASE;
    if (product.liquid) return liquidAmount(ppm * product.per * scale);
    if (product.mps) return {amountMain: 'No chlorine dose', amountAlso: '', gray: 'Non-chlorine shock does not raise free chlorine.', floz: 0, pounds: 0, ounces: 0, cups: 0, bags: 0};
    const lb = ppm * product.ozPerPpm * scale / 16;
    return product.bags ? bagAmount(lb) : dryAmount(lb);
  }

  function shockAdvice(input, productId) {
    const volume = positiveVolume(input && input.volume);
    const product = resolveProduct(productId, input && input.strength);
    const fc = num(input && input.fc);
    const tc = num(input && input.tc);
    const cya = num(input && input.cya);
    const ph = num(input && input.ph);
    const th = num(input && input.th);
    const cloudy = !!(input && input.cloudy);
    const half = !!(input && input.half);
    const cyaKnown = isFinite(cya) && cya > 0;
    const target = Math.max(SHOCK_FC_MIN, cyaKnown ? SHOCK_FC_FRACTION * cya : SHOCK_FC_MIN);
    const aim = fcAim(cya);
    const base = {
      volume: volume, product: product, target: target, cya: cya, cyaKnown: cyaKnown,
      aim: aim, ph: ph, th: th, cloudy: cloudy, half: half, fcMissing: !isFinite(fc)
    };
    if (base.fcMissing && !cloudy) return base;
    const fcNow = isFinite(fc) ? fc : 0;
    const cc = isFinite(tc) && isFinite(fc) ? tc - fc : null;
    const fcNearZero = fcNow < FC_NEAR_ZERO;
    const raiseTarget = Math.max(0, target - fcNow);
    const breakpoint = (cc != null && cc >= CC_SHOCK_MIN) ? BREAKPOINT_FACTOR * cc : 0;
    const ppm = Math.max(raiseTarget, breakpoint);
    const reasons = {cc: cc != null && cc >= CC_SHOCK_MIN, cloudy: cloudy, fcNearZero: fcNearZero};
    const needed = (reasons.cc || reasons.cloudy || reasons.fcNearZero) && ppm > 0;
    const chemDose = doseAmount(product, ppm, volume);
    let dose = chemDose;
    let doseIsLabel = false;
    let dosePpm = ppm;
    let labelDose = null;
    let labelPpm = null;
    if (product.labelGalPerBag && product.ozPerPpm) {
      const labelLb = volume / product.labelGalPerBag;
      const scale = volume / BASE;
      labelPpm = (labelLb * 16) / (product.ozPerPpm * scale);
      labelDose = bagAmount(labelLb);
      if (!needed && ppm > 0) {
        dose = labelDose;
        doseIsLabel = true;
        dosePpm = labelPpm;
      }
    }
    if (product.bags) dose = applyWholeBags(dose);
    return Object.assign(base, {
      fc: fcNow, cc: cc, fcNearZero: fcNearZero, fcAssumed: base.fcMissing, raiseTarget: raiseTarget, breakpoint: breakpoint,
      ppm: ppm, reasons: reasons, needed: needed, dose: dose, dosePpm: dosePpm, doseIsLabel: doseIsLabel,
      labelDose: labelDose, labelPpm: labelPpm, ccLow: cc != null && cc < 0
    });
  }

  function shockPlanStep(shock) {
    const d = shock.dose;
    const why = [];
    if (shock.fcAssumed) why.push('Free chlorine was left blank, so this counts it as 0.');
    if (shock.reasons && shock.reasons.fcNearZero) why.push('Free chlorine is near 0.');
    if (shock.reasons && shock.reasons.cc) why.push('Combined chlorine is ' + ppmText(shock.cc) + ' ppm.');
    if (shock.reasons && shock.reasons.cloudy) why.push('The water is cloudy or green.');
    const direct = !!(shock.product && shock.product.direct);
    return {
      key: 'shock',
      title: 'Shock is needed',
      chemical: shock.product.name,
      amountMain: d.amountMain,
      amountAlso: d.amountAlso || '',
      gray: d.gray || '',
      bagsFirst: !!(shock.product && shock.product.bags),
      bags: d.bags || 0,
      why: why.join(' '),
      how: direct
        ? 'Add it in the evening, with the pump running. Broadcast it over a wide area in the deepest part of the pool. Do not pre-dissolve it. Do not mix it with other products, and do not put it in a floater or feeder. Brush any granules that settle until they dissolve.'
        : (shock.product.granular
          ? 'Add it in the evening with the pump running. Pre-dissolve the granules in a bucket of pool water, then pour that in. Do not mix it with other products.'
          : 'Add it in the evening. Pour it slowly around the pool with the pump running. Do not mix it with other products.'),
      pumpBefore: 'Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal.',
      pumpWhile: 'Keep pump running.',
      note: shock.product && shock.product.bags ? bagApplyNote(d) : '',
      swimMax: shock.product.swimMax || 4,
      warn: '',
      waitKind: 'normal'
    };
  }

  function applyShockStep(steps, input) {
    const shock = shockAdvice(input, input && input.shockProduct);
    if (!shock.needed || !shock.dose || !shock.dose.amountMain || shock.dose.amountMain === 'None') return;
    const step = shockPlanStep(shock);
    const idx = steps.findIndex(s => s.key === 'fc' && !s.info);
    if (idx >= 0) steps.splice(idx, 1, step);
    else {
      const later = steps.findIndex(s => s.key === 'alum' || s.key === 'h2o2');
      steps.splice(later >= 0 ? later : steps.length, 0, step);
    }
    const alum = steps.find(s => s.key === 'alum' && s.hold);
    if (alum) alum.hold = 'Add the shock above first, then retest. Add aluminum sulfate only if it is still cloudy.';
  }

  function toFloz(amount, unit) {
    if (unit === 'cups') return amount * CUP_FLOZ;
    if (unit === 'gal') return amount * CUP_FLOZ * CUPS_PER_GAL;
    return amount;
  }

  function toWeightOz(amount, unit) {
    if (unit === 'lb' || unit === 'bag') return amount * 16;
    return amount;
  }

  function enteredText(amount, unit) {
    const n = Math.round(amount * 100) / 100;
    const num = Math.abs(n - Math.round(n)) < 0.001 ? String(Math.round(n)) : String(n);
    if (unit === 'bag') return num + (Math.abs(n - 1) < 0.001 ? ' one-pound bag' : ' one-pound bags');
    if (unit === 'cups') return num + (Math.abs(n - 1) < 0.001 ? ' cup' : ' cups');
    if (unit === 'gal') return num + (Math.abs(n - 1) < 0.001 ? ' gal' : ' gal');
    if (unit === 'floz') return num + ' fl oz';
    if (unit === 'oz') return num + ' oz';
    return num + ' lb';
  }

  function shockEffect(opts) {
    opts = opts || {};
    const volume = positiveVolume(opts.volume);
    const product = resolveProduct(opts.type, opts.strength);
    const aim = fcAim(num(opts.cya));
    const amount = opts.amount === '' || opts.amount == null ? NaN : +opts.amount;
    if (!isFinite(amount) || amount <= 0) return {ok: false, product: product, volume: volume, aim: aim};
    const scale = volume / BASE;
    let fcRise = 0;
    if (product.liquid) fcRise = toFloz(amount, opts.unit) / (product.per * scale);
    else if (!product.mps) fcRise = toWeightOz(amount, opts.unit) / (product.ozPerPpm * scale);
    return {
      ok: true, product: product, volume: volume, aim: aim, mps: !!product.mps,
      fcRise: fcRise,
      chRise: product.cal ? fcRise * CH_PER_FC : 0,
      cyaRise: product.cyaAdd ? fcRise * CYA_PER_FC : 0,
      amountText: enteredText(amount, opts.unit)
    };
  }

  function liquidStep(o) {
    const cups = o.cupsExact != null ? o.cupsExact : o.floz / CUP_FLOZ;
    const vol = volumeText(cups);
    const flozLabelText = flozLabel(o.floz);
    return {
      key: o.key, title: o.title, chemical: o.chemical,
      amountMain: vol.main, amountAlso: vol.also, gray: flozLabelText,
      pounds: null, cups: roundQuarter(cups), floz: o.floz,
      why: o.why, how: o.how,
      pumpBefore: 'Run the pump at a minimum 30 minutes before the first chemical, 1–2 hours is ideal.',
      pumpWhile: 'Keep pump running.',
      pumpAfter: o.after,
      warn: o.warn || '', note: o.note || '', waitKind: 'normal'
    };
  }

  return {
    build: build, roundQuarter: roundQuarter, fcAim: fcAim, statuses: statuses, chlorineSpec: chlorineSpec, BASE: BASE,
    shockAdvice: shockAdvice, shockEffect: shockEffect, ppmText: ppmText, ppmRound: ppmRound,
    wholeBagsToAdd: wholeBagsToAdd, rawTaFromAdjusted: rawTaFromAdjusted, sourceNotes: sourceNotes,
    shock: {
      AVCL_OZ: AVCL_OZ, LB_PER_GAL: LB_PER_GAL, CH_PER_FC: CH_PER_FC, CYA_PER_FC: CYA_PER_FC,
      SHOCK_FC_FRACTION: SHOCK_FC_FRACTION, SHOCK_FC_MIN: SHOCK_FC_MIN, CC_SHOCK_MIN: CC_SHOCK_MIN,
      BREAKPOINT_FACTOR: BREAKPOINT_FACTOR, FC_NEAR_ZERO: FC_NEAR_ZERO, CUPS_PER_LB: CUPS_PER_LB,
      HTH_PCT: HTH_PCT, HTH_GAL_PER_BAG: HTH_GAL_PER_BAG
    }
  };
});
