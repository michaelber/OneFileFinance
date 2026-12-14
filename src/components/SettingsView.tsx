import { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet, Tag, Zap, Eye, Download, Landmark, LayoutDashboard } from 'lucide-react';
import { db } from '../db';
import { cn } from '../lib/utils';
import { AccountTable } from './settings/AccountTable';
import { AccountTypeTable } from './settings/AccountTypeTable';
import { CategoryTable } from './settings/CategoryTable';
import { AutomationSettings } from './settings/AutomationSettings';
import { UiSettingsSection } from './settings/UiSettingsSection';
import { DataSecuritySection } from './settings/DataSecuritySection';
import { BankingSettingsSection } from './settings/BankingSettingsSection';

export type SettingsTabId = 'accounts' | 'categories' | 'automation' | 'ui' | 'data' | 'banking';

export function SettingsView({
  currentFilePath,
  sessionPassword,
  onSessionPasswordChange,
  onOpen,
  onSave,
  onSaveAs,
  onClearData,
  initialTab = 'accounts',
}: {
  currentFilePath?: string | null;
  sessionPassword?: string | null;
  onSessionPasswordChange?: (password: string | null) => void;
  onOpen?: () => void;
  onSave?: () => void;
  onSaveAs?: () => void;
  onClearData?: () => void;
  initialTab?: SettingsTabId;
} = {}) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const settings = useLiveQuery(() => db.settings.toArray());

  const updateSetting = async (key: string, value: unknown) => {
    await db.settings.put({ key, value, updated_at: Date.now() });
  };

  const tabs: { id: SettingsTabId; label: string; icon: typeof Wallet }[] = [
    { id: 'accounts', label: 'Accounts', icon: Wallet },
    { id: 'categories', label: 'Categories', icon: Tag },
    { id: 'automation', label: 'Automation', icon: Zap },
    { id: 'ui', label: 'UI / Display', icon: Eye },
    { id: 'data', label: 'Data Management', icon: Download },
    { id: 'banking', label: 'Banking API', icon: Landmark },
  ];

  return (
    <div className="max-w-6xl mx-auto py-8 px-6">
      <div className="flex gap-1 mb-8 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl w-fit overflow-x-auto no-scrollbar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
              activeTab === tab.id
                ? "bg-white dark:bg-slate-800 text-accent shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50"
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {activeTab === 'accounts' && (
          <section className="animate-fade-in space-y-8">
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-accent" />
                  Manage Accounts
                </h2>
              </div>
              <AccountTable />
            </div>

            <div className="pt-8 border-t border-slate-100 dark:border-slate-800">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-6">
                <LayoutDashboard className="w-5 h-5 text-accent" />
                Account Types
              </h2>
              <AccountTypeTable />
            </div>
          </section>
        )}

        {activeTab === 'categories' && (
          <section className="animate-fade-in max-w-2xl">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-6 flex items-center gap-2">
              <Tag className="w-5 h-5 text-accent" />
              Categories
            </h2>
            <CategoryTable />
          </section>
        )}

        {activeTab === 'automation' && (
          <section className="animate-fade-in">
            <AutomationSettings />
          </section>
        )}

        {activeTab === 'ui' && <UiSettingsSection settings={settings} updateSetting={updateSetting} />}

        {activeTab === 'data' && (
          <DataSecuritySection
            settings={settings}
            updateSetting={updateSetting}
            currentFilePath={currentFilePath}
            sessionPassword={sessionPassword}
            onSessionPasswordChange={onSessionPasswordChange}
            onOpen={onOpen}
            onSave={onSave}
            onSaveAs={onSaveAs}
            onClearData={onClearData}
          />
        )}

        {activeTab === 'banking' && <BankingSettingsSection sessionPassword={sessionPassword} />}
      </div>
    </div>
  );
}
