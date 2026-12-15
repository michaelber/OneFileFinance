import type React from 'react';
import type { Transaction, Category, Account, AccountType } from '../../db';

export type ReportTabId = 'netWorth' | 'categories' | 'savingsRate' | 'accounts' | 'categoryDetails' | 'forecast';

export interface CategoryDetailsViewState {
  selectedCategory: string;
  selectedAccount: string;
  startDate: string;
  endDate: string;
  expandedGroups: Record<string, boolean>;
}

export interface ReportingMetrics {
  netWorth: number;
  netWorthYTD: number;
  netWorth12M: number;
  monthlyAverage: number;
  yearlyAverage: number;
  savingsRate: number | null;
  financialFreedomYears: number | null;
}

export interface CategoryDetailsFilter {
  categoryId?: string;
  year?: number;
  month?: number;
  accountId?: string;
}

export type AmountFormatter = (amount: number, hideZero?: boolean) => string;

export interface NetWorthTabProps {
  transactions: Transaction[];
  accounts?: Account[];
  categories?: Category[];
  metrics: ReportingMetrics;
  formatRoundedAmount: AmountFormatter;
}

export interface SavingsRateTabProps {
  transactions: Transaction[];
  categories?: Category[];
  metrics: ReportingMetrics;
  formatRoundedAmount: AmountFormatter;
  compactView: boolean;
}

export interface AccountsTabProps {
  transactions: Transaction[];
  accounts?: Account[];
  accountTypes?: AccountType[];
  categories?: Category[];
  formatRoundedAmount: AmountFormatter;
  compactView: boolean;
}

export interface CategoriesTabProps {
  transactions: Transaction[];
  categories?: Category[];
  accounts?: Account[];
  formatRoundedAmount: AmountFormatter;
  compactView: boolean;
  onCellClick?: (categoryId?: string, year?: number, month?: number, accountId?: string) => void;
}

export interface CategoryDetailsTabProps {
  transactions: Transaction[];
  categories?: Category[];
  accounts?: Account[];
  formatRoundedAmount: AmountFormatter;
  formatExactAmount: AmountFormatter;
  compactView: boolean;
  initialFilters?: CategoryDetailsFilter;
  viewState?: CategoryDetailsViewState;
  onViewStateChange?: React.Dispatch<React.SetStateAction<CategoryDetailsViewState>>;
  onTransactionClick?: (tx: Transaction) => void;
}

export interface ForecastTabProps {
  transactions: Transaction[];
  categories?: Category[];
  accounts?: Account[];
  accountTypes?: AccountType[];
  metrics: ReportingMetrics;
  formatRoundedAmount: AmountFormatter;
  compactView: boolean;
}
