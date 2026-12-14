import React, { useMemo, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Zap,
  Search,
  Sparkles,
  Plus,
  X,
  Tag,
  GripVertical,
  LayoutGrid,
  List,
  ArrowRightLeft,
  Layers,
} from 'lucide-react';
import { db, type Category, type CategoryRule } from '../../db';
import { ICON_MAP } from '../../constants';
import { cn } from '../../lib/utils';
import { categorizeDescription } from '../../lib/categorization';
import { useToast } from '../Toast';
import { useAppSettings } from '../../context/SettingsContext';
import { RuleSimulator } from './RuleSimulator';
import { UncategorizedSuggestions } from './UncategorizedSuggestions';

type SelectedScope = 'all' | number;
type ViewMode = 'chips' | 'list';

export function AutomationSettings() {
  const { showToast } = useToast();
  const rules = useLiveQuery(() => db.category_rules.toArray()) || [];
  const categories =
    useLiveQuery(() =>
      db.categories.toArray().then(cats => cats.sort((a, b) => a.name.localeCompare(b.name)))
    ) || [];
  const { homeCurrency, numberFormat } = useAppSettings();
  const uncategorizedTxCount =
    useLiveQuery(() => db.transactions.filter(t => !t.category_id).count()) ?? 0;

  const [selectedScope, setSelectedScope] = useState<SelectedScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('chips');
  const [quickAddValue, setQuickAddValue] = useState('');
  const [quickAddCategoryId, setQuickAddCategoryId] = useState<number>(0);
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [movingRuleId, setMovingRuleId] = useState<number | null>(null);
  const [activeDragId, setActiveDragId] = useState<number | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);

  // Default quickAddCategoryId to first available category when loaded
  useEffect(() => {
    if (categories.length > 0 && (quickAddCategoryId === 0 || !categories.some(c => c.id === quickAddCategoryId))) {
      setQuickAddCategoryId(categories[0].id!);
    }
  }, [categories, quickAddCategoryId]);

  const sortedRules = useMemo(() => {
    return [...rules].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  }, [rules]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    categories.forEach(c => {
      if (c.id !== undefined) map.set(c.id, c);
    });
    return map;
  }, [categories]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Rules matching global search query
  const searchMatchingRules = useMemo(() => {
    if (!normalizedQuery) return sortedRules;
    return sortedRules.filter(rule => {
      const catName = categoryMap.get(rule.category_id)?.name || 'Uncategorized';
      return (
        rule.search_value.toLowerCase().includes(normalizedQuery) ||
        catName.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [sortedRules, normalizedQuery, categoryMap]);

  // Counts per category (total and search-filtered)
  const { totalCounts, filteredCounts } = useMemo(() => {
    const total = new Map<number, number>();
    const filtered = new Map<number, number>();
    for (const r of sortedRules) {
      total.set(r.category_id, (total.get(r.category_id) || 0) + 1);
    }
    for (const r of searchMatchingRules) {
      filtered.set(r.category_id, (filtered.get(r.category_id) || 0) + 1);
    }
    return { totalCounts: total, filteredCounts: filtered };
  }, [sortedRules, searchMatchingRules]);

  const sidebarCategories = useMemo(
    () =>
      [...categories].sort((a, b) => {
        const countDiff = (totalCounts.get(b.id!) || 0) - (totalCounts.get(a.id!) || 0);
        if (countDiff !== 0) return countDiff;
        return a.name.localeCompare(b.name);
      }),
    [categories, totalCounts]
  );

  const displayedRules = useMemo(() => {
    if (selectedScope === 'all') return searchMatchingRules;
    return searchMatchingRules.filter(r => r.category_id === selectedScope);
  }, [searchMatchingRules, selectedScope]);

  const hasUncategorizedRules = (totalCounts.get(0) || 0) > 0;

  const targetAddCategoryId =
    typeof selectedScope === 'number'
      ? selectedScope
      : quickAddCategoryId || categories[0]?.id || 0;

  const activeDragRule = useMemo(
    () => (activeDragId !== null ? sortedRules.find(r => r.id === activeDragId) || null : null),
    [activeDragId, sortedRules]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const collisionDetection: CollisionDetection = (args) => {
    if (viewMode === 'chips') {
      const pointerCollisions = pointerWithin(args);
      const sidebarHit = pointerCollisions.find(c => String(c.id).startsWith('sidebar-cat-'));
      if (sidebarHit) {
        return [sidebarHit];
      }
    }
    const ruleContainers = args.droppableContainers.filter(
      c => !String(c.id).startsWith('sidebar-cat-')
    );
    return closestCenter({
      ...args,
      droppableContainers: ruleContainers,
    });
  };

  const addRulesBatch = async (entries: { search_value: string; category_id: number }[]) => {
    const validEntries = entries.filter(e => e.search_value.trim().length > 0);
    if (validEntries.length === 0) return;

    const maxPriority = sortedRules.reduce((max, r) => Math.max(max, r.priority ?? 0), -1);
    await db.transaction('rw', db.category_rules, async () => {
      for (let i = 0; i < validEntries.length; i++) {
        await db.category_rules.add({
          search_value: validEntries[i].search_value.trim(),
          category_id: validEntries[i].category_id,
          priority: maxPriority + 1 + i,
          updated_at: Date.now(),
        });
      }
    });
  };

  const handleQuickAddSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = quickAddValue.trim();
    if (!trimmed) return;

    try {
      await addRulesBatch([{ search_value: trimmed, category_id: targetAddCategoryId }]);
      setQuickAddValue('');
    } catch (err: any) {
      showToast({ type: 'error', message: err?.message || 'Failed to add rule.' });
    }
  };

  const handleQuickAddPaste = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;

    const lines = text
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    if (lines.length <= 1) return;

    e.preventDefault();
    const entries: { search_value: string; category_id: number }[] = [];

    for (const line of lines) {
      const parts = line.split(/\t/);
      const keyword = parts[0]?.trim();
      const catName = parts[1]?.trim();
      if (!keyword) continue;

      let catId = targetAddCategoryId;
      if (catName) {
        const matchedCat = categories.find(
          c => c.name.toLowerCase() === catName.toLowerCase()
        );
        if (matchedCat?.id !== undefined) {
          catId = matchedCat.id;
        }
      }
      entries.push({ search_value: keyword, category_id: catId });
    }

    if (entries.length > 0) {
      try {
        await addRulesBatch(entries);
        setQuickAddValue('');
        showToast({
          type: 'success',
          message: `Added ${entries.length} rule${entries.length === 1 ? '' : 's'}`,
          durationMs: 3000,
        });
      } catch (err: any) {
        showToast({ type: 'error', message: err?.message || 'Failed to paste rules.' });
      }
    }
  };

  const handleUpdateRule = async (id: number, updates: Partial<CategoryRule>) => {
    await db.category_rules.update(id, { ...updates, updated_at: Date.now() });
  };

  const handleDeleteRule = async (rule: CategoryRule) => {
    if (rule.id === undefined) return;
    await db.category_rules.delete(rule.id);
    showToast({
      type: 'info',
      message: `Deleted rule "${rule.search_value || 'empty'}"`,
      action: {
        label: 'Undo',
        onClick: async () => {
          await db.category_rules.put({ ...rule, updated_at: Date.now() });
        },
      },
    });
  };

  const handleApplyRules = async () => {
    setIsApplying(true);
    try {
      const uncategorized = await db.transactions.filter(t => !t.category_id).toArray();
      const orderedRules = await db.category_rules.orderBy('priority').toArray();

      if (uncategorized.length === 0 || orderedRules.length === 0) {
        showToast({
          type: 'info',
          message: 'No uncategorized transactions matched current rules.',
          durationMs: 3500,
        });
        return;
      }

      let appliedCount = 0;
      await db.transaction('rw', db.transactions, async () => {
        for (const tx of uncategorized) {
          const catId = categorizeDescription(tx.description, orderedRules);
          if (catId) {
            await db.transactions.update(tx.id!, {
              category_id: catId,
              updated_at: Date.now(),
            });
            appliedCount++;
          }
        }
      });

      showToast({
        type: appliedCount > 0 ? 'success' : 'info',
        message:
          appliedCount > 0
            ? `Applied rules to ${appliedCount} transaction${appliedCount === 1 ? '' : 's'}.`
            : 'No uncategorized transactions matched current rules.',
      });
    } catch (err) {
      console.error('Failed to apply rules:', err);
      showToast({ type: 'error', message: 'Failed to apply rules.' });
    } finally {
      setIsApplying(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(Number(event.active.id));
    setMovingRuleId(null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const activeRule = sortedRules.find(r => r.id === Number(active.id));
    if (!activeRule) return;

    const overIdStr = String(over.id);

    // Dropped onto a category in the left sidebar
    if (overIdStr.startsWith('sidebar-cat-')) {
      const targetCatId = Number(overIdStr.replace('sidebar-cat-', ''));
      if (!Number.isNaN(targetCatId) && activeRule.category_id !== targetCatId) {
        await handleUpdateRule(activeRule.id!, { category_id: targetCatId });
        const catName = categoryMap.get(targetCatId)?.name || 'Uncategorized';
        showToast({
          type: 'success',
          message: `Moved "${activeRule.search_value}" to ${catName}`,
          durationMs: 2500,
        });
      }
      return;
    }

    // Reorder priority within sortedRules without changing category
    const oldIndex = sortedRules.findIndex(r => r.id === Number(active.id));
    const overIndex = sortedRules.findIndex(r => r.id === Number(over.id));
    if (oldIndex === -1 || overIndex === -1) return;

    const nextList = [...sortedRules];
    nextList.splice(oldIndex, 1);

    let insertIndex = nextList.findIndex(r => r.id === Number(over.id));
    if (insertIndex === -1) insertIndex = nextList.length;
    else if (oldIndex < overIndex) insertIndex += 1;

    nextList.splice(insertIndex, 0, activeRule);

    await db.transaction('rw', db.category_rules, async () => {
      for (let i = 0; i < nextList.length; i++) {
        const item = nextList[i];
        if ((item.priority ?? 0) !== i) {
          await db.category_rules.update(item.id!, {
            priority: i,
            updated_at: Date.now(),
          });
        }
      }
    });
  };

  const selectedCategory =
    typeof selectedScope === 'number' ? categoryMap.get(selectedScope) : undefined;

  return (
    <div className="space-y-5">
      {/* Headline & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Zap className="w-5 h-5 text-accent" />
          Auto-Categorization Rules
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleApplyRules}
            disabled={isApplying}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 rounded-lg text-xs font-bold transition-colors border border-emerald-200/80 dark:border-emerald-800/50 disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            {isApplying ? 'Applying...' : 'Apply Rules to Uncategorized'}
          </button>

          <button
            type="button"
            onClick={() => setIsSuggestionsOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg text-xs font-bold transition-colors border border-amber-200/80 dark:border-amber-800/50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Uncategorized Suggestions
            {uncategorizedTxCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                {uncategorizedTxCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Search & Live Rule Tester */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {/* Global Search Filter */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search all rules or keywords..."
                className="w-full pl-9 pr-8 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Live Rule Tester */}
            <RuleSimulator
              rules={sortedRules}
              categories={categories}
              onQuickCreateRule={async (keyword, categoryId) => {
                await addRulesBatch([{ search_value: keyword, category_id: categoryId }]);
                const catName = categoryMap.get(categoryId)?.name || 'Category';
                showToast({
                  type: 'success',
                  message: `Added rule "${keyword}" → ${catName}`,
                  durationMs: 3000,
                });
              }}
            />
          </div>
        </div>

        {/* Master-Detail Two-Pane Workspace */}
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex flex-col md:flex-row min-h-[620px]">
            {/* Left Sidebar: Category List */}
            <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3 space-y-1 max-h-[320px] overflow-y-auto md:max-h-none md:overflow-visible">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Categories
            </div>

            <button
              type="button"
              onClick={() => setSelectedScope('all')}
              className={cn(
                'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                selectedScope === 'all'
                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              )}
            >
              <span className="flex items-center gap-2 truncate">
                <Layers className="w-4 h-4 shrink-0" />
                <span className="truncate">All Rules</span>
              </span>
              <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
                {normalizedQuery
                  ? `${searchMatchingRules.length}/${sortedRules.length}`
                  : sortedRules.length}
              </span>
            </button>

            <div className="pt-1 space-y-0.5">
              {sidebarCategories.map(cat => {
                const total = totalCounts.get(cat.id!) || 0;
                const matched = filteredCounts.get(cat.id!) || 0;
                return (
                  <SidebarCategoryItem
                    key={cat.id}
                    categoryId={cat.id!}
                    name={cat.name}
                    icon={cat.icon ? ICON_MAP[cat.icon] : <Tag className="w-4 h-4" />}
                    countText={normalizedQuery ? `${matched}/${total}` : String(total)}
                    hasMatches={!normalizedQuery || matched > 0}
                    isSelected={selectedScope === cat.id}
                    dropDisabled={viewMode === 'list'}
                    onSelect={() => setSelectedScope(cat.id!)}
                  />
                );
              })}

              {hasUncategorizedRules && (
                <SidebarCategoryItem
                  categoryId={0}
                  name="Uncategorized"
                  icon={<Tag className="w-4 h-4 text-rose-400" />}
                  countText={
                    normalizedQuery
                      ? `${filteredCounts.get(0) || 0}/${totalCounts.get(0) || 0}`
                      : String(totalCounts.get(0) || 0)
                  }
                  hasMatches={!normalizedQuery || (filteredCounts.get(0) || 0) > 0}
                  isSelected={selectedScope === 0}
                  dropDisabled={viewMode === 'list'}
                  onSelect={() => setSelectedScope(0)}
                />
              )}
            </div>
          </aside>

          {/* Right Workspace: Quick Add + Keyword Chips / Compact List */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Workspace Header + View Mode Switcher */}
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                  {selectedScope === 'all' ? (
                    <Layers className="w-4 h-4" />
                  ) : selectedCategory?.icon ? (
                    ICON_MAP[selectedCategory.icon]
                  ) : (
                    <Tag className="w-4 h-4" />
                  )}
                </span>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {selectedScope === 'all'
                    ? normalizedQuery
                      ? `Search Results for "${searchQuery.trim()}"`
                      : 'All Rules'
                    : selectedCategory?.name || 'Uncategorized'}
                </h4>
                <span className="text-xs text-slate-400 dark:text-slate-500 font-medium shrink-0">
                  ({displayedRules.length} {displayedRules.length === 1 ? 'rule' : 'rules'})
                </span>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('chips')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                    viewMode === 'chips'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  )}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Chips
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                    viewMode === 'list'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  )}
                >
                  <List className="w-3.5 h-3.5" />
                  Compact List
                </button>
              </div>
            </div>

            {/* Inline Quick-Add & Multi-Line Paste Bar */}
            <form
              onSubmit={handleQuickAddSubmit}
              className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-950/20 flex flex-wrap items-center gap-2"
            >
              <div className="relative flex-1 min-w-[220px]">
                <Plus className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={quickAddValue}
                  onChange={(e) => setQuickAddValue(e.target.value)}
                  onPaste={handleQuickAddPaste}
                  placeholder="Quick add keyword(s): type & press Enter, or paste multiple lines..."
                  className="w-full pl-9 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              {selectedScope === 'all' && categories.length > 0 && (
                <select
                  value={quickAddCategoryId}
                  onChange={(e) => setQuickAddCategoryId(Number(e.target.value))}
                  className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  title="Target category for new rules"
                >
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="submit"
                disabled={!quickAddValue.trim()}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            {/* Rules Content */}
            <div className="flex-1 p-5">
              {displayedRules.length === 0 ? (
                <div className="h-48 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500">
                  <Tag className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                    {normalizedQuery
                      ? 'No rules match your search.'
                      : 'No keywords in this category yet.'}
                  </p>
                  <p className="text-xs mt-1">
                    {normalizedQuery
                      ? 'Try another search term or switch to All Rules.'
                      : 'Use the quick-add box above to type or paste keywords.'}
                  </p>
                </div>
              ) : viewMode === 'chips' ? (
                <SortableContext
                  items={displayedRules.map(r => r.id!)}
                  strategy={rectSortingStrategy}
                >
                  <div className="flex flex-wrap gap-2">
                    {displayedRules.map(rule => (
                      <SortableRuleChip
                        key={rule.id}
                        rule={rule}
                        category={categoryMap.get(rule.category_id)}
                        categories={categories}
                        showCategoryBadge={selectedScope === 'all' || Boolean(normalizedQuery)}
                        isEditing={editingRuleId === rule.id}
                        isMoving={movingRuleId === rule.id}
                        onStartEdit={() => {
                          setMovingRuleId(null);
                          setEditingRuleId(rule.id!);
                        }}
                        onStopEdit={() => setEditingRuleId(null)}
                        onToggleMove={() =>
                          setMovingRuleId(prev => (prev === rule.id ? null : rule.id!))
                        }
                        onCloseMove={() => setMovingRuleId(null)}
                        onUpdate={handleUpdateRule}
                        onDelete={() => handleDeleteRule(rule)}
                      />
                    ))}
                  </div>
                </SortableContext>
              ) : (
                <SortableContext
                  items={displayedRules.map(r => r.id!)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    {displayedRules.map((rule, index) => (
                      <SortableCompactRuleRow
                        key={rule.id}
                        rule={rule}
                        orderIndex={index + 1}
                        categories={categories}
                        isEditing={editingRuleId === rule.id}
                        onStartEdit={() => setEditingRuleId(rule.id!)}
                        onStopEdit={() => setEditingRuleId(null)}
                        onUpdate={handleUpdateRule}
                        onDelete={() => handleDeleteRule(rule)}
                      />
                    ))}
                  </div>
                </SortableContext>
              )}
            </div>

            {/* Footer Tie-Breaker Hint */}
            <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Longest keyword wins automatically. Drag chips onto a sidebar category to move, or drag to reorder tie-breaker priority for equal-length matches.
              </span>
              {viewMode === 'chips' && displayedRules.length > 1 && (
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-semibold shrink-0"
                >
                  Switch to Compact List
                </button>
              )}
            </div>
          </div>
        </div>

        {createPortal(
          <DragOverlay dropAnimation={null}>
            {activeDragRule ? (
              viewMode === 'list' ? (
                <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-blue-500 shadow-xl text-sm font-mono text-slate-900 dark:text-slate-100 cursor-grabbing min-w-[280px]">
                  <GripVertical className="w-4 h-4 text-blue-500 shrink-0" />
                  <span className="truncate flex-1">{activeDragRule.search_value || 'Empty keyword'}</span>
                  <span className="text-[11px] font-sans px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                    {categoryMap.get(activeDragRule.category_id)?.name || 'Uncategorized'}
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-xl cursor-grabbing">
                  <GripVertical className="w-3 h-3 opacity-80" />
                  <span>{activeDragRule.search_value || 'Empty keyword'}</span>
                </div>
              )
            ) : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
      </div>

      <UncategorizedSuggestions
        isOpen={isSuggestionsOpen}
        onClose={() => setIsSuggestionsOpen(false)}
        categories={categories}
        rules={sortedRules}
        homeCurrency={homeCurrency}
        numberFormat={numberFormat}
      />
    </div>
  );
}

const SidebarCategoryItem: React.FC<{
  categoryId: number;
  name: string;
  icon: React.ReactNode;
  countText: string;
  hasMatches: boolean;
  isSelected: boolean;
  dropDisabled?: boolean;
  onSelect: () => void;
}> = ({
  categoryId,
  name,
  icon,
  countText,
  hasMatches,
  isSelected,
  dropDisabled = false,
  onSelect,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id: `sidebar-cat-${categoryId}`,
    disabled: dropDisabled,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      className={cn(
        'w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm transition-all',
        isOver
          ? 'bg-blue-100 dark:bg-blue-900/50 ring-2 ring-blue-500 text-blue-800 dark:text-blue-200'
          : isSelected
            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60',
        !hasMatches && !isSelected && 'opacity-45'
      )}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="shrink-0 opacity-80">{icon}</span>
        <span className="truncate">{name}</span>
      </span>
      <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
        {countText}
      </span>
    </button>
  );
}

const SortableRuleChip: React.FC<{
  rule: CategoryRule;
  category?: Category;
  categories: Category[];
  showCategoryBadge: boolean;
  isEditing: boolean;
  isMoving: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onToggleMove: () => void;
  onCloseMove: () => void;
  onUpdate: (id: number, updates: Partial<CategoryRule>) => Promise<void>;
  onDelete: () => Promise<void>;
}> = ({
  rule,
  category,
  categories,
  showCategoryBadge,
  isEditing,
  isMoving,
  onStartEdit,
  onStopEdit,
  onToggleMove,
  onCloseMove,
  onUpdate,
  onDelete,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: rule.id!,
    disabled: isEditing,
  });

  const [draft, setDraft] = useState(rule.search_value);
  const moveButtonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    setDraft(rule.search_value);
  }, [rule.search_value]);

  useEffect(() => {
    if (isMoving && moveButtonRef.current) {
      const rect = moveButtonRef.current.getBoundingClientRect();
      setMenuPos({
        top: Math.min(window.innerHeight - 260, rect.bottom + 4),
        left: Math.min(window.innerWidth - 210, Math.max(8, rect.left)),
      });
    } else {
      setMenuPos(null);
    }
  }, [isMoving]);

  const commitEdit = async () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== rule.search_value) {
      await onUpdate(rule.id!, { search_value: trimmed });
    } else {
      setDraft(rule.search_value);
    }
    onStopEdit();
  };

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(!isEditing ? attributes : {})}
      {...(!isEditing ? listeners : {})}
      className={cn(
        'group inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full border text-xs transition-all select-none',
        isDragging
          ? 'opacity-30 border-blue-400 bg-blue-50 dark:bg-blue-900/20'
          : !rule.search_value.trim()
            ? 'border-rose-300 bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-grab active:cursor-grabbing'
      )}
    >
      {isEditing ? (
        <input
          autoFocus
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitEdit();
            } else if (e.key === 'Escape') {
              setDraft(rule.search_value);
              onStopEdit();
            }
          }}
          className="px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-500 rounded outline-none min-w-[90px] max-w-[220px]"
        />
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStartEdit();
          }}
          className="font-mono font-medium text-left hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          title="Click to edit keyword"
        >
          {rule.search_value || 'Empty keyword'}
        </button>
      )}

      {showCategoryBadge && (
        <span className="px-1.5 py-0.2 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
          {category?.name || 'Uncategorized'}
        </span>
      )}

      <button
        ref={moveButtonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMove();
        }}
        className="p-0.5 rounded-full text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 opacity-60 group-hover:opacity-100 transition-all"
        title="Move to another category"
      >
        <ArrowRightLeft className="w-3 h-3" />
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-100/80 dark:hover:bg-rose-900/30 transition-colors"
        title="Delete rule"
      >
        <X className="w-3 h-3" />
      </button>

      {isMoving &&
        menuPos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[120]" onClick={onCloseMove} />
            <div
              className="fixed z-[130] w-52 max-h-60 overflow-y-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 animate-fade-in"
              style={{ top: menuPos.top, left: menuPos.left }}
            >
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Move to Category
              </div>
              {categories.map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={async () => {
                    onCloseMove();
                    if (cat.id !== undefined && cat.id !== rule.category_id) {
                      await onUpdate(rule.id!, { category_id: cat.id });
                    }
                  }}
                  className={cn(
                    'w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors',
                    cat.id === rule.category_id
                      ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  )}
                >
                  {cat.icon ? ICON_MAP[cat.icon] : <Tag className="w-3.5 h-3.5" />}
                  <span className="truncate">{cat.name}</span>
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}

const SortableCompactRuleRow: React.FC<{
  rule: CategoryRule;
  orderIndex: number;
  categories: Category[];
  isEditing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onUpdate: (id: number, updates: Partial<CategoryRule>) => Promise<void>;
  onDelete: () => Promise<void>;
}> = ({
  rule,
  orderIndex,
  categories,
  isEditing,
  onStartEdit,
  onStopEdit,
  onUpdate,
  onDelete,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: rule.id!,
    disabled: isEditing,
  });

  const [draft, setDraft] = useState(rule.search_value);
  useEffect(() => {
    setDraft(rule.search_value);
  }, [rule.search_value]);

  const commitEdit = async () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== rule.search_value) {
      await onUpdate(rule.id!, { search_value: trimmed });
    } else {
      setDraft(rule.search_value);
    }
    onStopEdit();
  };

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center gap-3 px-3 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors',
        isDragging && 'opacity-40 bg-blue-50 dark:bg-blue-900/20'
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
        title="Drag to reorder tie-breaker priority"
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <span className="text-[11px] font-mono text-slate-400 w-7 shrink-0">#{orderIndex}</span>

      <div className="flex-1 min-w-0">
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdit();
              } else if (e.key === 'Escape') {
                setDraft(rule.search_value);
                onStopEdit();
              }
            }}
            className="w-full px-2 py-0.5 text-sm font-mono bg-white dark:bg-slate-950 border border-blue-500 rounded outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={onStartEdit}
            className="text-sm font-mono text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 truncate block w-full text-left"
          >
            {rule.search_value || 'Empty keyword'}
          </button>
        )}
      </div>

      <span className="text-[11px] text-slate-400 font-mono shrink-0 hidden sm:inline">
        {rule.search_value.length} ch
      </span>

      <select
        value={rule.category_id}
        onChange={(e) => onUpdate(rule.id!, { category_id: Number(e.target.value) })}
        className="w-40 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 shrink-0"
      >
        <option value={0}>Uncategorized</option>
        {categories.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={onDelete}
        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors shrink-0"
        title="Delete rule"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
