// On-phone test-strip reading. Charts are approximate HTH colors and are meant to be edited.
// Pad order for the 6-way matches Noel's HTH strip: free chlorine, pH, total alkalinity,
// total hardness, cyanuric acid, total chlorine, from the handle end toward the dipped tip.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolScan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function stops(pairs) {
    return pairs.map(([value, color]) => ({value: value, rgb: hex(color)}));
  }
  const FC = stops([[0, '#F4E7C8'], [0.5, '#E7C9C4'], [1, '#E0BCC6'], [2, '#D3A9C0'], [3, '#C48AAD'], [5, '#A56B96'], [10, '#6E4468']]);
  const PH = stops([[6.2, '#F2C56A'], [6.8, '#E8B07A'], [7.2, '#E0A088'], [7.6, '#D4847C'], [7.8, '#C86E78'], [8.2, '#C45C86'], [8.4, '#B44E78']]);
  const TA = stops([[0, '#E6D98A'], [40, '#B8CC98'], [80, '#7BB372'], [100, '#4E9A62'], [120, '#3D7E68'], [180, '#2E5E86'], [240, '#243E66']]);
  const TH = stops([[0, '#F3E4EA'], [100, '#E2B4C6'], [200, '#C98AA6'], [250, '#B67A98'], [400, '#A06A8C'], [1000, '#68425C']]);
  const CYA = stops([[0, '#F0D48A'], [30, '#E0A878'], [40, '#D89078'], [50, '#D07878'], [79, '#C86080'], [100, '#A84870'], [150, '#703050']]);
  const TC = stops([[0, '#F6EBD0'], [0.5, '#E8C8C6'], [1, '#E0B4C0'], [3, '#C890AA'], [5, '#A87498'], [10, '#684868']]);
  const BR = stops([[0, '#F6F0DC'], [1, '#E8D0A0'], [2, '#E0B070'], [4, '#C88848'], [10, '#A06030']]);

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
  function along(a, b, t) {
    return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t};
  }
  function matchChart(rgb, chart) {
    const lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    const scored = chart.map((c, i) => ({i: i, value: c.value, d: deltaE(lab, rgbToLab(c.rgb[0], c.rgb[1], c.rgb[2]))}));
    scored.sort((p, q) => p.d - q.d);
    const best = scored[0], second = scored[1];
    let value = best.value;
    if (second && Math.abs(best.i - second.i) === 1 && best.d > 2 && second.d < best.d * 2) {
      value = best.value + (second.value - best.value) * (best.d / (best.d + second.d));
    }
    const de = best.d;
    const confidence = de < 8 ? 'high' : de < 18 ? 'medium' : 'low';
    return {value: value, confidence: confidence, deltaE: de};
  }
  function roundReading(field, value) {
    if (field === 'ph' || field === 'fc' || field === 'tc' || field === 'br') return Math.round(value * 10) / 10;
    return Math.round(value);
  }
  function scanStrip(data, w, h, ends, strip) {
    const pads = strip.pads;
    const n = pads.length;
    const dx = ends.b.x - ends.a.x, dy = ends.b.y - ends.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const radius = Math.max(2, Math.round(len / n * 0.18));
    const px = -dy / len, py = dx / len;
    const off = Math.max(4, len * 0.06);
    const whites = [];
    for (let i = 1; i < n; i++) {
      const p = along(ends.a, ends.b, i / n);
      whites.push(sample(data, w, h, p.x + px * off, p.y + py * off, 1));
    }
    let wr = 255, wg = 255, wb = 255;
    if (whites.length) {
      wr = whites.reduce((s, c) => s + c[0], 0) / whites.length;
      wg = whites.reduce((s, c) => s + c[1], 0) / whites.length;
      wb = whites.reduce((s, c) => s + c[2], 0) / whites.length;
    }
    const dim = wr < 235 || wg < 235 || wb < 235;
    const scale = dim ? [245 / Math.max(wr, 1), 245 / Math.max(wg, 1), 245 / Math.max(wb, 1)] : [1, 1, 1];
    return pads.map((pad, i) => {
      const p = along(ends.a, ends.b, (i + 0.5) / n);
      const raw = sample(data, w, h, p.x, p.y, radius);
      const rgb = raw.map((v, k) => Math.max(0, Math.min(255, v * scale[k])));
      const hit = matchChart(rgb, pad.chart);
      return {
        field: pad.field, label: pad.label,
        value: roundReading(pad.field, hit.value),
        confidence: hit.confidence, deltaE: Math.round(hit.deltaE * 10) / 10,
        x: p.x, y: p.y, rgb: rgb.map(v => Math.round(v))
      };
    });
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
      const p = along(ends.a, ends.b, (i + 0.5) / n);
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

  return {STRIPS: STRIPS, scanStrip: scanStrip, paintBuffer: paintBuffer, chartColor: chartColor, rgbToLab: rgbToLab, deltaE: deltaE};
});
