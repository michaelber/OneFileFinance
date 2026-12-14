import React, { useState, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Wallet, Plus, GripVertical, HelpCircle, Check, Eye, EyeOff, Archive, AlertCircle } from 'lucide-react';
import { db, type Account, type AccountType } from '../../db';
import { ICON_MAP } from '../../constants';
import { cn } from '../../lib/utils';
import { CustomSelect, InlineDeleteButton, TextInput } from '../grid/GridInputs';
import { useEditableGrid, type GridCell, type GridRowId } from '../grid/useEditableGrid';

const SortableAccountRow: React.FC<{
  acc: Account;
  activeCell: GridCell | null;
  handleCellClick: (id: GridRowId, col: number) => void;
  clearActiveCell: () => void;
  handleUpdate: (id: number, field: keyof Account, value: Account[keyof Account]) => void;
  handleDelete: (id: number) => void;
  handleKeyDown: (e: React.KeyboardEvent, id: GridRowId, colIndex: number) => void;
  accountTypes: AccountType[];
  compactView: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handlePaste: (e: React.ClipboardEvent) => void;
}> = ({
  acc,
  activeCell,
  handleCellClick,
  clearActiveCell,
  handleUpdate,
  handleDelete,
  handleKeyDown,
  accountTypes,
  compactView,
  inputRef,
  handlePaste,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: acc.id! });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
    position: 'relative' as const,
  };

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={cn(
        "group hover:bg-slate-50/50 dark:hover:bg-slate-800/20",
        acc.is_archived && "opacity-50",
        isDragging && "bg-blue-50/50 dark:bg-blue-900/20 z-10 opacity-70"
      )}
    >
      <td className={cn("px-2 text-center cursor-grab active:cursor-grabbing", compactView ? "py-1" : "py-2")} {...attributes} {...listeners}>
        <GripVertical className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === acc.id && activeCell?.col === 0 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => acc.id !== undefined && handleCellClick(acc.id, 0)}
      >
        {activeCell?.id === acc.id && activeCell?.col === 0 ? (
          <TextInput
            inputRef={inputRef}
            autoFocus
            className="font-normal"
            value={acc.name}
            onChange={(val) => handleUpdate(acc.id!, 'name', val)}
            onBlur={clearActiveCell}
            onKeyDown={(e) => handleKeyDown(e, acc.id!, 0)}
            onPaste={handlePaste}
          />
        ) : (
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{acc.name}</span>
        )}
      </td>
      <td
        className={cn(
          "px-4",
          compactView ? "py-1" : "py-2",
          activeCell?.id === acc.id && activeCell?.col === 1 && "bg-white dark:bg-slate-800 z-10 ring-2 ring-inset ring-blue-500"
        )}
        onClick={() => acc.id !== undefined && handleCellClick(acc.id, 1)}
      >
        {activeCell?.id === acc.id && activeCell?.col === 1 ? (
          <CustomSelect
            value={acc.account_type_id}
            onChange={(val) => handleUpdate(acc.id!, 'account_type_id', val)}
            options={accountTypes.map(t => ({
              value: t.id!,
              label: t.name,
              icon: t.icon ? ICON_MAP[t.icon] : <HelpCircle className="w-4 h-4" />,
            }))}
            className="w-full"
            variant="table"
            onKeyDown={(e) => handleKeyDown(e, acc.id!, 1)}
          />
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            {accountTypes.find(t => t.id === acc.account_type_id)?.icon &&
              ICON_MAP[accountTypes.find(t => t.id === acc.account_type_id)!.icon!]}
            <span>{accountTypes.find(t => t.id === acc.account_type_id)?.name || '-'}</span>
          </div>
        )}
      </td>
      <td className={cn("px-4 text-center", compactView ? "py-1" : "py-2")}>
        <button
          onClick={() => handleUpdate(acc.id!, 'is_liquid', !acc.is_liquid)}
          className={cn(
            "p-1 rounded transition-colors",
            acc.is_liquid
              ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20"
              : "text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400"
          )}
        >
          <Check className={cn("w-4 h-4", !acc.is_liquid && "opacity-0")} />
        </button>
      </td>
      <td className={cn("px-4 text-center", compactView ? "py-1" : "py-2")}>
        <button
          onClick={() => handleUpdate(acc.id!, 'show_in_top_bar', !acc.show_in_top_bar)}
          className={cn(
            "p-1 rounded transition-colors",
            acc.show_in_top_bar
              ? "text-blue-600 bg-blue-50 dark:bg-blue-900/20"
              : "text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400"
          )}
        >
          {acc.show_in_top_bar ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>
      </td>
      <td className={cn("px-4 text-center", compactView ? "py-1" : "py-2")}>
        <button
          onClick={() => handleUpdate(acc.id!, 'is_archived', !acc.is_archived)}
          className={cn(
            "p-1 rounded transition-colors",
            acc.is_archived
              ? "text-amber-600 bg-amber-50 dark:bg-amber-900/20"
              : "text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400"
          )}
        >
          <Archive className="w-4 h-4" />
        </button>
      </td>
      <td className={cn("w-12 px-2 text-center", compactView ? "py-1" : "py-2")}>
        <InlineDeleteButton onDelete={() => handleDelete(acc.id!)} />
      </td>
    </tr>
  );
};

export function AccountTable() {
  const accounts = useLiveQuery(() => db.accounts.toArray()) || [];
  const accountTypes = useLiveQuery(() => db.account_types.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.toArray());
  const compactView = settings?.find(s => s.key === 'compactView')?.value ?? true;
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const sortedAccounts = useMemo(() => {
    return [...accounts].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [accounts]);

  const rowIds = useMemo(
    () => sortedAccounts.map(a => a.id).filter((id): id is number => id !== undefined),
    [sortedAccounts]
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
      db.accounts.delete(id);
    },
  });

  const handleAdd = async () => {
    setError(null);
    const baseName = 'New Account';
    let name = baseName;
    let counter = 1;

    while (await db.accounts.where('name').equals(name).first()) {
      name = `${baseName} ${counter++}`;
    }

    const defaultType = accountTypes[0]?.id;
    const maxOrder = accounts.reduce((max, a) => Math.max(max, a.order || 0), -1);

    const id = await db.accounts.add({
      name,
      account_type_id: defaultType || 0,
      is_liquid: true,
      show_in_top_bar: true,
      is_archived: false,
      description: '',
      order: maxOrder + 1,
      updated_at: Date.now(),
    });
    if (typeof id === 'number') {
      focusRecordOnData(id, 0, true);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = sortedAccounts.findIndex(a => a.id === active.id);
      const newIndex = sortedAccounts.findIndex(a => a.id === over.id);
      const newSorted = arrayMove(sortedAccounts, oldIndex, newIndex);

      await db.transaction('rw', db.accounts, async () => {
        for (let i = 0; i < newSorted.length; i++) {
          const acc = newSorted[i];
          await db.accounts.update(acc.id!, { order: i, updated_at: Date.now() });
        }
      });
    }
  };

  const handleUpdate = async (id: number, field: keyof Account, value: Account[keyof Account]) => {
    setError(null);
    let nextValue = value;
    if (field === 'name') {
      const trimmed = String(value).trim();
      if (!trimmed) {
        setError('Account name cannot be empty.');
        setTimeout(() => setError(null), 3000);
        return;
      }
      const existing = await db.accounts.where('name').equals(trimmed).first();
      if (existing && existing.id !== id) {
        setError(`Account "${trimmed}" already exists.`);
        setTimeout(() => setError(null), 3000);
        return;
      }
      nextValue = trimmed;
    }
    if (field === 'is_archived' && nextValue === true) {
      const accountTxs = await db.transactions.where('account_id').equals(id).toArray();
      const balance = accountTxs.reduce((sum, t) => sum + t.amount, 0);
      if (Math.round(balance * 100) !== 0) {
        setError('Cannot archive: This account has a non-zero balance.');
        setTimeout(() => setError(null), 3000);
        return;
      }
    }
    await db.accounts.update(id, { [field]: nextValue, updated_at: Date.now() });
  };

  const handleDelete = async (id: number) => {
    setError(null);
    const transactionCount = await db.transactions.where('account_id').equals(id).count();
    if (transactionCount > 0) {
      setError('Cannot delete: This account has transactions.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    const recurringCount = await db.recurring_transactions.where('account_id').equals(id).count();
    if (recurringCount > 0) {
      setError('Cannot delete: This account is used by recurring transactions.');
      setTimeout(() => setError(null), 3000);
      return;
    }
    await db.accounts.delete(id);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;

    const lines = text.split(/\r?\n/).filter(line => line.trim());
    if (lines.length <= 1) return;

    e.preventDefault();

    let currentOrder = sortedAccounts.length;
    for (const line of lines) {
      const name = line.trim();
      if (!name) continue;

      const existing = await db.accounts.where('name').equals(name).first();
      if (!existing) {
        const defaultType = await db.account_types.toCollection().first();
        await db.accounts.add({
          name,
          description: '',
          account_type_id: defaultType?.id || 1,
          order: currentOrder++,
          is_liquid: true,
          show_in_top_bar: true,
          is_archived: false,
          updated_at: Date.now(),
        });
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
          <Wallet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Accounts</h3>
        </div>
        <button
          onClick={handleAdd}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg text-xs font-bold transition-colors shadow-sm border border-blue-100 dark:border-blue-800/50"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Account
        </button>
      </div>
      <div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <table className="w-full text-left border-collapse table-fixed min-w-[800px]">
            <thead className="bg-slate-50/50 dark:bg-slate-800/30">
              <tr className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                <th className={cn("px-4 w-12 text-center", compactView ? "py-1.5" : "py-2")}></th>
                <th className={cn("px-4", compactView ? "py-1.5" : "py-2")}>Name</th>
                <th className={cn("px-4 w-48", compactView ? "py-1.5" : "py-2")}>Type</th>
                <th className={cn("px-4 w-24 text-center", compactView ? "py-1.5" : "py-2")}>Liquid</th>
                <th className={cn("px-4 w-24 text-center", compactView ? "py-1.5" : "py-2")}>Top Bar</th>
                <th className={cn("px-4 w-24 text-center", compactView ? "py-1.5" : "py-2")}>Archived</th>
                <th className="w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                {sortedAccounts.map(acc => (
                  <SortableAccountRow
                    key={acc.id}
                    acc={acc}
                    activeCell={activeCell}
                    handleCellClick={handleCellClick}
                    clearActiveCell={clearActiveCell}
                    handleUpdate={handleUpdate}
                    handleDelete={handleDelete}
                    handleKeyDown={handleKeyDown}
                    accountTypes={accountTypes}
                    compactView={compactView}
                    inputRef={inputRef}
                    handlePaste={handlePaste}
                  />
                ))}
              </SortableContext>
            </tbody>
          </table>
        </DndContext>
      </div>
    </div>
  );
}
