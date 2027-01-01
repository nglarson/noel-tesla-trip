// node usage/logic.test.js
const L = require('./logic.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function iso(ms) {
  return new Date(ms).toISOString();
}

// Thursday Dec 31, 2026 01:39 AM Pacific = 09:39 UTC
const now = Date.UTC(2026, 11, 31, 9, 39, 0);

const weekly = L.nextWeeklyResetMs(now);
assert(iso(weekly) === '2027-01-05T20:48:00.000Z', 'next weekly reset ' + iso(weekly));
assert(L.formatPacific(weekly).indexOf('Jan 5, 2027') !== -1, 'weekly PT date ' + L.formatPacific(weekly));
assert(L.formatPacific(weekly).indexOf('12:48') !== -1, 'weekly PT time ' + L.formatPacific(weekly));

const lastWeekly = L.lastWeeklyResetMs(now);
assert(iso(lastWeekly) === '2026-12-29T20:48:00.000Z', 'last weekly reset ' + iso(lastWeekly));

const weeklyCount = L.countdownParts(now, weekly);
assert(weeklyCount.days === 5 && weeklyCount.hours === 11 && weeklyCount.minutes === 9,
  'weekly countdown ' + JSON.stringify(weeklyCount));
assert(L.formatDaysRemaining(now, weekly).text === '5 days remaining',
  'weekly days remaining ' + L.formatDaysRemaining(now, weekly).text);

const monthly = L.nextMonthlyResetMs(now);
assert(iso(monthly) === '2027-01-01T00:00:00.000Z', 'next monthly reset ' + iso(monthly));
assert(L.formatUtc(monthly).indexOf('Jan 1, 2027') !== -1, 'monthly UTC label ' + L.formatUtc(monthly));
assert(L.formatPacific(monthly).indexOf('Dec 31, 2026') !== -1, 'monthly PT date ' + L.formatPacific(monthly));
assert(L.formatPacific(monthly).indexOf('4:00') !== -1, 'monthly PT time ' + L.formatPacific(monthly));

const monthlyCount = L.countdownParts(now, monthly);
assert(monthlyCount.days === 0 && monthlyCount.hours === 14 && monthlyCount.minutes === 21,
  'monthly countdown ' + JSON.stringify(monthlyCount));
const monthlyDays = L.formatDaysRemaining(now, monthly);
assert(monthlyDays.text === 'Less than 1 day remaining', 'monthly under a day ' + monthlyDays.text);
assert(monthlyDays.todayText === 'Resets today', 'monthly resets today in Pacific ' + monthlyDays.todayText);

const oneDayWeekly = weekly - (1 * 24 * 60 * 60 * 1000) - (2 * 60 * 60 * 1000);
assert(L.formatDaysRemaining(oneDayWeekly, weekly).text === '1 day remaining',
  'singular day ' + L.formatDaysRemaining(oneDayWeekly, weekly).text);

const twoDayWeekly = weekly - (2 * 24 * 60 * 60 * 1000);
assert(L.formatDaysRemaining(twoDayWeekly, weekly).text === '2 days remaining',
  'plural days ' + L.formatDaysRemaining(twoDayWeekly, weekly).text);

const weeklySameDay = weekly - (3 * 60 * 60 * 1000);
const weeklyToday = L.formatDaysRemaining(weeklySameDay, weekly);
assert(weeklyToday.text === 'Less than 1 day remaining', 'weekly under a day');
assert(weeklyToday.todayText === 'Resets today', 'weekly resets today');

// After the Jan 1 UTC reset, next monthly is Feb 1 00:00 UTC = Jan 31 4:00 PM PST
const afterMonthly = Date.UTC(2027, 0, 1, 0, 0, 1);
const feb = L.nextMonthlyResetMs(afterMonthly);
assert(iso(feb) === '2027-02-01T00:00:00.000Z', 'feb monthly ' + iso(feb));
assert(L.formatPacific(feb).indexOf('Jan 31, 2027') !== -1, 'feb PT date ' + L.formatPacific(feb));
assert(L.formatPacific(feb).indexOf('4:00') !== -1, 'feb PT time ' + L.formatPacific(feb));

// Tuesday 12:47 PM PT still counts down to that day's reset
const tueBefore = L.zonedWallTimeToUtcMs(2027, 1, 5, 12, 47, L.PT);
assert(iso(L.nextWeeklyResetMs(tueBefore)) === '2027-01-05T20:48:00.000Z', 'same Tuesday before reset');

// At the reset instant, the next weekly reset is the following Tuesday
const tueAt = L.zonedWallTimeToUtcMs(2027, 1, 5, 12, 48, L.PT);
assert(iso(L.nextWeeklyResetMs(tueAt)) === '2027-01-12T20:48:00.000Z', 'same Tuesday at reset');
assert(iso(L.lastWeeklyResetMs(tueAt)) === '2027-01-05T20:48:00.000Z', 'cycle start at reset');

// US spring-forward in 2027 is March 14. Tuesday March 9 is still PST: 12:48 PM = 20:48 UTC
const pstWeekly = L.nextWeeklyResetMs(Date.UTC(2027, 2, 8, 18, 0, 0));
assert(iso(pstWeekly) === '2027-03-09T20:48:00.000Z', 'PST weekly reset ' + iso(pstWeekly));
assert(L.formatPacific(pstWeekly).indexOf('12:48') !== -1, 'PST wall clock ' + L.formatPacific(pstWeekly));

// Tuesday March 16, 2027 is PDT: 12:48 PM = 19:48 UTC
const dstWeekly = L.nextWeeklyResetMs(Date.UTC(2027, 2, 15, 18, 0, 0));
assert(iso(dstWeekly) === '2027-03-16T19:48:00.000Z', 'PDT weekly reset ' + iso(dstWeekly));
assert(L.formatPacific(dstWeekly).indexOf('12:48') !== -1, 'PDT wall clock ' + L.formatPacific(dstWeekly));
assert(iso(L.zonedWallTimeToUtcMs(2027, 3, 16, 12, 48, L.PT)) === '2027-03-16T19:48:00.000Z', 'PDT conversion');

// DST end in 2027 is November 7. Tuesday Nov 9 is PST again.
const afterFall = L.nextWeeklyResetMs(Date.UTC(2027, 10, 8, 18, 0, 0));
assert(iso(afterFall) === '2027-11-09T20:48:00.000Z', 'post-DST weekly ' + iso(afterFall));
assert(iso(L.zonedWallTimeToUtcMs(2027, 11, 2, 12, 48, L.PT)) === '2027-11-02T19:48:00.000Z', 'still PDT on Nov 2');

assert(L.barTone(0) === 'green' && L.barTone(59.9) === 'green', 'green under 60');
assert(L.barTone(60) === 'yellow' && L.barTone(80) === 'yellow', 'yellow 60-80');
assert(L.barTone(80.1) === 'red' && L.barTone(100) === 'red', 'red above 80');

const cycleStart = L.lastWeeklyResetMs(now);
const oneEntry = [{ts: cycleStart + 2 * 24 * 60 * 60 * 1000, weeklyPct: 20}];
const one = L.forecast(oneEntry, now);
assert(one.kind === 'ok', 'one-entry kind ' + one.kind + ' ' + one.text);
assert(one.basis === 'cycle-start', 'one-entry uses cycle start');
assert(one.projected > 20 && one.projected < 100, 'one-entry projection ' + one.projected);
assert(/estimate from the saved numbers/.test(one.text), 'estimate note');
assert(/You're fine/.test(one.text), 'fine line ' + one.text);
assert(/% left by Tuesday/.test(one.text), 'pace talks in percent left ' + one.text);

const twoEntries = [
  {ts: cycleStart + 1 * 24 * 60 * 60 * 1000, weeklyPct: 10},
  {ts: cycleStart + 3 * 24 * 60 * 60 * 1000, weeklyPct: 30}
];
const two = L.forecast(twoEntries, now);
assert(two.basis === 'entries', 'two-entry uses saved readings');
assert(Math.abs(two.rate - 10) < 1e-9, 'two-entry rate ' + two.rate);

const hot = [
  {ts: cycleStart + 1 * 24 * 60 * 60 * 1000, weeklyPct: 40},
  {ts: cycleStart + 2 * 24 * 60 * 60 * 1000, weeklyPct: 70}
];
const runout = L.forecast(hot, now);
assert(runout.kind === 'runout', 'runout kind ' + runout.kind + ' ' + runout.text);
assert(/run out/.test(runout.text) && /before the reset/.test(runout.text), 'runout line ' + runout.text);

const oldCycle = [{ts: cycleStart - 1000, weeklyPct: 90}];
const none = L.forecast(oldCycle, now);
assert(none.kind === 'none', 'ignore previous cycle');

const tooSoon = L.forecast([{ts: cycleStart + 10 * 60 * 1000, weeklyPct: 5}], cycleStart + 20 * 60 * 1000);
assert(tooSoon.kind === 'too-soon', 'too soon ' + tooSoon.kind);

const seed = {
  updatedAt: '2026-12-31T17:35:00-08:00',
  weeklyPercentUsed: 19.5,
  grokBotPercent: null,
  grokBuildPercent: null,
  additionalUsageThisMonthUsd: null,
  additionalCreditsLeftUsd: 0,
  plan: 'Premium',
  history: [{at: '2026-12-31T17:35:00-08:00', weeklyPercentUsed: 19.5}]
};
const seedTs = L.parseTimeMs(seed.updatedAt);
assert(iso(seedTs) === '2027-01-01T01:35:00.000Z', 'seed timestamp ' + iso(seedTs));
assert(L.formatUpdatedAutomatically(seedTs) === 'Updated automatically Dec 31, 5:35 PM',
  'updated line ' + L.formatUpdatedAutomatically(seedTs));
assert(L.formatHeadlineLeft(54.6) === '45.4% left', 'headline left ' + L.formatHeadlineLeft(54.6));
assert(L.remainingPct(54.6) === 45.4, 'remaining pct');
const resetLine = L.formatUsedResetLine(54.6, L.nextWeeklyResetMs(Date.UTC(2027, 0, 1, 17, 52, 0)));
assert(resetLine === '54.6% used · resets Tue, Jan 5, 12:48 PM', 'used reset line ' + resetLine);
assert(L.formatUpdatedShort(Date.UTC(2027, 0, 1, 17, 52, 0), Date.UTC(2027, 0, 1, 18, 51, 0)) === 'Updated 9:52 AM',
  'updated short ' + L.formatUpdatedShort(Date.UTC(2027, 0, 1, 17, 52, 0), Date.UTC(2027, 0, 1, 18, 51, 0)));
assert(!L.isStaleWeeklyReading(seedTs, Date.UTC(2027, 0, 1, 1, 42, 0)), 'seed is current this week');
assert(L.isStaleWeeklyReading(seedTs, Date.UTC(2027, 0, 5, 20, 49, 0)), 'seed stale after next reset');
const auto = L.currentAutoEntry(seed);
assert(auto.weeklyPct === 19.5 && auto.creditsLeftUsd === 0 && auto.plan === 'Premium', 'current auto entry');
assert(L.autoHistoryEntries(seed).length === 1, 'auto history');
assert(L.newestEntry([{ts: 1}, {ts: 3}, {ts: 2}]).ts === 3, 'newest entry');

console.log('usage logic tests passed');
