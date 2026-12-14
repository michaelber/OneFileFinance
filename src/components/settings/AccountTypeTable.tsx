import React, { useState, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { LayoutDashboard, Plus, AlertCircle } from 'lucide-react';
import { db, type AccountType } from '../../db';
import { ICON_MAP } from '../../constants';
import { cn } from '../../lib/utils';
import { CustomSelect, InlineDeleteButton, TextInput } from '../grid/GridInputs';
import { useEditableGrid } from '../grid/useEditableGrid';

export function AccountTypeTable() {
  const types = useLiveQuery(() => db.account_types.toArray()) || [];
  const accounts = useLiveQuery(() => db.accounts.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.toArray());
  const compactView = settings?.find(s => s.key === 'compactView')?.value ?? true;
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const rowIds = useMemo(
    () => types.map(t => t.id).filter((id): id is number => id !== undefined),
    [types]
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
      db.account_types.delete(id);
    },
  });

  const handleUpdate = async (id: number, field: keyof AccountType, value: string | number) => {
    setError(null);
    let nextValue: string | number = value;
    if (field === 'name') {
      const trimmed = String(value).trim();
      if (!trimmed) {
        setError('Account type name cannot be empty.');
        setTimeout(() => setError(null), 3000);
        return;
      }
      const existing = await db.account_types.where('name').equals(trimmed).first();
      if (existing && existing.id !== id) {
        setError(`Account type "${trimmed}" already exists.`);
        setTimeout(() => setError(null), 3000);
        return;
      }
      nextValue = trimmed;
    }
    await db.account_types.update(id, { [field]: nextValue, updated_at: Date.now() });
  };

  const handleAdd = async () => {
    setError(null);
    const baseName = 'New Type';
    let name = baseName;
    let counter = 1;

    while (await db.account_types.where('name').equals(name).first()) {
      name = `${baseName} ${counter++}`;
    }

    const id = await db.account_types.add({ name, icon: 'Wallet', updated_at: Date.now() });
    if (typeof id === 'number') {
      focusRecordOnData(id, 0, true);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    const inUse = accounts.some(a => a.account_type_id === id);
    if (inUse) {
      setError('Cannot delete: This type is being used by one or more accounts.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    await db.account_types.delete(id);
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
          <LayoutDashboard className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Account Types</h3>
        </div>
        <button
          onClick={handleAdd}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg text-xs font-bold transition-colors shadow-sm border border-blue-100 dark:border-blue-800/50"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Account Type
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
            {types.map(type => (
              <tr key={type.id} className="group hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                <td
                  className={cn(
                    "px-4",
                    compactView ? "py-1" : "py-2",
                    activeCell?.id === type.id && activeCell?.col === 0 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                  )}
                  onClick={() => type.id !== undefined && handleCellClick(type.id, 0)}
                >
                  {activeCell?.id === type.id && activeCell?.col === 0 ? (
                    <TextInput
                      inputRef={inputRef}
                      autoFocus
                      className="font-normal"
                      value={type.name}
                      onChange={(val) => handleUpdate(type.id!, 'name', val)}
                      onBlur={clearActiveCell}
                      onKeyDown={(e) => handleKeyDown(e, type.id!, 0)}
                    />
                  ) : (
                    <span className="text-sm text-slate-700 dark:text-slate-300">{type.name}</span>
                  )}
                </td>
                <td
                  className={cn(
                    "px-4",
                    compactView ? "py-1" : "py-2",
                    activeCell?.id === type.id && activeCell?.col === 1 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
                  )}
                  onClick={() => type.id !== undefined && handleCellClick(type.id, 1)}
                >
                  {activeCell?.id === type.id && activeCell?.col === 1 ? (
                    <CustomSelect
                      value={type.icon || 'Wallet'}
                      onChange={(val) => handleUpdate(type.id!, 'icon', val)}
                      options={Object.keys(ICON_MAP).map(icon => ({
                        value: icon,
                        label: icon,
                        icon: ICON_MAP[icon],
                      }))}
                      className="w-full"
                      variant="table"
                      onKeyDown={(e) => handleKeyDown(e, type.id!, 1)}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                      {type.icon && ICON_MAP[type.icon]}
                      <span>{type.icon}</span>
                    </div>
                  )}
                </td>
                <td className={cn("w-12 px-2 text-center", compactView ? "py-1" : "py-2")}>
                  <InlineDeleteButton onDelete={() => handleDelete(type.id!)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
