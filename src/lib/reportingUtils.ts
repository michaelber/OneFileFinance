import { Transaction, Category, Account, AccountType } from '../db';
import { parseISO, min, max, startOfYear, subDays, startOfMonth, subMonths, endOfMonth, startOfDay, endOfDay, isValid, format } from 'date-fns';

export const filterReportingTransactions = (transactions: Transaction[], categories?: Category[], excludeFuture: boolean = false): Transaction[] => {
  const todayStr = new Date().toISOString().split('T')[0];
  const futureExcludedCategoryIds = new Set(
    categories?.filter(cat => cat.icon === 'CapitalGains' || cat.icon === 'SeverancePay').map(cat => cat.id) || []
  );
  const entirelyExcludedCategoryIds = new Set(
    categories?.filter(cat => cat.icon === 'OpeningBalance').map(cat => cat.id) || []
  );

  return transactions.filter(t => {
    if (t.category_id && entirelyExcludedCategoryIds.has(t.category_id)) {
      return false;
    }
    if (t.category_id && futureExcludedCategoryIds.has(t.category_id) && t.date > todayStr) {
      return false;
    }
    if (excludeFuture && t.date > todayStr) {
      return false;
    }
    return true;
  });
};

export interface CategorySignAggregation {
  monthlyIncome: Record<string, number>;
  monthlyExpenses: Record<string, number>;
  yearlyTotals: Record<number, { income: number; expenses: number }>;
  monthlyTotals: Record<string, { income: number; expenses: number }>;
}

/**
 * Filters reporting transactions (excluding OpeningBalance and future CapitalGains/SeverancePay,
 * plus any caller-specified category icons) and aggregates income/expenses per category sign
 * at both monthly and yearly granularity.
 */
export function aggregateMonthlyByCategorySign(
  transactions: Transaction[],
  categories?: Category[],
  excludeFuture: boolean = false,
  excludeCategoryIcons: string[] = []
): CategorySignAggregation {
  const excludedCategoryIds = new Set(
    excludeCategoryIcons.length > 0
      ? categories?.filter(cat => cat.icon && excludeCategoryIcons.includes(cat.icon)).map(cat => cat.id) || []
      : []
  );
  const validTxs = filterReportingTransactions(transactions, categories, excludeFuture).filter(
    t => !(t.category_id && excludedCategoryIds.has(t.category_id))
  );
  const yearlyCategoryTotals: Record<number, Record<number, number>> = {};
  const monthlyCategoryTotals: Record<string, Record<number, number>> = {};

  validTxs.forEach(t => {
    if (!t.date || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return;
    const year = parseInt(t.date.substring(0, 4), 10);
    const monthKey = t.date.substring(0, 7);
    const catId = t.category_id || 0;

    if (!yearlyCategoryTotals[year]) yearlyCategoryTotals[year] = {};
    if (!monthlyCategoryTotals[monthKey]) monthlyCategoryTotals[monthKey] = {};

    yearlyCategoryTotals[year][catId] = (yearlyCategoryTotals[year][catId] || 0) + t.amount;
    monthlyCategoryTotals[monthKey][catId] = (monthlyCategoryTotals[monthKey][catId] || 0) + t.amount;
  });

  const yearlyTotals: Record<number, { income: number; expenses: number }> = {};
  const monthlyTotals: Record<string, { income: number; expenses: number }> = {};
  const monthlyIncome: Record<string, number> = {};
  const monthlyExpenses: Record<string, number> = {};

  Object.entries(yearlyCategoryTotals).forEach(([yearStr, cats]) => {
    const year = parseInt(yearStr, 10);
    yearlyTotals[year] = { income: 0, expenses: 0 };
    Object.values(cats).forEach(amount => {
      if (amount > 0) yearlyTotals[year].income += amount;
      else if (amount < 0) yearlyTotals[year].expenses += amount;
    });
  });

  Object.entries(monthlyCategoryTotals).forEach(([monthKey, cats]) => {
    monthlyTotals[monthKey] = { income: 0, expenses: 0 };
    Object.values(cats).forEach(amount => {
      if (amount > 0) {
        monthlyTotals[monthKey].income += amount;
        monthlyIncome[monthKey] = (monthlyIncome[monthKey] || 0) + amount;
      } else if (amount < 0) {
        monthlyTotals[monthKey].expenses += amount;
        monthlyExpenses[monthKey] = (monthlyExpenses[monthKey] || 0) + Math.abs(amount);
      }
    });
  });

  return { monthlyIncome, monthlyExpenses, yearlyTotals, monthlyTotals };
}

export interface SavingsRatePoint {
  key: string;
  date: string;
  shortLabel: string;
  isYear: boolean;
  year: number;
  month?: number;
  income: number;
  regularIncome: number;
  capitalGains: number;
  severancePay: number;
  expenses: number;
  savingsRate: number | null;
}

export interface SavingsRateSeriesResult {
  series: SavingsRatePoint[];
  hasCapitalGains: boolean;
  hasSeverance: boolean;
}

/**
 * Builds the combined yearly/monthly series for the Savings Rate chart and Yearly Overview table.
 * Future transactions are excluded, years and expanded months sort descending, and savingsRate is
 * null when income is zero or negative.
 */
export function buildSavingsRateSeries(
  transactions: Transaction[],
  categories: Category[] | undefined,
  expandedYears: Record<number, boolean>
): SavingsRateSeriesResult {
  if (!transactions || transactions.length === 0) {
    return { series: [], hasCapitalGains: false, hasSeverance: false };
  }

  const { yearlyTotals, monthlyTotals } = aggregateMonthlyByCategorySign(transactions, categories, true);
  const { yearlyTotals: noCapGainsYearly, monthlyTotals: noCapGainsMonthly } =
    aggregateMonthlyByCategorySign(transactions, categories, true, ['CapitalGains']);
  const { yearlyTotals: noSeveranceYearly, monthlyTotals: noSeveranceMonthly } =
    aggregateMonthlyByCategorySign(transactions, categories, true, ['SeverancePay']);

  const years = Object.keys(yearlyTotals).map(Number).sort((a, b) => b - a);
  const series: SavingsRatePoint[] = [];
  let hasCapitalGains = false;
  let hasSeverance = false;

  const splitIncome = (total: number, withoutCapGains: number, withoutSeverance: number) => {
    const capitalGains = Math.max(0, total - withoutCapGains);
    const severancePay = Math.max(0, total - withoutSeverance);
    const regularIncome = Math.max(0, total - capitalGains - severancePay);
    if (capitalGains > 0.01) hasCapitalGains = true;
    if (severancePay > 0.01) hasSeverance = true;
    return { regularIncome, capitalGains, severancePay };
  };

  years.forEach(year => {
    const { income, expenses } = yearlyTotals[year];
    const { regularIncome, capitalGains, severancePay } = splitIncome(
      income,
      noCapGainsYearly[year]?.income || 0,
      noSeveranceYearly[year]?.income || 0
    );
    const savingsRate = income > 0 ? ((income + expenses) / income) * 100 : null;

    series.push({
      key: `${year}`,
      date: year.toString(),
      shortLabel: year.toString(),
      isYear: true,
      year,
      income,
      regularIncome,
      capitalGains,
      severancePay,
      expenses,
      savingsRate,
    });

    if (expandedYears[year]) {
      for (let month = 11; month >= 0; month--) {
        const monthStr = (month + 1).toString().padStart(2, '0');
        const monthKey = `${year}-${monthStr}`;
        const mData = monthlyTotals[monthKey];
        if (!mData) continue;

        const { income: mIncome, expenses: mExpenses } = mData;
        const mSplit = splitIncome(
          mIncome,
          noCapGainsMonthly[monthKey]?.income || 0,
          noSeveranceMonthly[monthKey]?.income || 0
        );
        const mSavingsRate = mIncome > 0 ? ((mIncome + mExpenses) / mIncome) * 100 : null;

        series.push({
          key: monthKey,
          date: format(new Date(year, month), 'MMM yyyy'),
          shortLabel: format(new Date(year, month), 'MMM'),
          isYear: false,
          year,
          month,
          income: mIncome,
          regularIncome: mSplit.regularIncome,
          capitalGains: mSplit.capitalGains,
          severancePay: mSplit.severancePay,
          expenses: mExpenses,
          savingsRate: mSavingsRate,
        });
      }
    }
  });

  return { series, hasCapitalGains, hasSeverance };
}

export const calculateCumulativeSum = (transactions: Transaction[], date: Date): number => {
  return transactions
    .filter(t => {
      const d = parseISO(t.date);
      return isValid(d) && d <= date;
    })
    .reduce((sum, t) => sum + t.amount, 0);
};

export const calculateMonthsSinceInception = (transactions: Transaction[]): number => {
  const validDates = transactions.map(t => parseISO(t.date)).filter(isValid);
  if (validDates.length === 0) return 0;

  const earliest = min(validDates);
  const latest = min([new Date(), max(validDates)]);
  if (latest < earliest) return 1;

  return (latest.getFullYear() - earliest.getFullYear()) * 12 + (latest.getMonth() - earliest.getMonth()) + 1;
};

export const calculateMonthlyAverage = (transactions: Transaction[], categories?: Category[]): number => {
  const validTxs = filterReportingTransactions(transactions, categories, true);
  const months = calculateMonthsSinceInception(validTxs);
  if (months === 0) return 0;
  
  const total = validTxs.reduce((sum, t) => sum + t.amount, 0);
  return total / months;
};

export const calculateYearlyAverage = (transactions: Transaction[], categories?: Category[]): number => {
  return calculateMonthlyAverage(transactions, categories) * 12;
};

export const calculateAverages = (
  yearTotals: { year: number, total: number }[]
): { monthlyAverage: number; yearlyAverage: number } => {
  if (yearTotals.length === 0) return { monthlyAverage: 0, yearlyAverage: 0 };
  
  const currentYear = new Date().getFullYear();
  // We use current month (1-12) to represent elapsed months in the current year.
  // E.g. in April, it's the 4th month. We treat it as 4 elapsed months.
  const currentMonth = new Date().getMonth() + 1;

  let totalMonths = 0;
  let totalAmount = 0;

  yearTotals.forEach(({ year, total }) => {
    totalAmount += total;
    if (year < currentYear) {
      totalMonths += 12;
    } else if (year === currentYear) {
      totalMonths += Math.max(1, currentMonth);
    } else {
      // Future projection (fallback safety)
      totalMonths += 12;
    }
  });

  if (totalMonths === 0) return { monthlyAverage: 0, yearlyAverage: 0 };

  const monthlyAverage = totalAmount / totalMonths;
  const yearlyAverage = monthlyAverage * 12;

  return { monthlyAverage, yearlyAverage };
};

export const calculateExpenses = (transactions: Transaction[], categories?: Category[]): number => {
  const validTransactions = filterReportingTransactions(transactions, categories, true);
  const categoryTotals = validTransactions.reduce((acc, t) => {
    const catId = t.category_id || 0;
    acc[catId] = (acc[catId] || 0) + t.amount;
    return acc;
  }, {} as Record<number, number>);

  return Object.values(categoryTotals)
    .filter(total => total < 0)
    .reduce((sum, total) => sum + total, 0);
};

export const calculateIncome = (transactions: Transaction[], categories?: Category[]): number => {
  const validTransactions = filterReportingTransactions(transactions, categories, false);

  const categoryTotals = validTransactions.reduce((acc, t) => {
    const catId = t.category_id || 0;
    acc[catId] = (acc[catId] || 0) + t.amount;
    return acc;
  }, {} as Record<number, number>);

  return Object.values(categoryTotals)
    .filter(total => total > 0)
    .reduce((sum, total) => sum + total, 0);
};

export const calculateSavingsRate = (transactions: Transaction[], categories?: Category[]): number | null => {
  const expenses = calculateExpenses(transactions, categories);
  const income = calculateIncome(transactions, categories);
  
  if (expenses === 0 || income === 0) return null;
  
  return 1 - (-expenses / income);
};

export const calculateCapitalGains = (transactions: Transaction[], categories: Category[]): number => {
  const capitalGainsCategoryIds = new Set(
    categories.filter(cat => cat.icon === 'CapitalGains').map(cat => cat.id)
  );
  
  return transactions
    .filter(t => t.category_id && capitalGainsCategoryIds.has(t.category_id))
    .reduce((sum, t) => sum + t.amount, 0);
};

export const calculateNetWorth = (transactions: Transaction[]): number => {
  return transactions.reduce((sum, t) => sum + t.amount, 0);
};

export const calculateNetWorthYTD = (transactions: Transaction[], categories?: Category[]): number => {
  const startOfCurrentYear = startOfYear(new Date());
  const today = endOfDay(new Date());
  const validTxs = filterReportingTransactions(transactions, categories, false);

  return validTxs
    .filter(t => {
      const date = parseISO(t.date);
      return isValid(date) && date >= startOfCurrentYear && date <= today;
    })
    .reduce((sum, t) => sum + t.amount, 0);
};

export const calculateNetWorth12M = (transactions: Transaction[], categories?: Category[]): number => {
  const today = endOfDay(new Date());
  const oneYearAgo = startOfDay(subDays(today, 365));
  const validTxs = filterReportingTransactions(transactions, categories, false);

  return validTxs
    .filter(t => {
      const date = parseISO(t.date);
      return isValid(date) && date >= oneYearAgo && date <= today;
    })
    .reduce((sum, t) => sum + t.amount, 0);
};

export const calculateFinancialFreedomYears = (transactions: Transaction[], categories?: Category[]): number | null => {
  const today = new Date();
  const end = endOfMonth(subMonths(today, 1));
  const start = startOfMonth(subMonths(today, 13));
  const validTxs = filterReportingTransactions(transactions, categories, false);

  const last12MonthsTxs = validTxs.filter(t => {
    const date = parseISO(t.date);
    return isValid(date) && date >= start && date <= end;
  });

  const categoryTotals = last12MonthsTxs.reduce((acc, t) => {
    const catId = t.category_id || 0;
    acc[catId] = (acc[catId] || 0) + t.amount;
    return acc;
  }, {} as Record<number, number>);

  const expensesLast12FullMonths = Object.values(categoryTotals)
    .filter(total => total < 0)
    .reduce((sum, total) => sum + total, 0);
    
  if (expensesLast12FullMonths === 0) return null;
  
  const netWorth = calculateNetWorth(transactions);
  return netWorth / (-expensesLast12FullMonths);
};

export interface LiquiditySummary {
  liquidNetWorth: number;
  illiquidNetWorth: number;
  avgMonthlyExpenses12M: number;
  emergencyRunwayMonths: number | null;
}

/**
 * Computes Liquid vs. Illiquid Net Worth (using `Account.is_liquid`)
 * and Emergency Fund Runway in months based on trailing 12 full months of expenses.
 */
export function calculateLiquiditySummary(
  transactions: Transaction[],
  accounts?: Account[],
  categories?: Category[]
): LiquiditySummary {
  const accountBalances = new Map<number, number>();
  transactions.forEach(t => {
    accountBalances.set(t.account_id, (accountBalances.get(t.account_id) || 0) + t.amount);
  });

  const liquidAccountIds = new Set<number>();
  accounts?.forEach(acc => {
    if (acc.id !== undefined && acc.is_liquid) {
      liquidAccountIds.add(acc.id);
    }
  });

  let liquidNetWorth = 0;
  let illiquidNetWorth = 0;

  accountBalances.forEach((bal, accId) => {
    if (liquidAccountIds.has(accId)) {
      liquidNetWorth += bal;
    } else {
      illiquidNetWorth += bal;
    }
  });

  const today = new Date();
  const end = endOfMonth(subMonths(today, 1));
  const start = startOfMonth(subMonths(today, 13));
  const validTxs = filterReportingTransactions(transactions, categories, false);
  const last12MonthsTxs = validTxs.filter(t => {
    const date = parseISO(t.date);
    return isValid(date) && date >= start && date <= end;
  });

  const categoryTotals: Record<number, number> = {};
  last12MonthsTxs.forEach(t => {
    const catId = t.category_id || 0;
    categoryTotals[catId] = (categoryTotals[catId] || 0) + t.amount;
  });

  const expenses12M = Object.values(categoryTotals)
    .filter(total => total < 0)
    .reduce((sum, total) => sum + Math.abs(total), 0);

  const avgMonthlyExpenses12M = expenses12M / 12;
  const emergencyRunwayMonths =
    avgMonthlyExpenses12M > 0 ? Math.max(0, liquidNetWorth / avgMonthlyExpenses12M) : null;

  return {
    liquidNetWorth,
    illiquidNetWorth,
    avgMonthlyExpenses12M,
    emergencyRunwayMonths,
  };
}

const LEADING_PROCESSOR_PREFIX_RE = /^(?:paypal\s*\*+|pp\s*\*+|sp\s*\*+|sq\s*\*+|tst\s*\*+|stripe\s*\*+|sumup\s*\*+|zettle[_*\s]+|iz\s*\*+|klarna\s*\*+|sepa[\s-]+lastschrift|sepa[\s-]+ueberweisung|sepa[\s-]+überweisung|sepa[\s-]+direct[\s-]+debit|lastschrift|kartenzahlung|ec-karte|debit\s+card|card\s+purchase|pos\s+purchase|visa\s+purchase|mastercard\s+purchase)\s*[-:*]?\s*/i;
const LEADING_STOP_WORDS = new Set(['the', 'a', 'an', 'der', 'die', 'das', 'fa', 'firma', 'hr', 'dr', 'www']);
const TRAILING_NOISE_WORDS = new Set(['gmbh', 'ag', 'inc', 'llc', 'ltd', 'kg', 'ug', 'ohg', 'co', 'corp', 'sa', 'bv', 'plc', 'mbh', 'kgaa', 'filiale', 'store']);
const CONNECTOR_WORDS = new Set(['&', 'and', 'und', 'to', 'from', 'of', 'for', 'in', 'at', 'by', 'on']);

/**
 * Extracts a normalized merchant/description group key and display label
 * from a transaction description (ignoring payment processor prefixes,
 * leading articles like "The", and trailing store/branch numbers).
 */
export function extractDescriptionGroup(description?: string | null): { key: string; label: string } {
  const raw = (description || '').trim();
  if (!raw) return { key: 'unknown', label: 'Unknown' };

  let cleaned = raw;
  // Strip one or two leading processor/banking prefixes (e.g. "PAYPAL *")
  for (let i = 0; i < 2; i++) {
    const next = cleaned.replace(LEADING_PROCESSOR_PREFIX_RE, '').trim();
    if (next === cleaned) break;
    cleaned = next;
  }

  const rawTokens = cleaned.split(/[\s/_*|]+/).filter(Boolean);
  const meaningfulTokens: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const token = rawTokens[i].replace(/^[,.;:()[\]]+|[,.;:()[\]]+$/g, '');
    if (!token) continue;

    const lower = token.toLowerCase();
    const isLeading = meaningfulTokens.length === 0;

    if (isLeading && LEADING_STOP_WORDS.has(lower)) {
      continue;
    }

    // Stop or skip store/branch numbers, dates, and pure numeric/code tokens
    const isStoreCode = /^#?\d+$/.test(token) || (/^[A-Z]{0,3}\d{3,}$/i.test(token));
    if (isStoreCode) {
      if (meaningfulTokens.length > 0) break;
      continue;
    }

    if (TRAILING_NOISE_WORDS.has(lower)) {
      if (meaningfulTokens.length > 0) break;
      continue;
    }

    meaningfulTokens.push(token);

    // Allow up to 2 words, or 3 words if the second token is a connector (e.g. "Transfer to Savings", "Electric & Water")
    if (meaningfulTokens.length === 2 && !CONNECTOR_WORDS.has(lower)) {
      break;
    }
    if (meaningfulTokens.length >= 3) {
      break;
    }
  }

  // If the last captured token is a dangling connector (e.g. "Transfer to"), trim it
  if (meaningfulTokens.length > 1 && CONNECTOR_WORDS.has(meaningfulTokens[meaningfulTokens.length - 1].toLowerCase())) {
    meaningfulTokens.pop();
  }

  if (meaningfulTokens.length === 0) {
    const fallback = raw.split(/\s+/)[0] || 'Unknown';
    const key = fallback.toLowerCase().replace(/[^a-z0-9äöüß]/g, '') || 'unknown';
    return {
      key,
      label: fallback.charAt(0).toUpperCase() + fallback.slice(1).toLowerCase(),
    };
  }

  const key = meaningfulTokens
    .map(t => t.toLowerCase().replace(/[^a-z0-9äöüß&]/g, ''))
    .filter(Boolean)
    .join(' ') || 'unknown';

  const label = meaningfulTokens
    .map((t, idx) => {
      const lower = t.toLowerCase();
      if (idx > 0 && CONNECTOR_WORDS.has(lower)) return lower;
      if (t.length <= 3 && t === t.toUpperCase() && /^[A-Z0-9]+$/.test(t)) return t;
      return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
    })
    .join(' ');

  return { key, label };
}

function ceilToNiceNumber(absValue: number): number {
  if (absValue <= 0) return 0;
  const magnitude = Math.pow(10, Math.floor(Math.log10(absValue)));
  const fraction = absValue / magnitude;
  if (fraction <= 1) return magnitude;
  if (fraction <= 2) return 2 * magnitude;
  if (fraction <= 2.5) return 2.5 * magnitude;
  if (fraction <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

/**
 * Computes a clean Y-axis domain and tick values for the Net Worth chart.
 * Keeps minimal negative values tightly bounded near 0 instead of expanding
 * the axis down by a full major positive tick step (e.g. -200,000).
 */
export function computeNetWorthYAxisScale(
  minVal: number,
  maxVal: number
): { domain: [number, number]; ticks: number[] } {
  const safeMin = Math.min(0, minVal);
  const safeMax = Math.max(0, maxVal);
  const cleanNum = (n: number) => (Object.is(n, -0) ? 0 : Number(n.toPrecision(12)));

  if (safeMin === 0 && safeMax === 0) {
    return { domain: [0, 100], ticks: [0] };
  }

  if (safeMin === 0 || (safeMax > 0 && Math.abs(safeMin) < safeMax * 0.35)) {
    const step = ceilToNiceNumber(safeMax / 4);
    const positiveCount = Math.max(1, Math.ceil(safeMax / step));
    const yMax = cleanNum(positiveCount * step);
    const positiveTicks = Array.from({ length: positiveCount + 1 }, (_, i) => cleanNum(i * step));

    if (safeMin === 0) {
      return { domain: [0, yMax], ticks: positiveTicks };
    }

    const yMin = cleanNum(-ceilToNiceNumber(Math.abs(safeMin)));
    const totalSpan = yMax - yMin;
    const ticks = totalSpan > 0 && Math.abs(yMin) / totalSpan >= 0.12 ? [yMin, ...positiveTicks] : positiveTicks;
    return { domain: [yMin, yMax], ticks };
  }

  const totalRange = safeMax - safeMin;
  const step = ceilToNiceNumber(totalRange / 5);
  const negCount = Math.ceil(Math.abs(safeMin) / step);
  const posCount = safeMax > 0 ? Math.ceil(safeMax / step) : 0;
  const yMin = cleanNum(-negCount * step);
  const yMax = cleanNum(posCount * step);
  const ticks = Array.from({ length: negCount + posCount + 1 }, (_, i) => cleanNum((i - negCount) * step));
  return { domain: [yMin, yMax], ticks };
}
