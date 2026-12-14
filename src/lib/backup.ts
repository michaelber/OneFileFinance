import { db } from '../db';
import { importInto } from 'dexie-export-import';
import { format } from 'date-fns';
import { encryptData, decryptData } from './crypto';

export const OFF_UNSAVED_KEY = 'onefilefinance_unsaved_local';

const ALLOWED_STATIC_SETTINGS_KEYS = new Set([
  'accentColor',
  'topBarColor',
  'homeCurrency',
  'darkMode',
  'compactView',
  'numberFormat',
  'appPasswordHash',
  'appPasswordSalt',
  'fileEncryptionEnabled',
  'enableBanking_appId',
  'enableBanking_privateKey',
]);

const ENTITY_TABLES = [
  'transactions',
  'accounts',
  'categories',
  'category_rules',
  'account_types',
  'recurring_transactions',
] as const;

type EntityTableName = (typeof ENTITY_TABLES)[number];

function isAllowedSettingKey(key: string): boolean {
  return (
    ALLOWED_STATIC_SETTINGS_KEYS.has(key) ||
    key.startsWith('importMapping_') ||
    key.startsWith('forecast_')
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripBomAndTrim(text: string): string {
  let normalized = text.trim();
  if (normalized.charCodeAt(0) === 0xfeff) {
    normalized = normalized.slice(1).trim();
  }
  return normalized;
}

export function isEncryptedBackupText(text: string): boolean {
  return stripBomAndTrim(text).startsWith('OFF_ENC::');
}

function validateBackupSchema(data: unknown): asserts data is Record<string, unknown> {
  if (!isPlainObject(data)) {
    throw new Error('Invalid backup format: root value must be a JSON object.');
  }

  if (data.formatName === 'dexie') {
    return;
  }

  const hasKnownTable =
    ENTITY_TABLES.some(table => table in data) || 'settings' in data;
  if (!hasKnownTable) {
    throw new Error('Invalid backup format: no recognized OneFileFinance tables found.');
  }

  for (const table of ENTITY_TABLES) {
    const val = data[table];
    if (val === undefined) continue;
    if (!Array.isArray(val)) {
      throw new Error(`Invalid backup format: "${table}" must be an array.`);
    }
    for (let i = 0; i < val.length; i++) {
      if (!isPlainObject(val[i])) {
        throw new Error(`Invalid backup format: "${table}[${i}]" must be an object.`);
      }
    }
  }

  if (data.settings !== undefined) {
    if (!Array.isArray(data.settings)) {
      throw new Error('Invalid backup format: "settings" must be an array.');
    }
    for (let i = 0; i < data.settings.length; i++) {
      const entry = data.settings[i];
      if (!isPlainObject(entry) || typeof entry.key !== 'string') {
        throw new Error(`Invalid backup format: "settings[${i}]" must have a string key.`);
      }
    }
  }

  if (Array.isArray(data.transactions)) {
    for (let i = 0; i < data.transactions.length; i++) {
      const tx = data.transactions[i] as Record<string, unknown>;
      if (typeof tx.amount !== 'number' || Number.isNaN(tx.amount)) {
        throw new Error(`Invalid backup format: transaction at index ${i} has invalid amount.`);
      }
      if (typeof tx.date !== 'string') {
        throw new Error(`Invalid backup format: transaction at index ${i} has invalid date.`);
      }
    }
  }
}

export async function generateExportData(): Promise<string> {
  const allSettings = await db.settings.toArray();
  const allowedSettingsOnly = allSettings.filter(s => isAllowedSettingKey(s.key));

  const data: Record<string, unknown> = {
    transactions: await db.transactions.toArray(),
    accounts: await db.accounts.toArray(),
    categories: await db.categories.toArray(),
    category_rules: await db.category_rules.toArray(),
    account_types: await db.account_types.toArray(),
    recurring_transactions: await db.recurring_transactions.toArray(),
    settings: allowedSettingsOnly,
    version: 2,
    timestamp: Date.now(),
  };

  for (const table of ENTITY_TABLES) {
    const items = data[table];
    if (Array.isArray(items)) {
      items.forEach((item: Record<string, unknown>) => {
        if ('$types' in item) delete item.$types;
        if ('external_id' in item) {
          const extId = item.external_id;
          if (!extId || extId === '0' || extId === 0 || extId === 'undef' || extId === 'undefined') {
            delete item.external_id;
          }
        }
      });
    }
  }

  return JSON.stringify(data, null, 2);
}

/**
 * Serializes the database and encrypts it with `sessionPassword` if file encryption is enabled.
 */
export async function serializeBackupData(sessionPassword?: string | null): Promise<string> {
  const plainJson = await generateExportData();
  const encryptEnabled = Boolean((await db.settings.get('fileEncryptionEnabled'))?.value);

  if (encryptEnabled) {
    if (!sessionPassword) {
      throw new Error('Cannot save file: Encryption is enabled but session password is missing.');
    }
    return encryptData(plainJson, sessionPassword);
  }

  return plainJson;
}

export async function processImportData(text: string): Promise<void> {
  const normalized = stripBomAndTrim(text);
  const data: unknown = JSON.parse(normalized);

  validateBackupSchema(data);

  if (data.formatName === 'dexie') {
    const blob = new Blob([normalized], { type: 'application/json' });
    await importInto(db, blob, { clearTablesBeforeImport: true });
    return;
  }

  await db.transaction(
    'rw',
    [db.transactions, db.accounts, db.categories, db.category_rules, db.account_types, db.recurring_transactions, db.settings],
    async () => {
      await db.transactions.clear();
      await db.accounts.clear();
      await db.categories.clear();
      await db.category_rules.clear();
      await db.account_types.clear();
      await db.recurring_transactions.clear();
      await db.settings.clear();

      for (const table of ENTITY_TABLES) {
        const rows = data[table];
        if (Array.isArray(rows)) {
          rows.forEach((item: Record<string, unknown>) => {
            if ('$types' in item) delete item.$types;
            if ('external_id' in item) {
              const extId = item.external_id;
              if (!extId || extId === '0' || extId === 0 || extId === 'undef' || extId === 'undefined') {
                delete item.external_id;
              }
            }
          });
        }
      }

      const addTable = async (table: EntityTableName) => {
        const rows = data[table];
        if (Array.isArray(rows) && rows.length > 0) {
          await db.table(table).bulkAdd(rows);
        }
      };

      await addTable('transactions');
      await addTable('accounts');
      await addTable('categories');
      await addTable('category_rules');
      await addTable('account_types');
      await addTable('recurring_transactions');

      if (Array.isArray(data.settings)) {
        for (const s of data.settings) {
          if (isPlainObject(s) && typeof s.key === 'string' && isAllowedSettingKey(s.key)) {
            await db.settings.put({ key: s.key, value: s.value, updated_at: Date.now() });
          }
        }
      }
    }
  );
}

/**
 * Strips BOM, detects/decrypts `OFF_ENC::` payloads, validates schema, and restores into IndexedDB.
 */
export async function decryptAndImportBackup(rawText: string, password?: string | null): Promise<void> {
  let text = stripBomAndTrim(rawText);

  if (text.startsWith('OFF_ENC::')) {
    if (!password) {
      throw new Error('FILE_ENCRYPTED');
    }
    text = await decryptData(text, password);
  }

  await processImportData(text);
}

/**
 * Exports a `.fin` backup file in browser mode via File System Access API or download link,
 * updates `lastBackup`, and clears the unsaved indicator.
 */
export async function exportBrowserBackupFile(sessionPassword?: string | null): Promise<{
  cancelled?: boolean;
  fileName: string;
  targetName?: string;
}> {
  const finalString = await serializeBackupData(sessionPassword);
  const fileName = `onefilefinance-backup-${format(new Date(), 'yyyy-MM-dd')}.fin`;

  const markSaved = async () => {
    await db.settings.put({ key: 'lastBackup', value: Date.now(), updated_at: Date.now() });
    try {
      localStorage.removeItem(OFF_UNSAVED_KEY);
    } catch {
      // Ignore storage unavailability
    }
  };

  if ('showSaveFilePicker' in window) {
    try {
      const picker = (window as unknown as {
        showSaveFilePicker: (opts: unknown) => Promise<{
          name: string;
          createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }).showSaveFilePicker;
      const handle = await picker({
        suggestedName: fileName,
        types: [
          {
            description: 'OneFileFinance Data',
            accept: { 'application/octet-stream': ['.fin'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(finalString);
      await writable.close();
      await markSaved();
      return { fileName, targetName: handle.name };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { cancelled: true, fileName };
      }
    }
  }

  const blob = new Blob([finalString], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);

  await markSaved();
  return { fileName };
}
