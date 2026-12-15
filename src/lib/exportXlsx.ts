import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import type { Transaction } from '../db';
import { isTauriEnv } from './databaseSession';

export interface ExportTransactionRow {
  Date: string;
  Description: string;
  Amount: number;
  Category: string;
  Account: string;
}

/**
 * Builds worksheet rows from filtered ledger transactions and writes an `.xlsx` file
 * via native Tauri Save dialog or browser download.
 */
export async function exportTransactionsToXlsx({
  transactions,
  categoryNameMap,
  accountNameMap,
  accountLabel,
}: {
  transactions: Transaction[];
  categoryNameMap: Map<number, string>;
  accountNameMap: Map<number, string>;
  accountLabel?: string;
}): Promise<{ cancelled?: boolean; fileName: string }> {
  const rows: ExportTransactionRow[] = transactions.map(tx => ({
    Date: tx.date,
    Description: tx.description,
    Amount: tx.amount,
    Category: tx.category_id !== undefined ? categoryNameMap.get(tx.category_id) || '' : '',
    Account: accountNameMap.get(tx.account_id) || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 12 },
    { wch: 42 },
    { wch: 14 },
    { wch: 22 },
    { wch: 22 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');

  const safeLabel = (accountLabel || 'all-accounts')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');
  const fileName = `transactions-${safeLabel || 'export'}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;

  if (isTauriEnv()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { invoke } = await import('@tauri-apps/api/core');

    const targetPath = await save({
      defaultPath: fileName,
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    if (!targetPath) {
      return { cancelled: true, fileName };
    }
    const rawBytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as Uint8Array | ArrayBuffer;
    const uint8 = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    await invoke('write_binary_file_direct', {
      path: targetPath,
      content: Array.from(uint8),
    });
    return { fileName: targetPath.split(/[\\/]/).pop() || fileName };
  }

  XLSX.writeFile(workbook, fileName);
  return { fileName };
}
