import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Budget, checkSyntax, ExprError, parse, run, tokenize } from './expr';

const vars = Object.assign(Object.create(null), { count: 3, name: 'Ada', on: true, empty: '' });

describe('expression language', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 / 4', 2.5],
    ['7 % 3', 1],
    ['-count + 1', -2],
    ['count == 3', true],
    ['count != 3', false],
    ['count >= 3 and count < 4', true],
    ['not on or false', false],
    ['"a" + 1', 'a1'],
    ["concat(name, ' ', count)", 'Ada 3'],
    ['length(name)', 3],
    ['length("héllo")', 5],
    ['number("42") + 1', 43],
    ['number(" -1.5 ")', -1.5],
    ['number(true)', 1],
    ['"b" > "a"', true],
    ['empty == ""', true],
    ['"line\\nbreak"', 'line\nbreak'],
    ['.5 + .5', 1],
  ])('%s', (src, expected) => {
    expect(run(src, vars)).toEqual(expected);
  });

  it.each([
    ['1 +', 'Unexpected end'],
    ['foo(1)', 'Unknown function'],
    ['missing', 'Unknown variable'],
    ['1 / 0', 'Division by zero'],
    ['"a" - 1', 'needs numbers'],
    ['true < false', 'two numbers or two texts'],
    ['number("abc")', 'Cannot turn'],
    ['"unterminated', 'Unterminated'],
    ['1 2', 'Unexpected text'],
    ['a.b', "Unexpected character '.'"],
    ['x[0]', "Unexpected character '['"],
    ['"\\x41"', 'Unknown escape'],
    ['length()', 'one argument'],
  ])('rejects %s', (src, msg) => {
    expect(() => run(src, vars)).toThrow(ExprError);
    expect(() => run(src, vars)).toThrow(msg);
  });

  describe('hostile input', () => {
    it.each(['constructor', '__proto__', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', 'window', 'globalThis', 'eval', 'Function', 'document'])(
      'cannot reach %s',
      (name) => {
        expect(() => run(name, vars)).toThrow('Unknown variable');
      },
    );

    it('cannot call globals or constructors', () => {
      for (const src of ['constructor("return 1")', 'eval("1")', 'Function("x")', 'alert(1)', 'toString()']) {
        expect(() => run(src, vars)).toThrow('Unknown function');
      }
    });

    it('enforces the length cap', () => {
      expect(() => parse('1'.repeat(501))).toThrow('too long');
      expect(() => parse(`"${'a'.repeat(498)}"`)).not.toThrow();
    });

    it('enforces the depth cap', () => {
      expect(() => parse('('.repeat(21) + '1' + ')'.repeat(21))).toThrow('nested too deeply');
      expect(parse('('.repeat(20) + '1' + ')'.repeat(20))).toBeTruthy();
      expect(() => parse('-'.repeat(25) + '1')).toThrow('nested too deeply');
      expect(() => parse('not '.repeat(25) + 'true')).toThrow('nested too deeply');
      expect(() => parse('length('.repeat(25) + '1' + ')'.repeat(25))).toThrow('nested too deeply');
    });

    it('flat chains are fine and evaluate', () => {
      expect(run(Array(200).fill('1').join('+'), vars)).toBe(200);
    });

    it('enforces the step budget', () => {
      const b = new Budget(50);
      expect(() => run(Array(100).fill('1').join('+'), vars, b)).toThrow('too many steps');
    });

    it('enforces the time budget', () => {
      let t = 0;
      const b = new Budget(1e9, 50, () => (t += 10));
      expect(() => run(Array(200).fill('1').join('+'), vars, b)).toThrow('too long');
    });

    it('caps string growth', () => {
      const big = Object.assign(Object.create(null), { s: 'x'.repeat(9000) });
      expect(() => run('s + s', big)).toThrow('too long');
      expect(() => run('concat(s, s)', big)).toThrow('too long');
    });

    it('rejects non-finite numbers', () => {
      const big = Object.assign(Object.create(null), { n: 1e308 });
      expect(() => run('n * 10', big)).toThrow('out of range');
      expect(() => tokenize('9'.repeat(400))).toThrow('too large');
    });

    it('never throws anything but ExprError and always terminates (fuzz)', () => {
      const alphabet = fc.constantFrom(...'()+-*/%<>=! "\'\\,.abcnotrue0123456789_\n[]{}$`'.split(''), 'and', 'or', 'not', 'concat(', 'length(', 'number(', 'count', 'name');
      fc.assert(
        fc.property(fc.array(alphabet, { maxLength: 120 }), (parts) => {
          const src = parts.join('');
          try {
            run(src, vars);
          } catch (e) {
            expect(e).toBeInstanceOf(ExprError);
          }
        }),
        { numRuns: 3000 },
      );
    });

    it('fuzzes arbitrary unicode strings', () => {
      fc.assert(
        fc.property(fc.string({ unit: 'binary', maxLength: 600 }), (src) => {
          try {
            run(src, vars);
          } catch (e) {
            expect(e).toBeInstanceOf(ExprError);
          }
        }),
        { numRuns: 2000 },
      );
    });
  });

  it('checkSyntax reports errors without evaluating', () => {
    expect(checkSyntax('count + 1')).toBeNull();
    expect(checkSyntax('missingVar + 1')).toBeNull();
    expect(checkSyntax('1 +')).toMatch(/Unexpected/);
  });
});
