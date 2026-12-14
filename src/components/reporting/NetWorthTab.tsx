import { useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, parseISO, startOfMonth, endOfMonth, eachMonthOfInterval, isValid } from 'date-fns';
import { MetricCard } from './ReportingShared';
import type { NetWorthTabProps } from './types';

export function NetWorthTab({ transactions, metrics, formatRoundedAmount }: NetWorthTabProps) {
  const cumulativeData = useMemo(() => {
    if (!transactions || transactions.length === 0) return [];

    const monthlyTotals: Record<string, number> = {};
    let minDateStr = '9999-99-99';
    let maxDateStr = '0000-00-00';

    transactions.forEach(t => {
      if (!t.date || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return;
      const d = parseISO(t.date);
      if (!isValid(d)) return;
      const monthKey = t.date.substring(0, 7);
      monthlyTotals[monthKey] = (monthlyTotals[monthKey] || 0) + t.amount;
      if (t.date < minDateStr) minDateStr = t.date;
      if (t.date > maxDateStr) maxDateStr = t.date;
    });

    if (minDateStr === '9999-99-99') return [];

    const todayStr = new Date().toISOString().substring(0, 10);
    if (todayStr > maxDateStr) maxDateStr = todayStr;

    const earliest = parseISO(minDateStr);
    const latest = parseISO(maxDateStr);
    if (!isValid(earliest) || !isValid(latest)) return [];

    const months = eachMonthOfInterval({ start: startOfMonth(earliest), end: endOfMonth(latest) });

    let runningTotal = 0;
    return months.map(month => {
      const monthKey = format(month, 'yyyy-MM');
      runningTotal += monthlyTotals[monthKey] || 0;
      return {
        date: format(month, 'MMM yyyy'),
        amount: runningTotal,
      };
    });
  }, [transactions]);

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard title="Net Worth" value={formatRoundedAmount(metrics.netWorth)} />
        <MetricCard title="Net Worth YTD" value={formatRoundedAmount(metrics.netWorthYTD)} />
        <MetricCard title="Net Worth (12M)" value={formatRoundedAmount(metrics.netWorth12M)} />
        <MetricCard
          title="Financial Freedom"
          value={metrics.financialFreedomYears !== null ? `${metrics.financialFreedomYears.toFixed(1)} Years` : 'N/A'}
          tooltip="Estimates how many years you could sustain your current lifestyle without any income. Calculated as: Total Net Worth / Yearly Expenses (based on the last 12 months)"
        />
      </div>

      <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mt-8">
        <h3 className="text-lg font-semibold mb-4 text-slate-900 dark:text-slate-100">Cumulative Net Worth</h3>
        {cumulativeData.length === 0 ? (
          <div className="h-[400px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            No transactions available to display net worth history.
          </div>
        ) : (
          <div className="h-[400px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={400}>
              <LineChart data={cumulativeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} tickFormatter={(val: number) => formatRoundedAmount(val)} />
                <Tooltip
                  formatter={(value) => formatRoundedAmount(Number(value ?? 0))}
                  contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '0.5rem' }}
                />
                <Line type="monotone" dataKey="amount" stroke="#3b82f6" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </>
  );
}
