import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, press } from '../js/calc.js';

const type = (keys) => [...keys].reduce(press, '');

test('calculator follows normal precedence', () => {
  assert.equal(evaluate('143×2'), 28600);
  assert.equal(evaluate('10+5×3'), 2500);
  assert.equal(evaluate('100÷3'), 3333);
  assert.equal(evaluate('0.1+0.2'), 30);
  assert.equal(evaluate('50+'), 5000);
});

test('bad amounts are rejected', () => {
  for (const e of ['', '5÷0', '0÷0', '5−9', '9999999×9999999', 'abc']) assert.equal(evaluate(e), null, e);
});

test('key presses keep the expression valid', () => {
  assert.equal(type('007'), '7');
  assert.equal(type('1..234'), '1.23');
  assert.equal(type('+5'), '5');
  assert.equal(type('5+×2'), '5×2');
  assert.equal(type('5.×2'), '5×2');
  assert.equal(type('12⌫3'), '13');
  assert.equal(type('123456789'), '1234567');
  assert.equal(type('5+.5'), '5+0.5');
});
