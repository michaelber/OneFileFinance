import { useMemo } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { cn } from '../../lib/utils';
import { ICON_MAP } from '../../constants';
import { calculateCapitalGains } from '../../lib/reportingUtils';
import { REPORT_COLORS } from './ReportingShared';
import type { AccountsTabProps } from './types';

interface AccountDistributionSlice {
  name: string;
  value: number;
  rawBalance: number;
}

interface AccountTypeSlice {
  name: string;
  value: number;
}

interface AccountTableRow {
  id: number | undefined;
  name: string;
  icon: string | undefined;
  amount: number;
  capitalGains: number;
  percentage: number;
}

export function AccountsTab({ transactions, accounts, accountTypes, categories, formatRoundedAmount, compactView }: AccountsTabProps) {
  const accountDistributionData = useMemo((): AccountDistributionSlice[] => {
    if (!transactions || !accounts) return [];

    const balances = accounts
      .filter(acc => !acc.is_archived)
      .map(acc => {
        const balance = transactions
          .filter(t => t.account_id === acc.id)
          .reduce((sum, t) => sum + t.amount, 0);
        return { name: acc.name, value: Math.max(0, balance), rawBalance: balance };
      })
      .filter(a => a.rawBalance !== 0 && a.value > 0);

    const total = balances.reduce((sum, a) => sum + a.value, 0);
    const threshold = total * 0.05;

    let otherValue = 0;
    const filteredBalances = balances.filter(a => {
      if (a.value < threshold) {
        otherValue += a.value;
        return false;
      }
      return true;
    });

    if (otherValue > 0) {
      filteredBalances.push({ name: 'Other', value: otherValue, rawBalance: otherValue });
    }

    return filteredBalances.sort((a, b) => b.value - a.value);
  }, [transactions, accounts]);

  const accountTypeDistributionData = useMemo((): AccountTypeSlice[] => {
    if (!transactions || !accounts || !accountTypes) return [];

    const balancesByType = accountTypes
      .map(type => {
        const typeAccounts = accounts
          .filter(a => a.account_type_id === type.id && !a.is_archived)
          .map(a => a.id)
          .filter((id): id is number => id !== undefined);
        const balance = transactions
          .filter(t => typeAccounts.includes(t.account_id))
          .reduce((sum, t) => sum + t.amount, 0);
        return { name: type.name, value: Math.max(0, balance) };
      })
      .filter(t => t.value > 0);

    const total = balancesByType.reduce((sum, t) => sum + t.value, 0);
    const threshold = total * 0.05;

    let otherValue = 0;
    const filteredBalances = balancesByType.filter(t => {
      if (t.value < threshold) {
        otherValue += t.value;
        return false;
      }
      return true;
    });

    if (otherValue > 0) {
      filteredBalances.push({ name: 'Other', value: otherValue });
    }

    return filteredBalances.sort((a, b) => b.value - a.value);
  }, [transactions, accounts, accountTypes]);

  const accountTableData = useMemo((): { rows: AccountTableRow[]; total: number; totalCapitalGains: number } => {
    if (!transactions || !accounts) return { rows: [], total: 0, totalCapitalGains: 0 };

    const rows = accounts
      .filter(acc => !acc.is_archived)
      .map(acc => {
        const accTxs = transactions.filter(t => t.account_id === acc.id);
        const amount = accTxs.reduce((sum, t) => sum + t.amount, 0);
        const capitalGains = calculateCapitalGains(accTxs, categories || []);
        const accType = accountTypes?.find(at => at.id === acc.account_type_id);
        return { id: acc.id, name: acc.name, icon: accType?.icon, amount, capitalGains };
      })
      .filter(row => row.amount !== 0);

    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    const totalCapitalGains = rows.reduce((sum, r) => sum + r.capitalGains, 0);

    const sortedRows = rows
      .map(r => ({ ...r, percentage: total !== 0 ? (r.amount / total) * 100 : 0 }))
      .sort((a, b) => b.amount - a.amount);

    return { rows: sortedRows, total, totalCapitalGains };
  }, [transactions, accounts, accountTypes, categories]);

  return (
    <div className="space-y-8">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Accounts Overview</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th className={cn("px-6 font-medium", compactView ? "py-1.5" : "py-3")}>Account</th>
                <th className={cn("px-6 font-medium text-right", compactView ? "py-1.5" : "py-3")}>Amount</th>
                <th className={cn("px-6 font-medium text-right", compactView ? "py-1.5" : "py-3")}>% of Total</th>
                <th className={cn("px-6 font-medium text-right", compactView ? "py-1.5" : "py-3")}>Thereof Capital gains</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {accountTableData.rows.map((row, idx) => (
                <tr key={row.id ?? idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer">
                  <td className={cn("px-6 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2", compactView ? "py-1" : "py-4")}>
                    {row.icon && ICON_MAP[row.icon] && <span className="text-slate-500">{ICON_MAP[row.icon]}</span>}
                    {row.name}
                  </td>
                  <td
                    className={cn(
                      "px-6 text-right font-medium",
                      compactView ? "py-1" : "py-4",
                      row.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {formatRoundedAmount(row.amount)}
                  </td>
                  <td className={cn("px-6 text-right text-slate-500 dark:text-slate-400", compactView ? "py-1" : "py-4")}>
                    {row.percentage.toFixed(1)}%
                  </td>
                  <td
                    className={cn(
                      "px-6 text-right",
                      compactView ? "py-1" : "py-4",
                      row.capitalGains < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {formatRoundedAmount(row.capitalGains)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 dark:bg-slate-950 font-semibold">
                <td className={cn("px-6 text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>Total</td>
                <td
                  className={cn(
                    "px-6 text-right",
                    compactView ? "py-1" : "py-4",
                    accountTableData.total < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {formatRoundedAmount(accountTableData.total)}
                </td>
                <td className={cn("px-6 text-right text-slate-900 dark:text-slate-100", compactView ? "py-1" : "py-4")}>
                  100.0%
                </td>
                <td
                  className={cn(
                    "px-6 text-right",
                    compactView ? "py-1" : "py-4",
                    accountTableData.totalCapitalGains < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {formatRoundedAmount(accountTableData.totalCapitalGains)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-lg font-semibold mb-4 text-slate-900 dark:text-slate-100">Account Distribution</h3>
          <div className="h-[400px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={400}>
              <PieChart margin={{ top: 20, right: 40, bottom: 20, left: 40 }}>
                <Pie
                  data={accountDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, value, percent, x, y, textAnchor }) => (
                    <text x={x} y={y} fill="#64748b" textAnchor={textAnchor} dominantBaseline="central" fontSize={12}>
                      <tspan x={x} dy="-0.5em">{name}</tspan>
                      <tspan x={x} dy="1.2em">{formatRoundedAmount(Number(value ?? 0))} ({((percent ?? 0) * 100).toFixed(0)}%)</tspan>
                    </text>
                  )}
                  labelLine={true}
                  isAnimationActive={false}
                >
                  {accountDistributionData.map((_entry, index) => (
                    <Cell key={`cell-${index}`} fill={REPORT_COLORS[index % REPORT_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-lg font-semibold mb-4 text-slate-900 dark:text-slate-100">Asset Allocation</h3>
          <div className="h-[400px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={400}>
              <PieChart margin={{ top: 20, right: 40, bottom: 20, left: 40 }}>
                <Pie
                  data={accountTypeDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, value, percent, x, y, textAnchor }) => (
                    <text x={x} y={y} fill="#64748b" textAnchor={textAnchor} dominantBaseline="central" fontSize={12}>
                      <tspan x={x} dy="-0.5em">{name}</tspan>
                      <tspan x={x} dy="1.2em">{formatRoundedAmount(Number(value ?? 0))} ({((percent ?? 0) * 100).toFixed(0)}%)</tspan>
                    </text>
                  )}
                  labelLine={true}
                  isAnimationActive={false}
                >
                  {accountTypeDistributionData.map((_entry, index) => (
                    <Cell key={`cell-${index}`} fill={REPORT_COLORS[(index + 4) % REPORT_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
