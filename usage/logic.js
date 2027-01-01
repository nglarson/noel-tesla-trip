(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UsageLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const PT = 'America/Los_Angeles';
  const WEEKLY_HOUR = 12;
  const WEEKLY_MINUTE = 48;
  const MS_MIN = 60 * 1000;
  const MS_HOUR = 60 * MS_MIN;
  const MS_DAY = 24 * MS_HOUR;
  const WEEKDAY = {Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6};

  function partsInZone(date, timeZone) {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    const map = {};
    fmt.formatToParts(date).forEach(function (p) {
      if (p.type !== 'literal') map[p.type] = p.value;
    });
    return {
      weekday: map.weekday,
      year: +map.year,
      month: +map.month,
      day: +map.day,
      hour: +map.hour,
      minute: +map.minute,
      second: +map.second
    };
  }

  function zoneOffsetMs(utcMs, timeZone) {
    const p = partsInZone(new Date(utcMs), timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return asUtc - utcMs;
  }

  function zonedWallTimeToUtcMs(year, month, day, hour, minute, timeZone) {
    const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
    let utc = wallAsUtc - zoneOffsetMs(wallAsUtc, timeZone);
    utc = wallAsUtc - zoneOffsetMs(utc, timeZone);
    return utc;
  }

  function addPacificDays(year, month, day, days) {
    const noon = zonedWallTimeToUtcMs(year, month, day, 12, 0, PT);
    return partsInZone(new Date(noon + days * MS_DAY), PT);
  }

  function weeklyResetOnPacificDate(year, month, day) {
    return zonedWallTimeToUtcMs(year, month, day, WEEKLY_HOUR, WEEKLY_MINUTE, PT);
  }

  function nextWeeklyResetMs(nowMs) {
    const p = partsInZone(new Date(nowMs), PT);
    const daysUntilTue = (2 - WEEKDAY[p.weekday] + 7) % 7;
    const tue = addPacificDays(p.year, p.month, p.day, daysUntilTue);
    let candidate = weeklyResetOnPacificDate(tue.year, tue.month, tue.day);
    if (candidate <= nowMs) {
      const nextTue = addPacificDays(tue.year, tue.month, tue.day, 7);
      candidate = weeklyResetOnPacificDate(nextTue.year, nextTue.month, nextTue.day);
    }
    return candidate;
  }

  function lastWeeklyResetMs(nowMs) {
    const next = nextWeeklyResetMs(nowMs);
    const p = partsInZone(new Date(next), PT);
    const prev = addPacificDays(p.year, p.month, p.day, -7);
    return weeklyResetOnPacificDate(prev.year, prev.month, prev.day);
  }

  function nextMonthlyResetMs(nowMs) {
    const d = new Date(nowMs);
    let reset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0);
    if (reset <= nowMs) reset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0);
    return reset;
  }

  function countdownParts(nowMs, targetMs) {
    let diff = Math.max(0, targetMs - nowMs);
    const days = Math.floor(diff / MS_DAY);
    diff -= days * MS_DAY;
    const hours = Math.floor(diff / MS_HOUR);
    diff -= hours * MS_HOUR;
    const minutes = Math.floor(diff / MS_MIN);
    return {days: days, hours: hours, minutes: minutes};
  }

  function formatCountdown(parts) {
    return parts.days + 'd ' + parts.hours + 'h ' + parts.minutes + 'm';
  }

  function pacificDateKey(ms) {
    const p = partsInZone(new Date(ms), PT);
    return p.year + '-' + p.month + '-' + p.day;
  }

  function formatDaysRemaining(nowMs, targetMs) {
    const parts = countdownParts(nowMs, targetMs);
    if (parts.days >= 2) {
      return {days: parts.days, text: parts.days + ' days remaining', today: false};
    }
    if (parts.days === 1) {
      return {days: 1, text: '1 day remaining', today: false};
    }
    const today = pacificDateKey(nowMs) === pacificDateKey(targetMs);
    return {
      days: 0,
      text: 'Less than 1 day remaining',
      today: today,
      todayText: today ? 'Resets today' : ''
    };
  }

  function formatPacific(ms) {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: PT,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(new Date(ms));
  }

  function formatUtc(ms) {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(new Date(ms));
  }

  function barTone(pct) {
    if (pct > 80) return 'red';
    if (pct >= 60) return 'yellow';
    return 'green';
  }

  function cycleEntries(entries, nowMs) {
    const start = lastWeeklyResetMs(nowMs);
    const next = nextWeeklyResetMs(nowMs);
    return (entries || []).filter(function (e) {
      return e && typeof e.ts === 'number' && e.ts >= start && e.ts < next && isFiniteNumber(e.weeklyPct);
    }).slice().sort(function (a, b) { return a.ts - b.ts; });
  }

  function isFiniteNumber(n) {
    return typeof n === 'number' && isFinite(n);
  }

  function roundPct(n) {
    return Math.max(0, Math.round(n));
  }

  function formatDaysBefore(days) {
    if (days < 1 / 24) return 'less than an hour';
    if (days < 1) {
      const hours = Math.max(1, Math.round(days * 24));
      return hours + (hours === 1 ? ' hour' : ' hours');
    }
    const whole = Math.round(days);
    if (whole <= 1) return 'about 1 day';
    return 'about ' + whole + ' days';
  }

  function parseTimeMs(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    if (typeof value !== 'string' || !value) return NaN;
    const ms = Date.parse(value);
    return isFinite(ms) ? ms : NaN;
  }

  function isStaleWeeklyReading(ts, nowMs) {
    return !(typeof ts === 'number' && isFinite(ts)) || ts < lastWeeklyResetMs(nowMs);
  }

  function formatUpdatedAutomatically(ts) {
    const stamp = new Intl.DateTimeFormat('en-US', {
      timeZone: PT,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(ts));
    return 'Updated automatically ' + stamp;
  }

  function formatPct(n) {
    const rounded = Math.round(n * 10) / 10;
    return (Math.abs(rounded - Math.round(rounded)) < 1e-9 ? String(Math.round(rounded)) : rounded.toFixed(1));
  }

  function remainingPct(used) {
    return Math.max(0, Math.min(100, 100 - used));
  }

  function formatHeadlineLeft(used) {
    return formatPct(remainingPct(used)) + '% left';
  }

  function formatUsedResetLine(used, resetMs) {
    const reset = new Intl.DateTimeFormat('en-US', {
      timeZone: PT,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(resetMs));
    return formatPct(used) + '% used · resets ' + reset;
  }

  function formatUpdatedShort(ts, nowMs) {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: PT,
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(ts));
    if (pacificDateKey(nowMs) === pacificDateKey(ts)) return 'Updated ' + time;
    const day = new Intl.DateTimeFormat('en-US', {
      timeZone: PT,
      month: 'short',
      day: 'numeric'
    }).format(new Date(ts));
    return 'Updated ' + day + ', ' + time;
  }

  function autoHistoryEntries(data) {
    const rows = data && Array.isArray(data.history) ? data.history : [];
    return rows.map(function (row, i) {
      const ts = parseTimeMs(row && row.at);
      const weeklyPct = row && typeof row.weeklyPercentUsed === 'number' ? row.weeklyPercentUsed : null;
      return {
        id: 'auto-' + i + '-' + ts,
        ts: ts,
        weeklyPct: weeklyPct,
        botPct: row && typeof row.grokBotPercent === 'number' ? row.grokBotPercent : null,
        buildPct: row && typeof row.grokBuildPercent === 'number' ? row.grokBuildPercent : null,
        extraUsd: row && typeof row.additionalUsageThisMonthUsd === 'number' ? row.additionalUsageThisMonthUsd : null,
        source: 'auto'
      };
    }).filter(function (e) { return isFinite(e.ts); });
  }

  function currentAutoEntry(data) {
    if (!data || typeof data !== 'object') return null;
    const ts = parseTimeMs(data.updatedAt);
    if (!isFinite(ts)) return null;
    return {
      id: 'auto-current-' + ts,
      ts: ts,
      weeklyPct: typeof data.weeklyPercentUsed === 'number' ? data.weeklyPercentUsed : null,
      botPct: typeof data.grokBotPercent === 'number' ? data.grokBotPercent : null,
      buildPct: typeof data.grokBuildPercent === 'number' ? data.grokBuildPercent : null,
      extraUsd: typeof data.additionalUsageThisMonthUsd === 'number' ? data.additionalUsageThisMonthUsd : null,
      creditsLeftUsd: typeof data.additionalCreditsLeftUsd === 'number' ? data.additionalCreditsLeftUsd : null,
      plan: typeof data.plan === 'string' ? data.plan : null,
      source: 'auto'
    };
  }

  function newestEntry(entries) {
    return (entries || []).slice().sort(function (a, b) { return b.ts - a.ts; })[0] || null;
  }

  function forecast(entries, nowMs) {
    const inCycle = cycleEntries(entries, nowMs);
    if (!inCycle.length) {
      return {
        kind: 'none',
        text: 'A weekly reading from this week is needed to see a pace estimate.'
      };
    }

    const start = lastWeeklyResetMs(nowMs);
    const next = nextWeeklyResetMs(nowMs);
    const latest = inCycle[inCycle.length - 1];
    const currentPct = latest.weeklyPct;
    let rate;
    let basis;

    if (inCycle.length === 1) {
      const elapsedDays = (latest.ts - start) / MS_DAY;
      if (elapsedDays < 1 / 24) {
        return {
          kind: 'too-soon',
          currentPct: currentPct,
          text: 'It is too soon after the Tuesday reset to estimate a pace. Check again after a little more time has passed. This is an estimate from the saved numbers.'
        };
      }
      rate = currentPct / elapsedDays;
      basis = 'cycle-start';
    } else {
      const first = inCycle[0];
      const elapsedDays = (latest.ts - first.ts) / MS_DAY;
      if (elapsedDays < 1 / 24) {
        const fromStart = (latest.ts - start) / MS_DAY;
        if (fromStart < 1 / 24) {
          return {
            kind: 'too-soon',
            currentPct: currentPct,
            text: 'It is too soon after the Tuesday reset to estimate a pace. Check again after a little more time has passed. This is an estimate from the saved numbers.'
          };
        }
        rate = currentPct / fromStart;
        basis = 'cycle-start';
      } else {
        rate = (latest.weeklyPct - first.weeklyPct) / elapsedDays;
        basis = 'entries';
      }
    }

    if (rate < 0) rate = 0;

    const daysFromLatestToReset = Math.max(0, (next - latest.ts) / MS_DAY);
    const projected = currentPct + rate * daysFromLatestToReset;
    const estimateNote = ' This is an estimate from the saved numbers.';

    if (currentPct >= 100) {
      return {
        kind: 'already-out',
        currentPct: currentPct,
        rate: rate,
        projected: projected,
        basis: basis,
        text: 'The saved weekly numbers show 0% left. The included weekly usage resets Tuesday at 12:48 PM Pacific.' + estimateNote
      };
    }

    if (projected <= 100) {
      const shown = roundPct(projected);
      const left = Math.max(0, 100 - shown);
      let pace = 'At this pace you\'ll have about ' + left + '% left by Tuesday.';
      if (shown < 80) pace += ' You\'re fine.';
      else pace += ' You\'re getting close to the weekly limit.';
      return {
        kind: shown < 80 ? 'ok' : 'close',
        currentPct: currentPct,
        rate: rate,
        projected: projected,
        basis: basis,
        text: pace + estimateNote
      };
    }

    const daysToLimit = rate > 0 ? (100 - currentPct) / rate : Infinity;
    const hitMs = latest.ts + daysToLimit * MS_DAY;
    const daysBefore = Math.max(0, (next - hitMs) / MS_DAY);
    return {
      kind: 'runout',
      currentPct: currentPct,
      rate: rate,
      projected: projected,
      daysBefore: daysBefore,
      basis: basis,
      text: 'At this pace you\'d run out ' + formatDaysBefore(daysBefore) + ' before the reset.' + estimateNote
    };
  }

  return {
    PT: PT,
    partsInZone: partsInZone,
    zonedWallTimeToUtcMs: zonedWallTimeToUtcMs,
    nextWeeklyResetMs: nextWeeklyResetMs,
    lastWeeklyResetMs: lastWeeklyResetMs,
    nextMonthlyResetMs: nextMonthlyResetMs,
    countdownParts: countdownParts,
    formatCountdown: formatCountdown,
    formatDaysRemaining: formatDaysRemaining,
    parseTimeMs: parseTimeMs,
    isStaleWeeklyReading: isStaleWeeklyReading,
    formatUpdatedAutomatically: formatUpdatedAutomatically,
    formatPct: formatPct,
    remainingPct: remainingPct,
    formatHeadlineLeft: formatHeadlineLeft,
    formatUsedResetLine: formatUsedResetLine,
    formatUpdatedShort: formatUpdatedShort,
    autoHistoryEntries: autoHistoryEntries,
    currentAutoEntry: currentAutoEntry,
    newestEntry: newestEntry,
    formatPacific: formatPacific,
    formatUtc: formatUtc,
    barTone: barTone,
    cycleEntries: cycleEntries,
    forecast: forecast
  };
});
