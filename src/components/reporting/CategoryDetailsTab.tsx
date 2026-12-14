import React, { useMemo, useState, useEffect } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronRight, ArrowUpRight, X } from 'lucide-react';
import type { Transaction } from '../../db';
import { cn } from '../../lib/utils';
import { extractDescriptionGroup } from '../../lib/reportingUtils';
import type { CategoryDetailsTabProps, CategoryDetailsViewState } from './types';

interface DescriptionGroup {
  keyword: string;
  total: number;
  transactions: Transaction[];
}

export function CategoryDetailsTab({
  transactions,
  categories,
  accounts,
  formatExactAmount,
  compactView,
  initialFilters,
  viewState,
  onViewStateChange,
  onTransactionClick,
}: CategoryDetailsTabProps) {
  const [localState, setLocalState] = useState<CategoryDetailsViewState>(() => ({
    selectedCategory: initialFilters?.categoryId || 'all',
    selectedAccount: initialFilters?.accountId || 'all',
    startDate: '',
    endDate: '',
    expandedGroups: {},
  }));

  const currentState = viewState ?? localState;
  const updateState = onViewStateChange ?? setLocalState;
  const { selectedCategory, selectedAccount, startDate, endDate, expandedGroups } = currentState;

  const setSelectedCategory = (val: string) =>
    updateState(prev => ({ ...prev, selectedCategory: val }));
  const setSelectedAccount = (val: string) =>
    updateState(prev => ({ ...prev, selectedAccount: val }));
  const setStartDate = (val: string) =>
    updateState(prev => ({ ...prev, startDate: val }));
  const setEndDate = (val: string) =>
    updateState(prev => ({ ...prev, endDate: val }));
  const setDateRange = (nextStart: string, nextEnd: string) =>
    updateState(prev => ({ ...prev, startDate: nextStart, endDate: nextEnd }));

  useEffect(() => {
    if (!viewState && initialFilters) {
      let nextStart = '';
      let nextEnd = '';
      if (initialFilters.year) {
        if (initialFilters.month !== undefined) {
          const monthStr = (initialFilters.month + 1).toString().padStart(2, '0');
          const lastDay = new Date(initialFilters.year, initialFilters.month + 1, 0).getDate();
          nextStart = `${initialFilters.year}-${monthStr}-01`;
          nextEnd = `${initialFilters.year}-${monthStr}-${lastDay.toString().padStart(2, '0')}`;
        } else {
          nextStart = `${initialFilters.year}-01-01`;
          nextEnd = `${initialFilters.year}-12-31`;
        }
      }
      setLocalState(prev => ({
        ...prev,
        selectedCategory: initialFilters.categoryId || 'all',
        selectedAccount: initialFilters.accountId ? initialFilters.accountId.toString() : 'all',
        startDate: nextStart,
        endDate: nextEnd,
      }));
    }
  }, [initialFilters, viewState]);

  const groupedData = useMemo((): DescriptionGroup[] => {
    if (!transactions) return [];

    let txs = transactions;
    if (selectedCategory !== 'all') {
      if (selectedCategory === 'uncategorized') {
        txs = txs.filter(t => !t.category_id);
      } else {
        const catIdNum = Number(selectedCategory);
        txs = txs.filter(t => t.category_id === catIdNum);
      }
    }

    if (selectedAccount !== 'all') {
      if (selectedAccount === 'unassigned') {
        txs = txs.filter(t => !t.account_id);
      } else {
        const accIdNum = Number(selectedAccount);
        txs = txs.filter(t => t.account_id === accIdNum);
      }
    }

    if (startDate) {
      txs = txs.filter(t => {
        if (!t.date) return false;
        const txDate = t.date.substring(0, 10);
        return txDate >= startDate;
      });
    }

    if (endDate) {
      txs = txs.filter(t => {
        if (!t.date) return false;
        const txDate = t.date.substring(0, 10);
        return txDate <= endDate;
      });
    }

    const groups: Record<string, DescriptionGroup> = {};

    txs.forEach(t => {
      const { key: groupKey, label } = extractDescriptionGroup(t.description);

      if (!groups[groupKey]) {
        groups[groupKey] = {
          keyword: label,
          total: 0,
          transactions: [],
        };
      }
      groups[groupKey].total += t.amount;
      groups[groupKey].transactions.push(t);
    });

    Object.values(groups).forEach(g => {
      g.transactions.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    });

    return Object.values(groups).sort((a, b) => {
      if (b.transactions.length !== a.transactions.length) {
        return b.transactions.length - a.transactions.length;
      }
      return (b.transactions[0]?.date || '').localeCompare(a.transactions[0]?.date || '');
    });
  }, [transactions, selectedCategory, selectedAccount, startDate, endDate]);

  const toggleGroup = (keyword: string) => {
    updateState(prev => ({
      ...prev,
      expandedGroups: { ...prev.expandedGroups, [keyword]: !prev.expandedGroups[keyword] },
    }));
  };

  const dateFilterChip = useMemo(() => {
    if (!startDate && !endDate) return null;
    if (startDate && endDate) {
      const yearMatch = /^(\d{4})-01-01$/.exec(startDate);
      if (yearMatch && endDate === `${yearMatch[1]}-12-31`) {
        return { label: `Year: ${yearMatch[1]}`, clear: () => setDateRange('', '') };
      }
      const monthMatch = /^(\d{4})-(\d{2})-01$/.exec(startDate);
      if (monthMatch) {
        const y = parseInt(monthMatch[1], 10);
        const m = parseInt(monthMatch[2], 10) - 1;
        const lastDay = new Date(y, m + 1, 0).getDate();
        if (endDate === `${monthMatch[1]}-${monthMatch[2]}-${String(lastDay).padStart(2, '0')}`) {
          return {
            label: `Month: ${format(new Date(y, m, 1), 'MMM yyyy')}`,
            clear: () => setDateRange('', ''),
          };
        }
      }
    }
    return null;
  }, [startDate, endDate]);

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (selectedCategory !== 'all') {
      const catLabel =
        selectedCategory === 'uncategorized'
          ? 'Uncategorized'
          : categories?.find(c => String(c.id) === String(selectedCategory))?.name || selectedCategory;
      chips.push({
        key: 'category',
        label: `Category: ${catLabel}`,
        onRemove: () => setSelectedCategory('all'),
      });
    }
    if (selectedAccount !== 'all') {
      const accLabel =
        selectedAccount === 'unassigned'
          ? 'Unassigned'
          : accounts?.find(a => String(a.id) === String(selectedAccount))?.name || selectedAccount;
      chips.push({
        key: 'account',
        label: `Account: ${accLabel}`,
        onRemove: () => setSelectedAccount('all'),
      });
    }
    if (dateFilterChip) {
      chips.push({
        key: 'period',
        label: dateFilterChip.label,
        onRemove: dateFilterChip.clear,
      });
    } else {
      if (startDate) {
        chips.push({
          key: 'startDate',
          label: `From: ${startDate}`,
          onRemove: () => setStartDate(''),
        });
      }
      if (endDate) {
        chips.push({
          key: 'endDate',
          label: `To: ${endDate}`,
          onRemove: () => setEndDate(''),
        });
      }
    }
    return chips;
  }, [selectedCategory, selectedAccount, startDate, endDate, dateFilterChip, categories, accounts]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6">
      <div className="flex flex-col gap-6 mb-8">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Category Details</h3>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="flex-1 space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Category Filter</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Categories</option>
              <option value="uncategorized">Uncategorized</option>
              {categories?.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Account Filter</label>
            <select
              value={selectedAccount}
              onChange={(e) => setSelectedAccount(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Accounts</option>
              <option value="unassigned">Unassigned</option>
              {accounts
                ?.filter(a => !a.is_archived)
                .map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex-[2] space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Date Range Filter</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
              />
              {(startDate || endDate) && (
                <button
                  className="px-3 h-10 rounded-lg text-sm font-medium transition-colors bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  onClick={() => setDateRange('', '')}
                >
                  Clear Range
                </button>
              )}
            </div>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {activeChips.map(chip => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800/60"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  title={`Remove ${chip.label}`}
                  className="p-0.5 rounded-full hover:bg-blue-200/70 dark:hover:bg-blue-800/70 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {activeChips.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  updateState(prev => ({
                    ...prev,
                    selectedCategory: 'all',
                    selectedAccount: 'all',
                    startDate: '',
                    endDate: '',
                  }))
                }
                className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 px-2 py-1 transition-colors"
              >
                Clear all
              </button>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-y border-slate-200 dark:border-slate-800">
            <tr>
              <th className={cn("px-6 font-medium", compactView ? "py-2" : "py-3")}>Description Group</th>
              <th className={cn("px-6 font-medium text-right", compactView ? "py-2" : "py-3")}>Total Amount</th>
              <th className={cn("px-6 font-medium text-left", compactView ? "py-2" : "py-3")}>Category</th>
              <th className={cn("px-6 font-medium text-left", compactView ? "py-2" : "py-3")}>Account</th>
              <th className={cn("px-6 font-medium text-right", compactView ? "py-2" : "py-3")}>Transactions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
            {groupedData.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                  No transactions found for the selected filters.
                </td>
              </tr>
            ) : (
              groupedData.map(group =>
                group.transactions.length === 1 ? (
                  <tr
                    key={group.transactions[0].id || group.keyword}
                    onClick={() => onTransactionClick?.(group.transactions[0])}
                    title={onTransactionClick ? 'Click to view or edit in ledger' : undefined}
                    className={cn(
                      "transition-colors group",
                      onTransactionClick
                        ? "cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-900/20"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    )}
                  >
                    <td className={cn("px-6 font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2", compactView ? "py-2" : "py-4")}>
                      <div className="flex items-center min-w-0">
                        <span className="text-slate-400 dark:text-slate-500 mr-3 text-xs font-normal shrink-0">{group.transactions[0].date}</span>
                        <span className="truncate">{group.transactions[0].description}</span>
                      </div>
                      {onTransactionClick && (
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      )}
                    </td>
                    <td className={cn("px-6 text-right font-medium", compactView ? "py-2" : "py-4", group.total < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
                      {formatExactAmount(group.total)}
                    </td>
                    <td className={cn("px-6 text-slate-500 dark:text-slate-400 text-sm", compactView ? "py-2" : "py-4")}>
                      {categories?.find(c => c.id === group.transactions[0].category_id)?.name || 'Uncategorized'}
                    </td>
                    <td className={cn("px-6 text-slate-500 dark:text-slate-400 text-sm", compactView ? "py-2" : "py-4")}>
                      {accounts?.find(a => a.id === group.transactions[0].account_id)?.name || 'Unassigned'}
                    </td>
                    <td className={cn("px-6 text-right text-slate-400 dark:text-slate-500", compactView ? "py-2" : "py-4")}>
                      1
                    </td>
                  </tr>
                ) : (
                  <React.Fragment key={group.keyword}>
                    <tr
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                      onClick={() => toggleGroup(group.keyword)}
                    >
                      <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100 flex items-center", compactView ? "py-2" : "py-4")}>
                        {expandedGroups[group.keyword] ? <ChevronDown className="w-4 h-4 mr-2 text-slate-400" /> : <ChevronRight className="w-4 h-4 mr-2 text-slate-400" />}
                        {group.keyword}
                      </td>
                      <td className={cn("px-6 text-right font-medium", compactView ? "py-2" : "py-4", group.total < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
                        {formatExactAmount(group.total)}
                      </td>
                      <td className={cn("px-6", compactView ? "py-2" : "py-4")}></td>
                      <td className={cn("px-6", compactView ? "py-2" : "py-4")}></td>
                      <td className={cn("px-6 text-right text-slate-500 dark:text-slate-400", compactView ? "py-2" : "py-4")}>
                        {group.transactions.length}
                      </td>
                    </tr>
                    {expandedGroups[group.keyword] &&
                      group.transactions.map(t => (
                        <tr
                          key={t.id}
                          onClick={() => onTransactionClick?.(t)}
                          title={onTransactionClick ? 'Click to view or edit in ledger' : undefined}
                          className={cn(
                            "bg-slate-50/50 dark:bg-slate-900/30 transition-colors group",
                            onTransactionClick && "cursor-pointer hover:bg-blue-50/60 dark:hover:bg-blue-900/20"
                          )}
                        >
                          <td className={cn("px-6 pl-12 text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2", compactView ? "py-1.5" : "py-2")}>
                            <div className="flex items-center min-w-0">
                              <span className="text-slate-400 dark:text-slate-500 mr-3 text-xs shrink-0">{t.date}</span>
                              <span className="truncate">{t.description}</span>
                            </div>
                            {onTransactionClick && (
                              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                            )}
                          </td>
                          <td className={cn("px-6 text-right", compactView ? "py-1.5" : "py-2", t.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
                            {formatExactAmount(t.amount)}
                          </td>
                          <td className={cn("px-6 text-slate-500 dark:text-slate-400 text-sm", compactView ? "py-1.5" : "py-2")}>
                            {categories?.find(c => c.id === t.category_id)?.name || 'Uncategorized'}
                          </td>
                          <td className={cn("px-6 text-slate-500 dark:text-slate-400 text-sm", compactView ? "py-1.5" : "py-2")}>
                            {accounts?.find(a => a.id === t.account_id)?.name || 'Unassigned'}
                          </td>
                          <td className={cn("px-6", compactView ? "py-1.5" : "py-2")}></td>
                        </tr>
                      ))}
                  </React.Fragment>
                )
              )
            )}
          </tbody>
          {groupedData.length > 0 && (
            <tfoot className="bg-slate-50 dark:bg-slate-950 font-semibold border-t border-slate-200 dark:border-slate-800">
              <tr>
                <td className={cn("px-6 text-slate-900 dark:text-slate-100", compactView ? "py-2" : "py-4")}>Total</td>
                <td className={cn("px-6 text-right", compactView ? "py-2" : "py-4")}>
                  {formatExactAmount(groupedData.reduce((sum, g) => sum + g.total, 0))}
                </td>
                <td colSpan={2} className={cn("px-6 text-right text-slate-900 dark:text-slate-100", compactView ? "py-2" : "py-4")}></td>
                <td className={cn("px-6 text-right text-slate-900 dark:text-slate-100", compactView ? "py-2" : "py-4")}>
                  {groupedData.reduce((sum, g) => sum + g.transactions.length, 0)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
