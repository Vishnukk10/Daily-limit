import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, split, daysInMonth, nextMonth } from '../js/engine.js';

const R = (n) => n * 100;
const plan = (amount, startDay = 1, bills = []) => ({ amount: R(amount), startDay, bills });
const spend = (date, rupees) => ({ date, amount: R(rupees) });
const day = (s, date) => s.months.flatMap((m) => m.days).find((d) => d.date === date);

test('calendar helpers', () => {
  assert.equal(daysInMonth('2027-02'), 28);
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(nextMonth('2026-12'), '2027-01');
});

test('split always adds up and is nearly equal', () => {
  for (const [total, n] of [[R(10000), 31], [1, 3], [123457, 7], [0, 5]]) {
    const p = split(total, n);
    assert.equal(p.reduce((a, b) => a + b, 0), total);
    assert.ok(p.every((x) => x >= 0));
  }
  assert.deepEqual(split(100, 0), []);
});

test('monthly money minus bills is divided across days', () => {
  const s = simulate({ '2026-11': plan(3500, 1, [{ name: 'Bus', amount: R(500) }]) }, [], '2026-11-01');
  assert.equal(s.today.limit, R(100));
  assert.equal(s.current.days.length, 30);
});

test('starting mid month divides over the remaining days only', () => {
  const s = simulate({ '2026-12': plan(2200, 10) }, [], '2026-12-10');
  assert.equal(s.current.days.length, 22);
  assert.equal(s.today.limit, R(100));
});

test('unspent money becomes savings only after the day ends', () => {
  const p = { '2026-11': plan(3000) };
  const e = [spend('2026-11-01', 40)];
  assert.equal(simulate(p, e, '2026-11-01').savings, 0);
  assert.equal(simulate(p, e, '2026-11-02').savings, R(60));
});

test('overspend uses savings first, coming days untouched', () => {
  const s = simulate({ '2026-11': plan(3000) }, [spend('2026-11-01', 20), spend('2026-11-02', 150)], '2026-11-02');
  assert.equal(s.today.fromSavings, R(50));
  assert.equal(s.today.fromDays, 0);
  assert.equal(s.savings, R(30));
  assert.equal(s.tomorrow.limit, R(100));
});

test('the agreed example: 300 over, no savings, 10 days left = 30 less each', () => {
  // 30-day month, day 20 leaves 10 days after it
  const s = simulate({ '2026-11': plan(1100, 20) }, [spend('2026-11-20', 400)], '2026-11-20');
  assert.equal(s.today.limit, R(100));
  assert.equal(s.today.fromDays, R(300));
  assert.equal(s.today.daysAfter, 10);
  assert.equal(s.today.perDayCut, R(30));
  assert.ok(s.current.days.slice(1).every((d) => d.limit === R(70)));
});

test('savings partly cover, remainder is spread', () => {
  const s = simulate({ '2026-11': plan(3000) }, [spend('2026-11-01', 80), spend('2026-11-02', 400)], '2026-11-02');
  assert.equal(s.today.fromSavings, R(20));
  assert.equal(s.today.fromDays, R(280));
  assert.equal(s.savings, 0);
  assert.equal(s.tomorrow.limit, R(90));
});

test('overspending everything creates a shortfall that next month repays', () => {
  const p = { '2026-11': plan(3000) };
  const s = simulate(p, [spend('2026-11-01', 3500)], '2026-11-01');
  assert.equal(s.today.shortfall, R(500));
  assert.equal(s.tomorrow.limit, 0);
  const dec = simulate(p, [spend('2026-11-01', 3500)], '2026-12-01');
  assert.equal(dec.current.openingDebt, R(500));
  assert.equal(dec.current.pool, R(2500));
});

test('last day overspend with no savings is a shortfall', () => {
  const s = simulate({ '2026-11': plan(100, 30) }, [spend('2026-11-30', 150)], '2026-11-30');
  assert.equal(s.today.shortfall, R(50));
  assert.equal(s.tomorrow, null);
});

test('savings carry into the next month and year', () => {
  const s = simulate({ '2026-12': plan(100, 31) }, [], '2027-01-01');
  assert.equal(s.savings, R(100));
  assert.equal(s.current.startDay, 1);
});

test('editing a month does not change earlier months', () => {
  const s = simulate({ '2026-11': plan(3000), '2026-12': plan(6200) }, [], '2026-12-01');
  assert.equal(s.months[0].amount, R(3000));
  assert.equal(s.today.limit, R(200));
});

test('backdated spend recalculates later days', () => {
  const p = { '2026-11': plan(3000) };
  assert.equal(simulate(p, [], '2026-11-03').savings, R(200));
  assert.equal(simulate(p, [spend('2026-11-01', 100)], '2026-11-03').savings, R(100));
});

test('no money is created or lost (3000 random histories)', () => {
  let seed = 7;
  const rand = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let run = 0; run < 3000; run++) {
    const plans = { '2026-11': { amount: rand(2000000), startDay: 1 + rand(30), bills: [{ name: 'x', amount: rand(300000) }] } };
    if (rand(2)) plans['2027-01'] = { amount: rand(2000000), startDay: 1, bills: [] };
    const month = ['2026-11', '2026-12', '2027-01', '2027-02'][rand(4)];
    const today = `${month}-${String(1 + rand(28)).padStart(2, '0')}`;
    const entries = [];
    for (let i = rand(40); i > 0; i--) {
      const d = `${['2026-11', '2026-12', '2027-01', '2027-02'][rand(4)]}-${String(1 + rand(28)).padStart(2, '0')}`;
      if (d <= today) entries.push({ date: d, amount: 1 + rand(rand(5) ? 60000 : 900000) });
    }
    const incomes = [];
    for (let i = rand(4); i > 0; i--) incomes.push({ date: `${month}-0${1 + rand(9)}`, amount: rand(200000) });
    const s = simulate(plans, entries, today, incomes.filter((x) => x.date <= today));
    if (!s.current.days.length) continue;
    for (const m of s.months) {
      const left = m.days.find((d) => d.status === 'today')?.left || 0;
      const coming = m.days.filter((d) => d.status === 'upcoming').reduce((a, d) => a + d.limit, 0);
      const moneyIn = m.openingSavings + m.amount + m.income - m.bills - m.openingDebt;
      const accounted = m.spent + m.savings + left + coming - m.debt;
      assert.equal(accounted, moneyIn, `run ${run} ${m.month}`);
      assert.ok(m.savings >= 0 && m.debt >= 0);
      assert.ok(m.days.every((d) => d.limit >= 0));
    }
  }
});
