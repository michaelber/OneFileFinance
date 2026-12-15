import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import type { Transaction } from '../../db';
import { exportTransactionsToXlsx } from '../exportXlsx';

const mockWriteFile = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => mockWriteFile(...args),
  };
});

describe('exportTransactionsToXlsx', () => {
  beforeEach(() => {
    mockWriteFile.mockReset();
  });

  it('exports filtered transactions with resolved category and account columns', async () => {
    const transactions: Transaction[] = [
      {
        id: 1,
        date: '2026-06-10',
        description: 'Supermarket',
        amount: -64.5,
        account_id: 2,
        category_id: 3,
        updated_at: 1,
      },
      {
        id: 2,
        date: '2026-06-11',
        description: 'Freelance Payout',
        amount: 1200,
        account_id: 2,
        updated_at: 1,
      },
    ];

    const result = await exportTransactionsToXlsx({
      transactions,
      categoryNameMap: new Map([[3, 'Groceries']]),
      accountNameMap: new Map([[2, 'Main Bank']]),
      accountLabel: 'Main Bank',
    });

    expect(result.cancelled).toBeUndefined();
    expect(result.fileName).toMatch(/^transactions-main-bank-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(mockWriteFile).toHaveBeenCalledTimes(1);

    const workbook = mockWriteFile.mock.calls[0][0] as XLSX.WorkBook;
    const sheet = workbook.Sheets['Transactions'];
    const parsed = XLSX.utils.sheet_to_json(sheet);

    expect(parsed).toEqual([
      {
        Date: '2026-06-10',
        Description: 'Supermarket',
        Amount: -64.5,
        Category: 'Groceries',
        Account: 'Main Bank',
      },
      {
        Date: '2026-06-11',
        Description: 'Freelance Payout',
        Amount: 1200,
        Category: '',
        Account: 'Main Bank',
      },
    ]);
  });
});
