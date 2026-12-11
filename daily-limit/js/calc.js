// Tiny calculator for the keypad, e.g. "30×2+15". Returns paise, or null if not a valid amount.
const NUMBER = /^\d{1,7}(\.\d{0,2})?$/;
export const OPERATORS = ['+', '−', '×', '÷'];

export function evaluate(expression) {
  const parts = expression.split(/([+−×÷])/);
  if (parts.at(-1) === '') parts.splice(-2); // ignore a trailing operator
  if (!parts.length || parts.some((p, i) => i % 2 === 0 && !NUMBER.test(p))) return null;

  // × and ÷ first, then + and −
  const terms = [Number(parts[0])];
  for (let i = 1; i < parts.length; i += 2) {
    const [op, n] = [parts[i], Number(parts[i + 1])];
    if (op === '×') terms.push(terms.pop() * n);
    else if (op === '÷') terms.push(terms.pop() / n);
    else terms.push(op === '−' ? -n : n);
  }
  const paise = Math.round(terms.reduce((a, b) => a + b, 0) * 100);
  return Number.isFinite(paise) && paise >= 0 && paise <= 999999999 ? paise : null;
}

/** Apply one key press to the expression. Invalid presses are ignored. */
export function press(expression, key) {
  if (key === '⌫') return expression.slice(0, -1);
  if (OPERATORS.includes(key)) {
    if (!expression) return '';
    return expression.replace(/[+−×÷.]$/, '') + key;
  }
  const current = expression.split(/[+−×÷]/).at(-1);
  if (key === '.') return current.includes('.') ? expression : expression + (current ? '.' : '0.');
  const base = current === '0' ? expression.slice(0, -1) : expression;
  return NUMBER.test((current === '0' ? '' : current) + key) && base.length < 24 ? base + key : expression;
}
