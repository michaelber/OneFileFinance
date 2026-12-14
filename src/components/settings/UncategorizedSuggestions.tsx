import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Sparkles, X, CheckCircle2, Search } from 'lucide-react';
import { db, type Category, type CategoryRule, type Transaction } from '../../db';
import { extractDescriptionGroup } from '../../lib/reportingUtils';
import { categorizeDescription } from '../../lib/categorization';
import { formatAmount } from '../../lib/formatters';
import { useToast } from '../Toast';
import { cn } from '../../lib/utils';

interface UncategorizedSuggestionsProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  rules: CategoryRule[];
  homeCurrency: string;
  numberFormat: string;
}

interface SuggestionGroup {
  key: string;
  label: string;
  count: number;
  totalAmount: number;
  samples: string[];
}

export function UncategorizedSuggestions({
  isOpen,
  onClose,
  categories,
  rules,
  homeCurrency,
  numberFormat,
}: UncategorizedSuggestionsProps) {
  const { showToast } = useToast();
  const [keywordEdits, setKeywordEdits] = useState<Record<string, string>>({});
  const [filterText, setFilterText] = useState('');
  const [applyingKey, setApplyingKey] = useState<string | null>(null);

  const uncategorizedTxs = useLiveQuery(
    () => (isOpen ? db.transactions.filter(t => !t.category_id).toArray() : Promise.resolve([] as Transaction[])),
    [isOpen]
  ) || [];

  const suggestions = useMemo(() => {
    const groups = new Map<string, SuggestionGroup>();

    for (const tx of uncategorizedTxs) {
      const desc = (tx.description || '').trim();
      if (!desc) continue;

      const { key, label } = extractDescriptionGroup(desc);
      let existing = groups.get(key);
      if (!existing) {
        existing = {
          key,
          label,
          count: 0,
          totalAmount: 0,
          samples: [],
        };
        groups.set(key, existing);
      }

      existing.count += 1;
      existing.totalAmount += tx.amount;
      if (existing.samples.length < 2 && !existing.samples.includes(desc)) {
        existing.samples.push(desc);
      }
    }

    const list = Array.from(groups.values());
    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return Math.abs(b.totalAmount) - Math.abs(a.totalAmount);
    });

    const q = filterText.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      g =>
        g.label.toLowerCase().includes(q) ||
        g.samples.some(s => s.toLowerCase().includes(q))
    );
  }, [uncategorizedTxs, filterText]);

  const handleAssignCategory = async (group: SuggestionGroup, categoryId: number) => {
    const keyword = (keywordEdits[group.key] ?? group.label).trim();
    if (!keyword) {
      showToast({ type: 'error', message: 'Keyword cannot be empty.' });
      return;
    }

    setApplyingKey(group.key);
    try {
      const maxPriority = rules.reduce((max, r) => Math.max(max, r.priority ?? 0), -1);
      const newRule: CategoryRule = {
        search_value: keyword,
        category_id: categoryId,
        priority: maxPriority + 1,
        updated_at: Date.now(),
      };

      const newId = await db.category_rules.add(newRule);
      const updatedRules = [...rules, { ...newRule, id: newId as number }];

      // Categorize all matching uncategorized transactions right away
      const allUncategorized = await db.transactions.filter(t => !t.category_id).toArray();
      let categorizedCount = 0;

      await db.transaction('rw', db.transactions, async () => {
        for (const tx of allUncategorized) {
          const matchedCatId = categorizeDescription(tx.description, updatedRules);
          if (matchedCatId) {
            await db.transactions.update(tx.id!, {
              category_id: matchedCatId,
              updated_at: Date.now(),
            });
            categorizedCount++;
          }
        }
      });

      const catName = categories.find(c => c.id === categoryId)?.name || 'Category';
      showToast({
        type: 'success',
        message: `Added rule "${keyword}" → ${catName} (${categorizedCount} transaction${categorizedCount === 1 ? '' : 's'} categorized)`,
      });
    } catch (err: any) {
      console.error('Failed to create suggestion rule:', err);
      showToast({ type: 'error', message: err?.message || 'Failed to create rule.' });
    } finally {
      setApplyingKey(null);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end animate-fade-in">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-xl bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Uncategorized Suggestions
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {uncategorizedTxs.length} uncategorized transaction{uncategorizedTxs.length === 1 ? '' : 's'} across {suggestions.length} group{suggestions.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
            aria-label="Close suggestions drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter uncategorized descriptions..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {suggestions.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-3" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {uncategorizedTxs.length === 0
                  ? 'All transactions are categorized!'
                  : 'No uncategorized groups match your filter.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {uncategorizedTxs.length === 0
                  ? 'New uncategorized transactions will appear here for quick rule creation.'
                  : 'Try clearing the search box.'}
              </p>
            </div>
          ) : (
            suggestions.map(group => {
              const keywordValue = keywordEdits[group.key] ?? group.label;
              const isApplying = applyingKey === group.key;

              return (
                <div
                  key={group.key}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {group.label}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 shrink-0">
                          {group.count}×
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
                        {group.samples.join(' · ')}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'text-xs font-bold shrink-0',
                        group.totalAmount < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {formatAmount(group.totalAmount, homeCurrency, numberFormat)}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Rule Keyword
                      </label>
                      <input
                        type="text"
                        value={keywordValue}
                        disabled={isApplying}
                        onChange={(e) =>
                          setKeywordEdits(prev => ({ ...prev, [group.key]: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        placeholder="Keyword to match..."
                      />
                    </div>
                    <div className="sm:w-52">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Assign Category
                      </label>
                      <select
                        value=""
                        disabled={isApplying || !keywordValue.trim() || categories.length === 0}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          handleAssignCategory(group, Number(e.target.value));
                        }}
                        className="w-full px-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:opacity-50"
                      >
                        <option value="" disabled>
                          {isApplying ? 'Applying...' : 'Select to add & apply...'}
                        </option>
                        {categories.map(cat => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
}
