import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

export interface TabNavItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
}

interface TabNavProps<T extends string> {
  tabs: TabNavItem<T>[];
  activeTab: T;
  onTabChange: (tabId: T) => void;
  className?: string;
}

/**
 * Shared underline-style tab navigation bar with icons.
 */
export function TabNav<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  className,
}: TabNavProps<T>) {
  return (
    <div
      className={cn(
        'flex border-b border-slate-200 dark:border-slate-800 mb-6 overflow-x-auto no-scrollbar',
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2 font-medium text-sm whitespace-nowrap transition-colors',
              isActive
                ? 'border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
