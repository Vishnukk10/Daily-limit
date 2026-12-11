// Backup helpers: describe a file, merge two sets of data, and make CSV for analysis.

export function describe(data) {
  const dates = [...data.entries, ...(data.incomes || [])].map((e) => e.date).sort();
  return {
    spends: data.entries.length,
    friends: (data.ious || []).length,
    months: Object.keys(data.plans).length,
    from: dates[0] || null,
    to: dates.at(-1) || null,
  };
}

const union = (mine = [], theirs = [], pick = (a) => a) => {
  const map = new Map(theirs.map((x) => [x.id, x]));
  for (const x of mine) map.set(x.id, map.has(x.id) ? pick(x, map.get(x.id)) : x);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
};

/** Keeps everything from both. Where both have the same item, this phone wins. */
export function merge(mine, theirs) {
  return {
    ...mine,
    plans: { ...theirs.plans, ...mine.plans },
    entries: union(mine.entries, theirs.entries),
    incomes: union(mine.incomes, theirs.incomes),
    ious: union(mine.ious, theirs.ious, (a, b) => (!a.settled && b.settled ? b : a)),
    goal: mine.goal || theirs.goal || null,
  };
}

// A leading = + - @ would run as a formula in a spreadsheet, so it gets a quote mark.
const cell = (value) => {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const weekday = (date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T12:00:00Z`).getUTCDay()];

export function spendsCSV(entries, incomes = []) {
  const rows = [
    ...entries.map((e) => [e.date, weekday(e.date), 'spend', e.category, e.note, e.amount / 100]),
    ...incomes.map((e) => [e.date, weekday(e.date), 'money_added', '', e.note, e.amount / 100]),
  ].sort((a, b) => a[0].localeCompare(b[0]));
  return csv([['date', 'weekday', 'type', 'category', 'note', 'amount_inr'], ...rows]);
}

export function daysCSV(days) {
  return csv([['date', 'weekday', 'limit_inr', 'spent_inr', 'saved_inr', 'over_inr'],
    ...days.filter((d) => d.status !== 'upcoming').map((d) => [d.date, weekday(d.date), d.limit / 100, d.spent / 100, d.saved / 100, d.over / 100])]);
}
