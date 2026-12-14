import React from 'react';
import { Eye } from 'lucide-react';
import type { Setting } from '../../db';
import {
  cn,
  DEFAULT_DARK_TOP_BAR_COLOR,
  DEFAULT_LIGHT_TOP_BAR_COLOR,
  getColorLuminance,
  resolveTopBarTheme,
} from '../../lib/utils';

const ACCENT_PALETTE = [
  '#2563eb', '#3b82f6', '#0ea5e9', '#06b6d4', '#10b981',
  '#22c55e', '#84cc16', '#eab308', '#f59e0b', '#f97316',
  '#ef4444', '#f43f5e', '#ec4899', '#d946ef', '#a855f7',
  '#8b5cf6', '#6366f1', '#64748b', '#475569', '#0f172a',
];

const DARK_TOP_BAR_PALETTE = ['#0f172a', '#1e293b', '#334155', '#475569', '#64748b', '#000000', '#111827', '#1f2937', '#374151', '#4b5563'];
const LIGHT_TOP_BAR_PALETTE = ['#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#fef2f2', '#fff7ed', '#f0fdf4', '#f0f9ff', '#f5f3ff', '#fdf2f8', '#fff1f2', '#fafaf9'];

export function UiSettingsSection({
  settings,
  updateSetting,
}: {
  settings?: Setting[];
  updateSetting: (key: string, value: unknown) => Promise<void>;
}) {
  const accentColor = settings?.find(s => s.key === 'accentColor')?.value || '#2563eb';
  const darkMode = Boolean(settings?.find(s => s.key === 'darkMode')?.value);
  const { topBarColor } = resolveTopBarTheme(settings?.find(s => s.key === 'topBarColor')?.value, darkMode);
  const homeCurrency = settings?.find(s => s.key === 'homeCurrency')?.value || '€';
  const compactView = settings?.find(s => s.key === 'compactView')?.value ?? true;
  const numberFormat = settings?.find(s => s.key === 'numberFormat')?.value || 'space-comma';

  return (
    <section className="animate-fade-in max-w-2xl">
      <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-6 flex items-center gap-2">
        <Eye className="w-5 h-5 text-accent" />
        UI / Display Settings
      </h2>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="p-6 space-y-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Compact View</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">Make transaction view narrower to fit more transactions on screen</p>
            </div>
            <label className="flex items-center gap-3 cursor-pointer group">
              <div
                onClick={() => updateSetting('compactView', !compactView)}
                className={cn("w-10 h-5 rounded-full transition-colors relative", compactView ? "bg-accent" : "bg-slate-300 dark:bg-slate-700")}
              >
                <div className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", compactView ? "left-6" : "left-1")} />
              </div>
            </label>
          </div>

          <div className="pt-8 border-t border-slate-100 dark:border-slate-800 space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Home Currency</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">The default currency used for all accounts</p>
              </div>
              <select
                value={homeCurrency}
                onChange={(e) => updateSetting('homeCurrency', e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/20 transition-all dark:text-slate-100"
              >
                <option value="€">€ (Euro)</option>
                <option value="$">$ (US Dollar)</option>
                <option value="£">£ (British Pound)</option>
                <option value="¥">¥ (Japanese Yen)</option>
                <option value="CHF">CHF (Swiss Franc)</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-8 border-t border-slate-100 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Number Format</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">How amounts are displayed</p>
              </div>
              <select
                value={numberFormat}
                onChange={(e) => updateSetting('numberFormat', e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/20 transition-all dark:text-slate-100"
              >
                <option value="default">Default ($1,000.00)</option>
                <option value="space-comma">Space &amp; Comma (1 000,00 €)</option>
              </select>
            </div>
          </div>

          <div className="pt-8 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Dark Mode</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">Switch between light and dark theme</p>
              </div>
              <label className="flex items-center gap-3 cursor-pointer group">
                <div
                  onClick={async () => {
                    const nextDarkMode = !darkMode;
                    await updateSetting('darkMode', nextDarkMode);
                    if (nextDarkMode && getColorLuminance(topBarColor) > 0.5) {
                      await updateSetting('topBarColor', DEFAULT_DARK_TOP_BAR_COLOR);
                    } else if (!nextDarkMode && getColorLuminance(topBarColor) <= 0.5) {
                      await updateSetting('topBarColor', DEFAULT_LIGHT_TOP_BAR_COLOR);
                    }
                  }}
                  className={cn("w-10 h-5 rounded-full transition-colors relative", darkMode ? "bg-accent" : "bg-slate-300 dark:bg-slate-700")}
                >
                  <div className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", darkMode ? "left-6" : "left-1")} />
                </div>
              </label>
            </div>
          </div>

          <div className="pt-8 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Accent Color</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">Used for buttons, active states, and highlights</p>
              </div>
              <label className="relative flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                <div className="w-4 h-4 rounded-full border border-slate-200 dark:border-slate-700 shadow-sm" style={{ backgroundColor: accentColor }} />
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400 uppercase">{accentColor}</span>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => updateSetting('accentColor', e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
              {ACCENT_PALETTE.map(color => (
                <button
                  key={color}
                  onClick={() => updateSetting('accentColor', color)}
                  className={cn(
                    "h-8 rounded-lg border-2 transition-all",
                    accentColor.toLowerCase() === color.toLowerCase()
                      ? (darkMode ? "border-white" : "border-slate-900") + " scale-110 shadow-md"
                      : "border-transparent hover:scale-105"
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div className="pt-8 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Top Bar Background</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">The background color of the navigation bar</p>
              </div>
              <label className="relative flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                <div className="w-4 h-4 rounded-full border border-slate-200 dark:border-slate-700 shadow-sm" style={{ backgroundColor: topBarColor }} />
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400 uppercase">{topBarColor}</span>
                <input
                  type="color"
                  value={topBarColor}
                  onChange={(e) => updateSetting('topBarColor', e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
              {(darkMode ? DARK_TOP_BAR_PALETTE : LIGHT_TOP_BAR_PALETTE).map(color => (
                <button
                  key={color}
                  onClick={() => updateSetting('topBarColor', color)}
                  className={cn(
                    "h-8 rounded-lg border-2 transition-all",
                    topBarColor.toLowerCase() === color.toLowerCase()
                      ? (darkMode ? "border-white" : "border-slate-900") + " scale-110 shadow-md"
                      : "border-transparent hover:scale-105"
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
