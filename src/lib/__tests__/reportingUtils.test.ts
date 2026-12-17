import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Category, Transaction } from '../../db';
import {
  aggregateMonthlyByCategorySign,
  buildSavingsRateSeries,
  calculateAverages,
  calculateCapitalGains,
  calculateCumulativeSum,
  calculateExpenses,
  calculateFinancialFreedomYears,
  calculateIncome,
  calculateLiquiditySummary,
  calculateMonthsSinceInception,
  calculateNetWorth,
  calculateNetWorth12M,
  calculateNetWorthYTD,
  calculateSavingsRate,
  computeNetWorthYAxisScale,
  extractDescriptionGroup,
} from '../reportingUtils';
import type { Account } from '../../db';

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

  it('aggregates monthly and yearly income/expenses per category sign', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const txs = [
      makeTx({ amount: 5000, category_id: 3, date: '2026-01-01' }), // OpeningBalance -> excluded
      makeTx({ amount: 3000, category_id: 1, date: '2026-05-01' }),
      makeTx({ amount: -500, category_id: 2, date: '2026-05-02' }),
      makeTx({ amount: 100, category_id: 2, date: '2026-05-04' }), // Refund reduces Groceries expense to -400
    ];

    const agg = aggregateMonthlyByCategorySign(txs, categories, true);
    expect(agg.monthlyIncome['2026-05']).toBe(3000);
    expect(agg.monthlyExpenses['2026-05']).toBe(400);
    expect(agg.yearlyTotals[2026]).toEqual({ income: 3000, expenses: -400 });
  });

  it('excludes specified category icons such as CapitalGains and SeverancePay when requested', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const txs = [
      makeTx({ amount: 5000, category_id: 3, date: '2026-05-01' }), // OpeningBalance
      makeTx({ amount: 3000, category_id: 1, date: '2026-05-01' }), // Salary
      makeTx({ amount: 1200, category_id: 4, date: '2026-05-02' }), // CapitalGains
      makeTx({ amount: 8000, category_id: 5, date: '2026-05-03' }), // SeverancePay
    ];

    const agg = aggregateMonthlyByCategorySign(txs, categories, true, ['OpeningBalance', 'CapitalGains', 'SeverancePay']);
    expect(agg.monthlyIncome['2026-05']).toBe(3000);
  });

  it('computes liquid net worth, illiquid net worth, and emergency runway', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const accounts: Account[] = [
      { id: 1, name: 'Checking', is_liquid: true, description: '', is_archived: false, show_in_top_bar: true, account_type_id: 1, updated_at: 1 },
      { id: 2, name: 'Brokerage', is_liquid: false, description: '', is_archived: false, show_in_top_bar: true, account_type_id: 2, updated_at: 1 },
      { id: 3, name: 'Credit Card', is_liquid: true, description: '', is_archived: false, show_in_top_bar: false, account_type_id: 1, updated_at: 1 },
    ];

    const txs = [
      makeTx({ account_id: 1, amount: 15000, category_id: 3, date: '2025-01-01' }),
      makeTx({ account_id: 1, amount: -6000, category_id: 2, date: '2026-02-10' }),
      makeTx({ account_id: 2, amount: 20000, category_id: 3, date: '2025-01-01' }),
      makeTx({ account_id: 3, amount: -3000, category_id: 2, date: '2026-03-10' }),
    ];

    const summary = calculateLiquiditySummary(txs, accounts, categories);
    // Checking = 9000, Credit Card = -3000 (both liquid => liquidNetWorth = 6000), Brokerage = 20000 (illiquid)
    expect(summary.liquidNetWorth).toBe(6000);
    expect(summary.illiquidNetWorth).toBe(20000);
    // Trailing 12M full months expenses = 9000 => avg 750/mo => runway = 6000 / 750 = 8 months
    expect(summary.avgMonthlyExpenses12M).toBeCloseTo(750, 5);
    expect(summary.emergencyRunwayMonths).toBeCloseTo(8, 5);
  });

  describe('computeNetWorthYAxisScale', () => {
    it('keeps floor at 0 when there are no negative values', () => {
      const scale = computeNetWorthYAxisScale(0, 650000);
      expect(scale.domain).toEqual([0, 800000]);
      expect(scale.ticks).toEqual([0, 200000, 400000, 600000, 800000]);
    });

    it('tightly bounds minimal negative values instead of jumping to -200,000', () => {
      const scale = computeNetWorthYAxisScale(-1200, 600000);
      expect(scale.domain).toEqual([-2000, 600000]);
      expect(scale.ticks).toEqual([0, 200000, 400000, 600000]);
    });

    it('includes a clean negative tick when negative values are moderate', () => {
      const scale = computeNetWorthYAxisScale(-90000, 600000);
      expect(scale.domain).toEqual([-100000, 600000]);
      expect(scale.ticks).toEqual([-100000, 0, 200000, 400000, 600000]);
    });

    it('uses a unified grid when negative values are large relative to positive values', () => {
      const scale = computeNetWorthYAxisScale(-250000, 400000);
      expect(scale.domain[0]).toBeLessThanOrEqual(-250000);
      expect(scale.domain[1]).toBeGreaterThanOrEqual(400000);
      expect(scale.ticks).toContain(0);
    });
  });

  describe('buildSavingsRateSeries', () => {
    it('excludes future transactions, handles zero-income months with null rate, splits income, and sorts expanded months descending', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

      const txs = [
        makeTx({ amount: 2000, category_id: 1, date: '2025-02-10' }),
        makeTx({ amount: -500, category_id: 2, date: '2025-02-15' }),
        makeTx({ amount: 500, category_id: 4, date: '2025-11-10' }), // CapitalGains
        makeTx({ amount: -300, category_id: 2, date: '2025-12-05' }), // Expenses only -> 0 income
        makeTx({ amount: 3000, category_id: 1, date: '2026-03-01' }),
        makeTx({ amount: 1500, category_id: 5, date: '2026-03-10' }), // SeverancePay
        makeTx({ amount: 9000, category_id: 1, date: '2026-09-01' }), // Future -> excluded
      ];

      const { series, hasCapitalGains, hasSeverance } = buildSavingsRateSeries(txs, categories, { 2025: true });

      expect(hasCapitalGains).toBe(true);
      expect(hasSeverance).toBe(true);

      // Years descending (2026, 2025), with 2025 expanded months descending (Dec -> Nov -> Feb)
      expect(series.map(p => p.key)).toEqual(['2026', '2025', '2025-12', '2025-11', '2025-02']);

      // 2026 excludes future 9000 tx
      expect(series[0].income).toBe(4500);
      expect(series[0].regularIncome).toBe(3000);
      expect(series[0].severancePay).toBe(1500);
      expect(series[0].capitalGains).toBe(0);

      // 2025-12 has expenses only -> savingsRate is null instead of 0.0%
      expect(series[2].income).toBe(0);
      expect(series[2].expenses).toBe(-300);
      expect(series[2].savingsRate).toBeNull();

      // 2025-11 has CapitalGains only -> 100% savings rate
      expect(series[3].capitalGains).toBe(500);
      expect(series[3].regularIncome).toBe(0);
      expect(series[3].savingsRate).toBeCloseTo(100, 5);
    });
  });
});
