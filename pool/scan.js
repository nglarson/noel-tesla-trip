// On-phone test-strip reading. Chart colors match the HTH pool test-strip chart.
// 5-pad order from the pad end toward the handle: free chlorine, pH, total alkalinity,
// total hardness, cyanuric acid.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolScan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function rgb(r, g, b) { return [r, g, b]; }
  function stops(pairs) {
    return pairs.map(([value, color]) => ({value: value, rgb: color}));
  }
  const FC = stops([[0, rgb(237, 234, 226)], [1, rgb(231, 197, 211)], [2, rgb(222, 179, 199)], [3, rgb(211, 158, 182)], [5, rgb(213, 144, 176)], [10, rgb(166, 115, 163)]]);
  const PH = stops([[6.4, rgb(252, 205, 141)], [6.8, rgb(250, 194, 127)], [7.2, rgb(246, 161, 137)], [7.5, rgb(240, 145, 123)], [7.8, rgb(234, 132, 148)], [8.4, rgb(227, 97, 131)]]);
  const TA = stops([[0, rgb(218, 214, 155)], [40, rgb(181, 208, 152)], [80, rgb(161, 167, 107)], [120, rgb(118, 173, 154)], [180, rgb(122, 159, 165)], [240, rgb(81, 133, 142)]]);
  const TH = stops([[0, rgb(128, 170, 210)], [100, rgb(143, 132, 161)], [200, rgb(168, 123, 175)], [400, rgb(172, 97, 135)], [800, rgb(140, 60, 101)]]);
  const CYA = stops([[0, rgb(250, 194, 127)], [40, rgb(198, 124, 97)], [79, rgb(213, 88, 130)], [100, rgb(193, 69, 139)], [150, rgb(108, 19, 73)], [300, rgb(63, 12, 55)]]);
  const TC = stops([[0, rgb(246, 235, 208)], [0.5, rgb(232, 200, 198)], [1, rgb(224, 180, 192)], [3, rgb(200, 144, 170)], [5, rgb(168, 116, 152)], [10, rgb(104, 72, 104)]]);
  const BR = stops([[0, rgb(246, 240, 220)], [1, rgb(232, 208, 160)], [2, rgb(224, 176, 112)], [4, rgb(200, 136, 72)], [10, rgb(160, 96, 48)]]);

  const pad = (field, label, chart) => ({field: field, label: label, chart: chart});
  const STRIPS = {
    '5': {id: '5', name: '5-pad', pads: [pad('fc', 'Free chlorine', FC), pad('ph', 'pH', PH), pad('ta', 'Total alkalinity', TA), pad('th', 'Total hardness', TH), pad('cya', 'Cyanuric acid', CYA)]},
    '6': {id: '6', name: '6-pad HTH', pads: [pad('fc', 'Free chlorine', FC), pad('ph', 'pH', PH), pad('ta', 'Total alkalinity', TA), pad('th', 'Total hardness', TH), pad('cya', 'Cyanuric acid', CYA), pad('tc', 'Total chlorine', TC)]},
    '7': {id: '7', name: '7-pad', pads: [pad('th', 'Total hardness', TH), pad('tc', 'Total chlorine', TC), pad('fc', 'Free chlorine', FC), pad('br', 'Bromine', BR), pad('ta', 'Total alkalinity', TA), pad('cya', 'Cyanuric acid', CYA), pad('ph', 'pH', PH)]}
  };

  function rgbToLab(r, g, b) {
    const lin = c => { c = c / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const R = lin(r), G = lin(g), B = lin(b);
    let x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
    let y = R * 0.2126729 + G * 0.7151522 + B * 0.0721750;
    let z = (R * 0.0193339 + G * 0.1191920 + B * 0.9503041) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function deltaE(a, b) {
    const dl = a[0] - b[0], da = a[1] - b[1], db = a[2] - b[2];
    return Math.sqrt(dl * dl + da * da + db * db);
  }
  function clamp(v) { return Math.max(0, Math.min(255, v)); }
  function pix(data, w, x, y) {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  }
  function lum(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function sat(c) {
    const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
    return mx ? (mx - mn) / mx : 0;
  }
  function isPlastic(c) { return lum(c) >= 168 && sat(c) <= 0.18; }
  function sample(data, w, h, x, y, radius) {
    let rs = 0, gs = 0, bs = 0, n = 0;
    const x0 = Math.round(x), y0 = Math.round(y);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x0 + dx, yy = y0 + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const i = (yy * w + xx) * 4;
        rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; n++;
      }
    }
    if (!n) return [0, 0, 0];
    return [rs / n, gs / n, bs / n];
  }
  function medianColor(colors) {
    if (!colors.length) return [0, 0, 0];
    const ch = [0, 1, 2].map(k => colors.map(c => c[k]).sort((a, b) => a - b));
    const mid = Math.floor(colors.length / 2);
    return [ch[0][mid], ch[1][mid], ch[2][mid]];
  }
  function along(a, b, t) {
    return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t};
  }
  function matchChart(rgb, chart) {
    const lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    const scored = chart.map((c, i) => ({i: i, value: c.value, d: deltaE(lab, rgbToLab(c.rgb[0], c.rgb[1], c.rgb[2]))}));
    scored.sort((p, q) => p.d - q.d);
    const best = scored[0], second = scored[1];
    const value = best.value;
    const de = best.d;
    const confidence = de < 8 ? 'high' : de < 18 ? 'medium' : 'low';
    return {value: value, confidence: confidence, deltaE: de};
  }
  function roundReading(field, value) {
    if (field === 'ph' || field === 'fc' || field === 'tc' || field === 'br') return Math.round(value * 10) / 10;
    return Math.round(value);
  }

  function plasticMask(data, w, h) {
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (isPlastic(pix(data, w, x, y))) mask[y * w + x] = 1;
      }
    }
    return mask;
  }
  function components(mask, w, h) {
    const seen = new Uint8Array(w * h);
    const out = [];
    const stack = [];
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || seen[i]) continue;
      let minx = w, miny = h, maxx = 0, maxy = 0, n = 0, sx = 0, sy = 0;
      stack.length = 0;
      stack.push(i);
      seen[i] = 1;
      const pixels = [];
      while (stack.length) {
        const p = stack.pop();
        const x = p % w, y = (p - x) / w;
        pixels.push(p);
        n++; sx += x; sy += y;
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        const neigh = [p - 1, p + 1, p - w, p + w];
        for (let k = 0; k < 4; k++) {
          const q = neigh[k];
          if (q < 0 || q >= mask.length || seen[q] || !mask[q]) continue;
          const qx = q % w;
          if (Math.abs(qx - x) + Math.abs(((q - qx) / w) - y) !== 1) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
      if (n < 40) continue;
      out.push({n: n, minx: minx, miny: miny, maxx: maxx, maxy: maxy, cx: sx / n, cy: sy / n, pixels: pixels});
    }
    return out;
  }
  function axisOf(comp, w) {
    let xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < comp.pixels.length; i++) {
      const p = comp.pixels[i], x = p % w, y = (p - x) / w;
      const dx = x - comp.cx, dy = y - comp.cy;
      xx += dx * dx; yy += dy * dy; xy += dx * dy;
    }
    const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    return {x: Math.cos(angle), y: Math.sin(angle)};
  }
  function project(p, origin, axis) {
    return (p.x - origin.x) * axis.x + (p.y - origin.y) * axis.y;
  }
  function at(origin, axis, t) {
    return {x: origin.x + axis.x * t, y: origin.y + axis.y * t};
  }
  function sampleStripColor(data, w, h, origin, axis, t, halfWidth) {
    const p = at(origin, axis, t);
    const nx = -axis.y, ny = axis.x;
    const colors = [];
    for (let s = -halfWidth; s <= halfWidth; s++) {
      const x = Math.round(p.x + nx * s), y = Math.round(p.y + ny * s);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      colors.push(pix(data, w, x, y));
    }
    return medianColor(colors);
  }
  function backgroundBeside(data, w, h, origin, axis, t, dist) {
    const p = at(origin, axis, t);
    const nx = -axis.y, ny = axis.x;
    const colors = [];
    [-1, 1].forEach(side => {
      for (let s = dist; s <= dist + 4; s++) {
        const x = Math.round(p.x + nx * side * s), y = Math.round(p.y + ny * side * s);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        colors.push(pix(data, w, x, y));
      }
    });
    return colors.length ? medianColor(colors) : [0, 0, 0];
  }
  function colorDist(a, b) {
    return deltaE(rgbToLab(a[0], a[1], a[2]), rgbToLab(b[0], b[1], b[2]));
  }
  function chromaDist(a, b) {
    const sa = Math.max(1, a[0] + a[1] + a[2]);
    const sb = Math.max(1, b[0] + b[1] + b[2]);
    return Math.hypot(a[0] / sa - b[0] / sb, a[1] / sa - b[1] / sb, a[2] / sa - b[2] / sb);
  }
  function shadowOf(color, bg) {
    return lum(color) + 6 < lum(bg) && chromaDist(color, bg) < 0.16;
  }
  function inBounds(x, y, w, h) { return x >= 0 && y >= 0 && x < w && y < h; }
  function findStrip(data, w, h) {
    const blobs = components(plasticMask(data, w, h), w, h);
    let best = null;
    blobs.forEach(comp => {
      const dir = axisOf(comp, w);
      let minT = Infinity, maxT = -Infinity, minS = Infinity, maxS = -Infinity;
      comp.pixels.forEach(p => {
        const x = p % w, y = (p - x) / w;
        const t = (x - comp.cx) * dir.x + (y - comp.cy) * dir.y;
        const s = (x - comp.cx) * -dir.y + (y - comp.cy) * dir.x;
        if (t < minT) minT = t; if (t > maxT) maxT = t;
        if (s < minS) minS = s; if (s > maxS) maxS = s;
      });
      const long = maxT - minT, short = Math.max(1, maxS - minS);
      if (long < 40 || long / short < 2.2) return;
      const score = comp.n * (long / short);
      if (!best || score > best.score) best = {comp: comp, score: score};
    });
    if (!best) return null;
    let axis = axisOf(best.comp, w);
    const origin = {x: best.comp.cx, y: best.comp.cy};
    let minS = Infinity, maxS = -Infinity;
    best.comp.pixels.forEach(p => {
      const x = p % w, y = (p - x) / w;
      const s = (x - origin.x) * -axis.y + (y - origin.y) * axis.x;
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
    });
    const stripWidth = Math.max(6, maxS - minS);
    const halfWidth = Math.max(3, Math.round(stripWidth * 0.48));
    const bgDist = halfWidth + Math.max(4, Math.round(stripWidth * 0.35));
    const plasticRef = medianColor(best.comp.pixels.filter((_, i) => i % 7 === 0).map(p => {
      const x = p % w, y = (p - x) / w;
      return pix(data, w, x, y);
    }));
    function rowAt(t) {
      const base = at(origin, axis, t);
      if (!inBounds(Math.round(base.x), Math.round(base.y), w, h)) return null;
      const nx = -axis.y, ny = axis.x;
      const bg = backgroundBeside(data, w, h, base, axis, 0, bgDist);
      const strip = [];
      for (let s = -halfWidth; s <= halfWidth; s++) {
        const x = Math.round(base.x + nx * s), y = Math.round(base.y + ny * s);
        if (!inBounds(x, y, w, h)) continue;
        const color = pix(data, w, x, y);
        if (colorDist(color, bg) > 12) strip.push({x: x, y: y, color: color});
      }
      if (strip.length < 3) return null;
      const mid = strip[Math.floor(strip.length / 2)];
      const color = medianColor(strip.map(p => p.color));
      const plastic = isPlastic(color) && colorDist(color, plasticRef) < 18;
      const pad = !plastic && !shadowOf(color, bg) && colorDist(color, bg) > 16 && chromaDist(color, bg) > 0.08 && lum(color) > 35;
      return {x: mid.x, y: mid.y, t: t, color: color, bg: bg, plastic: plastic, pad: pad, score: pad ? 3 : plastic ? 2 : 0};
    }
    function walk(dir) {
      const rows = [];
      let miss = 0;
      for (let step = 1; step <= Math.max(w, h); step++) {
        const row = rowAt(dir * step);
        if (!row || row.score === 0) {
          miss++;
          if (miss > 14) break;
          continue;
        }
        miss = 0;
        rows.push(row);
      }
      return rows;
    }
    function padsFrom(rows) {
      const pads = [];
      let run = null;
      rows.forEach(row => {
        if (row.pad) {
          if (!run) run = {rows: [row]};
          else run.rows.push(row);
        } else if (run) {
          if (run.rows.length >= 4) pads.push(run);
          run = null;
        }
      });
      if (run && run.rows.length >= 4) pads.push(run);
      return pads.map(pad => {
        const medLum = lum(medianColor(pad.rows.map(r => r.color)));
        if (medLum < 130) return pad;
        const ranked = pad.rows.slice().sort((p, q) => lum(q.color) - lum(p.color));
        const lit = lum(ranked[Math.min(ranked.length - 1, Math.floor(ranked.length * 0.35))].color);
        const rowsLit = pad.rows.filter(r => lum(r.color) >= lit - 18);
        return {rows: rowsLit.length >= 4 ? rowsLit : pad.rows};
      }).filter(pad => {
        const color = medianColor(pad.rows.map(r => r.color));
        const bg = medianColor(pad.rows.map(r => r.bg));
        const gap = sat(color) < 0.12 && lum(color) > 145;
        const shadow = shadowOf(color, bg) || colorDist(color, bg) < 16 || chromaDist(color, bg) < 0.08;
        return pad.rows.length <= 56 && !gap && !shadow;
      });
    }
    const forward = walk(1);
    const backward = walk(-1);
    const sideA = padsFrom(forward);
    const sideB = padsFrom(backward);
    let pads = sideA.length >= sideB.length ? sideA : sideB;
    if (pads.length > 7) {
      const centers = pads.map(pad => pad.rows[Math.floor(pad.rows.length / 2)].t);
      let pick = null;
      for (let n = 5; n <= 7; n++) {
        for (let i = 0; i + n <= pads.length; i++) {
          const slice = centers.slice(i, i + n);
          const gaps = [];
          for (let k = 1; k < slice.length; k++) gaps.push(Math.abs(slice[k] - slice[k - 1]));
          const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length || 1;
          const spread = gaps.reduce((s, g) => s + Math.abs(g - mean), 0) / gaps.length / mean;
          if (!pick || spread < pick.spread) pick = {i: i, n: n, spread: spread};
        }
      }
      if (pick) pads = pads.slice(pick.i, pick.i + pick.n);
    }
    if (pads.length < 5 || pads.length > 7) return null;
    const centers = pads.map(pad => {
      const mid = pad.rows[Math.floor(pad.rows.length / 2)];
      return {x: mid.x, y: mid.y, t: mid.t, color: medianColor(pad.rows.map(r => r.color))};
    });
    let ordered = centers.slice().reverse();
    function gapsOf(list) {
      const gaps = [];
      for (let i = 1; i < list.length; i++) gaps.push(Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y));
      return gaps;
    }
    while (ordered.length > 5) {
      const gaps = gapsOf(ordered);
      const sorted = gaps.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] || 1;
      if (gaps[0] < median * 0.72) ordered = ordered.slice(1);
      else if (gaps[gaps.length - 1] < median * 0.72) ordered = ordered.slice(0, -1);
      else break;
    }
    if (ordered.length < 5 || ordered.length > 7) return null;
    const gaps = gapsOf(ordered);
    const meanGap = gaps.reduce((s, g) => s + g, 0) / gaps.length || 1;
    const spread = gaps.reduce((s, g) => s + Math.abs(g - meanGap), 0) / gaps.length / meanGap;
    const reliable = spread < 0.22 && ordered.every(pad => lum(pad.color) > 40);
    return {
      padCount: ordered.length,
      reliable: reliable,
      pads: ordered,
      ends: {a: {x: ordered[0].x, y: ordered[0].y}, b: {x: ordered[ordered.length - 1].x, y: ordered[ordered.length - 1].y}},
      axis: axis,
      origin: origin,
      halfWidth: halfWidth
    };
  }

  function plasticReference(data, w, h, ends, found) {
    const colors = [];
    if (found && found.pads && found.pads.length) {
      const axis = found.axis, origin = found.origin, half = Math.max(1, Math.round(found.halfWidth * 0.6));
      const ts = found.pads.map(p => p.t).sort((a, b) => a - b);
      for (let i = 0; i < ts.length - 1; i++) {
        const mid = (ts[i] + ts[i + 1]) / 2;
        const c = sampleStripColor(data, w, h, origin, axis, mid, half);
        if (isPlastic(c)) colors.push(c);
      }
      const handleT = ts[ts.length - 1] + Math.max(10, (ts[ts.length - 1] - ts[0]) / Math.max(1, ts.length - 1));
      const handle = sampleStripColor(data, w, h, origin, axis, handleT, half);
      if (isPlastic(handle)) colors.push(handle);
    }
    if (colors.length < 2) {
      const dx = ends.b.x - ends.a.x, dy = ends.b.y - ends.a.y;
      const len = Math.hypot(dx, dy) || 1;
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const p = along(ends.a, ends.b, i / n);
        const c = sample(data, w, h, p.x, p.y, 1);
        if (isPlastic(c)) colors.push(c);
      }
      const hx = ends.b.x + dx / len * Math.max(8, len * 0.12);
      const hy = ends.b.y + dy / len * Math.max(8, len * 0.12);
      const tail = sample(data, w, h, hx, hy, 2);
      if (isPlastic(tail)) colors.push(tail);
    }
    if (!colors.length) return [245, 245, 245];
    return medianColor(colors);
  }
  function correctColor(color, white) {
    const target = Math.max(white[0], white[1], white[2], 1);
    return color.map((v, k) => clamp(v * (target / Math.max(white[k], 1))));
  }

  function scanStrip(data, w, h, ends, strip) {
    const pads = strip.pads;
    const n = pads.length;
    const marks = ends;
    const dx = marks.b.x - marks.a.x, dy = marks.b.y - marks.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const radius = Math.max(2, Math.round(len / Math.max(n - 1, 1) * 0.16));
    const white = plasticReference(data, w, h, marks, null);
    const cast = sat(white) > 0.12;
    return pads.map((pad, i) => {
      const p = along(marks.a, marks.b, n === 1 ? 0.5 : i / (n - 1));
      const raw = samplePad(data, w, h, p.x, p.y, radius, white);
      const rgb = cast ? correctColor(raw, white) : raw;
      const hit = matchChart(rgb, pad.chart);
      const quality = padQuality(data, w, h, p.x, p.y, radius, rgb, pad.field, hit.value);
      return {
        field: pad.field, label: pad.label,
        value: roundReading(pad.field, hit.value),
        confidence: hit.confidence, deltaE: Math.round(hit.deltaE * 10) / 10,
        x: p.x, y: p.y, rgb: rgb.map(v => Math.round(v)),
        quality: quality
      };
    });
  }
  function padQuality(data, w, h, x, y, radius, rgb, field, value) {
    const samples = [];
    const x0 = Math.round(x), y0 = Math.round(y);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x0 + dx, yy = y0 + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        samples.push(pix(data, w, xx, yy));
      }
    }
    const lums = samples.map(lum);
    const mean = lums.length ? lums.reduce((s, v) => s + v, 0) / lums.length : lum(rgb);
    const variance = lums.length ? lums.reduce((s, v) => s + (v - mean) * (v - mean), 0) / lums.length : 0;
    const spread = Math.sqrt(variance);
    const L = lum(rgb);
    const S = sat(rgb);
    const issues = [];
    if (L >= 210 && S <= 0.16) issues.push('washed');
    if ((field === 'fc' || field === 'tc') && +value === 0 && L >= 215 && S <= 0.2) issues.push('bleached');
    if (spread >= 28) issues.push('uneven');
    return {lum: Math.round(L), sat: Math.round(S * 100) / 100, spread: Math.round(spread * 10) / 10, issues: issues};
  }
  function assessScan(hits) {
    const warnings = [];
    const list = hits || [];
    if (list.some(h => h.quality && h.quality.issues.indexOf('washed') >= 0)) {
      warnings.push('Some pads look washed out. Check the photo in even daylight, then tap any reading that looks wrong.');
    }
    if (list.some(h => h.quality && h.quality.issues.indexOf('bleached') >= 0)) {
      warnings.push('The chlorine pad looks bleached. If you recently shocked, mix pool water 50/50 with plain tap water and dip a fresh strip.');
    }
    if (list.some(h => h.quality && h.quality.issues.indexOf('uneven') >= 0)) {
      warnings.push('Lighting looks uneven on one or more pads. Shade or glare can throw the colors off.');
    }
    const lums = list.map(h => h.quality && isFinite(h.quality.lum) ? h.quality.lum : lum(h.rgb || [0, 0, 0]));
    if (lums.length >= 2) {
      const span = Math.max.apply(null, lums) - Math.min.apply(null, lums);
      if (span >= 70) warnings.push('The strip is brighter on one end than the other. Retake the photo in even light if you can.');
    }
    return {warnings: warnings, hits: list};
  }
  function chartStops(stripId, field) {
    const strip = STRIPS[stripId] || STRIPS['5'];
    const pad = strip.pads.find(p => p.field === field);
    return pad ? pad.chart.map(c => c.value) : [];
  }
  function nearestChartValue(stripId, field, value) {
    const stops = chartStops(stripId, field);
    if (!stops.length || !isFinite(+value)) return value;
    let best = stops[0];
    stops.forEach(v => { if (Math.abs(v - value) < Math.abs(best - value)) best = v; });
    return best;
  }
  function stepChartValue(stripId, field, value, dir) {
    const stops = chartStops(stripId, field);
    if (!stops.length) return value;
    const nearest = nearestChartValue(stripId, field, value);
    let i = stops.indexOf(nearest);
    if (i < 0) i = 0;
    i = Math.max(0, Math.min(stops.length - 1, i + (dir < 0 ? -1 : 1)));
    return stops[i];
  }
  function swatchFor(field, value) {
    const pads = STRIPS['5'].pads.concat(STRIPS['6'].pads, STRIPS['7'].pads);
    const pad = pads.find(p => p.field === field) || STRIPS['5'].pads[0];
    if (!isFinite(+value)) return pad.chart[0].rgb;
    let best = pad.chart[0];
    pad.chart.forEach(c => { if (Math.abs(c.value - value) < Math.abs(best.value - value)) best = c; });
    return best.rgb;
  }
  function samplePad(data, w, h, x, y, radius, white) {
    const colors = [];
    const x0 = Math.round(x), y0 = Math.round(y);
    const center = sample(data, w, h, x, y, 1);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x0 + dx, yy = y0 + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const c = pix(data, w, xx, yy);
        if (white && isPlastic(c) && colorDist(c, white) < 12) continue;
        colors.push(c);
      }
    }
    if (!colors.length) return center;
    const mid = medianColor(colors);
    const kept = colors.filter(c => lum(c) + 22 >= lum(mid));
    const body = kept.length ? kept : colors;
    const pale = body.filter(c => lum(c) >= 188 && sat(c) >= 0.06 && sat(c) <= 0.2);
    if (pale.length >= Math.max(4, body.length * 0.2)) return medianColor(pale);
    return medianColor(body);
  }
  function chartColor(stripId, field, value) {
    const pad = STRIPS[stripId].pads.find(p => p.field === field);
    const hit = pad.chart.find(c => c.value === value) || pad.chart[0];
    return hit.rgb;
  }
  function paintBuffer(w, h, ends, stripId, values) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255; }
    const pads = STRIPS[stripId].pads;
    const n = pads.length;
    const len = Math.hypot(ends.b.x - ends.a.x, ends.b.y - ends.a.y) || 1;
    const rad = Math.max(3, Math.round(len / n * 0.22));
    pads.forEach((pad, i) => {
      const p = along(ends.a, ends.b, n === 1 ? 0.5 : i / (n - 1));
      const rgb = chartColor(stripId, pad.field, values[pad.field]);
      for (let y = Math.round(p.y) - rad; y <= Math.round(p.y) + rad; y++) {
        for (let x = Math.round(p.x) - rad; x <= Math.round(p.x) + rad; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const o = (y * w + x) * 4;
          data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255;
        }
      }
    });
    return data;
  }

  return {STRIPS: STRIPS, scanStrip: scanStrip, findStrip: findStrip, paintBuffer: paintBuffer, chartColor: chartColor, rgbToLab: rgbToLab, deltaE: deltaE, assessScan: assessScan, chartStops: chartStops, stepChartValue: stepChartValue, nearestChartValue: nearestChartValue, swatchFor: swatchFor};
});
