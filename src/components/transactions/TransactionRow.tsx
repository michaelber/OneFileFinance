import React, { useState, useEffect } from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { ChevronDown, Tag, Repeat } from 'lucide-react';
import type { Transaction, Account, Category } from '../../db';
import { cn } from '../../lib/utils';
import { ICON_MAP } from '../../constants';
import {
  TypeAheadSelect,
  DateInput,
  AmountInput,
  TextInput,
  InlineDeleteButton,
} from '../grid/GridInputs';
import type { GridCell, GridRowId } from '../grid/useEditableGrid';

export interface TransactionRowProps {
  t: Transaction;
  activeCell: GridCell | null;
  clearActiveCell: () => void;
  handleCellClick: (id: GridRowId, col: number) => void;
  handleKeyDown: (e: React.KeyboardEvent, id: GridRowId, col: number) => void;
  handleUpdateField: <K extends keyof Transaction>(id: number, field: K, value: Transaction[K]) => void;
  handleDelete: (id: number) => void;
  compactView: boolean;
  categories: Category[] | undefined;
  accounts: Account[] | undefined;
  formatCurrency: (amount: number) => string;
  numberFormat: string;
  isNewTransaction?: boolean;
  isHighlighted?: boolean;
  isSelected: boolean;
  onSelect: (id: number, shiftKey: boolean, isDrag?: boolean) => void;
  isDragging: boolean;
  onDragStart: () => void;
}

export const TransactionRow = React.memo(({
  t,
  activeCell,
  clearActiveCell,
  handleCellClick,
  handleKeyDown,
  handleUpdateField,
  handleDelete,
  compactView,
  categories,
  accounts,
  formatCurrency,
  numberFormat,
  isNewTransaction,
  isHighlighted,
  isSelected,
  onSelect,
  isDragging,
  onDragStart,
}: TransactionRowProps) => {
  const [optimisticT, setOptimisticT] = useState(t);

  useEffect(() => {
    setOptimisticT(t);
  }, [t]);

  const onUpdate = <K extends keyof Transaction>(field: K, value: Transaction[K]) => {
    setOptimisticT(prev => ({ ...prev, [field]: value }));
    handleUpdateField(t.id!, field, value);
  };

  return (
    <tr
      className={cn(
        "group hover:bg-slate-50/50 dark:hover:bg-slate-900/50 transition-colors",
        compactView ? "h-9" : "h-11",
        activeCell?.id === t.id && "bg-blue-50/10 dark:bg-blue-900/10 z-20 relative",
        isNewTransaction && "bg-emerald-50 dark:bg-emerald-900/20",
        isHighlighted && "bg-blue-50 dark:bg-blue-900/30 ring-2 ring-inset ring-blue-500/70",
        isSelected && "bg-blue-50/30 dark:bg-blue-900/20"
      )}
    >
      <td
        className={cn("px-4 border-r border-transparent cursor-pointer", compactView ? "py-1" : "py-2")}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          onSelect(t.id!, e.shiftKey);
          onDragStart();
        }}
        onMouseEnter={() => {
          if (isDragging) {
            onSelect(t.id!, false, true);
          }
        }}
      >
        <input
          type="checkbox"
          checked={isSelected}
          readOnly
          className="pointer-events-none w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
      </td>

      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 0 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick(t.id!, 0)}
      >
        {activeCell?.id === t.id && activeCell?.col === 0 ? (
          <DateInput
            key={`${t.id}-date`}
            autoFocus
            value={optimisticT.date}
            onChange={(val) => onUpdate('date', val)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 0)}
            onBlur={clearActiveCell}
            className="dark:text-slate-100"
          />
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 dark:text-slate-400">
              {optimisticT.date && isValid(parseISO(optimisticT.date)) ? format(parseISO(optimisticT.date), 'dd.MM.yyyy') : optimisticT.date || ''}
            </span>
            {optimisticT.external_id?.startsWith('recurring_') && (
              <span title="Created by recurring transaction" className="inline-flex shrink-0">
                <Repeat className="w-3.5 h-3.5 text-blue-500" />
              </span>
            )}
          </div>
        )}
      </td>

      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 1 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick(t.id!, 1)}
      >
        {activeCell?.id === t.id && activeCell?.col === 1 ? (
          <TextInput
            key={`${t.id}-description`}
            autoFocus
            value={optimisticT.description}
            onChange={(val) => onUpdate('description', val)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 1)}
            onBlur={clearActiveCell}
          />
        ) : (
          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate block">
            {optimisticT.description || <span className="text-slate-300 dark:text-slate-700 italic">No description</span>}
          </span>
        )}
      </td>

      <td
        className={cn(
          "px-4 border-r border-transparent transition-all text-right",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 2 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick(t.id!, 2)}
      >
        {activeCell?.id === t.id && activeCell?.col === 2 ? (
          <AmountInput
            key={`${t.id}-amount`}
            autoFocus
            value={optimisticT.amount}
            onChange={(val) => onUpdate('amount', val)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 2)}
            onBlur={clearActiveCell}
            numberFormat={numberFormat}
            className={cn(
              "text-right",
              optimisticT.amount < 0 ? "text-rose-600" : optimisticT.amount > 0 ? "text-emerald-600" : "text-slate-900 dark:text-slate-100"
            )}
          />
        ) : (
          <span
            className={cn(
              "text-sm font-semibold",
              optimisticT.amount < 0 ? "text-rose-600" : optimisticT.amount > 0 ? "text-emerald-600" : "text-slate-900 dark:text-slate-100"
            )}
          >
            {formatCurrency(optimisticT.amount)}
          </span>
        )}
      </td>

      <td
        className={cn(
          "px-4 border-r border-transparent transition-all",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 3 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick(t.id!, 3)}
      >
        {activeCell?.id === t.id && activeCell?.col === 3 ? (
          <TypeAheadSelect
            autoFocus
            options={
              categories?.map(c => ({
                id: c.id!,
                name: c.name,
                icon: c.icon ? ICON_MAP[c.icon] : <Tag className="w-4 h-4" />,
              })) || []
            }
            value={optimisticT.category_id}
            onChange={(id) => onUpdate('category_id', id)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 3)}
            onBlur={clearActiveCell}
            placeholder="No Category"
            className="dark:text-slate-100"
          />
        ) : (
          <div className="relative group/cell cursor-pointer w-full h-full min-h-[1.25rem] flex items-center gap-2">
            {(() => {
              const cat = categories?.find(c => c.id === optimisticT.category_id);
              return (
                <>
                  <span className="text-slate-400 dark:text-slate-500 flex-shrink-0">
                    {cat?.icon ? ICON_MAP[cat.icon] : <Tag className="w-3.5 h-3.5" />}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400 truncate block pr-6">{cat?.name || '-'}</span>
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
          activeCell?.id === t.id && activeCell?.col === 4 && "ring-2 ring-inset ring-blue-500 z-10"
        )}
        onClick={() => handleCellClick(t.id!, 4)}
      >
        {activeCell?.id === t.id && activeCell?.col === 4 ? (
          <TypeAheadSelect
            autoFocus
            options={
              accounts
                ?.filter(a => !a.is_archived || a.id === optimisticT.account_id)
                .map(a => ({ id: a.id!, name: a.name })) || []
            }
            value={optimisticT.account_id}
            onChange={(id) => {
              if (id !== undefined) onUpdate('account_id', id);
            }}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 4)}
            onBlur={clearActiveCell}
            placeholder="Select Account"
            className="dark:text-slate-100"
          />
        ) : (
          <div className="relative group/cell cursor-pointer w-full h-full min-h-[1.25rem]">
            <span className="text-sm text-slate-500 dark:text-slate-400 truncate block pr-8">
              {accounts?.find(a => a.id === optimisticT.account_id)?.name || '-'}
            </span>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover/cell:text-slate-400 transition-colors" />
          </div>
        )}
      </td>

      <td className="px-4 py-1 text-center">
        <InlineDeleteButton size="md" onDelete={() => handleDelete(t.id!)} />
      </td>
    </tr>
  );
});
