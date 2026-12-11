// All data stays on this device, in one localStorage key.
const KEY = 'daily-limit:v1';
export const empty = () => ({ version: 1, plans: {}, entries: [] });

const isMoney = (n) => Number.isSafeInteger(n) && n >= 0;
const isDate = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);

/** Throws if the data is not a valid backup. */
export function validate(data) {
  const fail = () => { throw new Error('This is not a valid Daily Limit backup.'); };
  if (!data || data.version !== 1 || typeof data.plans !== 'object' || !data.plans || !Array.isArray(data.entries)) fail();
  for (const [month, p] of Object.entries(data.plans)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !p || !isMoney(p.amount) || !Array.isArray(p.bills)) fail();
    if (p.bills.some((b) => !b || typeof b.name !== 'string' || !isMoney(b.amount))) fail();
  }
  for (const e of data.entries) {
    if (!e || typeof e.id !== 'string' || !isDate(e.date) || !isMoney(e.amount)
      || typeof e.category !== 'string' || typeof e.note !== 'string') fail();
  }
  // Added in version 2, so both are optional.
  if (data.goal && (typeof data.goal.name !== 'string' || !isMoney(data.goal.target) || !data.goal.target)) fail();
  if (data.ious !== undefined && (!Array.isArray(data.ious) || data.ious.some((x) => !x || typeof x.id !== 'string'
    || typeof x.person !== 'string' || !isMoney(x.amount) || !['lent', 'borrowed'].includes(x.kind)
    || !isDate(x.date) || (x.settled && !isDate(x.settled))))) fail();
  if (data.incomes !== undefined && (!Array.isArray(data.incomes) || data.incomes.some((x) => !x
    || typeof x.id !== 'string' || !isDate(x.date) || !isMoney(x.amount) || typeof x.note !== 'string'))) fail();
  return data;
}

// Some previews block storage entirely. The app still runs, but only in memory.
export const persistent = (() => {
  try { localStorage.getItem(KEY); return true; } catch { return false; }
})();

export function load() {
  const raw = persistent ? localStorage.getItem(KEY) : null;
  return raw ? validate(JSON.parse(raw)) : empty();
}

// A copy of the data as it was before the last restore, so a restore can be undone.
const UNDO = 'daily-limit:before-restore';
let memoryUndo = null;
export function keepUndo(data) {
  if (persistent) localStorage.setItem(UNDO, JSON.stringify(data));
  else memoryUndo = data;
}
export function readUndo() {
  try {
    const raw = persistent ? localStorage.getItem(UNDO) : JSON.stringify(memoryUndo);
    return raw && raw !== 'null' ? validate(JSON.parse(raw)) : null;
  } catch { return null; }
}
export function dropUndo() {
  memoryUndo = null;
  if (persistent) localStorage.removeItem(UNDO);
}

export function save(data) {
  if (persistent) localStorage.setItem(KEY, JSON.stringify(data));
}
