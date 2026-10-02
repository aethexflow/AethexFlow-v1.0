import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../core/calculator.mjs';

test('calculator handles precedence and parentheses',()=>{
  assert.equal(calculate('2 + 3 * 4').value,14);
  assert.equal(calculate('(2 + 3) * 4').value,20);
  assert.equal(calculate('2^3').value,8);
});

test('calculator handles percent-of locally',()=>{
  assert.equal(calculate('25% of 480').value,120);
});

test('calculator rejects unsafe text and division by zero',()=>{
  assert.throws(()=>calculate('process.exit()'));
  assert.throws(()=>calculate('10 / 0'));
});
