import { useMemo } from 'react';
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
} from 'recharts';
import { format, parseISO, startOfMonth, endOfMonth, eachMonthOfInterval, isValid } from 'date-fns';
import { calculateLiquiditySummary, computeNetWorthYAxisScale } from '../../lib/reportingUtils';
import { MetricCard } from './ReportingShared';
import type { NetWorthTabProps } from './types';

export function NetWorthTab({ transactions, accounts, categories, metrics, formatRoundedAmount }: NetWorthTabProps) {
  const liquidity = useMemo(
    () => calculateLiquiditySummary(transactions, accounts, categories),
    [transactions, accounts, categories]
  );

  const historyData = useMemo(() => {
    if (!transactions || transactions.length === 0) return [];

    const monthlyByAccount: Record<string, Record<number, number>> = {};
    let minDateStr = '9999-99-99';
    let maxDateStr = '0000-00-00';

    transactions.forEach(t => {
      if (!t.date || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return;
      const d = parseISO(t.date);
      if (!isValid(d)) return;
      const monthKey = t.date.substring(0, 7);
      if (!monthlyByAccount[monthKey]) monthlyByAccount[monthKey] = {};
      monthlyByAccount[monthKey][t.account_id] = (monthlyByAccount[monthKey][t.account_id] || 0) + t.amount;
      if (t.date < minDateStr) minDateStr = t.date;
      if (t.date > maxDateStr) maxDateStr = t.date;
    });

    if (minDateStr === '9999-99-99') return [];

    const todayStr = new Date().toISOString().substring(0, 10);
    if (todayStr > maxDateStr) maxDateStr = todayStr;

    const earliest = parseISO(minDateStr);
    const latest = parseISO(maxDateStr);
    if (!isValid(earliest) || !isValid(latest)) return [];

    const liquidAccountIds = new Set<number>();
    accounts?.forEach(acc => {
      if (acc.id !== undefined && acc.is_liquid) {
        liquidAccountIds.add(acc.id);
      }
    });

    const months = eachMonthOfInterval({ start: startOfMonth(earliest), end: endOfMonth(latest) });
    const runningByAccount = new Map<number, number>();

    return months.map(month => {
      const monthKey = format(month, 'yyyy-MM');
      const monthDeltas = monthlyByAccount[monthKey];
      if (monthDeltas) {
        Object.entries(monthDeltas).forEach(([accIdStr, delta]) => {
          const accId = Number(accIdStr);
          runningByAccount.set(accId, (runningByAccount.get(accId) || 0) + delta);
        });
      }

      let total = 0;
      let liabilities = 0;
      let liquid = 0;
      let illiquid = 0;

      runningByAccount.forEach((rawBal, accId) => {
        const roundedBal = Math.round(rawBal * 100) / 100;
        const bal = Math.abs(roundedBal) < 0.01 ? 0 : roundedBal;
        total += bal;
        if (bal >= 0) {
          if (liquidAccountIds.has(accId)) {
            liquid += bal;
          } else {
            illiquid += bal;
          }
        } else {
          liabilities += bal;
        }
      });

      return {
        date: format(month, 'MMM yyyy'),
        amount: Math.round(total * 100) / 100,
        liabilities: Math.round(liabilities * 100) / 100,
        liquid: Math.round(liquid * 100) / 100,
        illiquid: Math.round(illiquid * 100) / 100,
      };
    });
  }, [transactions, accounts]);

  const hasLiabilities = historyData.some(d => d.liabilities < -0.01 || d.amount < -0.01);

  const yAxisScale = useMemo(() => {
    if (historyData.length === 0) {
      return { domain: [0, 100] as [number, number], ticks: [0] };
    }
    let minVal = 0;
    let maxVal = 0;
    historyData.forEach(d => {
      minVal = Math.min(minVal, d.liabilities, d.amount);
      maxVal = Math.max(maxVal, d.liquid + d.illiquid, d.amount);
    });
    return computeNetWorthYAxisScale(minVal, maxVal);
  }, [historyData]);

  const emergencyRunwayValue =
    liquidity.emergencyRunwayMonths === null
      ? 'N/A'
      : liquidity.emergencyRunwayMonths > 12
        ? `${(liquidity.emergencyRunwayMonths / 12).toFixed(1)} Years`
        : `${liquidity.emergencyRunwayMonths.toFixed(1)} Months`;

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard title="Net Worth" value={formatRoundedAmount(metrics.netWorth)} />
        <MetricCard title="Net Worth YTD" value={formatRoundedAmount(metrics.netWorthYTD)} />
        <MetricCard title="Net Worth (12M)" value={formatRoundedAmount(metrics.netWorth12M)} />
        <MetricCard
          title="Financial Freedom"
          value={metrics.financialFreedomYears !== null ? `${metrics.financialFreedomYears.toFixed(1)} Years` : 'N/A'}
          tooltip="Estimates how many years you could sustain your current lifestyle without any income. Calculated as: Total Net Worth / Yearly Expenses (based on the last 12 months)"
        />
        <MetricCard
          title="Emergency Runway"
          value={emergencyRunwayValue}
          tooltip="Liquid Net Worth divided by average monthly expenses over the last 12 full months."
        />
      </div>

      <div className="mt-8 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <h3 className="text-lg font-semibold mb-4 text-slate-900 dark:text-slate-100">Net worth</h3>
        {historyData.length === 0 ? (
          <div className="h-[380px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            No transactions available to display net worth history.
          </div>
        ) : (
          <div className="h-[380px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={380}>
              <ComposedChart data={historyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
                <YAxis
                  width="auto"
                  domain={yAxisScale.domain}
                  ticks={yAxisScale.ticks}
                  niceTicks="none"
                  stroke="#64748b"
                  fontSize={12}
                  tickFormatter={(val: number) => formatRoundedAmount(val)}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const byKey = new Map(payload.map(entry => [String(entry.dataKey), entry]));
                    const netWorthEntry = byKey.get('amount');
                    const breakdownEntries = (['liquid', 'illiquid', 'liabilities'] as const)
                      .map(k => byKey.get(k))
                      .filter((entry): entry is NonNullable<typeof entry> => entry != null);

                    return (
                      <div className="bg-slate-800 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 shadow-lg text-xs min-w-[170px]">
                        <div className="text-slate-300 font-medium mb-1.5">{label}</div>
                        {netWorthEntry && (
                          <div className="flex items-center justify-between gap-4 font-bold text-white pb-1.5 mb-1.5 border-b border-slate-700">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: netWorthEntry.color || '#3b82f6' }} />
                              {netWorthEntry.name}
                            </span>
                            <span>{formatRoundedAmount(Number(netWorthEntry.value ?? 0))}</span>
                          </div>
                        )}
                        <div className="space-y-1">
                          {breakdownEntries.map(entry => (
                            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 text-slate-200">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                                {entry.name}
                              </span>
                              <span>{formatRoundedAmount(Number(entry.value ?? 0))}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend />
                {hasLiabilities && <ReferenceLine y={0} stroke="#64748b" strokeOpacity={0.4} />}
                <Area type="monotone" dataKey="liquid" stackId="1" name="Liquid" stroke="#10b981" fill="#10b981" fillOpacity={0.25} baseValue={0} isAnimationActive={false} />
                <Area type="monotone" dataKey="illiquid" stackId="1" name="Illiquid" stroke="#6366f1" fill="#6366f1" fillOpacity={0.25} baseValue={0} isAnimationActive={false} />
                {hasLiabilities && (
                  <Area type="monotone" dataKey="liabilities" name="Liabilities" stroke="#ef4444" fill="#ef4444" fillOpacity={0.2} baseValue={0} isAnimationActive={false} />
                )}
                <Line type="monotone" dataKey="amount" name="Net worth" stroke="#3b82f6" strokeWidth={2.5} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </>
  );
}
