import { useMemo, useState } from 'react';
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Bar, ComposedChart, Legend, Line } from 'recharts';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { buildSavingsRateSeries, type SavingsRatePoint } from '../../lib/reportingUtils';
import { MetricCard } from './ReportingShared';
import type { SavingsRateTabProps } from './types';

export function SavingsRateTab({ transactions, categories, metrics, formatRoundedAmount, compactView }: SavingsRateTabProps) {
  const [expandedSavingsYears, setExpandedSavingsYears] = useState<Record<number, boolean>>({});
  const [isIncomeExpanded, setIsIncomeExpanded] = useState(false);

  const { series, hasCapitalGains, hasSeverance } = useMemo(
    () => buildSavingsRateSeries(transactions, categories, expandedSavingsYears),
    [transactions, categories, expandedSavingsYears]
  );

  const hasIncomeBreakdown = hasCapitalGains || hasSeverance;

  const toggleYear = (year: number) => {
    setExpandedSavingsYears(prev => ({ ...prev, [year]: !prev[year] }));
  };

  const handleBarClick = (data: { payload?: SavingsRatePoint }) => {
    const point = data?.payload;
    if (point && point.isYear) {
      toggleYear(point.year);
    }
  };

  const cellPadding = compactView ? 'py-1' : 'py-4';
  const headerPadding = compactView ? 'py-1.5' : 'py-3';
  const stickyMetricCellBase = cn(
    'sticky left-0 z-10 px-6 whitespace-nowrap border-r border-slate-200 dark:border-slate-800 transition-colors',
    cellPadding
  );
  const monthColumnTint = 'bg-slate-50/60 dark:bg-slate-950/30';

  const incomeSubRows: { key: string; label: string; getValue: (d: SavingsRatePoint) => number }[] = [
    { key: 'regularIncome', label: 'Regular Income', getValue: (d: SavingsRatePoint) => d.regularIncome },
    ...(hasCapitalGains ? [{ key: 'capitalGains', label: 'Capital Gains', getValue: (d: SavingsRatePoint) => d.capitalGains }] : []),
    ...(hasSeverance ? [{ key: 'severancePay', label: 'Severance Pay', getValue: (d: SavingsRatePoint) => d.severancePay }] : []),
  ];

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
            <ComposedChart data={series} stackOffset="sign">
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
              <YAxis yAxisId="left" width="auto" stroke="#64748b" fontSize={12} tickFormatter={(val: number) => formatRoundedAmount(val)} />
              <YAxis yAxisId="right" width="auto" orientation="right" stroke="#64748b" fontSize={12} tickFormatter={(val: number) => `${val}%`} />
              <Tooltip
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as SavingsRatePoint | undefined;
                  if (!active || !point) return null;
                  const delta = point.income + point.expenses;

                  return (
                    <div className="bg-slate-800 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 shadow-lg text-xs min-w-[200px] tabular-nums">
                      <div className="text-slate-300 font-medium mb-1.5">{point.date}</div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-4 font-semibold text-emerald-400">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#10b981]" />
                            Income
                          </span>
                          <span>{formatRoundedAmount(point.income)}</span>
                        </div>
                        {hasIncomeBreakdown && (
                          <div className="pl-3.5 space-y-0.5 text-slate-300">
                            <div className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full shrink-0 bg-[#10b981]" />
                                Regular Income
                              </span>
                              <span>{formatRoundedAmount(point.regularIncome)}</span>
                            </div>
                            {hasCapitalGains && (
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full shrink-0 bg-[#047857]" />
                                  Capital Gains
                                </span>
                                <span>{formatRoundedAmount(point.capitalGains)}</span>
                              </div>
                            )}
                            {hasSeverance && (
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full shrink-0 bg-[#4ade80]" />
                                  Severance Pay
                                </span>
                                <span>{formatRoundedAmount(point.severancePay)}</span>
                              </div>
                            )}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-4 text-red-400">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#ef4444]" />
                            Expenses
                          </span>
                          <span>{formatRoundedAmount(point.expenses)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 mt-1 border-t border-slate-700 font-medium">
                          <span className="text-slate-300">Delta</span>
                          <span className={delta < 0 ? 'text-red-400' : 'text-emerald-400'}>
                            {formatRoundedAmount(delta)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 font-medium text-amber-400">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#f59e0b]" />
                            Savings Rate
                          </span>
                          <span>{point.savingsRate !== null ? `${point.savingsRate.toFixed(1)}%` : 'N/A'}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend />
              <Bar yAxisId="left" dataKey="regularIncome" stackId="a" fill="#10b981" name={hasIncomeBreakdown ? 'Regular Income' : 'Income'} cursor="pointer" onClick={handleBarClick} isAnimationActive={false} />
              {hasCapitalGains && (
                <Bar yAxisId="left" dataKey="capitalGains" stackId="a" fill="#047857" name="Capital Gains" cursor="pointer" onClick={handleBarClick} isAnimationActive={false} />
              )}
              {hasSeverance && (
                <Bar yAxisId="left" dataKey="severancePay" stackId="a" fill="#4ade80" name="Severance Pay" cursor="pointer" onClick={handleBarClick} isAnimationActive={false} />
              )}
              <Bar yAxisId="left" dataKey="expenses" stackId="a" fill="#ef4444" name="Expenses" cursor="pointer" onClick={handleBarClick} isAnimationActive={false} />
              <Line yAxisId="right" type="monotone" dataKey="savingsRate" stroke="#f59e0b" name="Savings Rate" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden mt-8">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Yearly Overview</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">Click a year to drill down to monthly data</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left tabular-nums">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th
                  className={cn(
                    'sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 px-6 font-medium whitespace-nowrap',
                    headerPadding
                  )}
                >
                  Metric
                </th>
                {series.map(d =>
                  d.isYear ? (
                    <th
                      key={d.key}
                      onClick={() => toggleYear(d.year)}
                      className={cn(
                        'px-6 font-medium text-right whitespace-nowrap cursor-pointer hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors',
                        headerPadding
                      )}
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        {d.year}
                        {expandedSavingsYears[d.year] ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </th>
                  ) : (
                    <th
                      key={d.key}
                      title={d.date}
                      className={cn(
                        'px-4 font-medium text-right text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap bg-slate-100/60 dark:bg-slate-900/60',
                        headerPadding
                      )}
                    >
                      {d.shortLabel}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr
                className={cn(
                  'group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors',
                  hasIncomeBreakdown && 'cursor-pointer'
                )}
                onClick={hasIncomeBreakdown ? () => setIsIncomeExpanded(prev => !prev) : undefined}
              >
                <td
                  className={cn(
                    stickyMetricCellBase,
                    'font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800'
                  )}
                >
                  {hasIncomeBreakdown ? (
                    <span className="inline-flex items-center gap-1.5">
                      {isIncomeExpanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      Income
                    </span>
                  ) : (
                    'Income'
                  )}
                </td>
                {series.map(d => (
                  <td
                    key={d.key}
                    className={cn(
                      'text-right whitespace-nowrap text-emerald-600 dark:text-emerald-400',
                      d.isYear ? 'px-6' : cn('px-4 text-xs', monthColumnTint),
                      cellPadding
                    )}
                  >
                    {formatRoundedAmount(d.income)}
                  </td>
                ))}
              </tr>

              {hasIncomeBreakdown &&
                isIncomeExpanded &&
                incomeSubRows.map(subRow => (
                  <tr
                    key={subRow.key}
                    className="group bg-slate-50/40 dark:bg-slate-950/30 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td
                      className={cn(
                        stickyMetricCellBase,
                        'pl-11 pr-6 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 group-hover:bg-slate-100 dark:group-hover:bg-slate-800'
                      )}
                    >
                      {subRow.label}
                    </td>
                    {series.map(d => (
                      <td
                        key={d.key}
                        className={cn(
                          'text-right whitespace-nowrap text-emerald-600/80 dark:text-emerald-400/80',
                          d.isYear ? 'px-6' : cn('px-4 text-xs', monthColumnTint),
                          cellPadding
                        )}
                      >
                        {formatRoundedAmount(subRow.getValue(d))}
                      </td>
                    ))}
                  </tr>
                ))}

              <tr className="group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <td
                  className={cn(
                    stickyMetricCellBase,
                    'font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800'
                  )}
                >
                  Expenses
                </td>
                {series.map(d => (
                  <td
                    key={d.key}
                    className={cn(
                      'text-right whitespace-nowrap text-red-600 dark:text-red-400',
                      d.isYear ? 'px-6' : cn('px-4 text-xs', monthColumnTint),
                      cellPadding
                    )}
                  >
                    {formatRoundedAmount(d.expenses)}
                  </td>
                ))}
              </tr>

              <tr className="group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <td
                  className={cn(
                    stickyMetricCellBase,
                    'font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800'
                  )}
                >
                  Delta
                </td>
                {series.map(d => {
                  const delta = d.income + d.expenses;
                  return (
                    <td
                      key={d.key}
                      className={cn(
                        'text-right font-medium whitespace-nowrap',
                        d.isYear ? 'px-6' : cn('px-4 text-xs', monthColumnTint),
                        cellPadding,
                        delta < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {formatRoundedAmount(delta)}
                    </td>
                  );
                })}
              </tr>

              <tr className="group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors bg-slate-50/70 dark:bg-slate-950/60">
                <td
                  className={cn(
                    stickyMetricCellBase,
                    'font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 group-hover:bg-slate-100 dark:group-hover:bg-slate-800'
                  )}
                >
                  Savings Rate
                </td>
                {series.map(d => (
                  <td
                    key={d.key}
                    className={cn(
                      'text-right font-medium whitespace-nowrap',
                      d.isYear ? 'px-6' : cn('px-4 text-xs', monthColumnTint),
                      cellPadding,
                      d.savingsRate === null
                        ? 'text-slate-400 dark:text-slate-500'
                        : d.savingsRate < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-900 dark:text-slate-100'
                    )}
                  >
                    {d.savingsRate !== null ? `${d.savingsRate.toFixed(1)}%` : 'N/A'}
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
