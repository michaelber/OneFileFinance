import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { beforeEach } from 'vitest';
import { db } from '../db';

if (typeof window !== 'undefined' && (!window.crypto || !window.crypto.subtle)) {
  Object.defineProperty(window, 'crypto', {
    value: webcrypto,
    configurable: true,
  });
}

beforeEach(async () => {
  await db.transaction(
    'rw',
    [
      db.transactions,
      db.accounts,
      db.categories,
      db.category_rules,
      db.account_types,
      db.settings,
      db.recurring_transactions,
    ],
    async () => {
      await db.transactions.clear();
      await db.accounts.clear();
      await db.categories.clear();
      await db.category_rules.clear();
      await db.account_types.clear();
      await db.settings.clear();
      await db.recurring_transactions.clear();
    }
  );
});
