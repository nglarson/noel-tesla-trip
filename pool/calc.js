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
    if (!isFinite(c)) return {target: 3, range: '2–4', warn: false};
    if (c > 50) return {target: 5, range: 'about 5', warn: true};
    if (c >= 41) return {target: 4, range: '3–5', warn: false};
    return {target: 3, range: '2–4', warn: false};
  }

  function band(value, lo, hi) {
    if (value == null || value === '' || !isFinite(+value)) return 'none';
    const n = +value;
    if (n < lo) return 'low';
    if (n > hi) return 'high';
    return 'ok';
  }

  function statuses(r) {
    return {
      fc: band(r.fc, 1, 3),
      ph: band(r.ph, 7.2, 7.6),
      ta: band(r.ta, 80, 120),
      cya: band(r.cya, 30, 50),
      th: band(r.th, 200, 400)
    };
  }

  function closeEnough(r, aim) {
    const ta = +r.ta, ph = +r.ph, fc = +r.fc;
    return ta >= 70 && ta <= 140 && ph >= 7.0 && ph <= 7.8 && fc >= 1 && fc <= Math.max(5, aim.target + 1);
  }

  function build(input) {
    const volume = Math.max(0, +input.volume || BASE);
    const half = !!input.half;
    const scale = scaleOf(volume, half);
    const chlorine = chlorineSpec(input.strength);
    const r = {
      fc: num(input.fc),
      tc: num(input.tc),
      ph: num(input.ph),
      ta: num(input.ta),
      cya: num(input.cya),
      th: num(input.th),
      cloudy: !!input.cloudy,
      peroxide: !!input.peroxide
    };
    const aim = fcAim(r.cya);
    const st = statuses(r);
    const taBad = st.ta === 'low' || st.ta === 'high';
    const phBad = st.ph === 'low' || st.ph === 'high';
    const steps = [];

    if (st.ta === 'low') {
      const ppm = 90 - r.ta;
      const lb = (ppm / 10) * 3 * scale;
      steps.push(powderStep({
        key: 'ta', title: 'Alkalinity is low', chemical: 'Baking soda',
        lb: lb, density: DENSITY.soda,
        why: 'Baking soda raises total alkalinity so pH can hold steady.',
        how: 'Sprinkle it slowly over the pool with the pump running.',
        after: 'Keep the pump running at least 2 hours. Wait about 4 hours total, retest, then do the next step.',
        note: 'Target is 90 ppm.'
      }));
    } else if (st.ta === 'high') {
      const ppm = r.ta - 110;
      const floz = (ppm / 10) * 52 * scale;
      steps.push(liquidStep({
        key: 'ta', title: 'Alkalinity is high', chemical: 'Muriatic acid (31%)',
        floz: floz,
        why: 'Acid lowers alkalinity. It also pulls pH down, so do not chase pH in the same visit.',
        how: 'Pour it slowly into the deep end with the pump running. Never add water to acid. Gloves and goggles.',
        after: 'Keep the pump running at least 2 hours. Wait about 4 hours total, retest alkalinity and pH, then continue.',
        warn: 'This also lowers pH. Retest before you fix pH.'
      }));
    }

    if (st.ph === 'low') {
      const lb = ((7.4 - r.ph) / 0.2) * 1.5 * scale;
      const step = powderStep({
        key: 'ph', title: 'pH is low', chemical: 'Borax',
        lb: lb, density: DENSITY.borax,
        why: 'Borax raises pH without pushing alkalinity up the way soda ash does.',
        how: 'Dissolve it in a bucket of pool water first, then pour it in with the pump running.',
        after: 'Keep the pump running at least 2 hours. Wait about 4 hours total, retest, then do the next step.'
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
        how: 'Pour it slowly into the deep end with the pump running. Never add water to acid. Gloves and goggles.',
        after: 'Keep the pump running at least 2 hours. Wait about 4 hours, retest pH, and only add more if it is still high.',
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
        after: 'Keep the pump running. Wait 24–48 hours before you retest CYA. Other chemicals can follow after the usual 4-hour retest.',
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
        how: 'Drain and refill until CYA is near 40, then retest and rebalance alkalinity, pH, and chlorine.',
        pumpBefore: 'Run the pump at least 30 minutes before you test.',
        pumpAfter: 'After refill, run the pump and retest before adding chemicals.',
        warn: r.cya > 50 ? 'Chlorine gets weak at this CYA. Aim near 5 ppm until you dilute.' : ''
      });
    }

    if (isFinite(r.fc) && r.fc > 10) {
      steps.push({
        key: 'fc', title: 'Free chlorine is very high', chemical: 'Wait, or hydrogen peroxide',
        info: true,
        amountMain: 'No chlorine dose',
        amountAlso: '',
        gray: 'Sunlight and time will bring it down.',
        why: 'Extra chlorine is already in the water. Adding more will not help.',
        how: 'Leave the cover open if you can, and let the sun work. Or use hydrogen peroxide in the last step, not at the same time as any chlorine.',
        pumpBefore: 'Run the pump at least 30 minutes so the reading is mixed.',
        pumpAfter: 'If you add nothing, retest later the same day.'
      });
    } else if (isFinite(r.fc) && r.fc < aim.target) {
      const floz = (aim.target - r.fc) * chlorine.per * scale;
      const step = liquidStep({
        key: 'fc', title: 'Free chlorine is below the CYA target', chemical: 'Liquid chlorine / bleach ' + chlorine.label,
        floz: floz,
        why: 'Liquid chlorine raises free chlorine. CYA decides how much you need: this water is aiming for ' + aim.target + ' ppm (' + aim.range + ').',
        how: 'Add it in the evening. Pour it slowly around the pool with the pump running.',
        after: 'Keep the pump running at least 2 hours. Wait about 4 hours total, retest, then do a later step.',
        note: 'Only after alkalinity and pH are OK.'
      });
      if (taBad || phBad) provisional(step, 'Only after TA and pH are OK. Retest, then use this estimate.');
      if (aim.warn) step.warn = ((step.warn ? step.warn + ' ' : '') + 'CYA is above 50, so chlorine gets weak. The target is 5 ppm until you dilute.');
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
        after: 'Run the pump 1–2 hours, then turn the pump OFF and let it settle overnight (8–12 hours). The next day, vacuum to WASTE, refill, and rebalance.',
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
        pumpAfter: 'Keep the pump running. Wait at least 30–60 minutes and retest. Wait several hours (at least 4) before any chlorine.',
        warn: 'Keep peroxide and chlorine hours apart.'
      });
    }

    steps.forEach((s, i) => { s.n = i + 1; });
    return {volume: volume, half: half, scale: scale, strength: chlorine.pct, readings: r, aim: aim, status: st, steps: steps,
      combined: isFinite(r.fc) && isFinite(r.tc) ? Math.round((r.tc - r.fc) * 10) / 10 : null};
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

  function powderStep(o) {
    const cups = o.lb * o.density;
    const vol = volumeText(cups);
    const grayBits = [lbText(o.lb)];
    if (o.ounces != null) grayBits.unshift(ozText(o.ounces));
    grayBits.push('cups are approximate, level measuring cups');
    return {
      key: o.key, title: o.title, chemical: o.chemical,
      amountMain: vol.main, amountAlso: vol.also, gray: grayBits.join(' · '),
      pounds: o.lb, cups: roundQuarter(cups), floz: null,
      why: o.why, how: o.how,
      pumpBefore: 'Run the pump at least 30 minutes before the first chemical (1–2 hours is better).',
      pumpWhile: 'Pump running while you add it.',
      pumpAfter: o.after,
      warn: o.warn || '', note: o.note || '', waitKind: o.waitKind || 'normal'
    };
  }

  function liquidStep(o) {
    const cups = o.cupsExact != null ? o.cupsExact : o.floz / CUP_FLOZ;
    const vol = volumeText(cups);
    const flozShow = Math.round(o.floz * 10) / 10;
    const flozLabel = (Math.abs(flozShow - Math.round(flozShow)) < 0.05 ? String(Math.round(flozShow)) : flozShow.toFixed(1)) + ' fl oz';
    return {
      key: o.key, title: o.title, chemical: o.chemical,
      amountMain: vol.main, amountAlso: vol.also, gray: flozLabel,
      pounds: null, cups: roundQuarter(cups), floz: o.floz,
      why: o.why, how: o.how,
      pumpBefore: 'Run the pump at least 30 minutes before the first chemical (1–2 hours is better).',
      pumpWhile: 'Pump running while you add it.',
      pumpAfter: o.after,
      warn: o.warn || '', note: o.note || '', waitKind: 'normal'
    };
  }

  return {build: build, roundQuarter: roundQuarter, fcAim: fcAim, statuses: statuses, chlorineSpec: chlorineSpec, BASE: BASE};
});
