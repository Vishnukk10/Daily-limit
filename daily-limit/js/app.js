import { simulate, planFor, toDateStr, monthOf, daysInMonth, split } from './engine.js';
import { load, save, validate, empty, persistent, keepUndo, readUndo, dropUndo } from './store.js';
import { describe, merge, spendsCSV, daysCSV } from './backup.js';
import { evaluate, press, OPERATORS } from './calc.js';
import { icon } from './icons.js';
import { byCategory, summary, cumulative, weekdays, streak, frequent, iouTotals, MIN_DAYS } from './insights.js';

const VERSION = '3.2.0';
const LOGO = (id) => `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="18" y1="18" x2="82" y2="82"><stop stop-color="#f6e19c"/><stop offset=".45" stop-color="#d3ad55"/><stop offset="1" stop-color="#2fd0a8"/></linearGradient></defs><circle cx="50" cy="50" r="33" fill="none" stroke="#ffffff1c" stroke-width="7"/><circle class="arc" cx="50" cy="50" r="33" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="78 100" transform="rotate(-90 50 50)"/><circle class="spot" cx="17.6" cy="43.8" r="5.2" fill="#fff"/><path class="rupee" d="M39 35H62M39 44.500H62M39 35h7c12.500 0 12.500 19 0 19h-6l17 15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CATEGORIES = ['Food', 'Travel', 'Study', 'Fun', 'Shopping', 'Other'];
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (sel, root = document) => root.querySelector(sel);
const root = $('#app');
const setup = $('#setup');
const pager = $('#pager');
const sheet = $('#sheet');
const tabbar = $('#tabbar');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (p) => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
// Estimates are shown in whole rupees: paise would suggest false precision.
const whole = (p) => money(Math.round(p / 100) * 100);
const toPaise = (text) => {
  const clean = String(text).replace(/[,\s₹]/g, '');
  if (!/^\d{1,8}(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
};
const today = () => toDateStr(new Date());
const dateLabel = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${s}T12:00:00`).toLocaleDateString('en-IN', opts);
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let data;
let state;
let tab = 0;
let viewMonth = null;
let filter = '';
let query = '';
let tools = ''; // '', 'search' or 'filter'
let renderedDay = today();

const run = () => simulate(data.plans, data.entries, today(), data.incomes || []);
const short = (d) => dateLabel(d, { day: 'numeric', month: 'short' });
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

function commit(next) {
  try {
    save(next);
  } catch {
    toast('Could not save. Phone storage may be full or blocked.');
    return false;
  }
  data = next;
  render();
  return true;
}

/* ---------- screens ---------- */

function render() {
  renderedDay = today();
  state = run();
  const ready = Boolean(state?.today);
  pager.hidden = tabbar.hidden = !ready;
  setup.hidden = ready;
  if (!state) return renderSetup();
  if (!ready) {
    setup.innerHTML = `<section class="box"><h2>Check your phone's date</h2><p class="muted">Today is before the day your budget starts.</p></section>`;
    return;
  }
  setup.innerHTML = '';
  renderHome();
  renderInsights();
  renderCards();
  renderFriends();
  showTab(tab);
}

function showTab(next) {
  const changed = next !== tab;
  tab = next;
  root.style.setProperty('--tab', tab);
  [...pager.children].forEach((pane, i) => { pane.inert = i !== tab; });
  for (const b of tabbar.querySelectorAll('button')) b.setAttribute('aria-current', Number(b.dataset.tab) === tab ? 'page' : 'false');
  if (changed) {
    const pane = pager.children[tab];
    pane.classList.remove('enter');
    void pane.offsetWidth; // restart the entrance animations
    pane.classList.add('enter');
  }
}

function renderHome() {
  const t = state.today;
  const value = t.over || t.left;
  const [rupees, paise] = (value / 100).toFixed(2).split('.');
  const figure = `₹${Number(rupees).toLocaleString('en-IN')}`;

  $('#pane-home').innerHTML = `
    <div class="top">
      <header class="bar"><span class="muted">${dateLabel(t.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <button class="circle" data-action="settings" aria-label="Settings">${icon('gear')}</button></header>
      <button class="edge" data-action="cards" aria-label="Show cards"><i></i><i></i><i></i></button>
      <div class="hero ${t.over ? 'over' : ''}">
        <span class="muted">${t.over ? 'Over today by' : 'Left to spend today'}</span>
        <p class="balance ${figure.length > 8 ? 'long' : ''}"><span data-testid="left" data-value="${Math.floor(value / 100)}">${figure}</span><small>.${paise}</small></p>
        <div class="actions">
          <button class="pill light" data-action="add">${icon('plus')}Add spend</button>
          <button class="pill" data-action="afford">${icon('Shopping')}Can I buy?</button>
          <button class="pill" data-action="income">${icon('saved')}Add money</button>
        </div>
        <dl class="mini">
          <div><dt>Savings</dt><dd data-testid="savings">${money(state.savings)}</dd></div>
          <div><dt>${state.tomorrow ? 'Tomorrow' : 'Last day'}</dt><dd data-testid="tomorrow">${state.tomorrow ? money(state.tomorrow.limit) : '—'}</dd></div>
          <div><dt>Limit today</dt><dd>${money(t.limit)}</dd></div>
        </dl>
      </div>
      ${monthCheck()}
      ${notice(t)}
      ${repeatRow()}
    </div>
    <div class="panel">
      <div class="grab" aria-hidden="true"></div>
      <div class="panel-head">
        <button class="circle soft" data-action="tool" data-tool="filter" aria-label="Filter by category" aria-expanded="${tools === 'filter'}">${icon('filter')}</button>
        <h2>Transactions</h2>
        <button class="circle soft" data-action="tool" data-tool="search" aria-label="Search" aria-expanded="${tools === 'search'}">${icon('search')}</button>
      </div>
      ${tools === 'search' ? `<input id="search" type="search" placeholder="Search note or category" aria-label="Search" value="${esc(query)}">` : ''}
      ${tools === 'filter' ? `<div class="chips">${['', ...CATEGORIES].map((c) => `<button class="chip" data-action="filter" data-cat="${c}" aria-pressed="${c === filter}">${c || 'All'}</button>`).join('')}</div>` : ''}
      <ul class="list" id="transactions"></ul>
    </div>`;
  renderTransactions();
  countUp();
}

// Roll the big number from its old value to the new one.
let shownValue = 0;
function countUp() {
  const el = $('#pane-home [data-testid=left]');
  const exact = el.textContent;
  const to = Number(el.dataset.value);
  const from = shownValue;
  shownValue = to;
  if (still() || from === to) return;
  const start = performance.now();
  const step = (now) => {
    const p = Math.min((now - start) / 700, 1);
    el.textContent = p < 1 ? `₹${Math.round(from + (to - from) * (1 - (1 - p) ** 3)).toLocaleString('en-IN')}` : exact;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// A new month reuses last month's money, so ask once whether that is still right.
function monthCheck() {
  if (data.plans[state.current.month]) return '';
  return `<section class="box check"><h2>New month</h2>
    <p class="muted">Is ${money(state.current.amount)} still your money for this month?</p>
    <div class="actions"><button class="pill light" data-action="keep-plan">Yes, keep it</button><button class="pill" data-action="settings">Change</button></div></section>`;
}

function repeatRow() {
  const list = frequent(data.entries);
  if (!list.length) return '';
  return `<h2 class="label">Quick add</h2><div class="repeat" role="group" aria-label="Repeat a spend">${list.map((x, i) => `
    <button data-action="repeat" data-i="${i}">${icon(x.category)}<span>${esc(x.note || x.category)}</span><b>${money(x.amount)}</b></button>`).join('')}</div>`;
}

function entryRow(e) {
  return `<li><button class="row" data-action="edit" data-id="${esc(e.id)}">
    <span class="avatar" data-cat="${esc(e.category)}">${icon(e.category)}</span>
    <span class="grow"><strong>${esc(e.note || e.category)}</strong><small>${esc(e.category)}</small></span>
    <span class="amount">−${money(e.amount)}</span></button></li>`;
}

// Spends, newest first. Money saved on a finished day shows like money coming in.
function renderTransactions() {
  const q = query.trim().toLowerCase();
  const matches = data.entries.filter((e) => (!filter || e.category === filter)
    && (!q || `${e.note} ${e.category} ${e.amount / 100}`.toLowerCase().includes(q))).reverse();
  const rows = matches.map((e) => ({ date: e.date, spent: e.amount, html: entryRow(e) }));
  if (!filter) {
    for (const x of data.incomes || []) {
      if (q && !`${x.note} money added ${x.amount / 100}`.toLowerCase().includes(q)) continue;
      rows.push({ date: x.date, html: `<li><button class="row" data-action="income-delete" data-id="${esc(x.id)}">
        <span class="avatar saved">${icon('plus')}</span>
        <span class="grow"><strong>${esc(x.note || 'Money added')}</strong><small>Added to savings</small></span>
        <span class="amount plus">+${money(x.amount)}</span></button></li>` });
    }
  }
  if (!q && !filter) {
    for (const d of state.months.flatMap((m) => m.days)) {
      if (d.status === 'past' && d.saved) {
        rows.push({ date: d.date, html: `<li><button class="row" data-action="day" data-date="${d.date}">
          <span class="avatar saved">${icon('saved')}</span>
          <span class="grow"><strong>Saved</strong><small>Unspent that day</small></span>
          <span class="amount plus">+${money(d.saved)}</span></button></li>` });
      }
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date)); // stable: keeps newest entry first within a day
  // One heading per day, with what was spent that day.
  const totals = {};
  for (const r of rows) totals[r.date] = (totals[r.date] || 0) + (r.spent || 0);
  const before = new Date(`${today()}T12:00:00`);
  before.setDate(before.getDate() - 1);
  const dayName = (d) => (d === today() ? 'Today' : d === toDateStr(before) ? 'Yesterday' : dateLabel(d));
  let heading = '';
  $('#transactions').innerHTML = rows.length
    ? rows.slice(0, 100).map((r, i) => {
      const head = r.date === heading ? '' : `<li class="day-head"><span>${dayName(r.date)}</span><span>${totals[r.date] ? `Spent ${money(totals[r.date])}` : ''}</span></li>`;
      heading = r.date;
      return head + r.html.replace('<li>', `<li style="--n:${Math.min(i, 8)}">`);
    }).join('')
    : `<li class="none">${q || filter ? 'Nothing matches.' : 'No spends yet.'}</li>`;
}

function notice(t) {
  if (!t.over) return '';
  return `<section class="warn" role="status"><ul>${overLines(t).map((l) => `<li>${l}</li>`).join('')}</ul></section>`;
}

function overLines(t) {
  const lines = [];
  if (t.fromSavings) lines.push(`<b>${money(t.fromSavings)}</b> taken from your savings`);
  if (t.fromDays) {
    const each = t.perDayCut ? `, about <b>${money(t.perDayCut)}</b> less each day` : '';
    lines.push(`<b>${money(t.fromDays)}</b> taken from the next ${t.daysAfter} day${t.daysAfter > 1 ? 's' : ''}${each}`);
  }
  if (t.shortfall) lines.push(`<b>${money(t.shortfall)}</b> is more than you have this month. Next month repays it.`);
  return lines;
}

const CHIP = `<svg class="chip-art" viewBox="0 0 46 34" aria-hidden="true"><rect width="46" height="34" rx="7" fill="url(#chip)"/>
  <path d="M0 11h13q4 0 4 4v4q0 4-4 4H0M46 11H33q-4 0-4 4v4q0 4 4 4h13M17 15h12M17 19h12M23 0v11M23 23v11" fill="none" stroke="#6b5320" stroke-width="1" opacity=".7"/></svg>`;
const WAVES = `<svg class="waves" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8.5q2.5 3.5 0 7M11 6q4 6 0 12M15 3.5q5.5 8.5 0 17"/></svg>`;

function renderCards() {
  const t = state.today;
  const coming = state.current.days.filter((d) => d.status === 'upcoming');
  const monthLeft = t.left + coming.reduce((a, d) => a + d.limit, 0);
  const button = (action, label, name) => `<button data-action="${action}">${icon(name)}${label}</button>`;
  const card = (i, cls, name, value, caption, middle, end, rows, buttons) => `
    <article class="card ${cls}" style="--i:${i}">
      <div class="card-inner">
        <button class="face-front" data-action="flip" aria-label="${name} card, ${value}. Show details">
          <span class="card-row"><span class="brand">Daily Limit</span><span class="card-name">${name}</span></span>
          <span class="card-row chip-row">${CHIP}${WAVES}</span>
          <span class="card-value">${value}</span>
          <span class="card-row foot"><span>${caption}</span><span>${middle}</span><span>${end}</span></span>
        </button>
        <div class="face-back" inert>
          <div class="stripe" aria-hidden="true"></div>
          <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <div class="back-actions">${buttons}<button data-action="flip">${icon('repeat')}Flip back</button></div>
        </div>
      </div>
    </article>`;

  $('#pane-cards').innerHTML = `
    <svg width="0" height="0" aria-hidden="true" style="position:absolute"><linearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#f7e3a1"/><stop offset=".5" stop-color="#c9a24a"/><stop offset="1" stop-color="#f2d98c"/></linearGradient></svg>
    <div class="top">
      <header class="bar"><h1>Cards</h1><button class="pill light" data-action="settings">Edit budget</button></header>
      ${card(0, 'gold', 'Today', money(t.left), 'Left to spend', `of ${money(t.limit)}`, short(t.date),
        [['Limit today', money(t.limit)], ['Spent today', money(t.spent)], ['Tomorrow', state.tomorrow ? money(state.tomorrow.limit) : '—']],
        button('add', 'Add spend', 'plus'))}
      ${card(1, 'emerald', 'Savings', money(state.savings), 'Pays first', 'if you overspend', 'Carries over',
        [['Saved up', money(state.savings)], ['Under limit', `${streak(allDays())} days in a row`], ['To repay', money(state.debt)]],
        button('goal', 'Goal', 'target'))}
      ${card(2, 'sapphire', 'Month', money(monthLeft), 'Left', `of ${money(state.current.pool)}`, `${coming.length} days to go`,
        [['To spend', money(state.current.pool)], ['Spent', money(state.current.spent)], ['Bills aside', money(state.current.bills)]],
        button('history', 'Calendar', 'list'))}
      <p class="muted center">Tap a card to flip it</p>
    </div>`;
}

const allDays = () => state.months.flatMap((m) => m.days);

function renderInsights() {
  const month = state.months.find((m) => m.month === viewMonth) || state.current;
  const index = state.months.indexOf(month);
  const stats = summary(month, data.entries);
  const cats = byCategory(data.entries, month.month);
  const total = month.spent || 1;
  const monthName = dateLabel(`${month.month}-01`, { month: 'long', year: 'numeric' });
  const week = weekdays(allDays());
  const weekDays = week.reduce((a, d) => a + d.n, 0);
  const goal = data.goal;
  const part = goal ? Math.min(state.savings / goal.target, 1) : 0;
  const tile = (label, value, help) => `<div class="tile"><small>${label}</small><strong>${value}</strong><span>${help}</span></div>`;
  const arrow = (m, name, label) => `<button class="circle dim" data-action="month" data-month="${m?.month || ''}" aria-label="${label}" ${m ? '' : 'disabled'}>${icon(name)}</button>`;

  $('#pane-insights').innerHTML = `
    <div class="top">
      <header class="bar"><h1>Insights</h1><span class="streak">${icon('flame')}${streak(allDays())} day streak</span></header>
      <div class="switch">${arrow(state.months[index - 1], 'left', 'Previous month')}<h2 id="month-name">${monthName}</h2>${arrow(state.months[index + 1], 'right', 'Next month')}</div>

      <div class="tiles">
        ${tile('Total spent', money(month.spent), `of ${money(month.pool)}`)}
        ${tile('Average day', stats.finished ? money(stats.average) : '—', 'finished days only')}
        ${tile('Typical day', stats.finished ? money(stats.median) : '—', 'median: the middle day')}
        ${tile('Over limit', `${stats.overDays} day${stats.overDays === 1 ? '' : 's'}`, `${stats.noSpend} with no spend`)}
      </div>

      ${paceCard(month, stats)}
      ${calendarCard(month)}

      <section class="box"><h2>Where it went</h2>
        ${cats.length ? `<ul class="shares">${cats.map(([name, value], i) => `
          <li style="--i:${i}" data-cat="${esc(name)}">${icon(name)}<span>${esc(name)}</span><b>${money(value)}</b><em>${Math.round((value / total) * 100)}%</em>
            <i><u style="width:${Math.max(2, Math.round((value / cats[0][1]) * 100))}%"></u></i></li>`).join('')}</ul>`
          : '<p class="muted">No spends this month.</p>'}
      </section>

      <section class="box"><h2>Average by weekday</h2>
        ${weekDays >= 7 ? weekdayChart(week) : `<p class="muted">Needs 7 finished days. You have ${weekDays}.</p>`}
      </section>

      <section class="box"><h2>What your data says</h2>
        <ul class="findings">${findings(month, stats, cats, week).map((f) => `<li>${f}</li>`).join('')}</ul>
        <p class="muted">A day with nothing entered counts as ₹0.</p>
      </section>

      <button class="box goal" data-action="goal">
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18"/><circle class="ring" cx="22" cy="22" r="18" pathLength="100" style="stroke-dasharray:${part * 100} 100"/></svg>
        <span>${goal ? `<strong>${esc(goal.name)}</strong><small>${money(Math.min(state.savings, goal.target))} of ${money(goal.target)}</small>`
          : '<strong>Set a savings goal</strong><small>Headphones, a trip, anything</small>'}</span>
        <b>${goal ? `${Math.floor(part * 100)}%` : icon('right')}</b>
      </button>
    </div>`;
}

// Chart geometry shared by drawing and dragging.
const W = 320;
const H = 150;
let pacePoints = [];

function paceCard(month, stats) {
  const series = cumulative(month);
  pacePoints = series;
  const last = series.reduce((a, d, i) => (d.spent === null ? a : i), 0);
  const top = Math.max(month.pool, month.spent, stats.forecast?.high || 0, 1) * 1.05;
  const x = (i) => ((i / Math.max(series.length - 1, 1)) * W).toFixed(1);
  const y = (v) => (H - (v / top) * H).toFixed(1);
  const line = series.slice(0, last + 1).map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.spent)}`).join('');
  const f = stats.forecast;
  const end = series.length - 1;

  return `<section class="box"><h2>Running total</h2>
    <div class="legend"><span class="l-spent">Spent</span><span class="l-pace">Even pace</span>${f ? '<span class="l-forecast">Forecast</span>' : ''}</div>
    <div class="pace" tabindex="0" role="slider" aria-label="Running total by day. Use arrow keys." aria-valuemin="1" aria-valuemax="${series.length}" data-at="${last}">
      <svg viewBox="-4 -6 ${W + 8} ${H + 12}" preserveAspectRatio="none">
        <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#25c9a4" stop-opacity=".4"/><stop offset="1" stop-color="#25c9a4" stop-opacity="0"/></linearGradient></defs>
        <path class="gridline" d="M0 ${H}H${W}M0 ${H / 2}H${W}M0 0H${W}"/>
        <path class="even" d="M${x(0)} ${y(series[0].pace)}L${x(end)} ${y(series[end].pace)}"/>
        ${f ? `<path class="band" d="M${x(last)} ${y(series[last].spent)}L${x(end)} ${y(f.high)}L${x(end)} ${y(f.low)}Z"/>
          <path class="forecast" d="M${x(last)} ${y(series[last].spent)}L${x(end)} ${y(f.total)}"/>` : ''}
        <path class="area" d="${line}L${x(last)} ${H}L0 ${H}Z" fill="url(#fill)"/>
        <path class="spent" pathLength="100" d="${line}"/>
        <path class="cursor" d="M${x(last)} 0V${H}"/>
      </svg>
      <i class="dot" style="left:${(last / Math.max(end, 1)) * 100}%;top:${(1 - series[last].spent / top) * 100}%"></i>
    </div>
    <div class="axis"><span>${short(series[0].date)}</span><span>${short(series[end].date)}</span></div>
    <p class="readout" aria-live="polite">${readout(last)}</p>
    <p class="muted">${f ? `At this rate you finish near <b>${whole(f.total)}</b> (rough range ${whole(f.low)} to ${whole(f.high)}), against ${money(month.pool)}.`
      : month === state.current ? `A forecast appears after ${MIN_DAYS} finished days. You have ${stats.finished}.` : 'This month is finished.'}</p>
  </section>`;
}

function readout(i) {
  const d = pacePoints[i];
  if (d.spent === null) return `<b>${short(d.date)}</b> · even pace ${whole(d.pace)}`;
  const gap = d.pace - d.spent;
  return `<b>${short(d.date)}</b> · spent ${money(d.spent)} · ${whole(Math.abs(gap))} ${gap >= 0 ? 'under' : 'over'} even pace`;
}

function scrub(chart, clientX, wanted) {
  const r = chart.getBoundingClientRect();
  const end = pacePoints.length - 1;
  const raw = wanted ?? Math.round(((clientX - r.left) / r.width) * end);
  const i = Math.min(Math.max(raw, 0), end);
  chart.dataset.at = i;
  chart.setAttribute('aria-valuenow', i + 1);
  const x = (i / Math.max(end, 1)) * W;
  chart.querySelector('.cursor').setAttribute('d', `M${x} 0V${H}`);
  chart.querySelector('.cursor').style.opacity = 1;
  chart.closest('.box').querySelector('.readout').innerHTML = readout(i);
}

function calendarCard(month) {
  const lead = (new Date(`${month.month}-01T12:00:00`).getDay() + 6) % 7;
  const byDate = new Map(month.days.map((d) => [d.date, d]));
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let n = 1; n <= daysInMonth(month.month); n++) {
    const date = `${month.month}-${String(n).padStart(2, '0')}`;
    const d = byDate.get(date);
    if (!d) cells.push(`<span class="off">${n}</span>`);
    else if (d.status === 'upcoming') cells.push(`<button class="next" data-action="planned" data-date="${date}" data-limit="${d.limit}" aria-label="${short(date)}, planned ${money(d.limit)}">${n}</button>`);
    else {
      // Darker to brighter green as the day uses more of its limit.
      const level = d.over ? 'over' : !d.spent ? 'l0' : `l${Math.min(4, Math.max(1, Math.ceil((d.spent / (d.limit || 1)) * 4)))}`;
      cells.push(`<button class="${level} ${d.status}" data-action="day" data-date="${date}" aria-label="${short(date)}, spent ${money(d.spent)} of ${money(d.limit)}${d.over ? ', over' : ''}">${n}</button>`);
    }
  }
  return `<section class="box" id="calendar"><h2>Calendar</h2>
    <div class="cal"><b>M</b><b>T</b><b>W</b><b>T</b><b>F</b><b>S</b><b>S</b>${cells.join('')}</div>
    <div class="key"><span>No spend</span><i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>Full limit</span><i class="over"></i><span>Over</span></div>
    <p class="muted">Tap a day to see or add spends.</p></section>`;
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function weekdayChart(week) {
  const peak = Math.max(1, ...week.map((d) => d.average));
  return `<div class="week">${week.map((d, i) => `
    <div style="--i:${i}" role="img" aria-label="${WEEK[i]}: average ${money(d.average)}">
      <small>₹${Math.round(d.average / 100).toLocaleString('en-IN', { notation: 'compact' })}</small>
      <span><i style="height:${Math.round((d.average / peak) * 100)}%"></i></span><small>${WEEK[i]}</small></div>`).join('')}</div>`;
}

// Plain sentences, each only when there is enough data to support it.
function findings(month, stats, cats, week) {
  const list = [];
  if (cats.length) list.push(`<b>${esc(cats[0][0])}</b> takes ${Math.round((cats[0][1] / month.spent) * 100)}% of your spending.`);
  if (stats.biggest) list.push(`Biggest spend: <b>${money(stats.biggest.amount)}</b> on ${esc(stats.biggest.note || stats.biggest.category)}, ${short(stats.biggest.date)}.`);
  if (stats.finished >= MIN_DAYS && stats.median && stats.average > stats.median * 1.25) {
    list.push(`Your average (${money(stats.average)}) is well above your typical day (${money(stats.median)}). A few big days are pulling it up.`);
  }
  const mean = (group) => {
    const n = group.reduce((a, d) => a + d.n, 0);
    return { n, value: n ? group.reduce((a, d) => a + d.average * d.n, 0) / n : 0 };
  };
  const work = mean(week.slice(0, 5));
  const rest = mean(week.slice(5));
  if (work.n >= 5 && rest.n >= 2 && work.value && rest.value) {
    const ratio = rest.value / work.value;
    if (ratio >= 1.2) list.push(`Weekend days cost <b>${ratio.toFixed(1)}×</b> your weekdays.`);
    else if (ratio <= 0.8) list.push(`Weekdays cost <b>${(1 / ratio).toFixed(1)}×</b> your weekend days.`);
  }
  const before = state.months[state.months.indexOf(month) - 1];
  if (before && stats.finished >= MIN_DAYS) {
    const earlier = summary(before, data.entries);
    if (earlier.finished >= MIN_DAYS && earlier.average) {
      const change = Math.round(((stats.average - earlier.average) / earlier.average) * 100);
      list.push(`Your average day is <b>${Math.abs(change)}% ${change > 0 ? 'higher' : 'lower'}</b> than the month before.`);
    }
  }
  return list.length ? list : ['Add a few spends and patterns will show here.'];
}

function renderFriends() {
  const ious = data.ious || [];
  const totals = iouTotals(ious);
  const sorted = [...ious].reverse().sort((a, b) => Boolean(a.settled) - Boolean(b.settled));

  $('#pane-friends').innerHTML = `
    <div class="top">
      <header class="bar"><h1>Friends</h1><button class="pill light" data-action="iou">${icon('plus')}Add</button></header>
      <div class="tiles">
        <div class="tile"><small>You get back</small><strong class="up">${money(totals.lent)}</strong></div>
        <div class="tile"><small>You owe</small><strong class="down">${money(totals.borrowed)}</strong></div>
      </div>
    </div>
    <div class="panel">
      <div class="grab" aria-hidden="true"></div>
      <p class="muted center">Kept separately. It doesn't change your daily limit.</p>
      <ul class="list">${sorted.map((x) => `
        <li class="iou ${x.settled ? 'settled' : ''}">
          <div class="row"><span class="avatar initial">${esc([...x.person][0]?.toUpperCase() || '?')}</span>
            <span class="grow"><strong>${esc(x.person)}</strong><small>${x.settled ? `Settled ${short(x.settled)}` : `${x.kind === 'lent' ? 'You lent' : 'You borrowed'} · ${short(x.date)}`}</small></span>
            <span class="amount ${x.kind === 'lent' ? 'plus' : 'minus'}">${money(x.amount)}</span></div>
          <div class="iou-actions">
            ${!x.settled && x.kind === 'lent' ? `<a href="${remindLink(x)}" target="_blank" rel="noopener">Remind on WhatsApp</a>` : ''}
            <button data-action="${x.settled ? 'iou-delete' : 'iou-settle'}" data-id="${esc(x.id)}">${x.settled ? 'Delete' : 'Mark settled'}</button>
          </div>
        </li>`).join('') || '<li class="none">No money lent or borrowed.</li>'}</ul>
    </div>`;
}

const remindLink = (x) => `https://wa.me/?text=${encodeURIComponent(`Hi ${x.person}, a small reminder about the ${money(x.amount)} from ${short(x.date)}. Send it when you can.`)}`;

function goalSheet() {
  const goal = data.goal;
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>Savings goal</h2>
    <div class="fields one"><input id="goal-name" aria-label="Goal name" placeholder="What are you saving for?" maxlength="30" value="${esc(goal?.name || '')}">
    <input id="goal-target" aria-label="Goal amount" inputmode="decimal" placeholder="Amount in ₹" value="${goal ? goal.target / 100 : ''}"></div>
    <p class="error" id="sheet-error" role="alert"></p>
    <button class="primary" id="save-goal">Save goal</button>
    ${goal ? '<button class="ghost danger" id="remove-goal">Remove goal</button>' : ''}
    <button class="ghost" data-action="close">Cancel</button>`);
  sheet.onclick = (ev) => {
    if (outside(ev)) return sheet.close();
    const b = ev.target.closest('button');
    if (b?.id === 'save-goal') {
      const name = $('#goal-name', sheet).value.trim();
      const target = toPaise($('#goal-target', sheet).value);
      if (!name || !target) { $('#sheet-error', sheet).textContent = 'Enter a name and an amount.'; return; }
      if (commit({ ...data, goal: { name, target } })) sheet.close();
    } else if (b?.id === 'remove-goal') { if (commit({ ...data, goal: null })) sheet.close(); }
    else if (b?.dataset.action === 'close') sheet.close();
  };
}

function iouSheet() {
  let kind = 'lent';
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>Money with a friend</h2>
    <div class="chips middle"><button class="chip" data-kind="lent" aria-pressed="true">I lent</button><button class="chip" data-kind="borrowed" aria-pressed="false">I borrowed</button></div>
    <div class="fields one"><input id="iou-person" aria-label="Friend's name" placeholder="Friend's name" maxlength="30">
    <input id="iou-amount" aria-label="Amount" inputmode="decimal" placeholder="Amount in ₹"></div>
    <p class="error" id="sheet-error" role="alert"></p>
    <button class="primary" id="save-iou">Save</button><button class="ghost" data-action="close">Cancel</button>`);
  sheet.onclick = (ev) => {
    if (outside(ev)) return sheet.close();
    const b = ev.target.closest('button');
    if (b?.dataset.kind) {
      kind = b.dataset.kind;
      for (const c of sheet.querySelectorAll('.chip')) c.setAttribute('aria-pressed', String(c.dataset.kind === kind));
    } else if (b?.id === 'save-iou') {
      const person = $('#iou-person', sheet).value.trim();
      const amount = toPaise($('#iou-amount', sheet).value);
      if (!person || !amount) { $('#sheet-error', sheet).textContent = "Enter your friend's name and an amount."; return; }
      if (commit({ ...data, ious: [...(data.ious || []), { id: uid(), person, amount, kind, date: today(), settled: null }] })) sheet.close();
    } else if (b?.dataset.action === 'close') sheet.close();
  };
}

function budgetForm(plan, startDay, button) {
  return `<form id="budget" novalidate>
    <section class="box">
      <label for="amount">Money for the month</label>
      <div class="money-input"><span>₹</span><input id="amount" inputmode="decimal" autocomplete="off" placeholder="5000" value="${plan.amount ? plan.amount / 100 : ''}"></div>
    </section>
    <section class="box">
      <h2>Bills to keep aside</h2>
      <p class="muted">Rent, bus pass, recharge. Don't add these again as daily spends.</p>
      <div id="bills">${plan.bills.map(billRow).join('')}</div>
      <button type="button" class="ghost" data-action="add-bill">+ Add a bill</button>
    </section>
    <p class="preview" id="preview" data-start="${startDay}" aria-live="polite"></p>
    <p class="error" id="error" role="alert"></p>
    <button class="primary" type="button" data-action="save-budget">${button}</button>
  </form>`;
}

const billRow = (b = { name: '', amount: 0 }) => `<div class="bill">
  <input class="bill-name" aria-label="Bill name" placeholder="Bus pass" maxlength="30" value="${esc(b.name)}">
  <input class="bill-amount" aria-label="Bill amount" inputmode="decimal" placeholder="₹" value="${b.amount ? b.amount / 100 : ''}">
  <button type="button" class="remove" data-action="remove-bill" aria-label="Remove bill">×</button></div>`;

function readBudget() {
  const amount = toPaise($('#amount').value);
  if (!amount) return { error: 'Enter your monthly money, for example 5000.' };
  const bills = [];
  for (const row of document.querySelectorAll('.bill')) {
    const name = $('.bill-name', row).value.trim();
    const text = $('.bill-amount', row).value.trim();
    if (!name && !text) continue;
    const value = toPaise(text);
    if (!value) return { error: `Enter an amount for ${name || 'each bill'}.` };
    bills.push({ name: name || 'Bill', amount: value });
  }
  if (bills.reduce((a, b) => a + b.amount, 0) >= amount) return { error: 'Your bills use up all the money. Nothing is left to split.' };
  return { amount, bills };
}

function updatePreview() {
  const el = $('#preview');
  if (!el) return;
  const result = readBudget();
  if (result.error) { el.textContent = ''; return; }
  const days = daysInMonth(monthOf(today())) - Number(el.dataset.start) + 1;
  const pool = result.amount - result.bills.reduce((a, b) => a + b.amount, 0);
  el.innerHTML = `<strong>${money(split(pool, days).at(-1))}</strong> a day for ${days} day${days > 1 ? 's' : ''}`;
}

function renderSetup() {
  const month = new Date().toLocaleDateString('en-IN', { month: 'long' });
  setup.innerHTML = `
    <header>${LOGO('setup-gold')}<p class="muted">Daily Limit</p><h1>Set up your month</h1>
    <p class="muted">Enter the money you have for the rest of ${month}. It is split from today.</p></header>
    ${budgetForm({ amount: 0, bills: [] }, new Date().getDate(), 'Start tracking')}
    <label class="ghost file">Restore from a backup<input type="file" id="import" accept="application/json,.json"></label>`;
}

/* ---------- sheets ---------- */

function openSheet(kind, html) {
  sheet.className = kind;
  sheet.innerHTML = html;
  sheet.onkeydown = null;
  sheet.onclick = null;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  root.classList.add('behind');
}
sheet.addEventListener('close', () => {
  if (sheet.open) return;
  sheet.innerHTML = '';
  root.classList.remove('behind');
});

const outside = (ev) => {
  const r = sheet.getBoundingClientRect();
  return ev.target === sheet && (ev.clientY < r.top || ev.clientX < r.left || ev.clientX > r.right);
};

function settingsSheet() {
  const plan = planFor(data.plans, state.current.month);
  openSheet('settings', `
    <header class="bar"><h1>Settings</h1><button class="pill light" data-action="close">Done</button></header>

    <h2 class="group">Monthly budget</h2>
    <p class="muted">Changes recalculate this month and apply onwards.</p>
    ${budgetForm(plan, state.current.startDay, 'Save changes')}

    <h2 class="group">Backup and restore</h2>
    <section class="box">
      <p class="muted">Your data lives only on this phone. ${data.lastBackup ? `Last backup: ${dateLabel(data.lastBackup)}.` : 'No backup saved yet.'}</p>
      <button class="ghost" data-action="export">Save a backup</button>
      <label class="ghost file">Restore from a backup<input type="file" id="import" accept="application/json,.json"></label>
      ${readUndo() ? '<button class="ghost" data-action="undo">Undo last restore</button>' : ''}
    </section>

    <h2 class="group">Export for analysis</h2>
    <section class="box">
      <p class="muted">CSV files for Excel or pandas. They cannot be restored.</p>
      <button class="ghost" data-action="csv-spends">Spends as CSV</button>
      <button class="ghost" data-action="csv-days">Daily summary as CSV</button>
    </section>

    <h2 class="group">Reset</h2>
    <section class="box">
      <p class="muted">Deletes all data on this phone.</p>
      <button class="ghost danger" data-action="reset">Erase everything</button>
    </section>

    <h2 class="group">About</h2>
    <section class="box about">${LOGO('about-gold')}
      <div><strong>Daily Limit</strong><span class="muted">Version ${VERSION}</span><span class="muted">Developer: Vishnu K K</span></div>
    </section>`);
  updatePreview();
}

function spendSheet(entry, { date = today(), category = 'Food', amount: preset, note = '' } = {}) {
  let expression = entry || preset ? String((entry?.amount ?? preset) / 100) : '';
  let chosenCategory = entry?.category || category;
  let done = false;
  const first = `${state.months[0].month}-${String(state.months[0].startDay).padStart(2, '0')}`;

  openSheet('entry', `
    <div class="grab" aria-hidden="true"></div>
    <div class="entry-head">
      <button class="circle soft" data-action="close" aria-label="Cancel">${icon('close')}</button>
      <h2>${entry ? 'Edit spend' : 'New spend'}</h2>
      ${entry ? `<button class="circle soft minus" id="delete" aria-label="Delete">${icon('trash')}</button>` : '<span class="circle"></span>'}
    </div>
    <div class="chips scroll" role="group" aria-label="Category">
      ${CATEGORIES.map((n) => `<button class="chip" data-cat="${n}">${icon(n)}${n}</button>`).join('')}
    </div>
    <div class="fields">
      <input id="note" placeholder="Note (optional)" aria-label="Note" maxlength="40" value="${esc(entry?.note ?? note)}">
      <input id="date" type="date" aria-label="Date" min="${first}" max="${today()}" value="${entry?.date || date}">
    </div>
    <div class="amount-area">
      <output id="display" aria-live="polite"></output>
      <button class="equals" id="equals" hidden></button>
      <p class="muted" id="available"></p>
    </div>
    <p class="error" id="sheet-error" role="alert"></p>
    <div class="slider" id="slider">
      <button id="knob" aria-label="Confirm">${icon('arrow')}</button><span>Swipe right to ${entry ? 'save' : 'confirm'}</span>
    </div>
    <div class="operators">${OPERATORS.map((o) => `<button data-key="${o}">${o}</button>`).join('')}</div>
    <div class="keypad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => `<button data-key="${k}" aria-label="${k === '⌫' ? 'Delete digit' : k}">${k}</button>`).join('')}
    </div>`);

  const display = $('#display', sheet);
  const slider = $('#slider', sheet);
  const knob = $('#knob', sheet);

  const paint = (animateLast) => {
    const value = evaluate(expression);
    const chars = [...(expression || '0')];
    display.innerHTML = `<span class="sign">₹</span>${chars.map((c, i) =>
      `<span class="${OPERATORS.includes(c) ? 'op' : ''} ${animateLast && i === chars.length - 1 ? 'pop' : ''}">${c}</span>`).join('')}`;
    display.classList.toggle('empty', !expression);
    display.classList.toggle('long', chars.length > 7);
    const equals = $('#equals', sheet);
    equals.hidden = !/\d[+−×÷]\d/.test(expression);
    equals.textContent = value === null ? 'Not a valid amount' : `= ${money(value)}`;
    slider.classList.toggle('ready', Boolean(value));
    knob.disabled = !value;
    const day = state.current.days.find((d) => d.date === $('#date', sheet).value);
    $('#available', sheet).textContent = day?.status === 'today' ? `Left today ${money(day.left)}` : '';
    for (const c of sheet.querySelectorAll('.chip')) c.setAttribute('aria-pressed', String(c.dataset.cat === chosenCategory));
  };
  const type = (key) => {
    const next = press(expression, key);
    const changed = next !== expression;
    expression = next;
    $('#sheet-error', sheet).textContent = '';
    paint(changed && key !== '⌫');
  };

  const confirm = () => {
    if (done) return;
    const amount = evaluate(expression);
    const chosen = $('#date', sheet).value;
    const error = $('#sheet-error', sheet);
    if (!amount) { error.textContent = 'Enter an amount above zero.'; return reset(); }
    if (!chosen || chosen < first || chosen > today()) { error.textContent = 'Pick a date between your start date and today.'; return reset(); }
    const item = { id: entry?.id || uid(), date: chosen, amount, category: chosenCategory, note: $('#note', sheet).value.trim() };
    const entries = entry ? data.entries.map((e) => (e.id === entry.id ? item : e)) : [...data.entries, item];
    done = true;
    if (commit({ ...data, entries })) successScreen(item);
    else { done = false; reset(); }
  };

  // Swipe to confirm. Keyboard and screen readers can activate the arrow button instead.
  let startX = null;
  let moved = 0;
  const reset = () => { startX = null; moved = 0; slider.style.setProperty('--x', '0px'); slider.classList.remove('dragging', 'armed'); display.classList.remove('go'); };
  const reach = () => slider.clientWidth - knob.offsetWidth - 8;
  knob.addEventListener('pointerdown', (ev) => { startX = ev.clientX; knob.setPointerCapture(ev.pointerId); slider.classList.add('dragging'); });
  knob.addEventListener('pointermove', (ev) => {
    if (startX === null) return;
    moved = Math.min(Math.max(ev.clientX - startX, 0), reach());
    slider.style.setProperty('--x', `${moved}px`);
    const armed = moved > reach() * 0.8;
    slider.classList.toggle('armed', armed);
    display.classList.toggle('go', armed);
  });
  knob.addEventListener('pointerup', () => { const go = moved > reach() * 0.8; if (go) confirm(); else reset(); });
  knob.addEventListener('pointercancel', reset);
  knob.addEventListener('click', (ev) => { if (ev.detail === 0) confirm(); });

  $('#date', sheet).addEventListener('change', () => paint());
  sheet.onclick = (ev) => {
    if (outside(ev)) return sheet.close();
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.key) type(b.dataset.key);
    else if (b.dataset.cat) { chosenCategory = b.dataset.cat; paint(); }
    else if (b.id === 'equals') { const v = evaluate(expression); if (v !== null) { expression = String(v / 100); paint(true); } }
    else if (b.id === 'delete') {
      if (commit({ ...data, entries: data.entries.filter((e) => e.id !== entry.id) })) { sheet.close(); toast('Spend deleted'); }
    } else if (b.dataset.action === 'close') sheet.close();
  };
  sheet.onkeydown = (ev) => {
    if (ev.target.tagName === 'INPUT') return;
    const key = { '-': '−', '*': '×', '/': '÷', x: '×', Backspace: '⌫' }[ev.key] || ev.key;
    if (/^[\d.]$/.test(key) || OPERATORS.includes(key) || key === '⌫') { ev.preventDefault(); type(key); }
    else if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') confirm();
  };
  paint();
}

// "Can I buy this?" runs the real money rules on a pretend spend. Nothing is saved.
function affordSheet() {
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>Can I buy this?</h2>
    <div class="fields one"><input id="price" aria-label="Price" inputmode="decimal" placeholder="Price in ₹"></div>
    <div id="verdict" aria-live="polite"><p class="muted center">Type a price to see what would change.</p></div>
    <button class="ghost" data-action="close">Close</button>`);
  $('#price', sheet).addEventListener('input', (ev) => {
    const price = toPaise(ev.target.value);
    const box = $('#verdict', sheet);
    if (!price) { box.innerHTML = '<p class="muted center">Type a price to see what would change.</p>'; return; }
    const after = simulate(data.plans, [...data.entries, { date: today(), amount: price }], today(), data.incomes || []);
    const now = state.today;
    const then = after.today;
    const lines = [];
    const fromSavings = then.fromSavings - now.fromSavings;
    if (then.over === 0) lines.push(`You would still have <b>${money(then.left)}</b> for today.`);
    if (fromSavings) lines.push(`<b>${money(fromSavings)}</b> would come from savings.`);
    if (then.fromDays > now.fromDays && after.tomorrow) lines.push(`Tomorrow's limit drops from <b>${money(state.tomorrow.limit)}</b> to <b>${money(after.tomorrow.limit)}</b>.`);
    if (then.shortfall > now.shortfall) lines.push(`<b>${money(then.shortfall)}</b> is more than you have this month.`);
    const [tone, title] = !then.over ? ['good', "Yes, it fits today's limit"]
      : then.shortfall > now.shortfall ? ['bad', 'No, you do not have this much']
        : then.fromDays > now.fromDays ? ['warn', 'It would shrink your coming days'] : ['warn', 'Yes, but it uses savings'];
    box.innerHTML = `<section class="verdict ${tone}"><h3>${title}</h3>${lines.map((l) => `<p>${l}</p>`).join('')}</section>`;
  });
  sheet.onclick = (ev) => { if (outside(ev) || ev.target.dataset.action === 'close') sheet.close(); };
}

function incomeSheet() {
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>Add money</h2>
    <p class="muted center">Pocket money, a gift, a refund. It goes to savings.</p>
    <div class="fields one"><input id="income-amount" aria-label="Amount" inputmode="decimal" placeholder="Amount in ₹">
    <input id="income-note" aria-label="Note" placeholder="Note (optional)" maxlength="40"></div>
    <p class="error" id="sheet-error" role="alert"></p>
    <button class="primary" id="save-income">Add to savings</button><button class="ghost" data-action="close">Cancel</button>`);
  sheet.onclick = (ev) => {
    if (outside(ev) || ev.target.dataset.action === 'close') return sheet.close();
    if (ev.target.id !== 'save-income') return;
    const amount = toPaise($('#income-amount', sheet).value);
    if (!amount) { $('#sheet-error', sheet).textContent = 'Enter an amount above zero.'; return; }
    const item = { id: uid(), date: today(), amount, note: $('#income-note', sheet).value.trim() };
    if (commit({ ...data, incomes: [...(data.incomes || []), item] })) { sheet.close(); toast(`${money(amount)} added`); }
  };
}

function successScreen(item) {
  const day = state.current.days.find((d) => d.date === item.date);
  const over = day?.status === 'today' && day.over;
  const detail = over ? `<p class="over-title">${money(day.over)} over today's limit</p>${overLines(day).map((l) => `<p>${l}</p>`).join('')}`
    : day?.status === 'today' ? `<p>${money(day.left)} left today</p>` : `<p>Saved for ${short(item.date)}</p>`;
  openSheet(`done ${over ? 'bad' : ''}`, `
    <button class="done-body">
      <i class="rings" aria-hidden="true"></i>
      <svg class="tick" viewBox="0 0 52 52" aria-hidden="true"><path d="${over ? 'M26 10v22M26 40v2' : 'M12 27l10 10 19-21'}"/></svg>
      <strong>${money(item.amount)}</strong><span>Added to ${esc(item.category)}</span>
      <span class="detail">${detail}</span>
      <span class="hint">Tap anywhere to close</span>
    </button>`);
  setTimeout(() => { if (sheet.classList.contains('done')) sheet.onclick = () => sheet.close(); }, 350);
}

function daySheet(date) {
  const list = data.entries.filter((e) => e.date === date);
  openSheet('day', `
    <div class="grab" aria-hidden="true"></div>
    <h2>${dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${list.length ? `<ul class="list">${list.map(entryRow).join('')}</ul>` : '<p class="muted center">No spends on this day.</p>'}
    <button class="primary" data-action="add-on">Add a spend for this day</button>
    <button class="ghost" data-action="close">Close</button>`);
  sheet.onclick = (ev) => {
    if (outside(ev)) return sheet.close();
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.action === 'edit') spendSheet(data.entries.find((e) => e.id === b.dataset.id));
    else if (b.dataset.action === 'add-on') spendSheet(null, { date });
    else if (b.dataset.action === 'close') sheet.close();
  };
}

function confirmSheet(title, message, label, onYes) {
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>${title}</h2><p class="muted center">${message}</p>
    <button class="primary red" id="yes">${label}</button><button class="ghost" id="no">Cancel</button>`);
  sheet.onclick = (ev) => {
    if (ev.target.id === 'yes') { sheet.close(); onYes(); }
    else if (ev.target.id === 'no' || outside(ev)) sheet.close();
  };
}

/* ---------- events ---------- */

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportBackup() {
  const stamped = { ...data, lastBackup: today() };
  download(`daily-limit-backup-${today()}.json`, JSON.stringify(stamped, null, 2), 'application/json');
  commit(stamped);
  settingsSheet();
  toast('Backup saved to your downloads');
}

// Show what is inside the file before anything changes.
function restoreSheet(next) {
  const file = describe(next);
  const here = describe(data);
  const line = (d) => `${d.spends} spends, ${d.friends} friend records${d.from ? `, ${short(d.from)} to ${short(d.to)}` : ''}`;
  openSheet('day', `<div class="grab" aria-hidden="true"></div><h2>Restore backup</h2>
    <dl class="compare"><dt>In the file</dt><dd>${line(file)}</dd><dt>On this phone</dt><dd>${line(here)}</dd></dl>
    <button class="primary" id="merge">Merge both</button>
    <p class="muted center">Keeps everything. Spends you deleted may come back.</p>
    <button class="ghost" id="replace">Replace with the file</button>
    <p class="muted center">You can undo either from Settings.</p>
    <button class="ghost" data-action="close">Cancel</button>`);
  sheet.onclick = (ev) => {
    if (outside(ev) || ev.target.dataset.action === 'close') return sheet.close();
    if (ev.target.id !== 'merge' && ev.target.id !== 'replace') return;
    apply(ev.target.id === 'merge' ? merge(data, next) : next);
  };
}

function apply(next) {
  try { if (Object.keys(data.plans).length) keepUndo(data); } catch { toast('Not enough storage to restore safely.'); return; }
  tab = 0;
  if (commit(next)) { if (sheet.open) sheet.close(); toast('Backup restored'); }
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-action]');
  if (!b || !data) return;
  const { action } = b.dataset;
  // The day and entry sheets handle their own buttons.
  if (ev.composedPath().includes(sheet) && !['save-budget', 'add-bill', 'remove-bill', 'export', 'undo', 'csv-spends', 'csv-days', 'reset', 'close'].includes(action)) return;
  if (action === 'save-budget') saveBudget();
  else if (action === 'close') sheet.close();
  else if (action === 'add') spendSheet(null, { category: b.dataset.cat });
  else if (action === 'edit') spendSheet(data.entries.find((e) => e.id === b.dataset.id));
  else if (action === 'day') daySheet(b.dataset.date);
  else if (action === 'settings') settingsSheet();
  else if (action === 'cards') showTab(2);
  else if (action === 'afford') affordSheet();
  else if (action === 'income') incomeSheet();
  else if (action === 'income-delete') {
    confirmSheet('Remove this money?', 'Savings and limits will be recalculated.', 'Remove',
      () => commit({ ...data, incomes: data.incomes.filter((x) => x.id !== b.dataset.id) }));
  } else if (action === 'keep-plan') {
    commit({ ...data, plans: { ...data.plans, [state.current.month]: { ...planFor(data.plans, state.current.month), startDay: 1 } } });
  } else if (action === 'planned') toast(`${short(b.dataset.date)}: planned limit ${money(Number(b.dataset.limit))}`);
  else if (action === 'undo') {
    const before = readUndo();
    if (before) { tab = 0; if (commit(before)) { dropUndo(); sheet.close(); toast('Restore undone'); } }
  } else if (action === 'csv-spends') download(`daily-limit-spends-${today()}.csv`, spendsCSV(data.entries, data.incomes), 'text/csv');
  else if (action === 'csv-days') download(`daily-limit-days-${today()}.csv`, daysCSV(allDays()), 'text/csv');
  else if (action === 'goal') goalSheet();
  else if (action === 'iou') iouSheet();
  else if (action === 'iou-settle') commit({ ...data, ious: data.ious.map((x) => (x.id === b.dataset.id ? { ...x, settled: today() } : x)) });
  else if (action === 'iou-delete') commit({ ...data, ious: data.ious.filter((x) => x.id !== b.dataset.id) });
  else if (action === 'repeat') spendSheet(null, frequent(data.entries)[Number(b.dataset.i)]);
  else if (action === 'flip') {
    const card = b.closest('.card');
    const flipped = card.classList.toggle('flipped');
    $('.face-front', card).inert = flipped;
    $('.face-back', card).inert = !flipped;
    $(flipped ? '.back-actions button:last-child' : '.face-front', card).focus({ preventScroll: true });
  }
  else if (action === 'history') { showTab(1); $('#calendar')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  else if (action === 'month') { viewMonth = b.dataset.month; renderInsights(); }
  else if (action === 'tool') {
    tools = tools === b.dataset.tool ? '' : b.dataset.tool;
    query = ''; filter = '';
    renderHome();
    $('#search')?.focus();
  } else if (action === 'filter') { filter = b.dataset.cat; renderHome(); }
  else if (action === 'add-bill') { $('#bills').insertAdjacentHTML('beforeend', billRow()); $('#bills .bill:last-child input').focus(); }
  else if (action === 'remove-bill') { b.closest('.bill').remove(); updatePreview(); }
  else if (action === 'export') exportBackup();
  else if (action === 'reset') {
    confirmSheet('Erase everything?', 'All spends and settings on this phone will be deleted.', 'Erase', () => { tab = 0; dropUndo(); commit(empty()); });
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'search') { query = ev.target.value; renderTransactions(); return; }
  if (!ev.target.closest('#budget')) return;
  $('#error').textContent = '';
  updatePreview();
});

function saveBudget() {
  const result = readBudget();
  if (result.error) { $('#error').textContent = result.error; return; }
  const month = monthOf(today());
  const startDay = Number($('#preview').dataset.start);
  const first = !Object.keys(data.plans).length;
  tab = 0;
  if (commit({ ...data, plans: { ...data.plans, [month]: { amount: result.amount, bills: result.bills, startDay } } })) {
    if (first) navigator.storage?.persist?.();
    else { sheet.close(); toast('Saved'); }
  }
}

document.addEventListener('submit', (ev) => ev.preventDefault());
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.matches('#budget input')) { ev.preventDefault(); saveBudget(); }
});

document.addEventListener('change', async (ev) => {
  if (ev.target.id !== 'import' || !ev.target.files[0]) return;
  const input = ev.target;
  try {
    const next = validate(JSON.parse(await input.files[0].text()));
    if (Object.keys(data.plans).length) restoreSheet(next);
    else apply(next);
  } catch {
    toast('That file is not a valid backup.');
  }
  input.value = '';
});

const intro = $('#intro');
intro?.addEventListener('click', () => intro.remove());
intro?.addEventListener('animationend', (ev) => { if (ev.target === intro) intro.remove(); });

tabbar.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (b) showTab(Number(b.dataset.tab));
});

// Swipe sideways between screens.
let touch = null;
pager.addEventListener('touchstart', (ev) => {
  touch = ev.target.closest('.chips, .repeat, .pace, input') ? null : { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
}, { passive: true });
pager.addEventListener('touchend', (ev) => {
  if (!touch) return;
  const dx = ev.changedTouches[0].clientX - touch.x;
  const dy = ev.changedTouches[0].clientY - touch.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) showTab(Math.min(Math.max(tab - Math.sign(dx), 0), 3));
  touch = null;
}, { passive: true });

// Drag across the running-total chart to read any day.
for (const type of ['pointerdown', 'pointermove']) {
  $('#pane-insights').addEventListener(type, (ev) => {
    const chart = ev.target.closest('.pace');
    if (chart) scrub(chart, ev.clientX);
  });
}
$('#pane-insights').addEventListener('keydown', (ev) => {
  const chart = ev.target.closest('.pace');
  const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
  if (chart && step) { ev.preventDefault(); scrub(chart, null, Number(chart.dataset.at) + step); }
});

// Cards lean towards the finger or mouse and the light moves across them.
const level = (card) => ['--rx', '--ry', '--shine'].forEach((v) => card.style.removeProperty(v));
$('#pane-cards').addEventListener('pointermove', (ev) => {
  const card = ev.target.closest('.card');
  if (!card || still()) return;
  const r = card.getBoundingClientRect();
  const x = (ev.clientX - r.left) / r.width - 0.5;
  const y = (ev.clientY - r.top) / r.height - 0.5;
  card.style.setProperty('--rx', `${(-y * 10).toFixed(2)}deg`);
  card.style.setProperty('--ry', `${(x * 12).toFixed(2)}deg`);
  card.style.setProperty('--shine', `${Math.round((x + 0.5) * 100)}%`);
});
for (const type of ['pointerout', 'pointercancel', 'pointerup']) {
  $('#pane-cards').addEventListener(type, (ev) => {
    const card = ev.target.closest('.card');
    if (card && !card.contains(ev.relatedTarget)) level(card);
  });
}

// A new day starts while the app is open or in the background.
const checkDay = () => { if (data && today() !== renderedDay) { if (sheet.open) sheet.close(); render(); } };
document.addEventListener('visibilitychange', checkDay);
setInterval(checkDay, 30000);
addEventListener('storage', () => { data = load(); render(); });

try {
  data = load();
  render();
  if (!persistent) toast('Preview mode: nothing will be saved. Download and open the file.');
} catch {
  // Never overwrite data we could not read.
  setup.hidden = false;
  setup.innerHTML = `<section class="box"><h2>Saved data could not be read</h2>
    <p class="muted">Nothing has been changed or deleted. Try reopening the app.</p></section>`;
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
