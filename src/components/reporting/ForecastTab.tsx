import React, { useMemo, useState, useEffect, useRef } from 'react';
import { format, subMonths, addMonths } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import { cn } from '../../lib/utils';
import { db } from '../../db';
import { aggregateMonthlyByCategorySign, computeNetWorthYAxisScale } from '../../lib/reportingUtils';
import { useAppSettings, type AppSettingsValues } from '../../context/SettingsContext';
import { MetricCard, TooltipIcon } from './ReportingShared';
import type { ForecastTabProps } from './types';

interface ForecastMonthRow {
  monthName: string;
  income: number;
  expenses: number;
  savings: number;
  investmentReturn: number;
  realEstateReturn: number;
  endNetWorth: number;
}

interface ForecastYearRow {
  year: string;
  yearLabel: string;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  totalInvestmentReturn: number;
  totalRealEstateReturn: number;
  endNetWorth: number;
  months: ForecastMonthRow[];
}

interface ForecastParams {
  horizonYears: number;
  samplingPeriodMonths: number;
  salaryGrowth: number;
  inflation: number;
  realEstateGrowth: number;
  investmentReturn: number;
  incomeJumpEnabled: boolean;
  incomeJumpPercent: number;
  incomeJumpMonthOffset: number;
  expenseJumpEnabled: boolean;
  expenseJumpPercent: number;
  expenseJumpMonthOffset: number;
  targetNetWorth: number;
}

const FORECAST_SETTING_KEYS: { field: keyof ForecastParams; key: string }[] = [
  { field: 'horizonYears', key: 'forecast_horizonYears' },
  { field: 'samplingPeriodMonths', key: 'forecast_samplingPeriodMonths' },
  { field: 'salaryGrowth', key: 'forecast_salaryGrowth' },
  { field: 'inflation', key: 'forecast_inflation' },
  { field: 'realEstateGrowth', key: 'forecast_realEstateGrowth' },
  { field: 'investmentReturn', key: 'forecast_investmentReturn' },
  { field: 'incomeJumpEnabled', key: 'forecast_incomeJumpEnabled' },
  { field: 'incomeJumpPercent', key: 'forecast_incomeJumpPercent' },
  { field: 'incomeJumpMonthOffset', key: 'forecast_incomeJumpMonthOffset' },
  { field: 'expenseJumpEnabled', key: 'forecast_expenseJumpEnabled' },
  { field: 'expenseJumpPercent', key: 'forecast_expenseJumpPercent' },
  { field: 'expenseJumpMonthOffset', key: 'forecast_expenseJumpMonthOffset' },
  { field: 'targetNetWorth', key: 'forecast_targetNetWorth' },
];

function extractForecastParams(s: AppSettingsValues): ForecastParams {
  return {
    horizonYears: s.forecast_horizonYears,
    samplingPeriodMonths: s.forecast_samplingPeriodMonths,
    salaryGrowth: s.forecast_salaryGrowth,
    inflation: s.forecast_inflation,
    realEstateGrowth: s.forecast_realEstateGrowth,
    investmentReturn: s.forecast_investmentReturn,
    incomeJumpEnabled: s.forecast_incomeJumpEnabled,
    incomeJumpPercent: s.forecast_incomeJumpPercent,
    incomeJumpMonthOffset: s.forecast_incomeJumpMonthOffset,
    expenseJumpEnabled: s.forecast_expenseJumpEnabled,
    expenseJumpPercent: s.forecast_expenseJumpPercent,
    expenseJumpMonthOffset: s.forecast_expenseJumpMonthOffset,
    targetNetWorth: s.forecast_targetNetWorth,
  };
}

export function ForecastTab({
  transactions,
  categories,
  accounts,
  accountTypes,
  metrics,
  formatRoundedAmount,
  compactView,
}: ForecastTabProps) {
  const appSettings = useAppSettings();
  const hasUserModifiedRef = useRef(false);

  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});
  const [driversExpanded, setDriversExpanded] = useState(true);
  const [params, setParams] = useState<ForecastParams>(() => extractForecastParams(appSettings));

  const {
    horizonYears,
    samplingPeriodMonths,
    salaryGrowth,
    inflation,
    realEstateGrowth,
    investmentReturn,
    incomeJumpEnabled,
    incomeJumpPercent,
    incomeJumpMonthOffset,
    expenseJumpEnabled,
    expenseJumpPercent,
    expenseJumpMonthOffset,
    targetNetWorth,
  } = params;

  // Sync from stored settings if they finish loading after initial mount, without dirtying DB
  useEffect(() => {
    if (!appSettings.isLoaded || hasUserModifiedRef.current) return;
    setParams(extractForecastParams(appSettings));
  }, [appSettings]);

  const updateParam = <K extends keyof ForecastParams>(field: K, value: ForecastParams[K]) => {
    hasUserModifiedRef.current = true;
    setParams(prev => ({ ...prev, [field]: value }));
  };

  // Persist forecast preferences only after explicit user interaction
  useEffect(() => {
    if (!hasUserModifiedRef.current) return;

    const dirtyEntries = FORECAST_SETTING_KEYS.filter(({ field, key }) => {
      const existing = appSettings.settings?.find(s => s.key === key);
      return existing?.value !== params[field];
    }).map(({ field, key }) => ({ key, value: params[field], updated_at: Date.now() }));

    if (dirtyEntries.length === 0) return;

    const timer = setTimeout(async () => {
      await db.settings.bulkPut(dirtyEntries);
    }, 400);

    return () => clearTimeout(timer);
  }, [params, appSettings.settings]);

  const toggleYear = (index: string) => {
    setExpandedYears(prev => ({ ...prev, [index]: !prev[index] }));
  };

  const forecastData = useMemo(() => {
    if (!transactions || transactions.length === 0) return null;

    const today = new Date();
    const currentMonthStr = format(today, 'yyyy-MM');

    const { monthlyIncome, monthlyExpenses } = aggregateMonthlyByCategorySign(
      transactions,
      categories,
      true,
      ['OpeningBalance', 'CapitalGains', 'SeverancePay']
    );
    const initialBalances: Record<number, number> = {};
    transactions.forEach(t => {
      initialBalances[t.account_id] = (initialBalances[t.account_id] || 0) + (t.amount || 0);
    });

    let initialRealEstate = 0;
    let initialInvestments = 0;
    let initialCashAndOther = 0;

    accounts?.forEach(acc => {
      if (acc.id === undefined) return;
      const bal = initialBalances[acc.id] || 0;
      const type = accountTypes?.find(t => t.id === acc.account_type_id);
      const icon = type?.icon;

      if (icon === 'Home') {
        initialRealEstate += bal;
      } else if (icon === 'TrendingUp' || icon === 'ArrowUpRight') {
        initialInvestments += bal;
      } else {
        initialCashAndOther += bal;
      }
    });

    const startOfData = Array.from(new Set([...Object.keys(monthlyIncome), ...Object.keys(monthlyExpenses)])).sort()[0] || currentMonthStr;
    const monthsToConsider: string[] = [];
    for (let i = 1; i <= samplingPeriodMonths; i++) {
      const k = format(subMonths(today, i), 'yyyy-MM');
      if (k >= startOfData) {
        monthsToConsider.push(k);
      }
    }
    if (monthsToConsider.length === 0 && (monthlyIncome[currentMonthStr] || monthlyExpenses[currentMonthStr])) {
      monthsToConsider.push(currentMonthStr);
    }
    const divisor = Math.max(1, monthsToConsider.length);
    let totalSampledIncome = 0;
    let totalSampledExpenses = 0;
    monthsToConsider.forEach(k => {
      totalSampledIncome += monthlyIncome[k] || 0;
      totalSampledExpenses += monthlyExpenses[k] || 0;
    });

    const avgMonthlyIncome = totalSampledIncome / divisor;
    const avgMonthlyExpenses = totalSampledExpenses / divisor;

    let targetDate = today;
    const totalMonthsCount = horizonYears * 12;

    const yearlyData: Record<string, ForecastYearRow> = {};

    let currentIncomeBase = avgMonthlyIncome;
    let currentExpensesBase = avgMonthlyExpenses;

    let realEstateBalance = initialRealEstate;
    let investmentBalance = initialInvestments;
    let cashBalance = initialCashAndOther;

    let actualAverageIncome = 0;
    let actualAverageExpenses = 0;
    let actualAverageSavings = 0;
    let totalMonthsSimulated = 0;
    let targetReached: { monthName: string; years: number } | null =
      targetNetWorth > 0 && initialRealEstate + initialInvestments + initialCashAndOther >= targetNetWorth
        ? { monthName: format(today, 'MMM yyyy'), years: 0 }
        : null;

    for (let i = 1; i <= totalMonthsCount; i++) {
      targetDate = addMonths(today, i);
      const yearStr = format(targetDate, 'yyyy');

      if (!yearlyData[yearStr]) {
        yearlyData[yearStr] = {
          year: yearStr,
          yearLabel: yearStr,
          totalIncome: 0,
          totalExpenses: 0,
          totalSavings: 0,
          totalInvestmentReturn: 0,
          totalRealEstateReturn: 0,
          endNetWorth: 0,
          months: [],
        };
      }

      let activeIncomeMonth = currentIncomeBase;
      if (incomeJumpEnabled && i >= incomeJumpMonthOffset) {
        activeIncomeMonth = currentIncomeBase * (1 + incomeJumpPercent / 100);
      }

      let activeExpenseMonth = currentExpensesBase;
      if (expenseJumpEnabled && i >= expenseJumpMonthOffset) {
        activeExpenseMonth = currentExpensesBase * (1 + expenseJumpPercent / 100);
      }

      const monthlySavings = activeIncomeMonth - activeExpenseMonth;

      cashBalance += monthlySavings;

      if (cashBalance < 0 && investmentBalance > 0) {
        const drawAmount = Math.min(Math.abs(cashBalance), investmentBalance);
        investmentBalance -= drawAmount;
        cashBalance += drawAmount;
      }

      const reMonthlyGrowth = realEstateGrowth / 100 / 12;
      const invMonthlyGrowth = investmentReturn / 100 / 12;

      const reMonthlyReturn = realEstateBalance * reMonthlyGrowth;
      const invMonthlyReturn = investmentBalance * invMonthlyGrowth;

      realEstateBalance += reMonthlyReturn;
      investmentBalance += invMonthlyReturn;

      const currentNW = realEstateBalance + investmentBalance + cashBalance;

      if (targetNetWorth > 0 && !targetReached && currentNW >= targetNetWorth) {
        targetReached = {
          monthName: format(targetDate, 'MMM yyyy'),
          years: i / 12,
        };
      }

      yearlyData[yearStr].totalIncome += activeIncomeMonth;
      yearlyData[yearStr].totalExpenses += activeExpenseMonth;
      yearlyData[yearStr].totalSavings += monthlySavings;
      yearlyData[yearStr].totalInvestmentReturn += invMonthlyReturn;
      yearlyData[yearStr].totalRealEstateReturn += reMonthlyReturn;
      yearlyData[yearStr].endNetWorth = currentNW;

      actualAverageIncome += activeIncomeMonth;
      actualAverageExpenses += activeExpenseMonth;
      actualAverageSavings += monthlySavings;
      totalMonthsSimulated++;

      yearlyData[yearStr].months.push({
        monthName: format(targetDate, 'MMM yyyy'),
        income: activeIncomeMonth,
        expenses: activeExpenseMonth,
        savings: monthlySavings,
        investmentReturn: invMonthlyReturn,
        realEstateReturn: reMonthlyReturn,
        endNetWorth: currentNW,
      });

      currentIncomeBase *= 1 + salaryGrowth / 100 / 12;
      currentExpensesBase *= 1 + inflation / 100 / 12;
    }
    const yearlyTableData = Object.values(yearlyData).sort((a, b) => a.year.localeCompare(b.year));

    const hasInvestmentReturns = yearlyTableData.some(r => Math.abs(r.totalInvestmentReturn) > 0.01);
    const hasRealEstateReturns = yearlyTableData.some(r => Math.abs(r.totalRealEstateReturn) > 0.01);

    let nwMin = 0;
    let nwMax = 0;
    let cfMin = 0;
    let cfMax = 0;
    yearlyTableData.forEach(r => {
      nwMin = Math.min(nwMin, r.endNetWorth);
      nwMax = Math.max(nwMax, r.endNetWorth);
      cfMin = Math.min(cfMin, r.totalSavings);
      cfMax = Math.max(cfMax, r.totalIncome, r.totalExpenses, r.totalSavings);
    });

    return {
      yearlyTableData,
      hasInvestmentReturns,
      hasRealEstateReturns,
      netWorthYAxisScale: computeNetWorthYAxisScale(nwMin, nwMax),
      cashFlowYAxisScale: computeNetWorthYAxisScale(cfMin, cfMax),
      cashFlowHasNegative: cfMin < -0.01,
      targetReached,
      avgMonthlyIncome: totalMonthsSimulated > 0 ? actualAverageIncome / totalMonthsSimulated : 0,
      avgMonthlyExpenses: totalMonthsSimulated > 0 ? actualAverageExpenses / totalMonthsSimulated : 0,
      avgMonthlySavings: totalMonthsSimulated > 0 ? actualAverageSavings / totalMonthsSimulated : 0,
    };
  }, [
    transactions,
    categories,
    metrics,
    horizonYears,
    samplingPeriodMonths,
    salaryGrowth,
    inflation,
    realEstateGrowth,
    investmentReturn,
    incomeJumpEnabled,
    incomeJumpPercent,
    incomeJumpMonthOffset,
    expenseJumpEnabled,
    expenseJumpPercent,
    expenseJumpMonthOffset,
    targetNetWorth,
    accounts,
    accountTypes,
  ]);

  if (!forecastData) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Add transactions to generate a financial forecast.
      </div>
    );
  }

  const collapsedSummaryParts = [
    `Horizon: ${horizonYears} ${horizonYears === 1 ? 'yr' : 'yrs'}`,
    `Sampling: ${samplingPeriodMonths} mo`,
    `Salary Growth: ${salaryGrowth}%/yr`,
    `Inflation: ${inflation}%/yr`,
    `Real Estate: ${realEstateGrowth}%/yr`,
    `Investments: ${investmentReturn}%/yr`,
    ...(incomeJumpEnabled
      ? [`Income Jump: ${incomeJumpPercent > 0 ? '+' : ''}${incomeJumpPercent}% in ${incomeJumpMonthOffset} months from now`]
      : []),
    ...(expenseJumpEnabled
      ? [`Expense Jump: ${expenseJumpPercent > 0 ? '+' : ''}${expenseJumpPercent}% in ${expenseJumpMonthOffset} months from now`]
      : []),
    ...(targetNetWorth > 0 ? [`Target: ${formatRoundedAmount(targetNetWorth)}`] : []),
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
        <button
          type="button"
          onClick={() => setDriversExpanded(prev => !prev)}
          aria-expanded={driversExpanded}
          className={cn(
            'w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-4 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer',
            driversExpanded ? 'border-b border-slate-200 dark:border-slate-800 rounded-t-xl' : 'rounded-xl'
          )}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {driversExpanded ? (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Scenario Drivers</h3>
            </div>
            {!driversExpanded && (
              <p className="mt-1 pl-6 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {collapsedSummaryParts.join(' · ')}
              </p>
            )}
          </div>
        </button>

        {driversExpanded && (
          <>
            <div className="p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Horizon (yrs)
                  <TooltipIcon text="The number of years to forecast into the future." />
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="1"
                    max="30"
                    step="1"
                    value={horizonYears}
                    onChange={(e) => updateParam('horizonYears', parseInt(e.target.value, 10))}
                    className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="text-xs font-semibold w-7 text-right">{horizonYears}y</span>
                </div>
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sampling (mo)
                  <TooltipIcon text="Determines how many previous months are averaged to calculate the base monthly income and expenses for the forecast." />
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="1"
                    max="60"
                    step="1"
                    value={samplingPeriodMonths}
                    onChange={(e) => updateParam('samplingPeriodMonths', parseInt(e.target.value, 10))}
                    className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="text-xs font-semibold w-7 text-right">{samplingPeriodMonths}m</span>
                </div>
              </div>
              {[
                { label: 'Salary Growth (%/yr)', field: 'salaryGrowth' as const, value: salaryGrowth },
                { label: 'Inflation (%/yr)', field: 'inflation' as const, value: inflation },
                { label: 'Real Estate (%/yr)', field: 'realEstateGrowth' as const, value: realEstateGrowth },
                { label: 'Investments (%/yr)', field: 'investmentReturn' as const, value: investmentReturn },
              ].map(({ label, field, value }) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={value}
                    onChange={(e) => updateParam(field, parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
                  />
                </div>
              ))}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30 flex flex-col lg:flex-row gap-5 lg:gap-8 items-stretch rounded-b-xl">
              <div className="w-full sm:w-36 shrink-0">
                <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Net Worth
                  <TooltipIcon text="Optional net worth goal to plot as a Target milestone on the projection chart." />
                </label>
                <input
                  type="number"
                  min="0"
                  step="10000"
                  placeholder="e.g. 500000"
                  value={targetNetWorth || ''}
                  onChange={(e) => updateParam('targetNetWorth', Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
                />
              </div>

              <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8 items-stretch lg:pl-8 lg:border-l lg:border-slate-200 dark:lg:border-slate-800">
                {[
                  {
                    label: 'Simulate Income Jump',
                    enabledField: 'incomeJumpEnabled' as const,
                    enabled: incomeJumpEnabled,
                    percentField: 'incomeJumpPercent' as const,
                    percent: incomeJumpPercent,
                    monthField: 'incomeJumpMonthOffset' as const,
                    monthOffset: incomeJumpMonthOffset,
                  },
                  {
                    label: 'Simulate Expense Jump',
                    enabledField: 'expenseJumpEnabled' as const,
                    enabled: expenseJumpEnabled,
                    percentField: 'expenseJumpPercent' as const,
                    percent: expenseJumpPercent,
                    monthField: 'expenseJumpMonthOffset' as const,
                    monthOffset: expenseJumpMonthOffset,
                  },
                ].map((jump, idx) => (
                  <div
                    key={jump.enabledField}
                    className={cn(
                      'min-w-0',
                      idx > 0 && 'md:pl-8 md:border-l md:border-slate-200 dark:md:border-slate-800'
                    )}
                  >
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={jump.enabled}
                        onChange={(e) => updateParam(jump.enabledField, e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      />
                      <span className="font-medium text-xs text-slate-900 dark:text-slate-100">{jump.label}</span>
                    </label>
                    {jump.enabled && (
                      <div className="mt-2 pl-3 border-l-2 border-blue-500 dark:border-blue-500/50 flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                        <div className="flex items-center gap-2 flex-1 min-w-[130px] max-w-[230px]">
                          <input
                            type="range"
                            min="-100"
                            max="300"
                            step="5"
                            value={jump.percent}
                            onChange={(e) => updateParam(jump.percentField, parseInt(e.target.value, 10))}
                            className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                          />
                          <span className="text-xs font-semibold w-10 text-right shrink-0">
                            {jump.percent > 0 ? '+' : ''}
                            {jump.percent}%
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">
                          <span>in</span>
                          <input
                            type="number"
                            min="0"
                            value={jump.monthOffset}
                            onChange={(e) => updateParam(jump.monthField, parseInt(e.target.value, 10) || 0)}
                            className="w-14 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 outline-none focus:ring-2 focus:ring-blue-500/50 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <span>months from now</span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className={cn('grid grid-cols-1 gap-4', targetNetWorth > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3')}>
        <MetricCard title="Avg Projected Monthly Income" value={formatRoundedAmount(forecastData.avgMonthlyIncome)} />
        <MetricCard title="Avg Projected Monthly Expense" value={formatRoundedAmount(forecastData.avgMonthlyExpenses)} />
        <MetricCard title="Avg Projected Monthly Savings" value={formatRoundedAmount(forecastData.avgMonthlySavings)} />
        {targetNetWorth > 0 && (
          <MetricCard
            title="Target Milestone"
            value={
              forecastData.targetReached
                ? forecastData.targetReached.years === 0
                  ? 'Already Reached'
                  : `${forecastData.targetReached.monthName} (${forecastData.targetReached.years.toFixed(1)} yrs)`
                : `Not reached in ${horizonYears} yrs`
            }
            tooltip={`Projected time to reach Target Net Worth of ${formatRoundedAmount(targetNetWorth)}.`}
          />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <h3 className="text-lg font-semibold mb-1 text-slate-900 dark:text-slate-100">End of Year Net Worth</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Projected net worth at each year-end
          </p>
          <div className="h-[340px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={340}>
              <AreaChart data={forecastData.yearlyTableData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="yearLabel" stroke="#64748b" fontSize={12} />
                <YAxis
                  width="auto"
                  domain={forecastData.netWorthYAxisScale.domain}
                  ticks={forecastData.netWorthYAxisScale.ticks}
                  niceTicks="none"
                  stroke="#64748b"
                  fontSize={12}
                  tickFormatter={(val: number) => formatRoundedAmount(val)}
                />
                <Tooltip
                  formatter={(value) => formatRoundedAmount(Number(value ?? 0))}
                  contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '0.5rem' }}
                  itemStyle={{ color: '#f8fafc' }}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="endNetWorth"
                  name="End of Year Net Worth"
                  stroke="#3b82f6"
                  fill="#3b82f6"
                  fillOpacity={0.2}
                  strokeWidth={2}
                  baseValue={0}
                  isAnimationActive={false}
                />
                {targetNetWorth > 0 && (
                  <ReferenceLine
                    y={targetNetWorth}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    strokeWidth={2}
                    label={{ value: `Target: ${formatRoundedAmount(targetNetWorth)}`, position: 'insideTopRight', fill: '#f59e0b', fontSize: 12 }}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <h3 className="text-lg font-semibold mb-1 text-slate-900 dark:text-slate-100">Annual Cash Flow Projection</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Projected yearly income, expenses, and net savings
          </p>
          <div className="h-[340px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={340}>
              <ComposedChart data={forecastData.yearlyTableData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="yearLabel" stroke="#64748b" fontSize={12} />
                <YAxis
                  width="auto"
                  domain={forecastData.cashFlowYAxisScale.domain}
                  ticks={forecastData.cashFlowYAxisScale.ticks}
                  niceTicks="none"
                  stroke="#64748b"
                  fontSize={12}
                  tickFormatter={(val: number) => formatRoundedAmount(val)}
                />
                {forecastData.cashFlowHasNegative && <ReferenceLine y={0} stroke="#64748b" strokeOpacity={0.4} />}
                <Tooltip
                  formatter={(value) => formatRoundedAmount(Number(value ?? 0))}
                  contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '0.5rem' }}
                  itemStyle={{ color: '#f8fafc' }}
                />
                <Legend />
                <Bar
                  dataKey="totalSavings"
                  name="Proj. Net Savings"
                  fill="#3b82f6"
                  fillOpacity={0.75}
                  maxBarSize={28}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="totalIncome"
                  name="Proj. Income"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={forecastData.yearlyTableData.length <= 15 ? { r: 2.5 } : false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="totalExpenses"
                  name="Proj. Expenses"
                  stroke="#ef4444"
                  strokeWidth={2.5}
                  dot={forecastData.yearlyTableData.length <= 15 ? { r: 2.5 } : false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 dark:bg-slate-800/50">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className={cn("px-6 font-semibold", compactView ? "py-1.5" : "py-4")}>Year</th>
                <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>Proj. Income</th>
                <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>Proj. Expenses</th>
                <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>Proj. Net Savings</th>
                {forecastData.hasInvestmentReturns && (
                  <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>Investment Return</th>
                )}
                {forecastData.hasRealEstateReturns && (
                  <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>Real Estate Return</th>
                )}
                <th className={cn("px-6 font-semibold text-right", compactView ? "py-1.5" : "py-4")}>End of Year Net Worth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {forecastData.yearlyTableData.map(row => (
                <React.Fragment key={row.year}>
                  <tr onClick={() => toggleYear(row.year)} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 cursor-pointer">
                    <td className={cn("px-6 text-slate-900 dark:text-slate-100 font-medium flex items-center gap-2", compactView ? "py-1.5" : "py-4")}>
                      {expandedYears[row.year] ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                      {row.yearLabel}
                    </td>
                    <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300", compactView ? "py-1.5" : "py-4")}>
                      {formatRoundedAmount(row.totalIncome)}
                    </td>
                    <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300", compactView ? "py-1.5" : "py-4")}>
                      {formatRoundedAmount(row.totalExpenses)}
                    </td>
                    <td className={cn("px-6 text-right font-medium", row.totalSavings < 0 ? 'text-red-500' : 'text-emerald-500', compactView ? "py-1.5" : "py-4")}>
                      {formatRoundedAmount(row.totalSavings)}
                    </td>
                    {forecastData.hasInvestmentReturns && (
                      <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300", compactView ? "py-1.5" : "py-4")}>
                        {formatRoundedAmount(row.totalInvestmentReturn)}
                      </td>
                    )}
                    {forecastData.hasRealEstateReturns && (
                      <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300", compactView ? "py-1.5" : "py-4")}>
                        {formatRoundedAmount(row.totalRealEstateReturn)}
                      </td>
                    )}
                    <td className={cn("px-6 text-right text-slate-900 dark:text-slate-100 font-bold", compactView ? "py-1.5" : "py-4")}>
                      {formatRoundedAmount(row.endNetWorth)}
                    </td>
                  </tr>
                  {expandedYears[row.year] &&
                    row.months.map((m, mIdx) => (
                      <tr key={`${row.year}-${mIdx}`} className="bg-slate-50/30 dark:bg-slate-800/10 border-t border-slate-100 dark:border-slate-800">
                        <td className={cn("px-6 pl-12 text-slate-600 dark:text-slate-400 text-xs", compactView ? "py-1" : "py-2")}>
                          {m.monthName}
                        </td>
                        <td className={cn("px-6 text-right text-slate-600 dark:text-slate-400 text-xs", compactView ? "py-1" : "py-2")}>
                          {formatRoundedAmount(m.income)}
                        </td>
                        <td className={cn("px-6 text-right text-slate-600 dark:text-slate-400 text-xs", compactView ? "py-1" : "py-2")}>
                          {formatRoundedAmount(m.expenses)}
                        </td>
                        <td className={cn("px-6 text-right text-xs", m.savings < 0 ? 'text-red-400/80' : 'text-emerald-400/80', compactView ? "py-1" : "py-2")}>
                          {formatRoundedAmount(m.savings)}
                        </td>
                        {forecastData.hasInvestmentReturns && (
                          <td className={cn("px-6 text-right text-slate-600 dark:text-slate-400 text-xs", compactView ? "py-1" : "py-2")}>
                            {formatRoundedAmount(m.investmentReturn)}
                          </td>
                        )}
                        {forecastData.hasRealEstateReturns && (
                          <td className={cn("px-6 text-right text-slate-600 dark:text-slate-400 text-xs", compactView ? "py-1" : "py-2")}>
                            {formatRoundedAmount(m.realEstateReturn)}
                          </td>
                        )}
                        <td className={cn("px-6 text-right text-slate-700 dark:text-slate-300 font-medium text-xs", compactView ? "py-1" : "py-2")}>
                          {formatRoundedAmount(m.endNetWorth)}
                        </td>
                      </tr>
                    ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
