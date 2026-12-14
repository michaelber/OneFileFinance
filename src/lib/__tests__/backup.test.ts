import { describe, it, expect } from 'vitest';
import { db } from '../../db';
import { generateExportData, processImportData } from '../backup';

describe('backup', () => {
  it('exports allowed tables/settings and strips $types and empty external_ids', async () => {
    await db.account_types.add({ id: 1, name: 'Checking', icon: 'Wallet', updated_at: 100 });
    await db.accounts.add({
      id: 1,
      name: 'Main Bank',
      is_liquid: true,
      description: '',
      is_archived: false,
      show_in_top_bar: true,
      account_type_id: 1,
      updated_at: 100,
    });
    await db.categories.add({ id: 1, name: 'Food', updated_at: 100 });
    await db.category_rules.add({ id: 1, search_value: 'rewe', category_id: 1, priority: 0, updated_at: 100 });
    await db.transactions.add({
      id: 1,
      description: 'Groceries',
      amount: -50,
      date: '2026-06-01',
      account_id: 1,
      category_id: 1,
      external_id: 'undef',
      updated_at: 100,
    });
    await db.settings.bulkPut([
      { key: 'homeCurrency', value: '$', updated_at: 100 },
      { key: 'forecast_horizonYears', value: 10, updated_at: 100 },
      { key: 'importMapping_csv', value: { col: 1 }, updated_at: 100 },
      { key: 'currentFilePath', value: 'C:\\secret\\local.fin', updated_at: 100 },
      { key: 'lastBackup', value: 999999, updated_at: 100 },
    ]);

    const rawJson = await generateExportData();
    const parsed = JSON.parse(rawJson);

    expect(parsed.version).toBe(2);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].external_id).toBeUndefined();

    const exportedKeys = parsed.settings.map((s: { key: string }) => s.key);
    expect(exportedKeys).toContain('homeCurrency');
    expect(exportedKeys).toContain('forecast_horizonYears');
    expect(exportedKeys).toContain('importMapping_csv');
    expect(exportedKeys).not.toContain('currentFilePath');
    expect(exportedKeys).not.toContain('lastBackup');
  });

  it('imports JSON round-trip while ignoring disallowed settings', async () => {
    const payload = {
      version: 2,
      account_types: [{ id: 1, name: 'Cash', icon: 'Banknote', updated_at: 1 }],
      accounts: [
        {
          id: 2,
          name: 'Wallet',
          is_liquid: true,
          description: '',
          is_archived: false,
          show_in_top_bar: true,
          account_type_id: 1,
          updated_at: 1,
        },
      ],
      categories: [{ id: 3, name: 'Coffee', updated_at: 1 }],
      category_rules: [],
      recurring_transactions: [],
      transactions: [
        {
          id: 10,
          description: 'Espresso',
          amount: -3.5,
          date: '2026-06-05',
          account_id: 2,
          category_id: 3,
          external_id: '0',
          $types: { amount: 'number' },
          updated_at: 1,
        },
      ],
      settings: [
        { key: 'darkMode', value: true, updated_at: 1 },
        { key: 'unknownSetting', value: 'bad', updated_at: 1 },
      ],
    };

    await processImportData(JSON.stringify(payload));

    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0].description).toBe('Espresso');
    expect(txs[0].external_id).toBeUndefined();

    const dark = await db.settings.get('darkMode');
    expect(dark?.value).toBe(true);
    const unknown = await db.settings.get('unknownSetting');
    expect(unknown).toBeUndefined();
  });
});
