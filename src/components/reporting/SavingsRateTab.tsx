import { useMemo, useState } from 'react';
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Bar, ComposedChart, Legend, Line } from 'recharts';
import { format } from 'date-fns';
import { cn } from '../../lib/utils';
import { MetricCard } from './ReportingShared';
import type { SavingsRateTabProps } from './types';

interface SavingsChartPoint {
  date: string;
  isYear: boolean;
  year: number;
  income: number;
  expenses: number;
  savingsRate: number;
}

export function SavingsRateTab({ transactions, categories, metrics, formatRoundedAmount, compactView }: SavingsRateTabProps) {
  const [expandedSavingsYears, setExpandedSavingsYears] = useState<Record<number, boolean>>({});

  const incomeExpenseData = useMemo((): { chartData: SavingsChartPoint[]; yearlyTableData: SavingsChartPoint[] } => {
    if (!transactions || transactions.length === 0) {
      return { chartData: [], yearlyTableData: [] };
    }

    let validTxs = transactions;
    if (categories) {
      const todayStr = new Date().toISOString().split('T')[0];
      const futureExcludedCategoryIds = new Set(
        categories
          .filter(cat => cat.icon === 'CapitalGains' || cat.icon === 'SeverancePay')
          .map(cat => cat.id)
          .filter((id): id is number => id !== undefined)
      );
      const entirelyExcludedCategoryIds = new Set(
        categories
          .filter(cat => cat.icon === 'OpeningBalance')
          .map(cat => cat.id)
          .filter((id): id is number => id !== undefined)
      );

      validTxs = transactions.filter(t => {
        if (t.category_id && entirelyExcludedCategoryIds.has(t.category_id)) {
          return false;
        }
        if (t.category_id && futureExcludedCategoryIds.has(t.category_id) && t.date > todayStr) {
          return false;
        }
        return true;
      });
    }

    const yearlyCategoryTotals: Record<number, Record<number, number>> = {};
    const monthlyCategoryTotals: Record<string, Record<number, number>> = {};

    validTxs.forEach(t => {
      if (!t.date) return;
      const year = parseInt(t.date.substring(0, 4), 10);
      const monthKey = t.date.substring(0, 7);
      const catId = t.category_id || 0;

      if (!yearlyCategoryTotals[year]) yearlyCategoryTotals[year] = {};
      if (!monthlyCategoryTotals[monthKey]) monthlyCategoryTotals[monthKey] = {};

      yearlyCategoryTotals[year][catId] = (yearlyCategoryTotals[year][catId] || 0) + t.amount;
      monthlyCategoryTotals[monthKey][catId] = (monthlyCategoryTotals[monthKey][catId] || 0) + t.amount;
    });

    const yearlyTotals: Record<number, { income: number; expenses: number }> = {};
    const monthlyTotals: Record<string, { income: number; expenses: number }> = {};

    Object.entries(yearlyCategoryTotals).forEach(([yearStr, cats]) => {
      const year = parseInt(yearStr, 10);
      yearlyTotals[year] = { income: 0, expenses: 0 };
      Object.values(cats).forEach(amount => {
        if (amount > 0) yearlyTotals[year].income += amount;
        else if (amount < 0) yearlyTotals[year].expenses += amount;
      });
    });

    Object.entries(monthlyCategoryTotals).forEach(([monthKey, cats]) => {
      monthlyTotals[monthKey] = { income: 0, expenses: 0 };
      Object.values(cats).forEach(amount => {
        if (amount > 0) monthlyTotals[monthKey].income += amount;
        else if (amount < 0) monthlyTotals[monthKey].expenses += amount;
      });
    });

    const years = Object.keys(yearlyTotals).map(Number).sort((a, b) => b - a);
    const chartData: SavingsChartPoint[] = [];
    const yearlyTableData: SavingsChartPoint[] = [];

    years.forEach(year => {
      const { income, expenses } = yearlyTotals[year];
      const savingsRate = income > 0 ? ((income + expenses) / income) * 100 : 0;

      const yearRow: SavingsChartPoint = {
        date: year.toString(),
        isYear: true,
        year,
        income,
        expenses,
        savingsRate,
      };
      chartData.push(yearRow);
      yearlyTableData.push(yearRow);

      if (expandedSavingsYears[year]) {
        for (let month = 0; month < 12; month++) {
          const monthStr = (month + 1).toString().padStart(2, '0');
          const monthKey = `${year}-${monthStr}`;
          const mData = monthlyTotals[monthKey];
          if (!mData) continue;

          const { income: mIncome, expenses: mExpenses } = mData;
          const mSavingsRate = mIncome > 0 ? ((mIncome + mExpenses) / mIncome) * 100 : 0;

          chartData.push({
            date: format(new Date(year, month), 'MMM yyyy'),
            isYear: false,
            year,
            income: mIncome,
            expenses: mExpenses,
            savingsRate: mSavingsRate,
          });
        }
      }
    });

    return { chartData, yearlyTableData };
  }, [transactions, expandedSavingsYears, categories]);

  const chartSeries = incomeExpenseData.chartData;
  const tableYears = incomeExpenseData.yearlyTableData;

  const handleBarClick = (data: { payload?: SavingsChartPoint }) => {
    const point = data?.payload;
    if (point && point.isYear) {
      setExpandedSavingsYears(prev => ({ ...prev, [point.year]: !prev[point.year] }));
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MetricCard title="Monthly Average" value={formatRoundedAmount(metrics.monthlyAverage)} />
        <MetricCard title="Yearly Average" value={formatRoundedAmount(metrics.yearlyAverage)} />
        <MetricCard
          title="Savings Rate"
          value={metrics.savingsRate !== null ? `${(metrics.savingsRate * 100).toFixed(1)}%` : 'N/A'}
        />
      </div>

      <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mt-8">
        <h3 className="text-lg font-semibold mb-1 text-slate-900 dark:text-slate-100">Income vs Expenses</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">Click on a year to drill down to monthly data</p>
        <div className="h-[400px] w-full min-w-0">
          <ResponsiveContainer width="99%" height={400}>
            <ComposedChart data={chartSeries} stackOffset="sign">
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
              <YAxis yAxisId="left" stroke="#64748b" fontSize={12} tickFormatter={(val: number) => formatRoundedAmount(val)} />
              <YAxis yAxisId="right" orientation="right" stroke="#64748b" fontSize={12} tickFormatter={(val: number) => `${val}%`} />
              <Tooltip
                formatter={(value, name) =>
                  name === 'Savings Rate' ? `${Number(value ?? 0).toFixed(1)}%` : formatRoundedAmount(Number(value ?? 0))
                }
                contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc' }}
              />
              <Legend />
              <Bar yAxisId="left" dataKey="income" stackId="a" fill="#10b981" name="Income" cursor="pointer" onClick={handleBarClick} />
              <Bar yAxisId="left" dataKey="expenses" stackId="a" fill="#ef4444" name="Expenses" cursor="pointer" onClick={handleBarClick} />
              <Line yAxisId="right" type="monotone" dataKey="savingsRate" stroke="#f59e0b" name="Savings Rate" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden mt-8">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Yearly Overview</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th className={cn("px-6 font-medium", compactView ? "py-1.5" : "py-3")}>Metric</th>
                {tableYears.map(d => (
                  <th key={d.year} className={cn("px-6 font-medium text-right", compactView ? "py-1.5" : "py-3")}>
                    {d.year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Income</td>
                {tableYears.map(d => (
                  <td key={d.year} className={cn("px-6 text-right text-emerald-600 dark:text-emerald-400", compactView ? "py-1" : "py-4")}>
                    {formatRoundedAmount(d.income)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Expenses</td>
                {tableYears.map(d => (
                  <td key={d.year} className={cn("px-6 text-right text-red-600 dark:text-red-400", compactView ? "py-1" : "py-4")}>
                    {formatRoundedAmount(d.expenses)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Delta</td>
                {tableYears.map(d => {
                  const delta = d.income + d.expenses;
                  return (
                    <td
                      key={d.year}
                      className={cn(
                        "px-6 text-right font-medium",
                        compactView ? "py-1" : "py-4",
                        delta < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {formatRoundedAmount(delta)}
                    </td>
                  );
                })}
              </tr>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors bg-slate-50/50 dark:bg-slate-900/50">
                <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Savings Rate</td>
                {tableYears.map(d => (
                  <td key={d.year} className={cn("px-6 text-right font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>
                    {d.savingsRate.toFixed(1)}%
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
