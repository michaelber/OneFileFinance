import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { TrendingUp, Tag, ListFilter, PiggyBank, Wallet, Compass } from 'lucide-react';
import { db, type Transaction } from '../db';
import { TabNav, type TabNavItem } from './TabNav';
import { 
  calculateNetWorth, 
  calculateNetWorthYTD, 
  calculateNetWorth12M, 
  calculateMonthlyAverage, 
  calculateYearlyAverage, 
  calculateSavingsRate, 
  calculateFinancialFreedomYears
} from '../lib/reportingUtils';
import { formatAmount } from '../lib/formatters';
import { useAppSettings } from '../context/SettingsContext';
import {
  NetWorthTab,
  SavingsRateTab,
  AccountsTab,
  CategoriesTab,
  CategoryDetailsTab,
  ForecastTab,
  type ReportTabId,
  type CategoryDetailsViewState,
} from './ReportingTabs';

export const DEFAULT_CATEGORY_DETAILS_STATE: CategoryDetailsViewState = {
  selectedCategory: 'all',
  selectedAccount: 'all',
  startDate: '',
  endDate: '',
  expandedGroups: {},
};

export interface ReportingViewProps {
  onTransactionClick?: (tx: Transaction) => void;
  activeTab?: ReportTabId;
  onActiveTabChange?: (tab: ReportTabId) => void;
  categoryDetailsState?: CategoryDetailsViewState;
  onCategoryDetailsStateChange?: React.Dispatch<React.SetStateAction<CategoryDetailsViewState>>;
}

export function ReportingView({
  onTransactionClick,
  activeTab: controlledActiveTab,
  onActiveTabChange,
  categoryDetailsState: controlledDetailsState,
  onCategoryDetailsStateChange,
}: ReportingViewProps = {}) {
  const transactions = useLiveQuery(() => db.transactions.toArray());
  const accounts = useLiveQuery(() => db.accounts.toArray());
  const categories = useLiveQuery(() => db.categories.toArray());
  const accountTypes = useLiveQuery(() => db.account_types.toArray());
  const { homeCurrency, numberFormat, compactView } = useAppSettings();

  const [localActiveTab, setLocalActiveTab] = useState<ReportTabId>('netWorth');
  const [localDetailsState, setLocalDetailsState] = useState<CategoryDetailsViewState>(DEFAULT_CATEGORY_DETAILS_STATE);

  const activeTab = controlledActiveTab ?? localActiveTab;
  const setActiveTab = onActiveTabChange ?? setLocalActiveTab;
  const categoryDetailsState = controlledDetailsState ?? localDetailsState;
  const setCategoryDetailsState = onCategoryDetailsStateChange ?? setLocalDetailsState;

  const handleCellClick = (categoryId?: string, year?: number, month?: number, accountId?: string) => {
    let startDate = '';
    let endDate = '';
    if (year) {
      if (month !== undefined) {
        const monthStr = (month + 1).toString().padStart(2, '0');
        const lastDay = new Date(year, month + 1, 0).getDate();
        startDate = `${year}-${monthStr}-01`;
        endDate = `${year}-${monthStr}-${lastDay.toString().padStart(2, '0')}`;
      } else {
        startDate = `${year}-01-01`;
        endDate = `${year}-12-31`;
      }
    }

    setCategoryDetailsState({
      selectedCategory: categoryId || 'all',
      selectedAccount: accountId ? accountId.toString() : 'all',
      startDate,
      endDate,
      expandedGroups: {},
    });
    setActiveTab('categoryDetails');
  };

  const formatRoundedAmount = (amount: number, hideZero = false) => {
    if (hideZero && Math.round(amount) === 0) return '';
    return formatAmount(Math.round(amount), homeCurrency, numberFormat, 0);
  };

  const formatExactAmount = (amount: number, hideZero = false) => {
    if (hideZero && amount === 0) return '';
    return formatAmount(amount, homeCurrency, numberFormat, 2);
  };

  const metrics = useMemo(() => {
    if (!transactions) return null;

    return {
      netWorth: calculateNetWorth(transactions),
      netWorthYTD: calculateNetWorthYTD(transactions, categories),
      netWorth12M: calculateNetWorth12M(transactions, categories),
      monthlyAverage: calculateMonthlyAverage(transactions, categories),
      yearlyAverage: calculateYearlyAverage(transactions, categories),
      savingsRate: calculateSavingsRate(transactions, categories),
      financialFreedomYears: calculateFinancialFreedomYears(transactions, categories)
    };
  }, [transactions, categories]);

  const tabs: TabNavItem<ReportTabId>[] = [
    { id: 'netWorth', label: 'Net Worth', icon: TrendingUp },
    { id: 'categories', label: 'Categories', icon: Tag },
    { id: 'categoryDetails', label: 'Categories details', icon: ListFilter },
    { id: 'savingsRate', label: 'Savings Rate', icon: PiggyBank },
    { id: 'accounts', label: 'Accounts', icon: Wallet },
    { id: 'forecast', label: 'Forecast', icon: Compass },
  ];

  if (!transactions || !metrics) return <div className="p-8">Loading...</div>;

  return (
    <div className="p-8 space-y-8 overflow-x-clip">
      <header>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Reports dashboard</h2>
      </header>

      {/* Tabs */}
      <TabNav tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />

      {activeTab === 'netWorth' && (
        <NetWorthTab 
          transactions={transactions}
          accounts={accounts}
          categories={categories}
          metrics={metrics} 
          formatRoundedAmount={formatRoundedAmount} 
        />
      )}

      {activeTab === 'savingsRate' && (
        <SavingsRateTab 
          transactions={transactions} 
          categories={categories} 
          metrics={metrics} 
          formatRoundedAmount={formatRoundedAmount} 
          compactView={compactView} 
        />
      )}

      {activeTab === 'accounts' && (
        <AccountsTab 
          transactions={transactions} 
          accounts={accounts} 
          accountTypes={accountTypes} 
          categories={categories}
          formatRoundedAmount={formatRoundedAmount} 
          compactView={compactView} 
        />
      )}

      {activeTab === 'forecast' && (
        <ForecastTab 
          transactions={transactions} 
          categories={categories}
          accounts={accounts}
          accountTypes={accountTypes}
          metrics={metrics} 
          formatRoundedAmount={formatRoundedAmount}
          compactView={compactView}
        />
      )}

      {activeTab === 'categories' && (
        <CategoriesTab 
          transactions={transactions} 
          categories={categories} 
          accounts={accounts}
          formatRoundedAmount={formatRoundedAmount} 
          compactView={compactView} 
          onCellClick={handleCellClick}
        />
      )}

      {activeTab === 'categoryDetails' && (
        <CategoryDetailsTab 
          transactions={transactions} 
          categories={categories} 
          accounts={accounts}
          formatRoundedAmount={formatRoundedAmount} 
          formatExactAmount={formatExactAmount}
          compactView={compactView} 
          viewState={categoryDetailsState}
          onViewStateChange={setCategoryDetailsState}
          onTransactionClick={onTransactionClick}
        />
      )}
    </div>
  );
}
