import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Category, Transaction } from '../../db';
import {
  calculateAverages,
  calculateCapitalGains,
  calculateCumulativeSum,
  calculateExpenses,
  calculateFinancialFreedomYears,
  calculateIncome,
  calculateMonthsSinceInception,
  calculateNetWorth,
  calculateNetWorth12M,
  calculateNetWorthYTD,
  calculateSavingsRate,
  extractDescriptionGroup,
} from '../reportingUtils';

const makeTx = (overrides: Partial<Transaction>): Transaction => ({
  description: 'Test',
  amount: 0,
  date: '2026-01-15',
  account_id: 1,
  updated_at: 1,
  ...overrides,
});

const categories: Category[] = [
  { id: 1, name: 'Salary', icon: 'Briefcase', updated_at: 1 },
  { id: 2, name: 'Groceries', icon: 'ShoppingBag', updated_at: 1 },
  { id: 3, name: 'Opening', icon: 'OpeningBalance', updated_at: 1 },
  { id: 4, name: 'ETF Gains', icon: 'CapitalGains', updated_at: 1 },
  { id: 5, name: 'Severance', icon: 'SeverancePay', updated_at: 1 },
];

describe('reportingUtils', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes net worth and cumulative sums', () => {
    const txs = [
      makeTx({ amount: 1000, date: '2025-12-01' }),
      makeTx({ amount: -250, date: '2026-01-10' }),
      makeTx({ amount: 500, date: '2026-06-01' }),
    ];

    expect(calculateNetWorth(txs)).toBe(1250);
    expect(calculateCumulativeSum(txs, new Date(2026, 0, 31, 23, 59, 59))).toBe(750);
  });

  it('excludes OpeningBalance and future Severance/CapitalGains appropriately', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const txs = [
      makeTx({ amount: 5000, category_id: 3, date: '2026-01-01' }), // OpeningBalance -> excluded
      makeTx({ amount: 3000, category_id: 1, date: '2026-05-01' }), // Income
      makeTx({ amount: -1000, category_id: 2, date: '2026-05-10' }), // Expense
      makeTx({ amount: 200, category_id: 2, date: '2026-05-15' }), // Refund in Groceries -> net Groceries = -800
      makeTx({ amount: 4000, category_id: 5, date: '2026-08-01' }), // Future SeverancePay -> excluded
      makeTx({ amount: 900, category_id: 4, date: '2026-04-01' }), // Past CapitalGains -> included in income & cap gains
    ];

    expect(calculateIncome(txs, categories)).toBe(3900);
    expect(calculateExpenses(txs, categories)).toBe(-800);
    expect(calculateCapitalGains(txs, categories)).toBe(900);

    const savingsRate = calculateSavingsRate(txs, categories);
    expect(savingsRate).toBeCloseTo(1 - 800 / 3900, 6);
    expect(calculateNetWorthYTD(txs, categories)).toBe(3100);
    expect(calculateNetWorth12M(txs, categories)).toBe(3100);
  });

  it('calculates financial freedom years from trailing 12 full months of expenses', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const txs = [
      makeTx({ amount: 24000, category_id: 3, date: '2024-01-01' }), // OpeningBalance contributes to net worth
      makeTx({ amount: -1000, category_id: 2, date: '2026-02-10' }),
      makeTx({ amount: -1000, category_id: 2, date: '2026-03-10' }),
    ];

    // Total net worth = 22000, trailing 12 full months expenses = 2000 => 11 years
    expect(calculateFinancialFreedomYears(txs, categories)).toBeCloseTo(11, 5);
  });

  it('computes months since inception and yearly/monthly averages', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T12:00:00Z'));

    const txs = [
      makeTx({ amount: 100, date: '2026-01-05' }),
      makeTx({ amount: 100, date: '2026-04-01' }),
    ];
    expect(calculateMonthsSinceInception(txs)).toBe(4);

    const avgs = calculateAverages([
      { year: 2025, total: 1200 },
      { year: 2026, total: 400 },
    ]);
    // 2025 = 12 months, 2026 = 4 elapsed months => 1600 / 16 = 100 monthly, 1200 yearly
    expect(avgs.monthlyAverage).toBe(100);
    expect(avgs.yearlyAverage).toBe(1200);
  });

  describe('extractDescriptionGroup', () => {
    it('strips processor prefixes, leading articles, and trailing store/legal noise', () => {
      expect(extractDescriptionGroup('PAYPAL *SPOTIFY 12345')).toEqual({ key: 'spotify', label: 'Spotify' });
      expect(extractDescriptionGroup('SEPA-Lastschrift REWE Markt GmbH')).toEqual({ key: 'rewe markt', label: 'Rewe Markt' });
      expect(extractDescriptionGroup('The Home Depot #4821')).toEqual({ key: 'home depot', label: 'Home Depot' });
    });

    it('keeps meaningful connectors and preserves short acronyms', () => {
      expect(extractDescriptionGroup('Transfer to Savings')).toEqual({ key: 'transfer to savings', label: 'Transfer to Savings' });
      expect(extractDescriptionGroup('BILLA AG')).toEqual({ key: 'billa', label: 'Billa' });
      expect(extractDescriptionGroup('DM DROGERIE MARKT')).toEqual({ key: 'dm drogerie', label: 'DM Drogerie' });
    });

    it('handles empty descriptions gracefully', () => {
      expect(extractDescriptionGroup('')).toEqual({ key: 'unknown', label: 'Unknown' });
      expect(extractDescriptionGroup(null)).toEqual({ key: 'unknown', label: 'Unknown' });
    });
  });
});
