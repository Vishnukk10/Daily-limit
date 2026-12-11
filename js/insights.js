// Pure statistics for the Insights screen. Amounts are integer paise.
const sum = (list) => list.reduce((a, b) => a + b, 0);

export function byCategory(entries, month) {
  const totals = {};
  for (const e of entries) if (e.date.startsWith(month)) totals[e.category] = (totals[e.category] || 0) + e.amount;
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
}

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
}

/** Days needed before a forecast means anything. */
export const MIN_DAYS = 5;

/** Statistics for one simulated month. "Finished" days exclude today, which is still open. */
export function summary(month, entries) {
  const seen = month.days.filter((d) => d.status !== 'upcoming');
  const finished = seen.filter((d) => d.status === 'past');
  const values = finished.map((d) => d.spent);
  const average = values.length ? Math.round(sum(values) / values.length) : 0;
  const remaining = month.days.length - seen.length;

  let forecast = null;
  if (values.length >= MIN_DAYS && seen.length > finished.length) {
    const sd = Math.sqrt(sum(values.map((v) => (v - average) ** 2)) / (values.length - 1));
    const total = month.spent + average * remaining;
    const margin = Math.round(sd * Math.sqrt(remaining));
    forecast = { total, low: Math.max(month.spent, total - margin), high: total + margin };
  }

  const mine = entries.filter((e) => e.date.startsWith(month.month));
  return {
    finished: finished.length,
    average,
    median: median(values),
    noSpend: finished.filter((d) => !d.spent).length,
    overDays: seen.filter((d) => d.over).length,
    biggest: mine.reduce((best, e) => (!best || e.amount > best.amount ? e : best), null),
    forecast,
  };
}

/** Running total per day, beside the total an even pace would reach. */
export function cumulative(month) {
  let actual = 0;
  let plan = 0;
  const even = month.pool / (month.days.length || 1);
  return month.days.map((d) => {
    plan += even;
    if (d.status !== 'upcoming') actual += d.spent;
    return { date: d.date, spent: d.status === 'upcoming' ? null : actual, pace: Math.round(plan) };
  });
}

/** Average spend per weekday, Monday first, over finished days. */
export function weekdays(days) {
  const buckets = Array.from({ length: 7 }, () => []);
  for (const d of days) {
    if (d.status !== 'past') continue;
    buckets[(new Date(`${d.date}T12:00:00Z`).getUTCDay() + 6) % 7].push(d.spent);
  }
  return buckets.map((b) => ({ n: b.length, average: b.length ? Math.round(sum(b) / b.length) : 0 }));
}

/** Finished days in a row, newest first, within the limit. Going over today breaks it. */
export function streak(days) {
  let count = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i];
    if (d.status === 'upcoming') continue;
    if (d.over) break;
    if (d.status === 'past') count++;
  }
  return count;
}

/** Spends repeated at least twice (same category, note and amount), most frequent first. */
export function frequent(entries, limit = 3) {
  const seen = new Map();
  for (const e of entries.slice(-120)) {
    const key = JSON.stringify([e.category, e.note.toLowerCase(), e.amount]);
    const item = seen.get(key) || { category: e.category, note: e.note, amount: e.amount, count: 0 };
    item.count++;
    seen.set(key, item);
  }
  return [...seen.values()].filter((x) => x.count > 1).sort((a, b) => b.count - a.count).slice(0, limit);
}

export function iouTotals(ious) {
  const open = ious.filter((x) => !x.settled);
  const total = (kind) => sum(open.filter((x) => x.kind === kind).map((x) => x.amount));
  return { lent: total('lent'), borrowed: total('borrowed') };
}
