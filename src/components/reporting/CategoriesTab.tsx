import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Sankey,
  Tooltip,
  type SankeyData,
  type SankeyNodeProps,
  type SankeyLinkProps,
} from 'recharts';
import { cn } from '../../lib/utils';
import { calculateAverages } from '../../lib/reportingUtils';
import { REPORT_COLORS } from './ReportingShared';
import type { CategoriesTabProps } from './types';

interface AccountBucketData {
  total: number;
  years: Record<number, { total: number; months: Record<number, number> }>;
}

interface CategoryPivotRow {
  name: string;
  total: number;
  years: Record<number, { total: number; months: Record<number, number> }>;
  accounts: Record<string, AccountBucketData>;
}

type SankeyNodeRole = 'income' | 'deficit' | 'hub' | 'expense' | 'savings';

interface CashFlowSankeyNode {
  name: string;
  color: string;
  role: SankeyNodeRole;
}

const INCOME_SANKEY_COLORS = ['#10b981', '#059669', '#14b8a6', '#34d399', '#0d9488'];
const EXPENSE_SANKEY_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#ec4899', '#8b5cf6', '#a855f7', '#64748b'];

function groupSankeyTail<T extends { name: string }>(
  items: T[],
  getValue: (item: T) => number,
  maxCount: number,
  otherLabel: string,
  total: number
): { name: string; value: number }[] {
  const minThreshold = total * 0.02;
  const kept: { name: string; value: number }[] = [];
  const rest: T[] = [];

  items.forEach(item => {
    const val = getValue(item);
    if (kept.length < maxCount && val >= minThreshold) {
      kept.push({ name: item.name, value: val });
    } else {
      rest.push(item);
    }
  });

  if (rest.length === 1 && kept.length < maxCount) {
    kept.push({ name: rest[0].name, value: getValue(rest[0]) });
  } else if (rest.length > 0) {
    const otherSum = rest.reduce((s, item) => s + getValue(item), 0);
    if (otherSum > 0) {
      kept.push({ name: otherLabel, value: otherSum });
    }
  }
  return kept;
}

export function CategoriesTab({
  transactions,
  categories,
  accounts,
  formatRoundedAmount,
  compactView,
  onCellClick,
}: CategoriesTabProps) {
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [expandedYears, setExpandedYears] = useState<Record<number, boolean>>({});
  const [visibleYearsCount, setVisibleYearsCount] = useState<number | 'All'>(9);
  const [showAverages, setShowAverages] = useState(false);

  const toggleCategory = (catId: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const toggleYear = (year: number) => {
    setExpandedYears(prev => ({
      ...prev,
      [year]: !prev[year],
    }));
  };

  const pivotData = useMemo(() => {
    if (!transactions || !categories) return null;

    const data: Record<string, CategoryPivotRow> = {};
    const yearsSet = new Set<number>();

    transactions.forEach(t => {
      if (!t.date || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return;
      const year = parseInt(t.date.substring(0, 4), 10);
      if (!isNaN(year)) yearsSet.add(year);
    });
    const years = Array.from(yearsSet).sort((a, b) => b - a);
    const months = Array.from({ length: 12 }, (_, i) => i);

    const createYearBuckets = (): Record<number, { total: number; months: Record<number, number> }> => {
      const buckets: Record<number, { total: number; months: Record<number, number> }> = {};
      years.forEach(year => {
        const monthMap: Record<number, number> = {};
        months.forEach(month => {
          monthMap[month] = 0;
        });
        buckets[year] = { total: 0, months: monthMap };
      });
      return buckets;
    };

    categories.forEach(cat => {
      if (cat.id === undefined) return;
      data[String(cat.id)] = {
        name: cat.name,
        total: 0,
        years: createYearBuckets(),
        accounts: {},
      };
    });

    data['uncategorized'] = {
      name: 'Uncategorized',
      total: 0,
      years: createYearBuckets(),
      accounts: {},
    };

    transactions.forEach(t => {
      if (!t.date || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return;
      const year = parseInt(t.date.substring(0, 4), 10);
      const month = parseInt(t.date.substring(5, 7), 10) - 1;
      if (isNaN(year) || isNaN(month) || month < 0 || month > 11) return;

      const catKey = t.category_id !== undefined ? String(t.category_id) : 'uncategorized';
      const accKey = t.account_id ? String(t.account_id) : 'unassigned';

      if (data[catKey] && data[catKey].years[year]) {
        data[catKey].total += t.amount;
        data[catKey].years[year].total += t.amount;
        data[catKey].years[year].months[month] += t.amount;

        if (!data[catKey].accounts[accKey]) {
          data[catKey].accounts[accKey] = {
            total: 0,
            years: createYearBuckets(),
          };
        }

        data[catKey].accounts[accKey].total += t.amount;
        data[catKey].accounts[accKey].years[year].total += t.amount;
        data[catKey].accounts[accKey].years[year].months[month] += t.amount;
      }
    });

    const filteredData = Object.entries(data)
      .filter(([, catData]) => catData.total !== 0)
      .sort((a, b) => b[1].total - a[1].total);

    const grandTotal = filteredData.reduce((sum, [, catData]) => sum + catData.total, 0);
    const yearTotals: Record<number, number> = {};
    const yearMonthTotals: Record<number, Record<number, number>> = {};

    years.forEach(year => {
      yearTotals[year] = filteredData.reduce((sum, [, catData]) => sum + catData.years[year].total, 0);
      yearMonthTotals[year] = {};
      months.forEach(month => {
        yearMonthTotals[year][month] = filteredData.reduce((sum, [, catData]) => sum + catData.years[year].months[month], 0);
      });
    });

    let maxAbsValue = Math.abs(grandTotal);
    filteredData.forEach(([, catData]) => {
      maxAbsValue = Math.max(maxAbsValue, Math.abs(catData.total));
      years.forEach(year => {
        maxAbsValue = Math.max(maxAbsValue, Math.abs(catData.years[year].total));
        months.forEach(month => {
          maxAbsValue = Math.max(maxAbsValue, Math.abs(catData.years[year].months[month]));
        });
      });
    });

    return { years, months, data: filteredData, grandTotal, yearTotals, yearMonthTotals, maxAbsValue };
  }, [transactions, categories]);

  const displayedYears = useMemo(() => {
    if (!pivotData) return [];
    if (visibleYearsCount === 'All') return pivotData.years;
    return pivotData.years.slice(0, visibleYearsCount);
  }, [pivotData, visibleYearsCount]);

  const { expenseBreakdownData, sankeyData } = useMemo(() => {
    const emptySankey: SankeyData = { nodes: [], links: [] };
    if (!pivotData || displayedYears.length === 0) {
      return {
        expenseBreakdownData: [] as { name: string; value: number }[],
        sankeyData: emptySankey,
      };
    }

    const openingBalanceCatIds = new Set(
      categories?.filter(c => c.icon === 'OpeningBalance').map(c => String(c.id)) || []
    );

    const incomeItems: { name: string; value: number }[] = [];
    const expenseItems: { name: string; absValue: number }[] = [];

    pivotData.data.forEach(([catId, catData]) => {
      if (openingBalanceCatIds.has(catId)) return;
      const periodTotal = displayedYears.reduce((sum, y) => sum + (catData.years[y]?.total || 0), 0);
      if (periodTotal > 0) {
        incomeItems.push({ name: catData.name, value: periodTotal });
      } else if (periodTotal < 0) {
        expenseItems.push({ name: catData.name, absValue: Math.abs(periodTotal) });
      }
    });

    incomeItems.sort((a, b) => b.value - a.value);
    expenseItems.sort((a, b) => b.absValue - a.absValue);

    const totalIncome = incomeItems.reduce((s, item) => s + item.value, 0);
    const totalExpensesAbs = expenseItems.reduce((s, item) => s + item.absValue, 0);

    // Donut slices (group < 5% into Other)
    const threshold = totalExpensesAbs * 0.05;
    let otherExpense = 0;
    const slices: { name: string; value: number }[] = [];
    expenseItems.forEach(item => {
      if (item.absValue < threshold) {
        otherExpense += item.absValue;
      } else {
        slices.push({ name: item.name, value: item.absValue });
      }
    });
    if (otherExpense > 0) {
      slices.push({ name: 'Other', value: otherExpense });
    }

    if (totalIncome <= 0 && totalExpensesAbs <= 0) {
      return { expenseBreakdownData: slices, sankeyData: emptySankey };
    }

    // Sankey: Left (Income [+ Deficit]) -> Middle Hub -> Right (Expenses [+ Net Cash Flow])
    const groupedIncome = groupSankeyTail(incomeItems, item => item.value, 5, 'Other Income', totalIncome);
    const groupedExpenses = groupSankeyTail(expenseItems, item => item.absValue, 6, 'Other Expenses', totalExpensesAbs);

    const netCashFlow = totalIncome - totalExpensesAbs;
    const isSurplus = netCashFlow >= 0;

    const nodes: CashFlowSankeyNode[] = [];
    const links: { source: number; target: number; value: number }[] = [];

    const leftEntries: { node: CashFlowSankeyNode; value: number }[] = groupedIncome.map((item, idx) => ({
      node: {
        name: item.name,
        color: INCOME_SANKEY_COLORS[idx % INCOME_SANKEY_COLORS.length],
        role: 'income',
      },
      value: item.value,
    }));

    if (!isSurplus && Math.abs(netCashFlow) > 0.01) {
      leftEntries.push({
        node: { name: 'Deficit', color: '#f59e0b', role: 'deficit' },
        value: Math.abs(netCashFlow),
      });
    }

    const leftStartIdx = 0;
    leftEntries.forEach(entry => nodes.push(entry.node));

    const hubIdx = nodes.length;
    nodes.push({
      name: isSurplus ? 'Total Income' : 'Total Spending',
      color: '#3b82f6',
      role: 'hub',
    });

    leftEntries.forEach((entry, offset) => {
      if (entry.value > 0) {
        links.push({ source: leftStartIdx + offset, target: hubIdx, value: entry.value });
      }
    });

    const rightEntries: { node: CashFlowSankeyNode; value: number }[] = groupedExpenses.map((item, idx) => ({
      node: {
        name: item.name,
        color: EXPENSE_SANKEY_COLORS[idx % EXPENSE_SANKEY_COLORS.length],
        role: 'expense',
      },
      value: item.value,
    }));

    if (netCashFlow > 0.01) {
      rightEntries.push({
        node: { name: 'Net Cash Flow', color: '#10b981', role: 'savings' },
        value: netCashFlow,
      });
    }

    const rightStartIdx = nodes.length;
    rightEntries.forEach(entry => nodes.push(entry.node));
    rightEntries.forEach((entry, offset) => {
      if (entry.value > 0) {
        links.push({ source: hubIdx, target: rightStartIdx + offset, value: entry.value });
      }
    });

    return {
      expenseBreakdownData: slices,
      sankeyData: links.length > 0 ? { nodes, links } : emptySankey,
    };
  }, [pivotData, displayedYears, categories]);

  const renderSankeyNode = (nodeProps: SankeyNodeProps) => {
    const { x, y, width, height, index, payload } = nodeProps;
    const customPayload = payload as typeof payload & Partial<CashFlowSankeyNode> & { depth?: number; value?: number };
    const color = customPayload.color || '#3b82f6';
    const depth = customPayload.depth ?? 0;
    const labelText = customPayload.name || '';
    const shortLabel = labelText.length > 16 ? `${labelText.slice(0, 15)}…` : labelText;
    const valueText = formatRoundedAmount(Number(customPayload.value ?? 0));

    let textX = x + width + 8;
    let textY = y + height / 2;
    let textAnchor: 'start' | 'middle' | 'end' = 'start';

    if (depth === 0) {
      textX = x - 8;
      textAnchor = 'end';
    } else if (depth === 1) {
      textX = x + width / 2;
      textY = Math.max(12, y - 10);
      textAnchor = 'middle';
    }

    return (
      <g key={`sankey-node-${index}`}>
        <rect x={x} y={y} width={width} height={Math.max(height, 2)} fill={color} rx={2} />
        <text
          x={textX}
          y={textY}
          textAnchor={textAnchor}
          dominantBaseline="central"
          fontSize={11}
          className="fill-slate-700 dark:fill-slate-300 font-medium"
        >
          {`${shortLabel} · ${valueText}`}
        </text>
      </g>
    );
  };

  const renderSankeyLink = (linkProps: SankeyLinkProps) => {
    const { sourceX, targetX, sourceY, targetY, sourceControlX, targetControlX, linkWidth, payload } = linkProps;
    const sourceNode = payload.source as typeof payload.source & Partial<CashFlowSankeyNode>;
    const targetNode = payload.target as typeof payload.target & Partial<CashFlowSankeyNode>;
    const strokeColor =
      targetNode?.role === 'hub'
        ? sourceNode?.color || '#10b981'
        : targetNode?.color || '#ef4444';

    return (
      <path
        d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth={Math.max(linkWidth, 1)}
        strokeOpacity={0.35}
      />
    );
  };

  const getBgColor = (amount: number, maxAbs: number) => {
    if (amount === 0) return 'transparent';
    const opacity = maxAbs > 0 ? Math.max(0.05, Math.min(0.6, Math.abs(amount) / maxAbs)) : 0;
    return amount > 0 ? `rgba(16, 185, 129, ${opacity})` : `rgba(239, 68, 68, ${opacity})`;
  };

  if (!pivotData) return <div className="p-8">Loading...</div>;

  return (
    <div className="space-y-8">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Category Breakdown</h3>
        <div className="flex items-center gap-6">
          <label className="flex items-center gap-2 cursor-pointer group">
            <div className="relative">
              <input type="checkbox" className="sr-only" checked={showAverages} onChange={(e) => setShowAverages(e.target.checked)} />
              <div className={cn("block w-10 h-6 rounded-full transition-colors", showAverages ? 'bg-blue-500' : 'bg-slate-200 dark:bg-slate-700', "group-hover:opacity-90")}></div>
              <div className={cn("absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform", showAverages ? 'transform translate-x-4' : '')}></div>
            </div>
            <span className="text-sm text-slate-600 dark:text-slate-400">Show averages</span>
          </label>

          {pivotData.years.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-sm text-slate-500 dark:text-slate-400">Years to show: {visibleYearsCount}</label>
              <input
                type="range"
                min="1"
                max={pivotData.years.length}
                value={visibleYearsCount === 'All' ? pivotData.years.length : Math.min(visibleYearsCount, pivotData.years.length)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val === pivotData.years.length) setVisibleYearsCount('All');
                  else setVisibleYearsCount(val);
                }}
                className="w-32"
              />
            </div>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
            <tr>
              <th className={cn("px-6 font-medium", compactView ? "py-1.5" : "py-3")}>Category</th>
              <th className={cn("px-6 font-medium text-right", compactView ? "py-1.5" : "py-3")}>Total</th>
              {showAverages && (
                <>
                  <th className={cn("px-6 font-medium text-right border-l-2 border-slate-300 dark:border-slate-700", compactView ? "py-1.5" : "py-3")}>Monthly Avg</th>
                  <th className={cn("px-6 font-medium text-right border-r-2 border-slate-300 dark:border-slate-700", compactView ? "py-1.5" : "py-3")}>Yearly Avg</th>
                </>
              )}
              {displayedYears.map(year => (
                <React.Fragment key={year}>
                  <th
                    className={cn("px-6 font-medium text-right cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors", compactView ? "py-1.5" : "py-3")}
                    onClick={() => toggleYear(year)}
                  >
                    {year} {expandedYears[year] ? <ChevronDown className="w-3 h-3 inline-block" /> : <ChevronRight className="w-3 h-3 inline-block" />}
                  </th>
                  {expandedYears[year] && pivotData.months.map(month => (
                    <th key={`${year}-${month}`} className={cn("px-4 font-medium text-right text-xs text-slate-400", compactView ? "py-1.5" : "py-3")}>
                      {format(new Date(year, month), 'MMM')}
                    </th>
                  ))}
                </React.Fragment>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pivotData.data.map(([catId, catData]) => (
              <React.Fragment key={catId}>
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <td
                    className={cn("px-6 font-medium text-slate-900 dark:text-slate-100 flex items-center cursor-pointer", compactView ? "py-1" : "py-4")}
                    onClick={() => toggleCategory(catId)}
                  >
                    {expandedCategories[catId] ? <ChevronDown className="w-4 h-4 mr-2 text-slate-400" /> : <ChevronRight className="w-4 h-4 mr-2 text-slate-400" />}
                    {catData.name}
                  </td>
                  <td
                    className={cn("px-6 text-right font-medium text-slate-900 dark:text-slate-100 cursor-pointer hover:opacity-80", compactView ? "py-1" : "py-4")}
                    style={{ backgroundColor: getBgColor(catData.total, pivotData.maxAbsValue) }}
                    onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId)}
                  >
                    {formatRoundedAmount(catData.total, true)}
                  </td>
                  {showAverages && (() => {
                    const { monthlyAverage, yearlyAverage } = calculateAverages(displayedYears.map(y => ({ year: y, total: catData.years[y].total })));
                    return (
                      <>
                        <td className={cn("px-6 text-right font-medium text-slate-900 dark:text-slate-100 border-l-2 border-slate-300 dark:border-slate-700", compactView ? "py-1" : "py-4")} style={{ backgroundColor: getBgColor(monthlyAverage, pivotData.maxAbsValue / 12) }}>
                          {formatRoundedAmount(monthlyAverage, true)}
                        </td>
                        <td className={cn("px-6 text-right font-medium text-slate-900 dark:text-slate-100 border-r-2 border-slate-300 dark:border-slate-700", compactView ? "py-1" : "py-4")} style={{ backgroundColor: getBgColor(yearlyAverage, pivotData.maxAbsValue) }}>
                          {formatRoundedAmount(yearlyAverage, true)}
                        </td>
                      </>
                    );
                  })()}
                  {displayedYears.map(year => (
                    <React.Fragment key={year}>
                      <td
                        className={cn("px-6 text-right text-slate-900 dark:text-slate-100 cursor-pointer hover:opacity-80", compactView ? "py-1" : "py-4")}
                        style={{ backgroundColor: getBgColor(catData.years[year].total, pivotData.maxAbsValue) }}
                        onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId, year)}
                      >
                        {formatRoundedAmount(catData.years[year].total, true)}
                      </td>
                      {expandedYears[year] && pivotData.months.map(month => (
                        <td
                          key={`${year}-${month}`}
                          className={cn("px-4 text-right text-xs text-slate-900 dark:text-slate-100 cursor-pointer hover:opacity-80", compactView ? "py-1" : "py-4")}
                          style={{ backgroundColor: getBgColor(catData.years[year].months[month], pivotData.maxAbsValue) }}
                          onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId, year, month)}
                        >
                          {formatRoundedAmount(catData.years[year].months[month], true)}
                        </td>
                      ))}
                    </React.Fragment>
                  ))}
                </tr>
                {expandedCategories[catId] && Object.entries(catData.accounts).map(([accountId, accData]) => (
                  <tr key={`${catId}-${accountId}`} className="bg-slate-50/30 dark:bg-slate-900/30 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className={cn("px-6 pl-12 text-slate-500 dark:text-slate-400 text-sm", compactView ? "py-0.5" : "py-2")}>
                      {accountId === 'unassigned' ? 'Unassigned' : accounts?.find(a => a.id?.toString() === accountId)?.name || accountId}
                    </td>
                    <td
                      className={cn("px-6 text-right font-medium text-slate-700 dark:text-slate-300 cursor-pointer hover:opacity-80", compactView ? "py-0.5" : "py-2")}
                      style={{ backgroundColor: getBgColor(accData.total, pivotData.maxAbsValue) }}
                      onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId, undefined, undefined, accountId)}
                    >
                      {formatRoundedAmount(accData.total, true)}
                    </td>
                    {showAverages && (() => {
                      const { monthlyAverage, yearlyAverage } = calculateAverages(displayedYears.map(y => ({ year: y, total: accData.years[y].total })));
                      return (
                        <>
                          <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300 border-l-2 border-slate-300 dark:border-slate-700", compactView ? "py-0.5" : "py-2")} style={{ backgroundColor: getBgColor(monthlyAverage, pivotData.maxAbsValue / 12) }}>
                            {formatRoundedAmount(monthlyAverage, true)}
                          </td>
                          <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300 border-r-2 border-slate-300 dark:border-slate-700", compactView ? "py-0.5" : "py-2")} style={{ backgroundColor: getBgColor(yearlyAverage, pivotData.maxAbsValue) }}>
                            {formatRoundedAmount(yearlyAverage, true)}
                          </td>
                        </>
                      );
                    })()}
                    {displayedYears.map(year => (
                      <React.Fragment key={year}>
                        <td
                          className={cn("px-6 text-right text-slate-700 dark:text-slate-300 cursor-pointer hover:opacity-80", compactView ? "py-0.5" : "py-2")}
                          style={{ backgroundColor: getBgColor(accData.years[year].total, pivotData.maxAbsValue) }}
                          onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId, year, undefined, accountId)}
                        >
                          {formatRoundedAmount(accData.years[year].total, true)}
                        </td>
                        {expandedYears[year] && pivotData.months.map(month => (
                          <td
                            key={`${year}-${month}`}
                            className={cn("px-4 text-right text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:opacity-80", compactView ? "py-0.5" : "py-2")}
                            style={{ backgroundColor: getBgColor(accData.years[year].months[month], pivotData.maxAbsValue) }}
                            onClick={() => onCellClick?.(catId === 'uncategorized' ? undefined : catId, year, month, accountId)}
                          >
                            {formatRoundedAmount(accData.years[year].months[month], true)}
                          </td>
                        ))}
                      </React.Fragment>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
            <tr className="bg-slate-50 dark:bg-slate-950 font-semibold">
              <td className={cn("px-6 text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Total</td>
              <td
                className={cn("px-6 text-right text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}
                style={{ backgroundColor: getBgColor(pivotData.grandTotal, pivotData.maxAbsValue) }}
              >
                {formatRoundedAmount(pivotData.grandTotal, true)}
              </td>
              {showAverages && (() => {
                const { monthlyAverage, yearlyAverage } = calculateAverages(displayedYears.map(y => ({ year: y, total: pivotData.yearTotals[y] })));
                return (
                  <>
                    <td className={cn("px-6 text-right text-slate-900 dark:text-slate-100 border-l-2 border-slate-300 dark:border-slate-700", compactView ? "py-1" : "py-4")} style={{ backgroundColor: getBgColor(monthlyAverage, pivotData.maxAbsValue / 12) }}>
                      {formatRoundedAmount(monthlyAverage, true)}
                    </td>
                    <td className={cn("px-6 text-right text-slate-900 dark:text-slate-100 border-r-2 border-slate-300 dark:border-slate-700", compactView ? "py-1" : "py-4")} style={{ backgroundColor: getBgColor(yearlyAverage, pivotData.maxAbsValue) }}>
                      {formatRoundedAmount(yearlyAverage, true)}
                    </td>
                  </>
                );
              })()}
              {displayedYears.map(year => (
                <React.Fragment key={year}>
                  <td
                    className={cn("px-6 text-right text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}
                    style={{ backgroundColor: getBgColor(pivotData.yearTotals[year], pivotData.maxAbsValue) }}
                  >
                    {formatRoundedAmount(pivotData.yearTotals[year], true)}
                  </td>
                  {expandedYears[year] && pivotData.months.map(month => (
                    <td
                      key={`total-${year}-${month}`}
                      className={cn("px-4 text-right text-xs text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}
                      style={{ backgroundColor: getBgColor(pivotData.yearMonthTotals[year][month], pivotData.maxAbsValue) }}
                    >
                      {formatRoundedAmount(pivotData.yearMonthTotals[year][month], true)}
                    </td>
                  ))}
                </React.Fragment>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>

      {(expenseBreakdownData.length > 0 || sankeyData.links.length > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <h3 className="text-lg font-semibold mb-1 text-slate-900 dark:text-slate-100">Expense Breakdown</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Selected years ({displayedYears.slice().reverse().join(', ')})
            </p>
            {expenseBreakdownData.length === 0 ? (
              <div className="h-[340px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No expenses recorded for the selected years.
              </div>
            ) : (
              <div className="h-[340px] w-full min-w-0">
                <ResponsiveContainer width="99%" height={340}>
                  <PieChart margin={{ top: 20, right: 40, bottom: 20, left: 40 }}>
                    <Pie
                      data={expenseBreakdownData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={90}
                      paddingAngle={4}
                      dataKey="value"
                      label={({ name, value, percent, x, y, textAnchor }) => (
                        <text x={x} y={y} fill="#64748b" textAnchor={textAnchor} dominantBaseline="central" fontSize={11}>
                          <tspan x={x} dy="-0.5em">{name}</tspan>
                          <tspan x={x} dy="1.2em">{formatRoundedAmount(Number(value ?? 0))} ({((percent ?? 0) * 100).toFixed(0)}%)</tspan>
                        </text>
                      )}
                      labelLine={true}
                      isAnimationActive={false}
                    >
                      {expenseBreakdownData.map((_entry, index) => (
                        <Cell key={`exp-cell-${index}`} fill={REPORT_COLORS[index % REPORT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatRoundedAmount(Number(value ?? 0))}
                      contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '0.5rem' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <h3 className="text-lg font-semibold mb-1 text-slate-900 dark:text-slate-100">Cash Flow Sankey</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Income sources flowing into expenses and net cash flow ({displayedYears.slice().reverse().join(', ')})
            </p>
            {sankeyData.links.length === 0 ? (
              <div className="h-[340px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No cash flow recorded for the selected years.
              </div>
            ) : (
              <div className="h-[340px] w-full min-w-0">
                <ResponsiveContainer width="99%" height={340}>
                  <Sankey
                    data={sankeyData}
                    nodeWidth={12}
                    nodePadding={14}
                    margin={{ top: 28, right: 155, bottom: 16, left: 135 }}
                    linkCurvature={0.5}
                    sort={false}
                    node={renderSankeyNode}
                    link={renderSankeyLink}
                  >
                    <Tooltip
                      formatter={(value) => formatRoundedAmount(Number(value ?? 0))}
                      contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '0.5rem' }}
                      itemStyle={{ color: '#f8fafc' }}
                    />
                  </Sankey>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
