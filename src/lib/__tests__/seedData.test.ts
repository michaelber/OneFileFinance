import { describe, it, expect } from 'vitest';
import { db } from '../../db';
import { seedSampleData } from '../seedData';

describe('seedData', () => {
  it('seeds sample transactions with amounts rounded to at most 2 decimal places', async () => {
    await seedSampleData();

    const transactions = await db.transactions.toArray();
    expect(transactions.length).toBeGreaterThan(0);

    for (const tx of transactions) {
      expect(Number.isFinite(tx.amount)).toBe(true);
      expect(tx.amount).toBe(Math.round(tx.amount * 100) / 100);
      expect(String(tx.amount)).toMatch(/^-?\d+(\.\d{1,2})?$/);
    }
  });
});
