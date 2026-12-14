import React from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { ChevronDown, Plus, Tag } from 'lucide-react';
import type { Transaction, Account, Category, CategoryRule } from '../../db';
import { cn } from '../../lib/utils';
import { ICON_MAP } from '../../constants';
import { categorizeDescription } from '../../lib/categorization';
import { TypeAheadSelect, DateInput, AmountInput, TextInput } from '../grid/GridInputs';
import type { GridCell, GridRowId } from '../grid/useEditableGrid';

export interface NewTransactionRowProps {
  newTransaction: Partial<Transaction>;
  newTransactionRef: React.RefObject<Partial<Transaction>>;
  onNewTransactionChange: (updates: Partial<Transaction>) => void;
  onCreateTransaction: () => void;
  activeCell: GridCell | null;
  clearActiveCell: () => void;
  handleCellClick: (id: GridRowId, col: number) => void;
  handleKeyDown: (e: React.KeyboardEvent, id: GridRowId, col: number) => void;
  onDescriptionBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  compactView: boolean;
  categories: Category[] | undefined;
  accounts: Account[] | undefined;
  categoryRules: CategoryRule[];
  formatCurrency: (amount: number) => string;
  numberFormat: string;
}

export function NewTransactionRow({
  newTransaction,
  newTransactionRef,
  onNewTransactionChange,
  onCreateTransaction,
  activeCell,
  clearActiveCell,
  handleCellClick,
  handleKeyDown,
  onDescriptionBlur,
  compactView,
  categories,
  accounts,
  categoryRules,
  formatCurrency,
  numberFormat,
}: NewTransactionRowProps) {
  return (
    <tr className={cn("bg-blue-50/30 dark:bg-blue-900/10", compactView ? "h-9" : "h-11", activeCell?.id === 'new' && "bg-blue-50/50 dark:bg-blue-900/20")}>
      <td className="px-4"></td>
      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === 'new' && activeCell?.col === 0 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick('new', 0)}
      >
        {activeCell?.id === 'new' && activeCell?.col === 0 ? (
          <DateInput
            key="new-date"
            autoFocus
            value={newTransaction.date || ''}
            onChange={(val) => onNewTransactionChange({ date: val })}
            onKeyDown={(e) => handleKeyDown(e, 'new', 0)}
            onBlur={clearActiveCell}
            className="dark:text-slate-100"
          />
        ) : (
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {newTransaction.date && isValid(parseISO(newTransaction.date)) ? format(parseISO(newTransaction.date), 'dd.MM.yyyy') : 'Select Date'}
          </span>
        )}
      </td>
      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === 'new' && activeCell?.col === 1 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick('new', 1)}
      >
        {activeCell?.id === 'new' && activeCell?.col === 1 ? (
          <TextInput
            key="new-description"
            autoFocus
            placeholder="New transaction..."
            value={newTransaction.description || ''}
            onChange={(val) => {
              let category_id = newTransactionRef.current.category_id;
              if (!category_id && val) {
                category_id = categorizeDescription(val, categoryRules);
              }
              onNewTransactionChange({ description: val, category_id });
            }}
            onKeyDown={(e) => handleKeyDown(e, 'new', 1)}
            onBlur={onDescriptionBlur}
          />
        ) : (
          <span className={cn("text-sm font-medium truncate block", !newTransaction.description ? "text-slate-400" : "text-slate-900 dark:text-slate-100")}>
            {newTransaction.description || 'New transaction...'}
          </span>
        )}
      </td>
      <td
        className={cn(
          "px-4 border-r border-transparent transition-all text-right",
          compactView ? "py-1" : "py-2",
          activeCell?.id === 'new' && activeCell?.col === 2 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick('new', 2)}
      >
        {activeCell?.id === 'new' && activeCell?.col === 2 ? (
          <AmountInput
            key="new-amount"
            autoFocus
            value={newTransaction.amount || 0}
            onChange={(val) => onNewTransactionChange({ amount: val })}
            onKeyDown={(e) => handleKeyDown(e, 'new', 2)}
            onBlur={clearActiveCell}
            numberFormat={numberFormat}
            className={cn(
              "text-right",
              (newTransaction.amount || 0) < 0 ? "text-rose-600" : (newTransaction.amount || 0) > 0 ? "text-emerald-600" : "text-slate-900 dark:text-slate-100"
            )}
          />
        ) : (
          <span
            className={cn(
              "text-sm font-semibold",
              (newTransaction.amount || 0) < 0 ? "text-rose-600" : (newTransaction.amount || 0) > 0 ? "text-emerald-600" : "text-slate-400"
            )}
          >
            {newTransaction.amount !== 0 ? formatCurrency(newTransaction.amount || 0) : formatCurrency(0)}
          </span>
        )}
      </td>
      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === 'new' && activeCell?.col === 3 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick('new', 3)}
      >
        {activeCell?.id === 'new' && activeCell?.col === 3 ? (
          <TypeAheadSelect
            key="new-category"
            autoFocus
            options={
              categories?.map(c => ({
                id: c.id!,
                name: c.name,
                icon: c.icon ? ICON_MAP[c.icon] : <Tag className="w-4 h-4" />,
              })) || []
            }
            value={newTransaction.category_id}
            onChange={(id) => onNewTransactionChange({ category_id: id })}
            onKeyDown={(e) => handleKeyDown(e, 'new', 3)}
            onBlur={clearActiveCell}
            placeholder="No Category"
            className="dark:text-slate-100"
          />
        ) : (
          <div className="relative group/cell cursor-pointer w-full h-full min-h-[1.25rem] flex items-center gap-2">
            {(() => {
              const cat = categories?.find(c => c.id === newTransaction.category_id);
              return (
                <>
                  <span className="text-slate-400 dark:text-slate-500 flex-shrink-0">
                    {cat?.icon ? ICON_MAP[cat.icon] : <Tag className="w-3.5 h-3.5" />}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400 truncate block pr-6">{cat?.name || 'No Category'}</span>
                </>
              );
            })()}
            <ChevronDown className="absolute right-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover/cell:text-slate-400 transition-colors" />
          </div>
        )}
      </td>
      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === 'new' && activeCell?.col === 4 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick('new', 4)}
      >
        {activeCell?.id === 'new' && activeCell?.col === 4 ? (
          <TypeAheadSelect
            key="new-account"
            autoFocus
            options={accounts?.filter(a => !a.is_archived).map(a => ({ id: a.id!, name: a.name })) || []}
            value={newTransaction.account_id}
            onChange={(id) => onNewTransactionChange({ account_id: id })}
            onKeyDown={(e) => handleKeyDown(e, 'new', 4)}
            onBlur={clearActiveCell}
            placeholder="Select Account"
            className="dark:text-slate-100"
          />
        ) : (
          <div className="relative group/cell cursor-pointer w-full h-full min-h-[1.25rem]">
            <span className="text-sm text-slate-500 dark:text-slate-400 truncate block pr-8">
              {accounts?.find(a => a.id === newTransaction.account_id)?.name || 'Select Account'}
            </span>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover/cell:text-slate-400 transition-colors" />
          </div>
        )}
      </td>
      <td className="px-4 py-1 text-center">
        <button onClick={onCreateTransaction} className="p-1 text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Add Transaction">
          <Plus className="w-4 h-4" />
        </button>
      </td>
    </tr>
  );
}
