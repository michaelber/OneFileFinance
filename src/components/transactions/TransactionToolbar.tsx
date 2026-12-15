import React from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { Trash2, Search, AlertCircle, Landmark, ArrowLeft, X, XCircle } from 'lucide-react';
import type { Account, Category } from '../../db';
import { cn } from '../../lib/utils';
import { ICON_MAP } from '../../constants';
import { isTauriEnv } from '../../lib/databaseSession';
import { TypeAheadSelect } from '../grid/GridInputs';

export interface TransactionToolbarProps {
  selectedCount: number;
  onBatchDeleteClick: () => void;
  onBatchUpdateCategory: (categoryId: number | undefined) => void;
  onBatchMoveAccount: (accountId: number | undefined) => void;
  onClearSelection: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onBackToReport?: () => void;
  filteredCount: number;
  accountId?: number;
  accountBalance: number;
  isAccountBalanceReady?: boolean;
  onSyncBankClick?: () => void;
  showUncategorizedOnly: boolean;
  onToggleUncategorized: () => void;
  uncategorizedCount: number;
  displayedBalance: number;
  formatCurrency: (amount: number) => string;
  errorNotification: string | null;
  categories?: Category[];
  accounts?: Account[];
}

function formatConsentExpiry(isoDate?: string): string | null {
  if (!isoDate) return null;
  const parsed = parseISO(isoDate);
  if (!isValid(parsed)) return null;
  const daysLeft = Math.ceil((parsed.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  const formatted = format(parsed, 'dd.MM.yyyy');
  if (daysLeft < 0) return `consent expired on ${formatted}`;
  if (daysLeft === 0) return `consent expires today (${formatted})`;
  return `consent expires ${formatted} (${daysLeft}d left)`;
}

export function TransactionToolbar({
  selectedCount,
  onBatchDeleteClick,
  onBatchUpdateCategory,
  onBatchMoveAccount,
  onClearSelection,
  searchQuery,
  onSearchChange,
  searchInputRef,
  onBackToReport,
  filteredCount,
  accountId,
  accountBalance,
  isAccountBalanceReady = true,
  onSyncBankClick,
  showUncategorizedOnly,
  onToggleUncategorized,
  uncategorizedCount,
  displayedBalance,
  formatCurrency,
  errorNotification,
  categories,
  accounts,
}: TransactionToolbarProps) {
  const isTauri = isTauriEnv();

  const currentAccount = accountId !== undefined ? accounts?.find(a => a.id === accountId) : undefined;
  const linkedAccounts = accounts?.filter(a => !a.is_archived && Boolean(a.eb_account_id)) || [];

  const syncTooltip = React.useMemo(() => {
    if (accountId !== undefined) {
      if (!currentAccount?.eb_account_id) {
        return 'Connect & sync with your Bank';
      }
      const expiry = formatConsentExpiry(currentAccount.eb_consent_valid_until);
      return expiry ? `Sync with your Bank (${expiry})` : 'Sync with your Bank';
    }
    const details = linkedAccounts
      .map(a => {
        const exp = formatConsentExpiry(a.eb_consent_valid_until);
        return exp ? `${a.name}: ${exp}` : null;
      })
      .filter((d): d is string => d !== null);

    return details.length > 0
      ? `Sync All Linked Banks (${details.join(' | ')})`
      : 'Sync All Linked Banks';
  }, [accountId, currentAccount, linkedAccounts]);

  const bankMismatchTooltip = React.useMemo(() => {
    if (
      !isAccountBalanceReady ||
      accountId === undefined ||
      !currentAccount?.eb_account_id ||
      currentAccount.eb_balance === undefined
    ) {
      return null;
    }
    const diff = Math.round((accountBalance - currentAccount.eb_balance) * 100) / 100;
    if (Math.abs(diff) < 0.01) {
      return null;
    }
    return `Differs from bank balance by ${diff > 0 ? '+' : ''}${formatCurrency(diff)} (Bank: ${formatCurrency(currentAccount.eb_balance)}, Ledger: ${formatCurrency(accountBalance)})`;
  }, [isAccountBalanceReady, accountId, currentAccount, accountBalance, formatCurrency]);

  return (
    <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50 transition-colors duration-300 relative">
      {errorNotification && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 animate-bounce">
          <div className="bg-rose-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 text-sm font-bold">
            <AlertCircle className="w-4 h-4" />
            {errorNotification}
          </div>
        </div>
      )}

      {selectedCount > 0 ? (
        <div className="flex flex-wrap items-center gap-3 w-full">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
            {selectedCount} selected
          </span>
          <button
            onClick={onBatchDeleteClick}
            className="px-3 py-1.5 text-sm font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-md transition-colors flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <div className="w-56 sm:w-64">
            <TypeAheadSelect
              options={
                categories?.map(c => ({
                  id: c.id!,
                  name: c.name,
                  icon: c.icon ? ICON_MAP[c.icon] : undefined,
                })) || []
              }
              placeholder="Batch update category..."
              onChange={onBatchUpdateCategory}
            />
          </div>
          <div className="w-56 sm:w-64">
            <TypeAheadSelect
              options={accounts?.filter(a => !a.is_archived).map(a => ({ id: a.id!, name: a.name })) || []}
              placeholder="Move to account..."
              onChange={onBatchMoveAccount}
            />
          </div>
          <button
            onClick={onClearSelection}
            className="ml-auto px-3 py-1.5 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-md transition-colors"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 w-full">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            {onBackToReport && (
              <button
                type="button"
                onClick={onBackToReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 dark:text-blue-300 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 rounded-full border border-blue-200 dark:border-blue-800/60 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Report
              </button>
            )}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search transactions..."
                className="pl-10 pr-8 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all w-56 sm:w-64 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    if (searchQuery) {
                      onSearchChange('');
                    } else {
                      e.currentTarget.blur();
                    }
                  }
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  title="Clear search (Esc)"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="text-xs font-medium text-slate-400 whitespace-nowrap">
              {filteredCount} transactions
            </div>
          </div>

          <div className="flex items-center ml-auto flex-wrap gap-y-2">
            {isTauri && onSyncBankClick && (
              <div className="flex items-center justify-end pr-2">
                <button
                  onClick={onSyncBankClick}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 rounded-lg transition-colors border border-blue-100 dark:border-blue-800/50 whitespace-nowrap"
                  title={syncTooltip}
                >
                  <Landmark className="w-4 h-4" />
                  {accountId !== undefined ? 'Sync Bank' : 'Sync All Banks'}
                </button>
              </div>
            )}

            <div className="min-w-[8rem] shrink-0 flex flex-col items-end px-4">
              <span
                className={cn(
                  "text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none mb-1",
                  (searchQuery || showUncategorizedOnly) && "invisible select-none"
                )}
                aria-hidden={Boolean(searchQuery || showUncategorizedOnly)}
              >
                Balance
              </span>
              <div className="flex items-center gap-1.5">
                {bankMismatchTooltip && (
                  <span
                    title={bankMismatchTooltip}
                    aria-label={bankMismatchTooltip}
                    className="inline-flex shrink-0 cursor-help"
                  >
                    <XCircle className="w-4 h-4 text-rose-500" />
                  </span>
                )}
                <span
                  className={cn(
                    "text-lg font-bold leading-none whitespace-nowrap",
                    displayedBalance < 0 ? "text-rose-600" : displayedBalance > 0 ? "text-emerald-600" : "text-slate-900 dark:text-slate-100"
                  )}
                >
                  {formatCurrency(displayedBalance)}
                </span>
              </div>
            </div>

            <div className={cn("flex flex-col items-start px-4 lg:w-56", uncategorizedCount === 0 && "hidden lg:flex")}>
              {uncategorizedCount > 0 && (
                <div
                  className={cn(
                    "animate-pulse flex flex-col items-start cursor-pointer transition-opacity hover:opacity-80",
                    showUncategorizedOnly && "opacity-100 animate-none ring-1 ring-rose-500/50 rounded p-1 -m-1"
                  )}
                  onClick={onToggleUncategorized}
                  title={showUncategorizedOnly ? "Show all transactions" : "Filter uncategorized"}
                >
                  <span className="text-[10px] font-bold text-rose-500 uppercase tracking-wider leading-none mb-1">Uncategorized</span>
                  <div className="flex items-center gap-1 text-rose-600">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span className="text-sm font-bold leading-none">{uncategorizedCount}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="hidden lg:block lg:w-56" />
          </div>
        </div>
      )}
    </div>
  );
}
