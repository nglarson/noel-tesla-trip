(function () {
  const L = window.UsageLogic;
  let autoData = null;
  let autoError = '';

  if ('serviceWorker' in navigator) {
    try {
      navigator.serviceWorker.register('sw.js', {scope: './'}).catch(function () {});
    } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function formatWhen(ts) {
    return new Date(ts).toLocaleString('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    });
  }

  function cycleProgress(now, start, end) {
    if (end <= start) return 0;
    return Math.max(0, Math.min(1, (now - start) / (end - start)));
  }

  function autoEntries() {
    const current = L.currentAutoEntry(autoData);
    const rows = L.autoHistoryEntries(autoData);
    const entries = [];
    if (current) entries.push(current);
    rows.forEach(function (row) {
      if (!current || row.ts !== current.ts || row.weeklyPct !== current.weeklyPct) entries.push(row);
    });
    return entries.sort(function (a, b) { return b.ts - a.ts; });
  }

  function currentReadings(now) {
    const entries = autoEntries();
    const latestAuto = L.currentAutoEntry(autoData);
    const latestWeekly = latestAuto && typeof latestAuto.weeklyPct === 'number' && !L.isStaleWeeklyReading(latestAuto.ts, now)
      ? latestAuto
      : null;
    return {entries: entries, latestWeekly: latestWeekly, latestAuto: latestAuto};
  }

  function renderCountdowns() {
    const now = Date.now();
    const weekly = L.nextWeeklyResetMs(now);
    const monthly = L.nextMonthlyResetMs(now);
    const weeklyStart = L.lastWeeklyResetMs(now);
    const monthlyStart = Date.UTC(new Date(monthly).getUTCFullYear(), new Date(monthly).getUTCMonth() - 1, 1);

    const weeklyDays = L.formatDaysRemaining(now, weekly);
    const monthlyDays = L.formatDaysRemaining(now, monthly);
    $('weeklyDays').textContent = weeklyDays.text;
    $('monthlyDays').textContent = monthlyDays.text;
    $('weeklyToday').hidden = !weeklyDays.today;
    $('weeklyToday').textContent = weeklyDays.todayText || '';
    $('monthlyToday').hidden = !monthlyDays.today;
    $('monthlyToday').textContent = monthlyDays.todayText || '';
    $('weeklyCount').textContent = L.formatCountdown(L.countdownParts(now, weekly));
    $('monthlyCount').textContent = L.formatCountdown(L.countdownParts(now, monthly));
    $('weeklyWhen').textContent = 'Resets ' + L.formatPacific(weekly);
    $('monthlyWhen').textContent = 'Resets ' + L.formatUtc(monthly) + ' (' + L.formatPacific(monthly) + ')';
    $('weeklyFill').style.width = (cycleProgress(now, weeklyStart, weekly) * 100) + '%';
    $('monthlyFill').style.width = (cycleProgress(now, monthlyStart, monthly) * 100) + '%';
  }

  function renderAutoStatus(now, latestAuto) {
    const el = $('autoStatus');
    el.classList.remove('stale');
    if (autoError && !latestAuto) {
      el.textContent = autoError;
      return;
    }
    if (!latestAuto) {
      el.textContent = 'No automatic reading yet.';
      return;
    }
    if (L.isStaleWeeklyReading(latestAuto.ts, now)) {
      el.classList.add('stale');
      el.textContent = L.formatUpdatedAutomatically(latestAuto.ts) + '. That reading is from before this week\'s reset, so it is out of date.';
      return;
    }
    el.textContent = L.formatUpdatedAutomatically(latestAuto.ts);
  }

  function renderEnergy(now) {
    const state = currentReadings(now);
    const latestWeekly = state.latestWeekly;
    const empty = $('energyEmpty');
    const used = $('energyUsed');
    const extra = $('extraLine');

    renderAutoStatus(now, state.latestAuto);

    if (!latestWeekly) {
      empty.hidden = false;
      used.hidden = true;
      empty.textContent = state.latestAuto && L.isStaleWeeklyReading(state.latestAuto.ts, now)
        ? 'The automatic weekly percent is out of date after the reset.'
        : 'No current weekly percent yet.';
    } else {
      empty.hidden = true;
      used.hidden = false;
      const pct = Math.max(0, Math.min(100, latestWeekly.weeklyPct));
      $('energyPct').textContent = String(Math.round(pct * 10) / 10);
      const tone = L.barTone(pct);
      const segs = $('segs');
      const stack = $('stack');
      const legend = $('legend');
      const hasSplit = typeof latestWeekly.botPct === 'number' || typeof latestWeekly.buildPct === 'number';

      if (hasSplit) {
        segs.hidden = true;
        stack.hidden = false;
        const bot = Math.max(0, latestWeekly.botPct || 0);
        const build = Math.max(0, latestWeekly.buildPct || 0);
        stack.innerHTML = '<i class="bot" style="width:' + bot + '%"></i><i class="build" style="width:' + build + '%"></i>';
        legend.hidden = false;
        legend.innerHTML = '<li><span class="swatch bot"></span>Grok Bot ' + bot + '%</li><li><span class="swatch build"></span>Grok Build ' + build + '%</li>';
        $('battery').setAttribute('aria-label', 'Weekly energy used, Grok Bot ' + bot + ' percent, Grok Build ' + build + ' percent');
      } else {
        segs.hidden = false;
        stack.hidden = true;
        legend.hidden = true;
        const filled = Math.round(pct / 10);
        let html = '';
        for (let i = 0; i < 10; i++) html += '<span class="' + (i < filled ? 'on ' + tone : '') + '"></span>';
        segs.innerHTML = html;
        $('battery').setAttribute('aria-label', 'Weekly energy ' + pct + ' percent used');
      }
    }

    if (latestWeekly && typeof latestWeekly.extraUsd === 'number' && latestWeekly.extraUsd > 0) {
      extra.hidden = false;
      extra.textContent = 'Extra (outside plan): $' + latestWeekly.extraUsd.toFixed(2);
    } else {
      extra.hidden = true;
      extra.textContent = '';
    }
  }

  function renderForecast(now) {
    const entries = autoEntries().filter(function (e) {
      return typeof e.weeklyPct === 'number' && !L.isStaleWeeklyReading(e.ts, now);
    }).map(function (e) {
      return {ts: e.ts, weeklyPct: e.weeklyPct};
    });
    $('forecast').textContent = L.forecast(entries, now).text;
  }

  function renderHistory() {
    const entries = autoEntries();
    const box = $('history');
    if (!entries.length) {
      box.innerHTML = '<p class="muted">No saved numbers yet.</p>';
      return;
    }
    box.innerHTML = entries.map(function (e) {
      const bits = [];
      if (typeof e.weeklyPct === 'number') bits.push('Weekly ' + e.weeklyPct + '%');
      if (typeof e.botPct === 'number') bits.push('Grok Bot ' + e.botPct + '%');
      if (typeof e.buildPct === 'number') bits.push('Grok Build ' + e.buildPct + '%');
      if (typeof e.extraUsd === 'number') bits.push('Extra $' + e.extraUsd.toFixed(2));
      return '<div class="hist"><b>' + formatWhen(e.ts) + '</b><div>' + bits.join(' · ') + '</div></div>';
    }).join('');
  }

  function renderAll() {
    const now = Date.now();
    renderCountdowns();
    renderEnergy(now);
    renderForecast(now);
    renderHistory();
  }

  function loadAutoData() {
    return fetch('data.json?ts=' + Date.now(), {cache: 'no-store'}).then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    }).then(function (data) {
      autoData = data;
      autoError = '';
    }).catch(function () {
      autoError = 'Could not load the automatic reading.';
    });
  }

  renderCountdowns();
  loadAutoData().then(renderAll);
  setInterval(renderCountdowns, 15000);
})();
