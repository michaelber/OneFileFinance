import { Transaction, Category, Account, AccountType } from '../db';
import { parseISO, min, max, startOfYear, subDays, startOfMonth, subMonths, endOfMonth, startOfDay, endOfDay, isValid } from 'date-fns';

const filterReportingTransactions = (transactions: Transaction[], categories?: Category[], excludeFuture: boolean = false): Transaction[] => {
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
