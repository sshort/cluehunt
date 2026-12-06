import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE, describeRule, passwordProblem, ruleChecks } from './password';

const all = { ...DEFAULT_RULE, minLength: 8, requireLower: true, requireUpper: true, requireNumber: true, requireSymbol: true };

describe('password rule', () => {
  it('by default asks only for length', () => {
    expect(passwordProblem('correct horse battery staple')).toBeNull();
    expect(passwordProblem('short')).toBe('The password needs at least 15 characters.');
    expect(passwordProblem('x'.repeat(201))).toMatch(/at most 200/);
  });

  it('checks each character class that is switched on', () => {
    expect(passwordProblem('Abcdef1!', all)).toBeNull();
    expect(passwordProblem('abcdefgh', all)).toBe('The password needs an uppercase letter, a number and a symbol or space, such as ! ? # or -.');
    expect(passwordProblem('ABCDEFG1 ', all)).toBe('The password needs a lowercase letter.');
    expect(passwordProblem('Éclair 9x', all)).toBeNull(); // accented letters count, a space is a symbol
    expect(ruleChecks('', all).map((c) => c.ok)).toEqual([false, false, false, false, false]);
  });

  it('describes the rule in a sentence', () => {
    expect(describeRule(DEFAULT_RULE)).toBe('Use at least 15 characters.');
    expect(describeRule({ ...DEFAULT_RULE, requireUpper: true, requireNumber: true })).toBe('Use at least 15 characters, with an uppercase letter and a number.');
  });
});
