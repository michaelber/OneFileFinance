import React, { useMemo, useState, useEffect } from 'react';
import { format, subMonths, addMonths } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { db } from '../../db';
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

export function ForecastTab({
  transactions,
  categories,
  accounts,
  accountTypes,
  metrics,
  formatRoundedAmount,
  settings,
  compactView,
}: ForecastTabProps) {
  const getSetting = <T,>(key: string, defaultValue: T): T => {
    if (!settings) return defaultValue;
    const s = settings.find(item => item.key === key);
    return s !== undefined ? (s.value as T) : defaultValue;
  };

  const [horizonYears, setHorizonYears] = useState<number>(getSetting('forecast_horizonYears', 5));
  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});
  const [samplingPeriodMonths, setSamplingPeriodMonths] = useState<number>(getSetting('forecast_samplingPeriodMonths', 12));

  const [salaryGrowth, setSalaryGrowth] = useState<number>(getSetting('forecast_salaryGrowth', 2));
  const [inflation, setInflation] = useState<number>(getSetting('forecast_inflation', 2));
  const [realEstateGrowth, setRealEstateGrowth] = useState<number>(getSetting('forecast_realEstateGrowth', 3));
  const [investmentReturn, setInvestmentReturn] = useState<number>(getSetting('forecast_investmentReturn', 5));

  const [incomeJumpEnabled, setIncomeJumpEnabled] = useState<boolean>(getSetting('forecast_incomeJumpEnabled', false));
  const [incomeJumpPercent, setIncomeJumpPercent] = useState<number>(getSetting('forecast_incomeJumpPercent', 0));
  const [incomeJumpMonthOffset, setIncomeJumpMonthOffset] = useState<number>(getSetting('forecast_incomeJumpMonthOffset', 12));

  const [expenseJumpEnabled, setExpenseJumpEnabled] = useState<boolean>(getSetting('forecast_expenseJumpEnabled', false));
  const [expenseJumpPercent, setExpenseJumpPercent] = useState<number>(getSetting('forecast_expenseJumpPercent', 0));
  const [expenseJumpMonthOffset, setExpenseJumpMonthOffset] = useState<number>(getSetting('forecast_expenseJumpMonthOffset', 12));

  useEffect(() => {
    const entries: [string, number | boolean][] = [
      ['forecast_horizonYears', horizonYears],
      ['forecast_samplingPeriodMonths', samplingPeriodMonths],
      ['forecast_salaryGrowth', salaryGrowth],
      ['forecast_inflation', inflation],
      ['forecast_realEstateGrowth', realEstateGrowth],
      ['forecast_investmentReturn', investmentReturn],
      ['forecast_incomeJumpEnabled', incomeJumpEnabled],
      ['forecast_incomeJumpPercent', incomeJumpPercent],
      ['forecast_incomeJumpMonthOffset', incomeJumpMonthOffset],
      ['forecast_expenseJumpEnabled', expenseJumpEnabled],
      ['forecast_expenseJumpPercent', expenseJumpPercent],
      ['forecast_expenseJumpMonthOffset', expenseJumpMonthOffset],
    ];

    const dirtyEntries = entries.filter(([key, val]) => {
      const existing = settings?.find(s => s.key === key);
      return existing?.value !== val;
    });

    if (dirtyEntries.length === 0) return;

    const timer = setTimeout(async () => {
      await db.transaction('rw', db.settings, async () => {
        for (const [key, value] of dirtyEntries) {
          await db.settings.put({ key, value, updated_at: Date.now() });
        }
      });
    }, 400);

    return () => clearTimeout(timer);
  }, [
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
    settings,
  ]);

  const toggleYear = (index: string) => {
    setExpandedYears(prev => ({ ...prev, [index]: !prev[index] }));
  };

  const forecastData = useMemo(() => {
    if (!transactions || transactions.length === 0) return null;

    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');
    const currentMonthStr = format(today, 'yyyy-MM');

    const excludedFromForecastCatIds = new Set(
      categories
        ?.filter(c => c.icon !== undefined && ['OpeningBalance', 'SeverancePay', 'CapitalGains'].includes(c.icon))
        .map(c => c.id)
        .filter((id): id is number => id !== undefined) || []
    );

    const monthlyIncome: Record<string, number> = {};
    const monthlyExpenses: Record<string, number> = {};
    const initialBalances: Record<number, number> = {};
    const monthlyCategoryTotals: Record<string, Record<string, number>> = {};

    transactions.forEach(t => {
      initialBalances[t.account_id] = (initialBalances[t.account_id] || 0) + (t.amount || 0);

      if (t.date > todayStr) return;
      if (t.category_id && excludedFromForecastCatIds.has(t.category_id)) return;

      const monthKey = t.date.substring(0, 7);
      const catId = t.category_id !== undefined ? String(t.category_id) : 'unassigned';

      if (!monthlyCategoryTotals[monthKey]) monthlyCategoryTotals[monthKey] = {};
      monthlyCategoryTotals[monthKey][catId] = (monthlyCategoryTotals[monthKey][catId] || 0) + t.amount;
    });

    Object.entries(monthlyCategoryTotals).forEach(([monthKey, cats]) => {
      Object.values(cats).forEach(amount => {
        if (amount > 0) {
          monthlyIncome[monthKey] = (monthlyIncome[monthKey] || 0) + amount;
        } else if (amount < 0) {
          monthlyExpenses[monthKey] = (monthlyExpenses[monthKey] || 0) + Math.abs(amount);
        }
      });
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

    return {
      yearlyTableData,
      hasInvestmentReturns,
      hasRealEstateReturns,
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

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 rounded-t-xl">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Scenario Drivers</h3>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6">
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Horizon (Years)
              <TooltipIcon text="The number of years to forecast into the future." />
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">1</span>
              <input
                type="range"
                min="1"
                max="30"
                step="1"
                value={horizonYears}
                onChange={(e) => setHorizonYears(parseInt(e.target.value, 10))}
                className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <span className="text-sm font-semibold w-6 text-right">{horizonYears}</span>
            </div>
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Sampling (Months)
              <TooltipIcon text="Determines how many previous months are averaged to calculate the base monthly income and expenses for the forecast." />
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">1</span>
              <input
                type="range"
                min="1"
                max="60"
                step="1"
                value={samplingPeriodMonths}
                onChange={(e) => setSamplingPeriodMonths(parseInt(e.target.value, 10))}
                className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <span className="text-sm font-semibold w-6 text-right">{samplingPeriodMonths}</span>
            </div>
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Salary Growth (%/yr)
            </label>
            <input
              type="number"
              step="0.1"
              value={salaryGrowth}
              onChange={(e) => setSalaryGrowth(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Inflation/Expenses (%/yr)
            </label>
            <input
              type="number"
              step="0.1"
              value={inflation}
              onChange={(e) => setInflation(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Real Estate Return (%/yr)
            </label>
            <input
              type="number"
              step="0.1"
              value={realEstateGrowth}
              onChange={(e) => setRealEstateGrowth(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Investments Return (%/yr)
            </label>
            <input
              type="number"
              step="0.1"
              value={investmentReturn}
              onChange={(e) => setInvestmentReturn(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
            />
          </div>
        </div>

        <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
          <label className="flex items-center gap-2 cursor-pointer mb-4">
            <input
              type="checkbox"
              checked={incomeJumpEnabled}
              onChange={(e) => setIncomeJumpEnabled(e.target.checked)}
              className="rounded text-blue-600 focus:ring-blue-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
            />
            <span className="font-medium text-sm text-slate-900 dark:text-slate-100">Simulate Income Jump</span>
          </label>

          {incomeJumpEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pl-6 border-l-2 border-blue-500 dark:border-blue-500/50 ml-1 mb-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Income Jump Percentage (%)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="-100"
                    max="300"
                    step="5"
                    value={incomeJumpPercent}
                    onChange={(e) => setIncomeJumpPercent(parseInt(e.target.value, 10))}
                    className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="text-sm font-semibold w-12 text-right">
                    {incomeJumpPercent > 0 ? '+' : ''}
                    {incomeJumpPercent}%
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Months until jump occurs</label>
                <input
                  type="number"
                  min="0"
                  value={incomeJumpMonthOffset}
                  onChange={(e) => setIncomeJumpMonthOffset(parseInt(e.target.value, 10) || 0)}
                  className="w-full sm:w-32 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer mb-4">
            <input
              type="checkbox"
              checked={expenseJumpEnabled}
              onChange={(e) => setExpenseJumpEnabled(e.target.checked)}
              className="rounded text-blue-600 focus:ring-blue-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
            />
            <span className="font-medium text-sm text-slate-900 dark:text-slate-100">Simulate Expense Jump</span>
          </label>

          {expenseJumpEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pl-6 border-l-2 border-blue-500 dark:border-blue-500/50 ml-1">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Expense Jump Percentage (%)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="-100"
                    max="300"
                    step="5"
                    value={expenseJumpPercent}
                    onChange={(e) => setExpenseJumpPercent(parseInt(e.target.value, 10))}
                    className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="text-sm font-semibold w-12 text-right">
                    {expenseJumpPercent > 0 ? '+' : ''}
                    {expenseJumpPercent}%
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Months until jump occurs</label>
                <input
                  type="number"
                  min="0"
                  value={expenseJumpMonthOffset}
                  onChange={(e) => setExpenseJumpMonthOffset(parseInt(e.target.value, 10) || 0)}
                  className="w-full sm:w-32 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/50 text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard title="Avg Projected Monthly Income" value={formatRoundedAmount(forecastData.avgMonthlyIncome)} />
        <MetricCard title="Avg Projected Monthly Expense" value={formatRoundedAmount(forecastData.avgMonthlyExpenses)} />
        <MetricCard title="Avg Projected Monthly Savings" value={formatRoundedAmount(forecastData.avgMonthlySavings)} />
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
