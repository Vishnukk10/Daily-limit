// Pure money logic. No DOM, no storage. All amounts are integer paise (₹1 = 100).
// Everything is recalculated from plans + entries, so editing an old spend stays correct.

export const pad = (n) => String(n).padStart(2, '0');
export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const nextMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
};

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Split into n near-equal parts, in whole rupees where possible. Parts always add up to total. */
export function split(total, n) {
  if (n <= 0) return [];
  const rupees = Math.floor(total / 100);
  const each = Math.floor(rupees / n);
  const extra = rupees % n;
  const parts = Array.from({ length: n }, (_, i) => (each + (i < extra ? 1 : 0)) * 100);
  parts[0] += total - rupees * 100; // leftover paise
  return parts;
}

/** The plan for a month: its own, or the latest earlier one (starting on day 1). */
export function planFor(plans, month) {
  if (plans[month]) return plans[month];
  const earlier = Object.keys(plans).filter((m) => m < month).sort().pop();
  return earlier ? { ...plans[earlier], startDay: 1 } : null;
}

/**
 * Rules, applied to each day:
 *  - spend less than the limit: the rest goes to savings when the day ends
 *  - spend more: take from savings first, then lower all remaining days equally
 *  - nothing left anywhere: record a shortfall, repaid by next month
 */
export function simulate(plans, entries, today, incomes = []) {
  const first = Object.keys(plans).sort()[0];
  if (!first) return null;

  const spentOn = new Map();
  for (const e of entries) spentOn.set(e.date, (spentOn.get(e.date) || 0) + e.amount);

  const addedOn = new Map();
  for (const e of incomes) addedOn.set(e.date, (addedOn.get(e.date) || 0) + e.amount);

  let savings = 0;
  let debt = 0;
  const months = [];

  for (let month = first; month <= monthOf(today); month = nextMonth(month)) {
    const plan = planFor(plans, month);
    const total = daysInMonth(month);
    const startDay = Math.min(Math.max(plan.startDay || 1, 1), total);
    const bills = sum(plan.bills.map((b) => b.amount));
    const available = plan.amount - bills - debt;
    const pool = Math.max(available, 0);
    const openingDebt = debt;
    const openingSavings = savings;
    debt = Math.max(-available, 0);

    let limits = split(pool, total - startDay + 1);
    const days = [];
    let income = 0;

    for (let d = startDay; d <= total; d++) {
      const date = `${month}-${pad(d)}`;
      const limit = limits[0];
      limits = limits.slice(1);

      if (date > today) {
        days.push({ date, status: 'upcoming', limit });
        continue;
      }

      // Added money repays any shortfall first; the rest goes to savings.
      const added = addedOn.get(date) || 0;
      const repaid = Math.min(debt, added);
      debt -= repaid;
      savings += added - repaid;
      income += added;

      const spent = spentOn.get(date) || 0;
      const over = Math.max(spent - limit, 0);
      const fromSavings = Math.min(savings, over);
      savings -= fromSavings;
      const rest = over - fromSavings;
      const fromDays = Math.min(rest, sum(limits));
      let perDayCut = 0;
      if (fromDays > 0) {
        const before = limits[0];
        limits = split(sum(limits) - fromDays, limits.length);
        perDayCut = before - limits[0];
      }
      const shortfall = rest - fromDays;
      debt += shortfall;

      const closed = date < today;
      const left = Math.max(limit - spent, 0);
      if (closed) savings += left;

      days.push({
        date, status: closed ? 'past' : 'today', limit, spent, left,
        saved: closed ? left : 0,
        over, fromSavings, fromDays, perDayCut, shortfall,
        daysAfter: limits.length, savingsAfter: savings,
      });
      // limits[] now holds the updated plan for the coming days
      if (date === today) {
        for (let i = 0; i < limits.length; i++) {
          days.push({ date: `${month}-${pad(d + 1 + i)}`, status: 'upcoming', limit: limits[i] });
        }
        break;
      }
    }

    months.push({
      month, amount: plan.amount, bills, pool, income, startDay, openingSavings, openingDebt, days,
      spent: sum(days.map((x) => x.spent || 0)), savings, debt,
    });
  }

  const current = months[months.length - 1] || null;
  const todayRow = current?.days.find((x) => x.date === today) || null;
  const tomorrow = current?.days.find((x) => x.date > today) || null;
  return { months, current, today: todayRow, tomorrow, savings, debt };
}
