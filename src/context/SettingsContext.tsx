import React, { createContext, useContext, useMemo, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Setting } from '../db';
import { resolveTopBarTheme } from '../lib/utils';

export interface AppSettingsValues {
  settings: Setting[] | undefined;
  isLoaded: boolean;
  homeCurrency: string;
  numberFormat: string;
  compactView: boolean;
  darkMode: boolean;
  accentColor: string;
  rawTopBarColor: string | undefined;
  topBarColor: string;
  topBarTextColor: string;
  lastBackup: number | null;
  currentFilePath: string | null;
  hasPassword: boolean;
  isEncryptionEnabled: boolean;
  enableBankingAppId: string;
  hasEnableBankingPrivateKey: boolean;
  forecast_horizonYears: number;
  forecast_samplingPeriodMonths: number;
  forecast_salaryGrowth: number;
  forecast_inflation: number;
  forecast_realEstateGrowth: number;
  forecast_investmentReturn: number;
  forecast_incomeJumpEnabled: boolean;
  forecast_incomeJumpPercent: number;
  forecast_incomeJumpMonthOffset: number;
  forecast_expenseJumpEnabled: boolean;
  forecast_expenseJumpPercent: number;
  forecast_expenseJumpMonthOffset: number;
  forecast_targetNetWorth: number;
  getSetting: <T>(key: string, defaultValue: T) => T;
  updateSetting: (key: string, value: unknown) => Promise<void>;
}

const DEFAULT_CONTEXT_VALUE: AppSettingsValues = {
  settings: undefined,
  isLoaded: false,
  homeCurrency: '€',
  numberFormat: 'space-comma',
  compactView: true,
  darkMode: false,
  accentColor: '#2563eb',
  rawTopBarColor: undefined,
  topBarColor: '#ffffff',
  topBarTextColor: '#0f172a',
  lastBackup: null,
  currentFilePath: null,
  hasPassword: false,
  isEncryptionEnabled: false,
  enableBankingAppId: '',
  hasEnableBankingPrivateKey: false,
  forecast_horizonYears: 5,
  forecast_samplingPeriodMonths: 12,
  forecast_salaryGrowth: 2,
  forecast_inflation: 2,
  forecast_realEstateGrowth: 3,
  forecast_investmentReturn: 5,
  forecast_incomeJumpEnabled: false,
  forecast_incomeJumpPercent: 0,
  forecast_incomeJumpMonthOffset: 12,
  forecast_expenseJumpEnabled: false,
  forecast_expenseJumpPercent: 0,
  forecast_expenseJumpMonthOffset: 12,
  forecast_targetNetWorth: 0,
  getSetting: <T,>(_key: string, defaultValue: T) => defaultValue,
  updateSetting: async (key: string, value: unknown) => {
    await db.settings.put({ key, value, updated_at: Date.now() });
  },
};

const SettingsContext = createContext<AppSettingsValues>(DEFAULT_CONTEXT_VALUE);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const settings = useLiveQuery(() => db.settings.toArray());

  const settingsMap = useMemo(() => {
    const map = new Map<string, unknown>();
    settings?.forEach(s => {
      map.set(s.key, s.value);
    });
    return map;
  }, [settings]);

  const getSetting = useCallback(
    <T,>(key: string, defaultValue: T): T => {
      if (!settings) return defaultValue;
      return settingsMap.has(key) ? (settingsMap.get(key) as T) : defaultValue;
    },
    [settings, settingsMap]
  );

  const updateSetting = useCallback(async (key: string, value: unknown) => {
    await db.settings.put({ key, value, updated_at: Date.now() });
  }, []);

  const value = useMemo<AppSettingsValues>(() => {
    const darkMode = Boolean(getSetting('darkMode', false));
    const rawTopBarColor = getSetting<string | undefined>('topBarColor', undefined);
    const { topBarColor, textColor: topBarTextColor } = resolveTopBarTheme(rawTopBarColor, darkMode);

    return {
      settings,
      isLoaded: settings !== undefined,
      homeCurrency: getSetting('homeCurrency', '€'),
      numberFormat: getSetting('numberFormat', 'space-comma'),
      compactView: getSetting('compactView', true),
      darkMode,
      accentColor: getSetting('accentColor', '#2563eb'),
      rawTopBarColor,
      topBarColor,
      topBarTextColor,
      lastBackup: getSetting<number | null>('lastBackup', null),
      currentFilePath: getSetting<string | null>('currentFilePath', null),
      hasPassword: Boolean(getSetting<string | undefined>('appPasswordHash', undefined)),
      isEncryptionEnabled: Boolean(getSetting('fileEncryptionEnabled', false)),
      enableBankingAppId: getSetting('enableBanking_appId', ''),
      hasEnableBankingPrivateKey: Boolean(getSetting<string | undefined>('enableBanking_privateKey', undefined)),
      forecast_horizonYears: getSetting('forecast_horizonYears', 5),
      forecast_samplingPeriodMonths: getSetting('forecast_samplingPeriodMonths', 12),
      forecast_salaryGrowth: getSetting('forecast_salaryGrowth', 2),
      forecast_inflation: getSetting('forecast_inflation', 2),
      forecast_realEstateGrowth: getSetting('forecast_realEstateGrowth', 3),
      forecast_investmentReturn: getSetting('forecast_investmentReturn', 5),
      forecast_incomeJumpEnabled: getSetting('forecast_incomeJumpEnabled', false),
      forecast_incomeJumpPercent: getSetting('forecast_incomeJumpPercent', 0),
      forecast_incomeJumpMonthOffset: getSetting('forecast_incomeJumpMonthOffset', 12),
      forecast_expenseJumpEnabled: getSetting('forecast_expenseJumpEnabled', false),
      forecast_expenseJumpPercent: getSetting('forecast_expenseJumpPercent', 0),
      forecast_expenseJumpMonthOffset: getSetting('forecast_expenseJumpMonthOffset', 12),
      forecast_targetNetWorth: getSetting('forecast_targetNetWorth', 0),
      getSetting,
      updateSetting,
    };
  }, [settings, getSetting, updateSetting]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useAppSettings(): AppSettingsValues {
  return useContext(SettingsContext);
}
