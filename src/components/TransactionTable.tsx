import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Transaction } from '../db';
import { format } from 'date-fns';
import { ArrowUpDown, ArrowUp, ArrowDown, FileSpreadsheet } from 'lucide-react';
import { cn } from '../lib/utils';
import { formatAmount } from '../lib/formatters';
import { categorizeDescription } from '../lib/categorization';
import { extractDescriptionGroup } from '../lib/reportingUtils';
import { useAppSettings } from '../context/SettingsContext';
import { useToast } from './Toast';
import { useEditableGrid } from './grid/useEditableGrid';
import { TransactionRow } from './transactions/TransactionRow';
import { NewTransactionRow } from './transactions/NewTransactionRow';
import { TransactionToolbar } from './transactions/TransactionToolbar';
import { exportTransactionsToXlsx } from '../lib/exportXlsx';

export { TypeAheadSelect, DateInput, AmountInput, TextInput } from './grid/GridInputs';

type SortKey = 'date' | 'amount' | 'category' | 'account';

interface TransactionTableProps {
  accountId?: number;
  homeCurrency: string;
  numberFormat: string;
  accountBalance: number;
  isAccountBalanceReady?: boolean;
  newTransactionIds?: number[];
  onSyncBankClick?: () => void;
  focusTransactionRequest?: { transactionId: number; nonce: number } | null;
  onBackToReport?: () => void;
}

export function TransactionTable({
  accountId,
  homeCurrency,
  numberFormat,
  accountBalance,
  isAccountBalanceReady = true,
  newTransactionIds,
  onSyncBankClick,
  focusTransactionRequest,
  onBackToReport,
}: TransactionTableProps) {
  const { showToast } = useToast();
  const transactions = useLiveQuery(
    () => {
      if (accountId) {
        return db.transactions.where('account_id').equals(accountId).toArray();
      }
      return db.transactions.toArray();
    },
    [accountId]
  );

  const accounts = useLiveQuery(() => db.accounts.toArray());
  const categories = useLiveQuery(() => db.categories.toArray());
  const categoryRules = useLiveQuery(() => db.category_rules.orderBy('priority').toArray()) || [];
  const { compactView } = useAppSettings();
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName;
        const isTyping =
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          Boolean(target?.isContentEditable);
        if (!isTyping) {
          e.preventDefault();
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  const uncategorizedCount = useMemo(() => transactions?.filter(t => !t.category_id).length || 0, [transactions]);

  const [searchQuery, setSearchQuery] = useState('');
  const [showUncategorizedOnly, setShowUncategorizedOnly] = useState(false);
  const [errorNotification, setErrorNotification] = useState<string | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({
    key: 'date',
    direction: 'desc',
  });
  const [highlightedId, setHighlightedId] = useState<number | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const scrollRafRef = useRef<number | null>(null);
  const lastHandledFocusNonceRef = useRef<number | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 600);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height || 600);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const handleContainerScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextScrollTop = e.currentTarget.scrollTop;
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      setScrollTop(nextScrollTop);
      scrollRafRef.current = null;
    });
  }, []);

  useEffect(() => {
    if (uncategorizedCount === 0 && showUncategorizedOnly) {
      setShowUncategorizedOnly(false);
    }
  }, [uncategorizedCount, showUncategorizedOnly]);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);

  useEffect(() => {
    setSelectedIds(new Set());
    setLastSelectedId(null);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [accountId]);

  useEffect(() => {
    setSelectedIds(new Set());
    setLastSelectedId(null);
  }, [searchQuery, showUncategorizedOnly]);

  const [newTransaction, setNewTransaction] = useState<Partial<Transaction>>({
    description: '',
    amount: 0,
    date: format(new Date(), 'yyyy-MM-dd'),
    category_id: undefined,
    account_id: accountId || undefined,
  });

  const newTransactionRef = useRef(newTransaction);

  const handleNewTransactionChange = useCallback((updates: Partial<Transaction>) => {
    const next = { ...newTransactionRef.current, ...updates };
    newTransactionRef.current = next;
    setNewTransaction(next);
  }, []);

  useEffect(() => {
    handleNewTransactionChange({ account_id: accountId || undefined });
  }, [accountId, handleNewTransactionChange]);

  const tableRef = useRef<HTMLTableElement>(null);

  const categoryNameMap = useMemo(() => {
    const map = new Map<number, string>();
    categories?.forEach(c => {
      if (c.id !== undefined) map.set(c.id, c.name);
    });
    return map;
  }, [categories]);

  const accountNameMap = useMemo(() => {
    const map = new Map<number, string>();
    accounts?.forEach(a => {
      if (a.id !== undefined) map.set(a.id, a.name);
    });
    return map;
  }, [accounts]);

  const handleSort = (key: SortKey) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: key === 'date' || key === 'amount' ? 'desc' : 'asc' };
    });
  };

  const filteredTransactions = useMemo(() => {
    if (!transactions) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = transactions.filter(t => {
      if (showUncategorizedOnly && t.category_id) return false;
      if (!q) return true;
      const descMatch = (t.description || '').toLowerCase().includes(q);
      const categoryName = t.category_id !== undefined ? categoryNameMap.get(t.category_id) || '' : '';
      const categoryMatch = categoryName.toLowerCase().includes(q);
      return descMatch || categoryMatch;
    });

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortConfig.key === 'date') {
        cmp = (a.date || '').localeCompare(b.date || '');
      } else if (sortConfig.key === 'amount') {
        cmp = a.amount - b.amount;
      } else if (sortConfig.key === 'category') {
        const catA = a.category_id !== undefined ? categoryNameMap.get(a.category_id) || '' : '';
        const catB = b.category_id !== undefined ? categoryNameMap.get(b.category_id) || '' : '';
        cmp = catA.localeCompare(catB);
      } else if (sortConfig.key === 'account') {
        const accA = accountNameMap.get(a.account_id) || '';
        const accB = accountNameMap.get(b.account_id) || '';
        cmp = accA.localeCompare(accB);
      }
      if (cmp !== 0) return cmp * dir;
      return ((a.id || 0) - (b.id || 0)) * dir;
    });

    return filtered;
  }, [transactions, showUncategorizedOnly, searchQuery, sortConfig, categoryNameMap, accountNameMap]);

  const rowIds = useMemo(
    () => filteredTransactions.map(t => t.id).filter((id): id is number => id !== undefined),
    [filteredTransactions]
  );

  const handleCreateTransaction = useCallback(async () => {
    const tx = newTransactionRef.current;
    const finalAccountID = tx.account_id || accountId;

    if (!tx.description?.trim() || !tx.amount || !tx.date || !finalAccountID) {
      setErrorNotification('Description, non-zero Amount, Date and Account are mandatory.');
      setTimeout(() => setErrorNotification(null), 3000);
      return;
    }

    await db.transactions.add({
      description: tx.description.trim(),
      amount: tx.amount,
      date: tx.date,
      account_id: finalAccountID,
      category_id: tx.category_id,
      updated_at: Date.now(),
    } as Transaction);

    const resetTx: Partial<Transaction> = {
      description: '',
      amount: 0,
      date: format(new Date(), 'yyyy-MM-dd'),
      category_id: undefined,
      account_id: accountId || undefined,
    };
    newTransactionRef.current = resetTx;
    setNewTransaction(resetTx);
  }, [accountId]);

  const resetNewTransaction = useCallback(() => {
    const resetTx: Partial<Transaction> = {
      date: format(new Date(), 'yyyy-MM-dd'),
      description: '',
      amount: 0,
      category_id: undefined,
      account_id: accountId || undefined,
    };
    newTransactionRef.current = resetTx;
    setNewTransaction(resetTx);
  }, [accountId]);

  const isNewRowFilled = useCallback(() => {
    const currentNewTx = newTransactionRef.current;
    const activeInput = document.activeElement as HTMLInputElement | null;
    const liveDesc =
      activeInput && activeInput.tagName === 'INPUT' && activeInput.placeholder === 'New transaction...'
        ? activeInput.value
        : currentNewTx.description || '';
    return liveDesc.trim() !== '' || (currentNewTx.amount !== 0 && currentNewTx.amount !== undefined);
  }, []);

  const handleBeforeLeaveCell = useCallback(
    (e: React.KeyboardEvent, cell: { id: number | 'new'; col: number }) => {
      if (cell.id === 'new' && cell.col === 1) {
        const target = e.target as HTMLInputElement;
        const desc = target.tagName === 'INPUT' ? target.value : newTransactionRef.current.description || '';
        if (desc && !newTransactionRef.current.category_id) {
          const catId = categorizeDescription(desc, categoryRules);
          if (catId) {
            handleNewTransactionChange({ category_id: catId });
          }
        }
      }
    },
    [categoryRules, handleNewTransactionChange]
  );

  const {
    activeCell,
    setActiveCell,
    setFocusSource,
    handleCellClick,
    clearActiveCell,
    handleKeyDown,
  } = useEditableGrid({
    rowIds,
    colCount: 5,
    hasNewRow: true,
    newRowPosition: 'top',
    selectCols: [3, 4],
    enterBehavior: 'next-row',
    newRowSubmitCol: 1,
    isNewRowFilled,
    onCommitNewRow: handleCreateTransaction,
    onCancelNewRow: resetNewTransaction,
    onBeforeLeaveCell: handleBeforeLeaveCell,
  });

  const rowHeight = compactView ? 36 : 44;
  const headerAndNewRowOffset = compactView ? 72 : 88;
  const totalRows = filteredTransactions.length;
  const overscan = 12;
  const effectiveScrollTop = Math.max(0, scrollTop - headerAndNewRowOffset);
  const startIndex = Math.max(0, Math.floor(effectiveScrollTop / rowHeight) - overscan);
  const endIndex = Math.min(totalRows, startIndex + Math.ceil(viewportHeight / rowHeight) + overscan * 2);
  const topSpacerHeight = startIndex * rowHeight;
  const bottomSpacerHeight = Math.max(0, (totalRows - endIndex) * rowHeight);
  const visibleTransactions = filteredTransactions.slice(startIndex, endIndex);

  useEffect(() => {
    if (!focusTransactionRequest || !transactions) return;
    if (lastHandledFocusNonceRef.current === focusTransactionRequest.nonce) return;

    const targetExists = transactions.some(t => t.id === focusTransactionRequest.transactionId);
    if (!targetExists) return;

    const inFiltered = filteredTransactions.some(t => t.id === focusTransactionRequest.transactionId);
    if (!inFiltered) {
      if (searchQuery) setSearchQuery('');
      if (showUncategorizedOnly) setShowUncategorizedOnly(false);
      return;
    }

    lastHandledFocusNonceRef.current = focusTransactionRequest.nonce;
    const targetIdx = filteredTransactions.findIndex(t => t.id === focusTransactionRequest.transactionId);
    if (targetIdx !== -1 && scrollContainerRef.current) {
      const targetTop = Math.max(0, headerAndNewRowOffset + targetIdx * rowHeight - viewportHeight / 2 + rowHeight / 2);
      scrollContainerRef.current.scrollTop = targetTop;
      setScrollTop(targetTop);
    }

    setHighlightedId(focusTransactionRequest.transactionId);
    setFocusSource('mouse');
    setActiveCell({ id: focusTransactionRequest.transactionId, col: 1 });

    const timer = window.setTimeout(() => {
      setHighlightedId(prev => (prev === focusTransactionRequest.transactionId ? null : prev));
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [focusTransactionRequest, transactions, filteredTransactions, searchQuery, showUncategorizedOnly, headerAndNewRowOffset, rowHeight, viewportHeight, setActiveCell, setFocusSource]);

  useEffect(() => {
    if (!activeCell || activeCell.id === 'new' || !scrollContainerRef.current) return;
    const idx = filteredTransactions.findIndex(t => t.id === activeCell.id);
    if (idx === -1) return;

    const container = scrollContainerRef.current;
    const rowTop = headerAndNewRowOffset + idx * rowHeight;
    const rowBottom = rowTop + rowHeight;
    const stickyTopMargin = compactView ? 36 : 44;

    if (rowTop < container.scrollTop + stickyTopMargin) {
      const nextTop = Math.max(0, rowTop - stickyTopMargin);
      container.scrollTop = nextTop;
      setScrollTop(nextTop);
    } else if (rowBottom > container.scrollTop + container.clientHeight) {
      const nextTop = rowBottom - container.clientHeight;
      container.scrollTop = nextTop;
      setScrollTop(nextTop);
    }
  }, [activeCell, filteredTransactions, headerAndNewRowOffset, rowHeight, compactView]);

  const displayedBalance = useMemo(() => {
    return searchQuery || showUncategorizedOnly
      ? filteredTransactions.reduce((sum, t) => sum + t.amount, 0)
      : accountBalance;
  }, [searchQuery, showUncategorizedOnly, filteredTransactions, accountBalance]);

  const formatCurrency = useCallback(
    (amount: number) => formatAmount(amount, homeCurrency, numberFormat),
    [homeCurrency, numberFormat]
  );

  useEffect(() => {
    const handleMouseUp = () => setIsDragging(false);
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const handleSelect = useCallback(
    (id: number, shiftKey: boolean, isDrag: boolean = false) => {
      setSelectedIds(prev => {
        const next = new Set(prev);

        if (shiftKey && lastSelectedId !== null) {
          const currentIndex = filteredTransactions.findIndex(t => t.id === id);
          const lastIndex = filteredTransactions.findIndex(t => t.id === lastSelectedId);

          if (currentIndex !== -1 && lastIndex !== -1) {
            const start = Math.min(currentIndex, lastIndex);
            const end = Math.max(currentIndex, lastIndex);

            for (let i = start; i <= end; i++) {
              next.add(filteredTransactions[i].id!);
            }
          }
        } else if (isDrag) {
          next.add(id);
        } else {
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
        }

        return next;
      });

      if (!isDrag) {
        setLastSelectedId(id);
      }
    },
    [filteredTransactions, lastSelectedId]
  );

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(new Set(filteredTransactions.map(t => t.id!)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const confirmBatchDelete = async () => {
    const idsToDelete = Array.from(selectedIds);
    const deletedSnapshot = (await db.transactions.bulkGet(idsToDelete)).filter((tx): tx is Transaction => Boolean(tx));
    await db.transactions.bulkDelete(idsToDelete);
    setSelectedIds(new Set());
    setShowBatchDeleteConfirm(false);

    if (deletedSnapshot.length > 0) {
      showToast({
        type: 'info',
        message: `Deleted ${deletedSnapshot.length} transaction${deletedSnapshot.length === 1 ? '' : 's'}`,
        action: {
          label: 'Undo',
          onClick: async () => {
            await db.transactions.bulkPut(deletedSnapshot.map(tx => ({ ...tx, updated_at: Date.now() })));
            showToast({
              type: 'success',
              message: `Restored ${deletedSnapshot.length} transaction${deletedSnapshot.length === 1 ? '' : 's'}`,
              durationMs: 3000,
            });
          },
        },
      });
    }
  };

  const handleBatchUpdateCategory = async (categoryId: number | undefined) => {
    if (categoryId === undefined) return;
    await db.transaction('rw', db.transactions, async () => {
      for (const id of selectedIds) {
        await db.transactions.update(id, { category_id: categoryId, updated_at: Date.now() });
      }
    });
    setSelectedIds(new Set());
  };

  const handleBatchMoveAccount = async (targetAccountId: number | undefined) => {
    if (targetAccountId === undefined) return;
    await db.transaction('rw', db.transactions, async () => {
      for (const id of selectedIds) {
        await db.transactions.update(id, { account_id: targetAccountId, updated_at: Date.now() });
      }
    });
    setSelectedIds(new Set());
  };

  const handleExportXlsx = async () => {
    try {
      const activeAccountName = accountId !== undefined ? accountNameMap.get(accountId) : undefined;
      const result = await exportTransactionsToXlsx({
        transactions: filteredTransactions,
        categoryNameMap,
        accountNameMap,
        accountLabel: activeAccountName,
      });
      if (!result.cancelled) {
        showToast({
          type: 'success',
          message: `Exported ${filteredTransactions.length} transaction${filteredTransactions.length === 1 ? '' : 's'} to ${result.fileName}`,
          durationMs: 3500,
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : JSON.stringify(err) || 'unknown error';
      showToast({ type: 'error', message: 'Failed to export XLSX: ' + msg });
    }
  };

  const handleUpdateField = useCallback(
    async <K extends keyof Transaction>(id: number, field: K, value: Transaction[K]) => {
      const currentTx = transactions?.find(t => t.id === id);
      const updates: Partial<Transaction> = {
        [field]: value,
        updated_at: Date.now(),
      };

      if (field === 'description') {
        if (!currentTx?.category_id) {
          const catId = categorizeDescription(String(value), categoryRules);
          if (catId) {
            updates.category_id = catId;
          }
        }
      }

      await db.transactions.update(id, updates);

      if (
        field === 'category_id' &&
        typeof value === 'number' &&
        currentTx &&
        !currentTx.category_id &&
        currentTx.description?.trim()
      ) {
        const existingMatchedCategoryId = categorizeDescription(currentTx.description, categoryRules);
        if (existingMatchedCategoryId !== value) {
          const { label } = extractDescriptionGroup(currentTx.description);
          const keyword = label.trim();
          const categoryName = categoryNameMap.get(value) || 'this category';
          const alreadyHasExactRule = categoryRules.some(
            r => r.search_value.trim().toLowerCase() === keyword.toLowerCase() && r.category_id === value
          );

          if (keyword && keyword.toLowerCase() !== 'unknown' && !alreadyHasExactRule) {
            showToast({
              type: 'info',
              message: `Always categorize "${keyword}" as ${categoryName}?`,
              durationMs: 7000,
              action: {
                label: 'Create Rule',
                onClick: async () => {
                  const rulesSnapshot = await db.category_rules.toArray();
                  const nextPriority = rulesSnapshot.reduce((max, r) => Math.max(max, r.priority ?? 0), -1) + 1;
                  await db.category_rules.add({
                    search_value: keyword,
                    category_id: value,
                    priority: nextPriority,
                    updated_at: Date.now(),
                  });

                  const lowerKeyword = keyword.toLowerCase();
                  const uncategorized = await db.transactions.filter(t => !t.category_id).toArray();
                  const matchingIds = uncategorized
                    .filter(t => t.id !== id && (t.description || '').toLowerCase().includes(lowerKeyword))
                    .map(t => t.id)
                    .filter((txId): txId is number => txId !== undefined);

                  if (matchingIds.length > 0) {
                    await db.transaction('rw', db.transactions, async () => {
                      const now = Date.now();
                      for (const txId of matchingIds) {
                        await db.transactions.update(txId, { category_id: value, updated_at: now });
                      }
                    });
                  }

                  showToast({
                    type: 'success',
                    message:
                      matchingIds.length > 0
                        ? `Rule "${keyword}" -> ${categoryName} created (${matchingIds.length} existing updated)`
                        : `Rule "${keyword}" -> ${categoryName} created`,
                    durationMs: 3500,
                  });
                },
              },
            });
          }
        }
      }
    },
    [transactions, categoryRules, categoryNameMap, showToast]
  );

  const handleDelete = useCallback(
    async (id: number) => {
      try {
        const existing = await db.transactions.get(id);
        await db.transactions.delete(id);

        if (existing) {
          showToast({
            type: 'info',
            message: 'Transaction deleted',
            action: {
              label: 'Undo',
              onClick: async () => {
                await db.transactions.put({ ...existing, updated_at: Date.now() });
                showToast({ type: 'success', message: 'Transaction restored', durationMs: 3000 });
              },
            },
          });
        }
      } catch (err) {
        console.error('Failed to delete transaction:', err);
        showToast({ type: 'error', message: 'Failed to delete transaction.' });
      }
    },
    [showToast]
  );

  const handleDescriptionBlur = useCallback(
    (e: React.FocusEvent<HTMLInputElement>) => {
      const nextTarget = e.relatedTarget as HTMLElement | null;
      const isInsideTable = tableRef.current?.contains(nextTarget);
      if (!isInsideTable) clearActiveCell();
    },
    [clearActiveCell]
  );

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key === key) {
      return sortConfig.direction === 'asc' ? (
        <ArrowUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      ) : (
        <ArrowDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      );
    }
    return <ArrowUpDown className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />;
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 overflow-hidden transition-colors duration-300">
      {showBatchDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-xl shadow-xl max-w-md w-full border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">Delete Transactions</h3>
            <p className="text-slate-600 dark:text-slate-400 mb-6">
              Are you sure you want to delete {selectedIds.size} selected transactions? You can undo this immediately from the notification toast.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowBatchDeleteConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmBatchDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <TransactionToolbar
        selectedCount={selectedIds.size}
        onBatchDeleteClick={() => setShowBatchDeleteConfirm(true)}
        onBatchUpdateCategory={handleBatchUpdateCategory}
        onBatchMoveAccount={handleBatchMoveAccount}
        onClearSelection={() => setSelectedIds(new Set())}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        onBackToReport={onBackToReport}
        filteredCount={filteredTransactions.length}
        accountId={accountId}
        accountBalance={accountBalance}
        isAccountBalanceReady={isAccountBalanceReady}
        onSyncBankClick={onSyncBankClick}
        showUncategorizedOnly={showUncategorizedOnly}
        onToggleUncategorized={() => {
          setShowUncategorizedOnly(!showUncategorizedOnly);
          if (!showUncategorizedOnly) setSearchQuery('');
        }}
        uncategorizedCount={uncategorizedCount}
        displayedBalance={displayedBalance}
        formatCurrency={formatCurrency}
        errorNotification={errorNotification}
        categories={categories}
        accounts={accounts}
      />

      <div ref={scrollContainerRef} onScroll={handleContainerScroll} className="overflow-auto flex-1">
        <table ref={tableRef} className="w-full text-left border-collapse min-w-[800px] table-fixed">
          <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 z-10 transition-colors duration-300">
            <tr className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
              <th className={cn("px-4 w-12", compactView ? "py-1.5" : "py-3")}>
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={filteredTransactions.length > 0 && selectedIds.size === filteredTransactions.length}
                  onChange={handleSelectAll}
                />
              </th>
              <th
                onClick={() => handleSort('date')}
                className={cn("px-4 w-32 cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors group", compactView ? "py-1.5" : "py-3")}
                title="Sort by date"
              >
                <div className="flex items-center gap-1">
                  <span>Date</span>
                  {renderSortIcon('date')}
                </div>
              </th>
              <th className={cn("px-4", compactView ? "py-1.5" : "py-3")}>Description</th>
              <th
                onClick={() => handleSort('amount')}
                className={cn("px-4 w-32 text-right cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors group", compactView ? "py-1.5" : "py-3")}
                title="Sort by amount"
              >
                <div className="flex items-center justify-end gap-1">
                  {renderSortIcon('amount')}
                  <span>Amount</span>
                </div>
              </th>
              <th
                onClick={() => handleSort('category')}
                className={cn("px-4 w-56 cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors group", compactView ? "py-1.5" : "py-3")}
                title="Sort by category"
              >
                <div className="flex items-center gap-1">
                  <span>Category</span>
                  {renderSortIcon('category')}
                </div>
              </th>
              <th
                onClick={() => handleSort('account')}
                className={cn("px-4 w-40 cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors group", compactView ? "py-1.5" : "py-3")}
                title="Sort by account"
              >
                <div className="flex items-center gap-1">
                  <span>Account</span>
                  {renderSortIcon('account')}
                </div>
              </th>
              <th className={cn("px-4 w-16", compactView ? "py-1.5" : "py-3")}>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    disabled={filteredTransactions.length === 0}
                    title="Export filtered transactions to XLSX"
                    aria-label="Export filtered transactions to XLSX"
                    className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:text-emerald-400 dark:hover:bg-emerald-900/20 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                  </button>
                </div>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            <NewTransactionRow
              newTransaction={newTransaction}
              newTransactionRef={newTransactionRef}
              onNewTransactionChange={handleNewTransactionChange}
              onCreateTransaction={handleCreateTransaction}
              activeCell={activeCell}
              clearActiveCell={clearActiveCell}
              handleCellClick={handleCellClick}
              handleKeyDown={handleKeyDown}
              onDescriptionBlur={handleDescriptionBlur}
              compactView={compactView}
              categories={categories}
              accounts={accounts}
              categoryRules={categoryRules}
              formatCurrency={formatCurrency}
              numberFormat={numberFormat}
            />

            {topSpacerHeight > 0 && (
              <tr aria-hidden="true">
                <td colSpan={7} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
              </tr>
            )}
            {visibleTransactions.map(t => (
              <TransactionRow
                key={t.id}
                t={t}
                activeCell={activeCell}
                clearActiveCell={clearActiveCell}
                handleCellClick={handleCellClick}
                handleKeyDown={handleKeyDown}
                handleUpdateField={handleUpdateField}
                handleDelete={handleDelete}
                compactView={compactView}
                categories={categories}
                accounts={accounts}
                formatCurrency={formatCurrency}
                numberFormat={numberFormat}
                isNewTransaction={newTransactionIds?.includes(t.id!)}
                isHighlighted={highlightedId === t.id}
                isSelected={selectedIds.has(t.id!)}
                onSelect={handleSelect}
                isDragging={isDragging}
                onDragStart={() => setIsDragging(true)}
              />
            ))}
            {bottomSpacerHeight > 0 && (
              <tr aria-hidden="true">
                <td colSpan={7} style={{ height: bottomSpacerHeight, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
