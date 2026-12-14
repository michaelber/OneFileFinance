import { describe, it, expect, vi, afterEach } from 'vitest';
import { db } from '../../db';
import { processRecurringTransactions } from '../recurringService';

describe('recurringService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('books overdue active recurring occurrences up to today and clamps short months', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T10:00:00Z'));

    await db.recurring_transactions.add({
      id: 1,
      description: 'Rent',
      amount: -1200,
      account_id: 1,
      category_id: 2,
      day_of_month: 31,
      next_execution_date: '2026-01-31',
      is_active: true,
      updated_at: 1,
    });

    await db.recurring_transactions.add({
      id: 2,
      description: 'Paused Gym',
      amount: -40,
      account_id: 1,
      category_id: 2,
      day_of_month: 1,
      next_execution_date: '2026-01-01',
      is_active: false,
      updated_at: 1,
    });

    const createdIds = await processRecurringTransactions();
    expect(createdIds).toHaveLength(2);

    const txs = await db.transactions.orderBy('date').toArray();
    expect(txs.map(t => ({ date: t.date, desc: t.description, ext: t.external_id }))).toEqual([
      { date: '2026-01-31', desc: 'Rent 1/2026', ext: 'recurring_1_2026-01-31' },
      { date: '2026-02-28', desc: 'Rent 2/2026', ext: 'recurring_1_2026-02-28' },
    ]);

    const updatedTemplate = await db.recurring_transactions.get(1);
    expect(updatedTemplate?.next_execution_date).toBe('2026-03-31');

    // Re-running on the same day should be idempotent
    const secondRun = await processRecurringTransactions();
    expect(secondRun).toHaveLength(0);
  });

  it('skips inserting duplicates when matching external_id already exists', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-05-10T10:00:00Z'));

    await db.recurring_transactions.add({
      id: 7,
      description: 'Internet',
      amount: -35,
      account_id: 1,
      day_of_month: 5,
      next_execution_date: '2026-05-05',
      is_active: true,
      updated_at: 1,
    });

    await db.transactions.add({
      description: 'Internet 5/2026',
      amount: -35,
      date: '2026-05-05',
      account_id: 1,
      external_id: 'recurring_7_2026-05-05',
      updated_at: 1,
    });

    const createdIds = await processRecurringTransactions();
    expect(createdIds).toEqual([]);
    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect((await db.recurring_transactions.get(7))?.next_execution_date).toBe('2026-06-05');
  });
});
