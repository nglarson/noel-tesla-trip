(function () {
  const L = window.UsageLogic;
  const KEY = 'grok-usage-entries-v3';

  if ('serviceWorker' in navigator) {
    try {
      navigator.serviceWorker.register('sw.js', {scope: './'}).catch(function () {});
    } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function loadEntries() {
    try {
      const raw = localStorage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveEntries(entries) {
    localStorage.setItem(KEY, JSON.stringify(entries));
  }

  function parseOptionalNumber(value) {
    if (value === '' || value == null) return null;
    const n = Number(value);
    return isFinite(n) ? n : NaN;
  }

  function latestEntry(entries) {
    return entries.length ? entries[0] : null;
  }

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

  function renderEnergy(entries) {
    const latestWeekly = entries.find(function (e) { return typeof e.weeklyPct === 'number'; });
    const latestExtra = entries.find(function (e) { return typeof e.extraUsd === 'number'; });
    const empty = $('energyEmpty');
    const used = $('energyUsed');
    const extra = $('extraLine');

    if (!latestWeekly) {
      empty.hidden = false;
      used.hidden = true;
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

    if (latestExtra && latestExtra.extraUsd > 0) {
      extra.hidden = false;
      extra.textContent = 'Extra (outside plan): $' + latestExtra.extraUsd.toFixed(2);
    } else {
      extra.hidden = true;
      extra.textContent = '';
    }
  }

  function renderForecast(entries) {
    $('forecast').textContent = L.forecast(entries, Date.now()).text;
  }

  function renderHistory(entries) {
    const box = $('history');
    if (!entries.length) {
      box.innerHTML = '<p class="muted">No saved numbers yet.</p>';
      $('lastEntered').textContent = 'No numbers saved yet.';
      return;
    }
    $('lastEntered').textContent = 'Last entered ' + formatWhen(entries[0].ts) + '.';
    box.innerHTML = entries.map(function (e) {
      const bits = [];
      if (typeof e.weeklyPct === 'number') bits.push('Weekly ' + e.weeklyPct + '%');
      if (typeof e.botPct === 'number') bits.push('Grok Bot ' + e.botPct + '%');
      if (typeof e.buildPct === 'number') bits.push('Grok Build ' + e.buildPct + '%');
      if (typeof e.extraUsd === 'number') bits.push('Extra $' + e.extraUsd.toFixed(2));
      return '<div class="hist"><b>' + formatWhen(e.ts) + '</b><div>' + bits.join(' · ') + '</div><button type="button" class="del" data-id="' + e.id + '">Delete</button></div>';
    }).join('');
  }

  function renderAll() {
    const entries = loadEntries();
    renderCountdowns();
    renderEnergy(entries);
    renderForecast(entries);
    renderHistory(entries);
  }

  $('entryForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    const msg = $('formMsg');
    const weeklyPct = parseOptionalNumber($('weeklyPct').value);
    const botPct = parseOptionalNumber($('botPct').value);
    const buildPct = parseOptionalNumber($('buildPct').value);
    const extraUsd = parseOptionalNumber($('extraUsd').value);

    function fail(text) {
      msg.hidden = false;
      msg.textContent = text;
    }

    if (weeklyPct == null && extraUsd == null) return fail('Enter a weekly percent, extra dollars, or both.');
    if (weeklyPct != null && (isNaN(weeklyPct) || weeklyPct < 0 || weeklyPct > 100)) return fail('Weekly % used must be from 0 to 100.');
    if (botPct != null && (isNaN(botPct) || botPct < 0 || botPct > 100)) return fail('Grok Bot % must be from 0 to 100.');
    if (buildPct != null && (isNaN(buildPct) || buildPct < 0 || buildPct > 100)) return fail('Grok Build % must be from 0 to 100.');
    if (extraUsd != null && (isNaN(extraUsd) || extraUsd < 0)) return fail('Additional usage dollars must be 0 or more.');

    const entries = loadEntries();
    entries.unshift({
      id: String(Date.now()) + '-' + Math.random().toString(16).slice(2),
      ts: Date.now(),
      weeklyPct: weeklyPct,
      botPct: botPct,
      buildPct: buildPct,
      extraUsd: extraUsd
    });
    saveEntries(entries);
    $('entryForm').reset();
    msg.hidden = true;
    renderAll();
  });

  $('history').addEventListener('click', function (ev) {
    const btn = ev.target.closest('button.del');
    if (!btn) return;
    const id = btn.getAttribute('data-id');
    saveEntries(loadEntries().filter(function (e) { return e.id !== id; }));
    renderAll();
  });

  renderAll();
  setInterval(renderCountdowns, 15000);
})();
