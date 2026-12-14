import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type RecurringTransaction, type Account, type Category } from '../db';
import { format, parseISO, isValid, addMonths, startOfDay, endOfMonth, isAfter } from 'date-fns';
import { Check, X, Tag, Wallet, Calendar, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { ICON_MAP } from '../constants';
import { formatAmount } from '../lib/formatters';
import { TypeAheadSelect, DayInput, AmountInput, TextInput, InlineDeleteButton } from './grid/GridInputs';
import { useEditableGrid, type GridCell, type GridRowId } from './grid/useEditableGrid';

interface RecurringRowProps {
  t: RecurringTransaction;
  activeCell: GridCell | null;
  clearActiveCell: () => void;
  handleCellClick: (id: GridRowId, col: number) => void;
  handleKeyDown: (e: React.KeyboardEvent, id: GridRowId, col: number) => void;
  handleUpdate: (id: number, field: keyof RecurringTransaction, value: RecurringTransaction[keyof RecurringTransaction]) => void;
  handleDelete: (id: number) => void;
  compactView: boolean;
  categories: Category[];
  accounts: Account[];
  formatCurrency: (amount: number) => string;
  numberFormat: string;
}

const RecurringRow = React.memo(({
  t,
  activeCell,
  clearActiveCell,
  handleCellClick,
  handleKeyDown,
  handleUpdate,
  handleDelete,
  compactView,
  categories,
  accounts,
  formatCurrency,
  numberFormat,
}: RecurringRowProps) => {
  const [optimisticT, setOptimisticT] = useState(t);

  useEffect(() => {
    setOptimisticT(t);
  }, [t]);

  const onUpdate = <K extends keyof RecurringTransaction>(field: K, value: RecurringTransaction[K]) => {
    setOptimisticT(prev => ({ ...prev, [field]: value }));
    handleUpdate(t.id!, field, value);
  };

  return (
    <tr
      className={cn(
        "group hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors",
        activeCell?.id === t.id && "z-20 relative"
      )}
    >
      <td className={cn("px-4 text-center", compactView ? "py-1" : "py-2")}>
        <button
          onClick={() => onUpdate('is_active', !optimisticT.is_active)}
          className={cn(
            "p-1 rounded transition-colors",
            optimisticT.is_active ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20" : "text-rose-600 bg-rose-50 dark:bg-rose-900/20"
          )}
        >
          {optimisticT.is_active ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
        </button>
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 1 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => handleCellClick(t.id!, 1)}
      >
        {activeCell?.id === t.id && activeCell?.col === 1 ? (
          <DayInput
            key={`${t.id}-day`}
            autoFocus
            value={optimisticT.day_of_month}
            onChange={(val) => onUpdate('day_of_month', val)}
            onBlur={clearActiveCell}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 1)}
          />
        ) : (
          <span className="text-sm text-slate-700 dark:text-slate-300 text-center block">{optimisticT.day_of_month}</span>
        )}
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 2 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => handleCellClick(t.id!, 2)}
      >
        {activeCell?.id === t.id && activeCell?.col === 2 ? (
          <TextInput
            key={`${t.id}-description`}
            autoFocus
            className="font-normal"
            value={optimisticT.description}
            onChange={(val) => onUpdate('description', val)}
            onBlur={clearActiveCell}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 2)}
          />
        ) : (
          <span className="text-sm text-slate-700 dark:text-slate-300 truncate block">{optimisticT.description}</span>
        )}
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 3 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => handleCellClick(t.id!, 3)}
      >
        {activeCell?.id === t.id && activeCell?.col === 3 ? (
          <AmountInput
            key={`${t.id}-amount`}
            autoFocus
            value={optimisticT.amount}
            onChange={(val) => onUpdate('amount', val)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 3)}
            onBlur={clearActiveCell}
            numberFormat={numberFormat}
            className="text-right"
          />
        ) : (
          <span
            className={cn(
              "text-sm font-bold text-right block",
              optimisticT.amount < 0 ? "text-rose-600" : "text-emerald-600"
            )}
          >
            {formatCurrency(optimisticT.amount)}
          </span>
        )}
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 4 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => handleCellClick(t.id!, 4)}
      >
        {activeCell?.id === t.id && activeCell?.col === 4 ? (
          <TypeAheadSelect
            autoFocus
            options={accounts
              .filter(a => !a.is_archived || a.id === optimisticT.account_id)
              .map(a => ({
                id: a.id!,
                name: a.name,
                icon: <Wallet className="w-4 h-4" />,
              }))}
            value={optimisticT.account_id}
            onChange={(id) => {
              if (id !== undefined) onUpdate('account_id', id);
            }}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 4)}
            onBlur={clearActiveCell}
          />
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Wallet className="w-4 h-4 opacity-50" />
            <span>{accounts.find(a => a.id === optimisticT.account_id)?.name || '-'}</span>
          </div>
        )}
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === t.id && activeCell?.col === 5 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => handleCellClick(t.id!, 5)}
      >
        {activeCell?.id === t.id && activeCell?.col === 5 ? (
          <TypeAheadSelect
            autoFocus
            options={categories.map(c => ({
              id: c.id!,
              name: c.name,
              icon: c.icon ? ICON_MAP[c.icon] : <Tag className="w-4 h-4" />,
            }))}
            value={optimisticT.category_id}
            onChange={(id) => onUpdate('category_id', id)}
            onKeyDown={(e) => handleKeyDown(e, t.id!, 5)}
            onBlur={clearActiveCell}
          />
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            {(() => {
              const cat = categories.find(c => c.id === optimisticT.category_id);
              return (
                <>
                  {cat?.icon ? ICON_MAP[cat.icon] : <Tag className="w-4 h-4 opacity-50" />}
                  <span>{cat?.name || '-'}</span>
                </>
              );
            })()}
          </div>
        )}
      </td>
      <td className={cn("px-4", compactView ? "py-1" : "py-2")}>
        <span className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 opacity-50" />
          {isValid(parseISO(optimisticT.next_execution_date)) ? format(parseISO(optimisticT.next_execution_date), 'dd.MM.yyyy') : '-'}
        </span>
      </td>
      <td className={cn("w-12 px-2 text-center", compactView ? "py-1" : "py-2")}>
        <InlineDeleteButton size="md" onDelete={() => handleDelete(t.id!)} />
      </td>
    </tr>
  );
});

export function RecurringTransactionsTable() {
  const liveRecurring =
    useLiveQuery(() =>
      db.recurring_transactions.toArray().then(arr =>
        arr.sort((a, b) => {
          if (a.day_of_month !== b.day_of_month) {
            return a.day_of_month - b.day_of_month;
          }
          return a.description.localeCompare(b.description);
        })
      )
    ) || [];

  const accounts = useLiveQuery(() => db.accounts.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.toArray()) || [];
  const homeCurrency = settings?.find(s => s.key === 'homeCurrency')?.value || '€';
  const numberFormat = settings?.find(s => s.key === 'numberFormat')?.value || 'space-comma';
  const compactView = settings?.find(s => s.key === 'compactView')?.value ?? true;

  const [displayRecurring, setDisplayRecurring] = useState<RecurringTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);

  const calculateNextExecution = (day: number) => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const lastDayThisMonth = endOfMonth(now).getDate();
    const targetDayThisMonth = Math.min(day, lastDayThisMonth);
    const thisMonthDate = new Date(currentYear, currentMonth, targetDayThisMonth);

    if (!isAfter(startOfDay(now), startOfDay(thisMonthDate))) {
      return format(thisMonthDate, 'yyyy-MM-dd');
    }

    const nextMonthDate = addMonths(new Date(currentYear, currentMonth, 1), 1);
    const lastDayNextMonth = endOfMonth(nextMonthDate).getDate();
    const targetDayNextMonth = Math.min(day, lastDayNextMonth);
    const finalDate = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), targetDayNextMonth);

    return format(finalDate, 'yyyy-MM-dd');
  };

  const [newTemplate, setNewTemplate] = useState<Partial<RecurringTransaction>>({
    description: '',
    amount: 0,
    account_id: undefined,
    category_id: undefined,
    day_of_month: new Date().getDate(),
    next_execution_date: calculateNextExecution(new Date().getDate()),
    is_active: true,
  });

  useEffect(() => {
    const activeAccounts = accounts.filter(a => !a.is_archived);
    if (activeAccounts.length > 0 && !newTemplate.account_id) {
      setNewTemplate(prev => ({ ...prev, account_id: activeAccounts[0].id }));
    }
  }, [accounts, newTemplate.account_id]);

  const rowIds = useMemo(
    () => displayRecurring.map(r => r.id).filter((id): id is number => id !== undefined),
    [displayRecurring]
  );

  const handleAdd = async () => {
    if (!newTemplate.description || !newTemplate.amount || !newTemplate.account_id || !newTemplate.category_id || !newTemplate.day_of_month) {
      setError('All fields (Day, Description, Amount, Account, Category) are mandatory');
      setTimeout(() => setError(null), 3000);
      return;
    }

    const id = await db.recurring_transactions.add({
      description: newTemplate.description,
      amount: newTemplate.amount || 0,
      account_id: newTemplate.account_id,
      category_id: newTemplate.category_id,
      day_of_month: newTemplate.day_of_month || 1,
      next_execution_date: newTemplate.next_execution_date || calculateNextExecution(newTemplate.day_of_month || 1),
      is_active: true,
      updated_at: Date.now(),
    });

    if (typeof id === 'number') {
      focusRecordOnData(id, 1);
    }
    clearActiveCell();

    const activeAccounts = accounts.filter(a => !a.is_archived);
    const defaultDay = new Date().getDate();
    setNewTemplate({
      description: '',
      amount: 0,
      account_id: activeAccounts[0]?.id || 0,
      category_id: undefined,
      day_of_month: defaultDay,
      next_execution_date: calculateNextExecution(defaultDay),
      is_active: true,
    });
  };

  const {
    activeCell,
    clearActiveCell,
    handleCellClick,
    handleKeyDown,
    focusRecordOnData,
  } = useEditableGrid({
    rowIds,
    colCount: 6,
    minCol: 1,
    hasNewRow: true,
    newRowPosition: 'bottom',
    selectCols: [4, 5],
    enterBehavior: 'next-col',
    newRowAdvanceThroughCols: true,
    onCommitNewRow: handleAdd,
  });

  useEffect(() => {
    if (!activeCell) {
      setDisplayRecurring(liveRecurring);
    } else {
      const currentIds = displayRecurring.map(r => r.id);
      const updated = currentIds.map(id => liveRecurring.find(r => r.id === id)).filter((r): r is RecurringTransaction => Boolean(r));

      if (updated.length !== liveRecurring.length) {
        setDisplayRecurring(liveRecurring);
      } else {
        setDisplayRecurring(updated);
      }
    }
  }, [liveRecurring, activeCell]);

  const handleUpdate = async (
    id: number,
    field: keyof RecurringTransaction,
    value: RecurringTransaction[keyof RecurringTransaction]
  ) => {
    if (field === 'description' && !value) return;
    if (field === 'account_id' && !value) return;
    if (field === 'category_id' && !value) return;
    if (field === 'day_of_month' && (typeof value !== 'number' || isNaN(value) || value < 1 || value > 31)) return;

    const updateData: Partial<RecurringTransaction> = { [field]: value, updated_at: Date.now() };

    if (field === 'day_of_month' && typeof value === 'number') {
      updateData.next_execution_date = calculateNextExecution(value);
    }

    await db.recurring_transactions.update(id, updateData);
  };

  const handleDelete = async (id: number) => {
    await db.recurring_transactions.delete(id);
  };

  const formatCurrency = (amount: number) => {
    return formatAmount(amount, homeCurrency, numberFormat);
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-visible">
      {error && (
        <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-rose-50/50 dark:bg-rose-900/10 flex items-center justify-center gap-2 text-xs text-rose-500 animate-fade-in">
          <AlertCircle className="w-3.5 h-3.5" />
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse table-fixed min-w-[900px]">
          <thead className="bg-slate-50/50 dark:bg-slate-800/30">
            <tr className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
              <th className={cn("px-4 w-16 text-center", compactView ? "py-1.5" : "py-2")}>Active</th>
              <th className={cn("px-4 w-16 text-center", compactView ? "py-1.5" : "py-2")}>Day</th>
              <th className={cn("px-4", compactView ? "py-1.5" : "py-2")}>Description</th>
              <th className={cn("px-4 w-32", compactView ? "py-1.5" : "py-2")}>Amount</th>
              <th className={cn("px-4 w-48", compactView ? "py-1.5" : "py-2")}>Account</th>
              <th className={cn("px-4 w-48", compactView ? "py-1.5" : "py-2")}>Category</th>
              <th className={cn("px-4 w-40", compactView ? "py-1.5" : "py-2")}>Next Execution</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayRecurring.map(t => (
              <RecurringRow
                key={t.id}
                t={t}
                activeCell={activeCell}
                clearActiveCell={clearActiveCell}
                handleCellClick={handleCellClick}
                handleKeyDown={handleKeyDown}
                handleUpdate={handleUpdate}
                handleDelete={handleDelete}
                compactView={compactView}
                categories={categories}
                accounts={accounts}
                formatCurrency={formatCurrency}
                numberFormat={numberFormat}
              />
            ))}

            <tr
              className={cn(
                "bg-blue-50/30 dark:bg-blue-900/10 group transition-colors",
                activeCell?.id === 'new' && "bg-blue-50/50 dark:bg-blue-900/20 z-20 relative"
              )}
            >
              <td className={cn("px-4 text-center", compactView ? "py-1" : "py-2")}>
                <button
                  onClick={() => setNewTemplate(prev => ({ ...prev, is_active: !prev.is_active }))}
                  className={cn(
                    "p-1 rounded transition-colors",
                    newTemplate.is_active ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20" : "text-rose-600 bg-rose-50 dark:bg-rose-900/20"
                  )}
                >
                  {newTemplate.is_active ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                </button>
              </td>
              <td
                className={cn(
                  "px-4",
                  compactView ? "py-1" : "py-2",
                  activeCell?.id === 'new' && activeCell?.col === 1 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                )}
                onClick={() => handleCellClick('new', 1)}
              >
                {activeCell?.id === 'new' && activeCell?.col === 1 ? (
                  <DayInput
                    key="new-day"
                    autoFocus
                    value={newTemplate.day_of_month || 1}
                    onChange={(val) => {
                      setNewTemplate(prev => ({
                        ...prev,
                        day_of_month: val,
                        next_execution_date: calculateNextExecution(val),
                      }));
                    }}
                    onBlur={clearActiveCell}
                    onKeyDown={(e) => handleKeyDown(e, 'new', 1)}
                  />
                ) : (
                  <span className="text-sm text-slate-500 dark:text-slate-400 text-center block">{newTemplate.day_of_month || '-'}</span>
                )}
              </td>
              <td
                className={cn(
                  "px-4",
                  compactView ? "py-1" : "py-2",
                  activeCell?.id === 'new' && activeCell?.col === 2 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                )}
                onClick={() => handleCellClick('new', 2)}
              >
                {activeCell?.id === 'new' && activeCell?.col === 2 ? (
                  <TextInput
                    key="new-description"
                    autoFocus
                    placeholder="Description"
                    className="font-normal"
                    value={newTemplate.description || ''}
                    onChange={(val) => setNewTemplate(prev => ({ ...prev, description: val }))}
                    onBlur={clearActiveCell}
                    onKeyDown={(e) => handleKeyDown(e, 'new', 2)}
                  />
                ) : (
                  <span className="text-sm text-slate-400 dark:text-slate-500 italic">{newTemplate.description || 'Add description...'}</span>
                )}
              </td>
              <td
                className={cn(
                  "px-4",
                  compactView ? "py-1" : "py-2",
                  activeCell?.id === 'new' && activeCell?.col === 3 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                )}
                onClick={() => handleCellClick('new', 3)}
              >
                {activeCell?.id === 'new' && activeCell?.col === 3 ? (
                  <AmountInput
                    key="new-amount"
                    autoFocus
                    value={newTemplate.amount || 0}
                    onChange={(val) => setNewTemplate(prev => ({ ...prev, amount: val }))}
                    onKeyDown={(e) => handleKeyDown(e, 'new', 3)}
                    onBlur={clearActiveCell}
                    numberFormat={numberFormat}
                    className="text-right"
                  />
                ) : (
                  <span className="text-sm font-bold text-slate-400 dark:text-slate-500 text-right block">{formatCurrency(newTemplate.amount || 0)}</span>
                )}
              </td>
              <td
                className={cn(
                  "px-4",
                  compactView ? "py-1" : "py-2",
                  activeCell?.id === 'new' && activeCell?.col === 4 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                )}
                onClick={() => handleCellClick('new', 4)}
              >
                {activeCell?.id === 'new' && activeCell?.col === 4 ? (
                  <TypeAheadSelect
                    key="new-account"
                    autoFocus
                    options={accounts
                      .filter(a => !a.is_archived)
                      .map(a => ({
                        id: a.id!,
                        name: a.name,
                        icon: <Wallet className="w-4 h-4" />,
                      }))}
                    value={newTemplate.account_id}
                    onChange={(id) => setNewTemplate(prev => ({ ...prev, account_id: id }))}
                    onKeyDown={(e) => handleKeyDown(e, 'new', 4)}
                    onBlur={clearActiveCell}
                  />
                ) : (
                  <span className="text-sm text-slate-400 dark:text-slate-500">{accounts.find(a => a.id === newTemplate.account_id)?.name || 'Select Account'}</span>
                )}
              </td>
              <td
                className={cn(
                  "px-4",
                  compactView ? "py-1" : "py-2",
                  activeCell?.id === 'new' && activeCell?.col === 5 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                )}
                onClick={() => handleCellClick('new', 5)}
              >
                {activeCell?.id === 'new' && activeCell?.col === 5 ? (
                  <TypeAheadSelect
                    key="new-category"
                    autoFocus
                    options={categories.map(c => ({
                      id: c.id!,
                      name: c.name,
                      icon: c.icon ? ICON_MAP[c.icon] : <Tag className="w-4 h-4" />,
                    }))}
                    value={newTemplate.category_id}
                    onChange={(id) => setNewTemplate(prev => ({ ...prev, category_id: id }))}
                    onKeyDown={(e) => handleKeyDown(e, 'new', 5)}
                    onBlur={clearActiveCell}
                  />
                ) : (
                  <span className="text-sm text-slate-400 dark:text-slate-500">{categories.find(c => c.id === newTemplate.category_id)?.name || 'Select Category'}</span>
                )}
              </td>
              <td className={cn("px-4", compactView ? "py-1" : "py-2")}>
                <span className="text-sm text-slate-400 dark:text-slate-600 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  {isValid(parseISO(newTemplate.next_execution_date || '')) ? format(parseISO(newTemplate.next_execution_date!), 'dd.MM.yyyy') : '-'}
                </span>
              </td>
              <td className={cn("px-2 text-center", compactView ? "py-1" : "py-2")}>
                <button onClick={handleAdd} className="p-1 text-blue-600 hover:bg-blue-50 rounded">
                  <Check className="w-4 h-4" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
