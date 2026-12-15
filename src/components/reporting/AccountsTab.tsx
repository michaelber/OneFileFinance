import { useMemo, useState } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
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
  accountIds: number[];
}

interface AccountTypeSlice {
  name: string;
  value: number;
  accountTypeIds: number[];
}

interface AccountTableRow {
  id: number | undefined;
  name: string;
  icon: string | undefined;
  isLiquid: boolean;
  amount: number;
  capitalGains: number;
  percentage: number;
}

type AccountSortKey = 'name' | 'amount' | 'percentage' | 'capitalGains';

export function AccountsTab({ transactions, accounts, accountTypes, categories, formatRoundedAmount, compactView }: AccountsTabProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: AccountSortKey; direction: 'asc' | 'desc' }>({
    key: 'amount',
    direction: 'desc',
  });

  const handleSort = (key: AccountSortKey) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: key === 'name' ? 'asc' : 'desc' };
    });
  };

  const selectedAccount = useMemo(
    () => (selectedAccountId !== null ? accounts?.find(a => a.id === selectedAccountId) ?? null : null),
    [accounts, selectedAccountId]
  );

  const accountDistributionData = useMemo((): AccountDistributionSlice[] => {
    if (!transactions || !accounts) return [];

    const balances = accounts
      .filter(acc => !acc.is_archived)
      .map(acc => {
        const balance = transactions
          .filter(t => t.account_id === acc.id)
          .reduce((sum, t) => sum + t.amount, 0);
        return {
          name: acc.name,
          value: Math.max(0, balance),
          rawBalance: balance,
          accountIds: acc.id !== undefined ? [acc.id] : [],
        };
      })
      .filter(a => a.rawBalance !== 0 && a.value > 0);

    const total = balances.reduce((sum, a) => sum + a.value, 0);
    const threshold = total * 0.05;

    let otherValue = 0;
    const otherIds: number[] = [];
    const filteredBalances = balances.filter(a => {
      if (a.value < threshold) {
        otherValue += a.value;
        otherIds.push(...a.accountIds);
        return false;
      }
      return true;
    });

    if (otherValue > 0) {
      filteredBalances.push({ name: 'Other', value: otherValue, rawBalance: otherValue, accountIds: otherIds });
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
        return {
          name: type.name,
          value: Math.max(0, balance),
          accountTypeIds: type.id !== undefined ? [type.id] : [],
        };
      })
      .filter(t => t.value > 0);

    const total = balancesByType.reduce((sum, t) => sum + t.value, 0);
    const threshold = total * 0.05;

    let otherValue = 0;
    const otherTypeIds: number[] = [];
    const filteredBalances = balancesByType.filter(t => {
      if (t.value < threshold) {
        otherValue += t.value;
        otherTypeIds.push(...t.accountTypeIds);
        return false;
      }
      return true;
    });

    if (otherValue > 0) {
      filteredBalances.push({ name: 'Other', value: otherValue, accountTypeIds: otherTypeIds });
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
        return { id: acc.id, name: acc.name, icon: accType?.icon, isLiquid: acc.is_liquid, amount, capitalGains };
      })
      .filter(row => row.amount !== 0);

    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    const totalCapitalGains = rows.reduce((sum, r) => sum + r.capitalGains, 0);

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    const sortedRows = rows
      .map(r => ({ ...r, percentage: total !== 0 ? (r.amount / total) * 100 : 0 }))
      .sort((a, b) => {
        const primary =
          sortConfig.key === 'name'
            ? a.name.localeCompare(b.name)
            : a[sortConfig.key] - b[sortConfig.key];
        return primary !== 0 ? primary * dir : a.name.localeCompare(b.name);
      });

    return { rows: sortedRows, total, totalCapitalGains };
  }, [transactions, accounts, accountTypes, categories, sortConfig]);

  const hasSelection = selectedAccountId !== null;
  const isAccountSliceMatch = (slice: AccountDistributionSlice) =>
    selectedAccountId !== null && slice.accountIds.includes(selectedAccountId);
  const isTypeSliceMatch = (slice: AccountTypeSlice) =>
    selectedAccount?.account_type_id !== undefined && slice.accountTypeIds.includes(selectedAccount.account_type_id);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Accounts Overview</h3>
          {selectedAccount && (
            <button
              type="button"
              onClick={() => setSelectedAccountId(null)}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Clear selection ({selectedAccount.name})
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                {(
                  [
                    { key: 'name', label: 'Account', align: 'left', pad: 'px-4' },
                    { key: 'amount', label: 'Amount', align: 'right', pad: 'px-3' },
                    { key: 'percentage', label: '% of Total', align: 'right', pad: 'px-3' },
                    { key: 'capitalGains', label: 'Capital gains', align: 'right', pad: 'px-4' },
                  ] as const
                ).map((col) => {
                  const isActive = sortConfig.key === col.key;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      className={cn(
                        col.pad,
                        'font-medium whitespace-nowrap cursor-pointer select-none group hover:text-slate-700 dark:hover:text-slate-200 transition-colors',
                        col.align === 'right' && 'text-right',
                        compactView ? 'py-1.5' : 'py-3'
                      )}
                    >
                      <span className={cn('inline-flex items-center gap-1', col.align === 'right' && 'justify-end')}>
                        {col.label}
                        {isActive ? (
                          sortConfig.direction === 'asc' ? (
                            <ArrowUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {accountTableData.rows.map((row, idx) => {
                const isSelected = row.id !== undefined && row.id === selectedAccountId;
                return (
                <tr
                  key={row.id ?? idx}
                  onClick={() => {
                    if (row.id === undefined) return;
                    setSelectedAccountId(prev => (prev === row.id ? null : row.id!));
                  }}
                  className={cn(
                    "transition-colors cursor-pointer",
                    isSelected
                      ? "bg-blue-50/80 dark:bg-blue-900/25"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  )}
                >
                  <td className={cn("px-4 font-medium text-slate-900 dark:text-slate-100", compactView ? "py-1.5" : "py-3.5")}>
                    <div className="flex items-center gap-2 min-w-0">
                      {row.icon && ICON_MAP[row.icon] && <span className="text-slate-500 shrink-0">{ICON_MAP[row.icon]}</span>}
                      <span className="truncate">{row.name}</span>
                      {row.isLiquid && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 shrink-0">
                          Liquid
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className={cn(
                      "px-3 text-right font-medium whitespace-nowrap",
                      compactView ? "py-1.5" : "py-3.5",
                      row.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {formatRoundedAmount(row.amount)}
                  </td>
                  <td className={cn("px-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap", compactView ? "py-1.5" : "py-3.5")}>
                    {row.percentage.toFixed(1)}%
                  </td>
                  <td
                    className={cn(
                      "px-4 text-right whitespace-nowrap",
                      compactView ? "py-1.5" : "py-3.5",
                      row.capitalGains < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {formatRoundedAmount(row.capitalGains)}
                  </td>
                </tr>
                );
              })}
              <tr
                onClick={() => setSelectedAccountId(null)}
                className="bg-slate-50 dark:bg-slate-950 font-semibold cursor-pointer"
              >
                <td className={cn("px-4 text-slate-900 dark:text-slate-100", compactView ? "py-1.5" : "py-3.5")}>Total</td>
                <td
                  className={cn(
                    "px-3 text-right whitespace-nowrap",
                    compactView ? "py-1.5" : "py-3.5",
                    accountTableData.total < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {formatRoundedAmount(accountTableData.total)}
                </td>
                <td className={cn("px-3 text-right text-slate-900 dark:text-slate-100 whitespace-nowrap", compactView ? "py-1.5" : "py-3.5")}>
                  100.0%
                </td>
                <td
                  className={cn(
                    "px-4 text-right whitespace-nowrap",
                    compactView ? "py-1.5" : "py-3.5",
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

      <div className="grid grid-cols-1 gap-6">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-lg font-semibold mb-3 text-slate-900 dark:text-slate-100">Account Distribution</h3>
          <div className="h-[300px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={300}>
              <PieChart margin={{ top: 16, right: 32, bottom: 16, left: 32 }}>
                <Pie
                  data={accountDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={78}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, value, percent, x, y, textAnchor, index }) => {
                    const entry = index !== undefined ? accountDistributionData[index] : undefined;
                    const matched = entry ? isAccountSliceMatch(entry) : false;
                    return (
                      <text
                        x={x}
                        y={y}
                        fill={matched ? '#2563eb' : '#64748b'}
                        fontWeight={matched ? 700 : 400}
                        opacity={hasSelection && !matched ? 0.35 : 1}
                        textAnchor={textAnchor}
                        dominantBaseline="central"
                        fontSize={12}
                      >
                        <tspan x={x} dy="-0.5em">{name}</tspan>
                        <tspan x={x} dy="1.2em">{formatRoundedAmount(Number(value ?? 0))} ({((percent ?? 0) * 100).toFixed(0)}%)</tspan>
                      </text>
                    );
                  }}
                  labelLine={true}
                  isAnimationActive={false}
                >
                  {accountDistributionData.map((entry, index) => {
                    const matched = isAccountSliceMatch(entry);
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={REPORT_COLORS[index % REPORT_COLORS.length]}
                        fillOpacity={hasSelection && !matched ? 0.2 : 1}
                        stroke={matched ? '#2563eb' : undefined}
                        strokeWidth={matched ? 2.5 : undefined}
                      />
                    );
                  })}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-lg font-semibold mb-3 text-slate-900 dark:text-slate-100">Asset Allocation</h3>
          <div className="h-[300px] w-full min-w-0">
            <ResponsiveContainer width="99%" height={300}>
              <PieChart margin={{ top: 16, right: 32, bottom: 16, left: 32 }}>
                <Pie
                  data={accountTypeDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={78}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, value, percent, x, y, textAnchor, index }) => {
                    const entry = index !== undefined ? accountTypeDistributionData[index] : undefined;
                    const matched = entry ? isTypeSliceMatch(entry) : false;
                    return (
                      <text
                        x={x}
                        y={y}
                        fill={matched ? '#2563eb' : '#64748b'}
                        fontWeight={matched ? 700 : 400}
                        opacity={hasSelection && !matched ? 0.35 : 1}
                        textAnchor={textAnchor}
                        dominantBaseline="central"
                        fontSize={12}
                      >
                        <tspan x={x} dy="-0.5em">{name}</tspan>
                        <tspan x={x} dy="1.2em">{formatRoundedAmount(Number(value ?? 0))} ({((percent ?? 0) * 100).toFixed(0)}%)</tspan>
                      </text>
                    );
                  }}
                  labelLine={true}
                  isAnimationActive={false}
                >
                  {accountTypeDistributionData.map((entry, index) => {
                    const matched = isTypeSliceMatch(entry);
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={REPORT_COLORS[(index + 4) % REPORT_COLORS.length]}
                        fillOpacity={hasSelection && !matched ? 0.2 : 1}
                        stroke={matched ? '#2563eb' : undefined}
                        strokeWidth={matched ? 2.5 : undefined}
                      />
                    );
                  })}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
