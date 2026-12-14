import React, { useState, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Tag, Plus, AlertCircle } from 'lucide-react';
import { db, type Category } from '../../db';
import { ICON_MAP } from '../../constants';
import { cn } from '../../lib/utils';
import { CustomSelect, InlineDeleteButton, TextInput } from '../grid/GridInputs';
import { useEditableGrid } from '../grid/useEditableGrid';

export function CategoryTable() {
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.toArray());
  const compactView = settings?.find(s => s.key === 'compactView')?.value ?? true;
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const rowIds = useMemo(
    () => categories.map(c => c.id).filter((id): id is number => id !== undefined),
    [categories]
  );

  const {
    activeCell,
    clearActiveCell,
    handleCellClick,
    handleKeyDown,
    focusRecordOnData,
  } = useEditableGrid({
    rowIds,
    colCount: 2,
    selectCols: [1],
    enterBehavior: 'next-col',
    inputRef,
    onCancelNewRecord: (id) => {
      db.categories.delete(id);
    },
  });

  const handleUpdate = async (id: number, field: keyof Category, value: string | number) => {
    setError(null);
    let nextValue: string | number = value;
    if (field === 'name') {
      const trimmed = String(value).trim();
      if (!trimmed) {
        setError('Category name cannot be empty.');
        setTimeout(() => setError(null), 3000);
        return;
      }
      const existing = await db.categories.where('name').equals(trimmed).first();
      if (existing && existing.id !== id) {
        setError(`Category "${trimmed}" already exists.`);
        setTimeout(() => setError(null), 3000);
        return;
      }
      nextValue = trimmed;
    }
    await db.categories.update(id, { [field]: nextValue, updated_at: Date.now() });
  };

  const handleAdd = async () => {
    setError(null);
    const baseName = 'New Category';
    let name = baseName;
    let counter = 1;

    while (await db.categories.where('name').equals(name).first()) {
      name = `${baseName} ${counter++}`;
    }
    const id = await db.categories.add({ name, updated_at: Date.now() });
    if (typeof id === 'number') {
      focusRecordOnData(id, 0, true);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    const transactionCount = await db.transactions.where('category_id').equals(id).count();
    if (transactionCount > 0) {
      setError('Cannot delete: This category is used in transactions.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    const ruleCount = await db.category_rules.where('category_id').equals(id).count();
    if (ruleCount > 0) {
      setError('Cannot delete: This category is used in automation rules.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    const recurringCount = await db.recurring_transactions.where('category_id').equals(id).count();
    if (recurringCount > 0) {
      setError('Cannot delete: This category is used by recurring transactions.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    await db.categories.delete(id);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;

    const lines = text.split(/\r?\n/).filter(line => line.trim());
    if (lines.length <= 1) return;

    e.preventDefault();

    for (const line of lines) {
      const name = line.trim();
      if (!name) continue;

      const existing = await db.categories.where('name').equals(name).first();
      if (!existing) {
        await db.categories.add({ name, updated_at: Date.now() });
      }
    }
    clearActiveCell();
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex items-center justify-between rounded-t-xl relative">
        {error && (
          <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 animate-bounce">
            <div className="bg-rose-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 text-sm font-bold">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Categories</h3>
        </div>
        <button
          onClick={handleAdd}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg text-xs font-bold transition-colors shadow-sm border border-blue-100 dark:border-blue-800/50"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Category
        </button>
      </div>
      <div>
        <table className="w-full text-left border-collapse table-fixed">
          <thead className="bg-slate-50/50 dark:bg-slate-800/30">
            <tr className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
              <th className={cn("px-4", compactView ? "py-1.5" : "py-2")}>Name</th>
              <th className={cn("px-4 w-48", compactView ? "py-1.5" : "py-2")}>Icon</th>
              <th className="w-12"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {categories.map(cat => (
              <tr key={cat.id} className="group hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                <td
                  className={cn(
                    "px-4",
                    compactView ? "py-1" : "py-2",
                    activeCell?.id === cat.id && activeCell?.col === 0 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                  )}
                  onClick={() => cat.id !== undefined && handleCellClick(cat.id, 0)}
                >
                  {activeCell?.id === cat.id && activeCell?.col === 0 ? (
                    <TextInput
                      inputRef={inputRef}
                      autoFocus
                      className="font-normal"
                      value={cat.name}
                      onChange={(val) => handleUpdate(cat.id!, 'name', val)}
                      onBlur={clearActiveCell}
                      onKeyDown={(e) => handleKeyDown(e, cat.id!, 0)}
                      onPaste={handlePaste}
                    />
                  ) : (
                    <span className="text-sm text-slate-700 dark:text-slate-300">{cat.name}</span>
                  )}
                </td>
                <td
                  className={cn(
                    "px-4",
                    compactView ? "py-1" : "py-2",
                    activeCell?.id === cat.id && activeCell?.col === 1 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                  )}
                  onClick={() => cat.id !== undefined && handleCellClick(cat.id, 1)}
                >
                  {activeCell?.id === cat.id && activeCell?.col === 1 ? (
                    <CustomSelect
                      value={cat.icon || 'Tag'}
                      onChange={(val) => handleUpdate(cat.id!, 'icon', val)}
                      options={Object.keys(ICON_MAP).map(icon => ({
                        value: icon,
                        label: icon,
                        icon: ICON_MAP[icon],
                      }))}
                      className="w-full"
                      variant="table"
                      onKeyDown={(e) => handleKeyDown(e, cat.id!, 1)}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                      {cat.icon && ICON_MAP[cat.icon]}
                      <span>{cat.icon}</span>
                    </div>
                  )}
                </td>
                <td className={cn("w-12 px-2 text-center", compactView ? "py-1" : "py-2")}>
                  <InlineDeleteButton onDelete={() => handleDelete(cat.id!)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-800/20 rounded-b-xl text-sm">
        <h4 className="font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">Icons with special functionality</h4>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <li className="flex items-start gap-2">
            <div className="mt-0.5">{ICON_MAP['OpeningBalance']}</div>
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">Opening Balance</span>
              <p className="text-xs text-slate-500 dark:text-slate-400">Used for initial account setups. Not calculated as income in reports.</p>
            </div>
          </li>
          <li className="flex items-start gap-2">
            <div className="mt-0.5">{ICON_MAP['SeverancePay']}</div>
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">Severance Pay</span>
              <p className="text-xs text-slate-500 dark:text-slate-400">Part of net worth, but not added to income if transactions are in the future.</p>
            </div>
          </li>
          <li className="flex items-start gap-2">
            <div className="mt-0.5">{ICON_MAP['CapitalGains']}</div>
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">Capital Gains</span>
              <p className="text-xs text-slate-500 dark:text-slate-400">Capital gains are shown separately in reports.</p>
            </div>
          </li>
        </ul>
      </div>
    </div>
  );
}
