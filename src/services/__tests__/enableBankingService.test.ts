import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '../../db';
import { encryptData } from '../../lib/crypto';
import {
  analyzeBankTransactions,
  getEnableBankingCredentials,
  syncBankTransactions,
} from '../enableBankingService';

const mockTauriFetch = vi.fn();

vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: (...args: unknown[]) => mockTauriFetch(...args),
}));

vi.mock('jose', () => ({
  importPKCS8: vi.fn().mockResolvedValue({}),
  SignJWT: class MockSignJWT {
    setProtectedHeader() {
      return this;
    }
    async sign() {
      return 'mock.jwt.token';
    }
  },
}));

describe('enableBankingService', () => {
  beforeEach(() => {
    mockTauriFetch.mockReset();
  });

  it('retrieves plaintext and encrypted EnableBanking credentials', async () => {
    await expect(getEnableBankingCredentials()).rejects.toThrow('Banking API credentials not configured');

    const encryptedPem = await encryptData('---PEM---', 'pw123');
    await db.settings.bulkPut([
      { key: 'enableBanking_appId', value: 'app-id-1', updated_at: 1 },
      { key: 'enableBanking_privateKey', value: encryptedPem, updated_at: 1 },
    ]);

    await expect(getEnableBankingCredentials(null)).rejects.toThrow('App is locked or password not provided');

    const creds = await getEnableBankingCredentials('pw123');
    expect(creds).toEqual({ applicationId: 'app-id-1', privateKey: '---PEM---' });
  });

  it('maps CRDT/DBIT amounts, auto-categorizes, and deduplicates by external_id, fuzzy date, and same-batch', async () => {
    await db.category_rules.add({ id: 1, search_value: 'spotify', category_id: 42, priority: 0, updated_at: 1 });
    await db.transactions.bulkAdd([
      {
        account_id: 5,
        date: '2026-05-01',
        description: 'Existing Ext',
        amount: -12.5,
        external_id: 'tx-existing',
        updated_at: 1,
      },
      {
        account_id: 5,
        date: '2026-05-03',
        description: 'Bakery - Fresh bread',
        amount: -8.0,
        updated_at: 1,
      },
    ]);

    const analysis = await analyzeBankTransactions(
      [
        {
          transaction_id: 'tx-existing',
          transaction_amount: { amount: '12.50' },
          credit_debit_indicator: 'DBIT',
          booking_date: '2026-05-01',
          creditor: { name: 'Ignored' },
        },
        {
          transaction_amount: { amount: '8.00' },
          credit_debit_indicator: 'DBIT',
          booking_date: '2026-05-05', // within +-3 days & exact same description/amount
          creditor: { name: 'Bakery' },
          remittance_information: ['Fresh', 'bread'],
        },
        {
          transaction_id: 'tx-new-1',
          transaction_amount: { amount: '9.99' },
          credit_debit_indicator: 'DBIT',
          booking_date: '2026-05-08',
          creditor: { name: 'Spotify' },
          remittance_information: 'Monthly plan',
        },
        {
          transaction_id: 'tx-new-1',
          transaction_amount: { amount: '9.99' },
          credit_debit_indicator: 'DBIT',
          booking_date: '2026-05-08',
          creditor: { name: 'Spotify' },
          remittance_information: 'Monthly plan',
        },
        {
          transaction_id: 'tx-salary',
          transaction_amount: { amount: '2500.00' },
          credit_debit_indicator: 'CRDT',
          value_date: '2026-05-09',
          debtor: { name: 'Acme Corp' },
        },
      ],
      5
    );

    expect(analysis.total).toBe(5);
    expect(analysis.would_insert).toBe(2);
    expect(analysis.duplicates).toBe(3);

    expect(analysis.results[0].status).toBe('DUPLICATE');
    expect(analysis.results[0].duplicateReason).toContain('external_id match');

    expect(analysis.results[1].status).toBe('DUPLICATE');
    expect(analysis.results[1].duplicateReason).toContain('fuzzy match');

    expect(analysis.results[2].status).toBe('WOULD_INSERT');
    expect(analysis.results[2].mapped).toMatchObject({
      account_id: 5,
      amount: -9.99,
      description: 'Spotify - Monthly plan',
      category_id: 42,
      external_id: 'tx-new-1',
    });

    expect(analysis.results[3].status).toBe('DUPLICATE');
    expect(analysis.results[3].duplicateReason).toBe('duplicate external_id within same batch');

    expect(analysis.results[4].status).toBe('WOULD_INSERT');
    expect(analysis.results[4].mapped).toMatchObject({
      account_id: 5,
      amount: 2500,
      description: 'Acme Corp',
      date: '2026-05-09',
    });
  });

  it('paginates EnableBanking API results and inserts unique transactions on sync', async () => {
    await db.settings.bulkPut([
      { key: 'enableBanking_appId', value: 'app-id-1', updated_at: 1 },
      { key: 'enableBanking_privateKey', value: 'plain-pem', updated_at: 1 },
    ]);

    mockTauriFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          transactions: [
            {
              transaction_id: 'p1',
              transaction_amount: { amount: '15.00' },
              credit_debit_indicator: 'DBIT',
              booking_date: '2026-05-01',
              creditor: { name: 'Coffee Shop' },
            },
          ],
          continuation_key: 'page-2',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          transactions: [
            {
              transaction_id: 'p2',
              transaction_amount: { amount: '100.00' },
              credit_debit_indicator: 'CRDT',
              booking_date: '2026-05-02',
              debtor: { name: 'Refund' },
            },
          ],
        }),
      });

    const insertedIds = await syncBankTransactions(3, 'eb-uid-1', '2026-05-01');
    expect(insertedIds).toHaveLength(2);
    expect(mockTauriFetch).toHaveBeenCalledTimes(2);
    expect(mockTauriFetch.mock.calls[1][0]).toContain('continuation_key=page-2');

    const stored = await db.transactions.where('account_id').equals(3).toArray();
    expect(stored).toHaveLength(2);
  });
});
