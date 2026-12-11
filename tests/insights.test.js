import test from 'node:test';
import assert from 'node:assert/strict';
import { byCategory, median, summary, cumulative, weekdays, streak, frequent, iouTotals } from '../js/insights.js';
import { describe, merge, spendsCSV, daysCSV } from '../js/backup.js';
import { simulate } from '../js/engine.js';
import { validate } from '../js/store.js';

const R = (n) => n * 100;
const e = (date, category, amount, note = '', id = `${date}${amount}`) => ({ id, date, category, amount, note });
const plans = { '2026-11': { amount: R(3000), startDay: 1, bills: [] } };

test('category totals for one month, biggest first', () => {
  const list = [e('2026-11-01', 'Food', 100), e('2026-11-02', 'Travel', 500), e('2026-11-03', 'Food', 100), e('2026-12-01', 'Food', 900)];
  assert.deepEqual(byCategory(list, '2026-11'), [['Travel', 500], ['Food', 200]]);
});

test('median and month summary', () => {
  assert.equal(median([5, 1, 9]), 5);
  assert.equal(median([1, 2, 3, 10]), 3);
  const entries = [e('2026-11-01', 'Food', R(50)), e('2026-11-02', 'Food', R(150)), e('2026-11-03', 'Fun', R(100))];
  const s = summary(simulate(plans, entries, '2026-11-06').current, entries);
  assert.equal(s.finished, 5);
  assert.equal(s.average, R(60));
  assert.equal(s.median, R(50));
  assert.equal(s.noSpend, 2);
  assert.equal(s.overDays, 1);
  assert.equal(s.biggest.amount, R(150));
  assert.equal(s.forecast.total, R(300 + 60 * 24));
  assert.ok(s.forecast.low <= s.forecast.total && s.forecast.total <= s.forecast.high);
});

test('no forecast from too little data or for a finished month', () => {
  assert.equal(summary(simulate(plans, [], '2026-11-04').current, []).forecast, null);
  assert.equal(summary(simulate(plans, [], '2026-12-04').months[0], []).forecast, null);
});

test('running total and even pace', () => {
  const entries = [e('2026-11-01', 'Food', R(50)), e('2026-11-02', 'Food', R(70))];
  const c = cumulative(simulate(plans, entries, '2026-11-02').current);
  assert.equal(c.length, 30);
  assert.equal(c[1].spent, R(120));
  assert.equal(c[2].spent, null);
  assert.equal(c.at(-1).pace, R(3000));
});

test('weekday averages start on Monday', () => {
  // 2 Nov 2026 is a Monday
  const w = weekdays([{ date: '2026-11-02', status: 'past', spent: 10 }, { date: '2026-11-09', status: 'past', spent: 30 }, { date: '2026-11-08', status: 'past', spent: 7 }]);
  assert.deepEqual(w[0], { n: 2, average: 20 });
  assert.deepEqual(w[6], { n: 1, average: 7 });
});

test('streak, repeats and friends totals', () => {
  const past = (over = 0) => ({ status: 'past', over });
  assert.equal(streak([past(), past(5), past(), past(), { status: 'today', over: 0 }]), 2);
  assert.equal(streak([past(), { status: 'today', over: 1 }]), 0);
  assert.deepEqual(frequent([e('d', 'Food', 10, 'Chai'), e('d', 'Food', 10, 'chai')]).map((x) => x.count), [2]);
  assert.deepEqual(iouTotals([{ kind: 'lent', amount: 5 }, { kind: 'lent', amount: 7, settled: 'x' }]), { lent: 5, borrowed: 0 });
});

test('added money goes to savings and repays any shortfall first', () => {
  const income = (date, rupees) => ({ date, amount: R(rupees) });
  const a = simulate(plans, [], '2026-11-01', [income('2026-11-01', 500)]);
  assert.equal(a.savings, R(500));
  assert.equal(a.today.limit, R(100));
  const b = simulate(plans, [e('2026-11-01', 'Food', R(3200))], '2026-11-02', [income('2026-11-02', 500)]);
  assert.equal(b.debt, 0);
  assert.equal(b.savings, R(300));
});

test('merge keeps both sides and never duplicates', () => {
  const mine = { version: 1, plans, entries: [e('2026-11-02', 'Food', 5, 'mine', 'a')], ious: [{ id: 'i', date: '2026-11-01', settled: null }] };
  const theirs = { version: 1, plans: { '2026-10': plans['2026-11'] }, entries: [e('2026-11-02', 'Food', 9, 'theirs', 'a'), e('2026-11-01', 'Fun', 1, '', 'b')], ious: [{ id: 'i', date: '2026-11-01', settled: '2026-11-03' }] };
  const m = merge(mine, theirs);
  assert.deepEqual(m.entries.map((x) => [x.id, x.note]), [['b', ''], ['a', 'mine']]);
  assert.equal(m.ious[0].settled, '2026-11-03');
  assert.deepEqual(Object.keys(m.plans).sort(), ['2026-10', '2026-11']);
  assert.deepEqual(merge(m, theirs).entries, m.entries);
  assert.deepEqual(describe(m), { spends: 2, friends: 1, months: 2, from: '2026-11-01', to: '2026-11-02' });
});

test('CSV is safe to open in a spreadsheet', () => {
  const text = spendsCSV([e('2026-11-02', 'Food', R(12.5), '=HYPERLINK("x"), hi')]);
  assert.ok(text.startsWith('date,weekday,type,category,note,amount_inr\r\n'));
  assert.ok(text.includes(`2026-11-02,Mon,spend,Food,"'=HYPERLINK(""x""), hi",12.5`));
  assert.equal(daysCSV(simulate(plans, [], '2026-11-02').current.days).trim().split('\r\n').length, 3);
});

test('old backups still load; broken data is rejected', () => {
  const old = { version: 1, plans: {}, entries: [] };
  assert.equal(validate(old), old);
  for (const bad of [{ ious: [{ person: 'A' }] }, { goal: { name: 'x', target: -1 } }, { incomes: [{ id: 'a' }] }]) {
    assert.throws(() => validate({ ...old, ...bad }));
  }
});
