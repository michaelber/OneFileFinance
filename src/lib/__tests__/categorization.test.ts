import { describe, it, expect } from 'vitest';
import type { CategoryRule } from '../../db';
import { categorizeDescription, evaluateCategorization } from '../categorization';

const rule = (id: number, search_value: string, category_id: number, priority: number): CategoryRule => ({
  id,
  search_value,
  category_id,
  priority,
  updated_at: 1,
});

describe('categorization', () => {
  it('matches case-insensitively and returns the winning category', () => {
    const rules = [
      rule(1, 'rewe', 10, 0),
      rule(2, 'netflix', 20, 1),
    ];

    expect(categorizeDescription('SEPA REWE SAGT DANKE', rules)).toBe(10);
    expect(categorizeDescription('Netflix.com', rules)).toBe(20);
    expect(categorizeDescription('Unrelated Merchant', rules)).toBeUndefined();
    expect(categorizeDescription('', rules)).toBeUndefined();
    expect(categorizeDescription(null, rules)).toBeUndefined();
  });

  it('prefers longer (more specific) rules regardless of priority', () => {
    const rules = [
      rule(1, 'amazon', 10, 0),
      rule(2, 'amazon prime video', 20, 99),
    ];

    const result = evaluateCategorization('AMAZON PRIME VIDEO *ORDER', rules);
    expect(result.winner?.id).toBe(2);
    expect(result.winner?.category_id).toBe(20);
    expect(result.matches.map(m => m.id)).toEqual([2, 1]);
  });

  it('uses lower priority number as tie-breaker when lengths match', () => {
    const rules = [
      rule(1, 'uber', 10, 5),
      rule(2, 'eats', 20, 1),
    ];

    const result = evaluateCategorization('Uber Eats Order', rules);
    expect(result.winner?.id).toBe(2);
    expect(result.matches.map(m => m.id)).toEqual([2, 1]);
  });

  it('ignores blank or whitespace-only rules', () => {
    const rules = [rule(1, '   ', 10, 0)];
    expect(evaluateCategorization('anything', rules)).toEqual({ winner: null, matches: [] });
  });
});
