import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Account, type AccountType } from '../db';
import { 
  ChevronDown,
  LayoutDashboard,
  Settings,
  MoreHorizontal,
  HelpCircle,
  Calendar,
  Upload,
  BarChart3
} from 'lucide-react';
import { cn } from '../lib/utils';
import { ICON_MAP } from '../constants';
import { formatAmount } from '../lib/formatters';
import { useAppSettings } from '../context/SettingsContext';

interface TopBarProps {
  selectedAccountId?: number;
  onSelectAccount: (id?: number) => void;
  onSettingsClick: () => void;
  onRecurringClick: () => void;
  onImportClick: () => void;
  onReportingClick: () => void;
  activeView: 'dashboard' | 'settings' | 'recurring' | 'import' | 'reporting' | 'banking-sync';
}

function AccountIcon({ typeId, types }: { typeId: number, types: AccountType[] }) {
  const type = types.find(t => t.id === typeId);
  if (!type || !type.icon || !ICON_MAP[type.icon]) {
    return <HelpCircle className="w-4 h-4" />;
  }
  return ICON_MAP[type.icon];
}

export function TopBar({ selectedAccountId, onSelectAccount, onSettingsClick, onRecurringClick, onImportClick, onReportingClick, activeView }: TopBarProps) {
  const accounts = useLiveQuery(() => db.accounts.toArray());
  const accountTypes = useLiveQuery(() => db.account_types.toArray()) || [];
  const { homeCurrency, numberFormat } = useAppSettings();
  const balanceSummary = useLiveQuery(async () => {
    const byAccount = new Map<number, number>();
    let total = 0;
    await db.transactions.each(t => {
      total += t.amount;
      byAccount.set(t.account_id, (byAccount.get(t.account_id) || 0) + t.amount);
    });
    return { byAccount, total };
  });
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const activeAccounts = accounts?.filter(a => !a.is_archived).sort((a, b) => (a.order || 0) - (b.order || 0)) || [];
  const topBarAccounts = activeAccounts.filter(a => a.show_in_top_bar);
  const moreAccounts = activeAccounts.filter(a => !a.show_in_top_bar);

  const formatBalance = (amount: number) => formatAmount(amount, homeCurrency, numberFormat);

  return (
    <div 
      className="h-16 bg-topbar border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30 shadow-sm transition-colors duration-300"
      style={{ color: 'var(--top-bar-text-color, inherit)' }}
    >
      <div className="flex items-center gap-2 mr-8">
        <img src="favicon.svg" alt="OneFileFinance Logo" className="w-8 h-8" />
        <span className="font-bold text-lg tracking-tight hidden sm:block">OneFileFinance</span>
      </div>

      <div className="flex-1 flex items-center gap-1 min-w-0 h-full overflow-visible">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-2 h-full overflow-y-visible">
          <button
            onClick={() => onSelectAccount(undefined)}
            title={`All Accounts (${formatBalance(balanceSummary?.total ?? 0)})`}
            className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap",
              (!selectedAccountId && activeView === 'dashboard')
                ? "bg-accent text-white shadow-md shadow-accent/20" 
                : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <LayoutDashboard className="w-4 h-4" />
            All
          </button>

          {topBarAccounts.map(account => {
            const bal = account.id !== undefined ? (balanceSummary?.byAccount.get(account.id) ?? 0) : 0;
            return (
              <button
                key={account.id}
                onClick={() => onSelectAccount(account.id)}
                title={`${account.name} (${formatBalance(bal)})`}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap",
                  (selectedAccountId === account.id && activeView === 'dashboard')
                    ? "bg-accent text-white shadow-md shadow-accent/20" 
                    : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                )}
              >
                <AccountIcon typeId={account.account_type_id} types={accountTypes} />
                {account.name}
              </button>
            );
          })}
        </div>

        {moreAccounts.length > 0 && (
          <div className="relative ml-1">
            <button
              onClick={() => setIsMoreOpen(!isMoreOpen)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap",
                (moreAccounts.some(a => a.id === selectedAccountId) && activeView === 'dashboard')
                  ? "bg-accent text-white shadow-md shadow-accent/20"
                  : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
              )}
            >
              <MoreHorizontal className="w-4 h-4" />
              More
              <ChevronDown className={cn("w-3 h-3 transition-transform", isMoreOpen && "rotate-180")} />
            </button>

            {isMoreOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setIsMoreOpen(false)}
                />
                <div className="absolute top-full right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 py-2 overflow-hidden">
                  {moreAccounts.map(account => {
                    const bal = account.id !== undefined ? (balanceSummary?.byAccount.get(account.id) ?? 0) : 0;
                    return (
                      <button
                        key={account.id}
                        onClick={() => {
                          onSelectAccount(account.id);
                          setIsMoreOpen(false);
                        }}
                        title={`${account.name} (${formatBalance(bal)})`}
                        className={cn(
                          "w-full flex items-center justify-between gap-3 px-4 py-2 text-sm font-medium text-left transition-colors",
                          (selectedAccountId === account.id && activeView === 'dashboard')
                            ? "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400" 
                            : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-slate-400 shrink-0">
                            <AccountIcon typeId={account.account_type_id} types={accountTypes} />
                          </span>
                          <span className="truncate">{account.name}</span>
                        </div>
                        <span
                          className={cn(
                            "text-xs font-mono tabular-nums shrink-0",
                            bal < 0 ? "text-rose-500 dark:text-rose-400" : bal > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                          )}
                        >
                          {formatBalance(bal)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 ml-4">
        <button 
          onClick={onReportingClick}
          className={cn(
            "p-2 rounded-full transition-all",
            activeView === 'reporting' 
              ? "bg-accent text-white shadow-sm" 
              : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
          )}
          title="Reports"
        >
          <BarChart3 className="w-5 h-5" />
        </button>
        <button 
          onClick={onImportClick}
          className={cn(
            "p-2 rounded-full transition-all",
            activeView === 'import' 
              ? "bg-accent text-white shadow-sm" 
              : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
          )}
          title="Import Transactions"
        >
          <Upload className="w-5 h-5" />
        </button>
        <button 
          onClick={onRecurringClick}
          className={cn(
            "p-2 rounded-full transition-all",
            activeView === 'recurring' 
              ? "bg-accent text-white shadow-sm" 
              : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
          )}
          title="Recurring Transactions"
        >
          <Calendar className="w-5 h-5" />
        </button>
        <button 
          onClick={onSettingsClick}
          className={cn(
            "p-2 rounded-full transition-all",
            activeView === 'settings' 
              ? "bg-accent text-white shadow-sm" 
              : "opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
          )}
          title="Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
