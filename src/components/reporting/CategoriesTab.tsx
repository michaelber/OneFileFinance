import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { calculateAverages } from '../../lib/reportingUtils';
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

  const getBgColor = (amount: number, maxAbs: number) => {
    if (amount === 0) return 'transparent';
    const opacity = maxAbs > 0 ? Math.max(0.05, Math.min(0.6, Math.abs(amount) / maxAbs)) : 0;
    return amount > 0 ? `rgba(16, 185, 129, ${opacity})` : `rgba(239, 68, 68, ${opacity})`;
  };

  if (!pivotData) return <div className="p-8">Loading...</div>;

  return (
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
  );
}
