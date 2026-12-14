import React, { useMemo, useState } from 'react';
import { FlaskConical, Tag, CheckCircle2, HelpCircle, Plus, X } from 'lucide-react';
import type { Category, CategoryRule } from '../../db';
import { evaluateCategorization } from '../../lib/categorization';
import { ICON_MAP } from '../../constants';
import { cn } from '../../lib/utils';

interface RuleSimulatorProps {
  rules: CategoryRule[];
  categories: Category[];
  onQuickCreateRule?: (keyword: string, categoryId: number) => Promise<void>;
}

export function RuleSimulator({ rules, categories, onQuickCreateRule }: RuleSimulatorProps) {
  const [testInput, setTestInput] = useState('');
  const [quickCatId, setQuickCatId] = useState<number | ''>('');

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    categories.forEach(c => {
      if (c.id !== undefined) map.set(c.id, c);
    });
    return map;
  }, [categories]);

  const result = useMemo(() => {
    if (!testInput.trim()) return null;
    return evaluateCategorization(testInput, rules);
  }, [testInput, rules]);

  const winnerCat = result?.winner ? categoryMap.get(result.winner.category_id) : undefined;
  const runnersUp = result ? result.matches.slice(1) : [];

  return (
    <div className="space-y-2">
      <div className="relative">
        <FlaskConical className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={testInput}
          onChange={(e) => {
            setTestInput(e.target.value);
            setQuickCatId('');
          }}
          placeholder="Test a description, e.g. PAYPAL *ALDI SUED 123..."
          className="w-full pl-9 pr-8 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
        />
        {testInput && (
          <button
            type="button"
            onClick={() => setTestInput('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            title="Clear test description"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {result && (
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 text-xs space-y-2 animate-fade-in">
          {result.winner ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Winner:</span>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 font-bold">
                    {winnerCat?.icon ? ICON_MAP[winnerCat.icon] : <Tag className="w-3.5 h-3.5" />}
                    {winnerCat?.name || 'Uncategorized'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>Rule</span>
                  <code className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200">
                    {result.winner.search_value}
                  </code>
                  <span className="text-[11px] opacity-80">
                    ({result.winner.search_value.length} chars)
                  </span>
                </div>
              </div>

              {runnersUp.length > 0 && (
                <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-700/60 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Runner-up matches ({runnersUp.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {runnersUp.slice(0, 5).map(rule => {
                      const cat = categoryMap.get(rule.category_id);
                      const isTie = rule.search_value.length === result.winner!.search_value.length;
                      const reason = isTie
                        ? `tie-break priority #${result.winner!.priority ?? 0} vs #${rule.priority ?? 0}`
                        : `${result.winner!.search_value.length} vs ${rule.search_value.length} chars`;
                      return (
                        <span
                          key={rule.id}
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px]',
                            'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          )}
                          title={`Beaten by winning rule (${reason})`}
                        >
                          <code className="font-mono">{rule.search_value}</code>
                          <span className="text-slate-400">→</span>
                          <span>{cat?.name || 'Uncategorized'}</span>
                          <span className="text-slate-400">({reason})</span>
                        </span>
                      );
                    })}
                    {runnersUp.length > 5 && (
                      <span className="text-[11px] text-slate-400 self-center">
                        +{runnersUp.length - 5} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <HelpCircle className="w-4 h-4 text-amber-500 shrink-0" />
                <span>No matching rule found for this description.</span>
              </div>
              {onQuickCreateRule && categories.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={quickCatId}
                    onChange={(e) => setQuickCatId(e.target.value ? Number(e.target.value) : '')}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs"
                  >
                    <option value="">Assign category...</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={quickCatId === ''}
                    onClick={async () => {
                      if (quickCatId === '') return;
                      await onQuickCreateRule(testInput.trim(), Number(quickCatId));
                      setQuickCatId('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-semibold transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    Add Rule
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
