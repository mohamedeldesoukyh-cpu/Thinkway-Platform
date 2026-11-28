import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadMediaQueuePage } from './queue-page';

test('cost totals survive an exhausted source without duplicating its rows', async () => {
  const sources = { supplier_invoice: Array.from({ length: 3 }, (_, i) => `supplier-${i}`), internal_cost: Array.from({ length: 53 }, (_, i) => `cost-${i}`) };
  const calls: string[] = [];
  const read = async (type: string, offset: number) => {
    calls.push(`${type}:${offset}`);
    const all = sources[type as keyof typeof sources];
    const rows = all.slice(offset, offset + 50);
    return { rows, count: rows.length ? all.length : 0 };
  };
  const first = await loadMediaQueuePage(Object.keys(sources), 0, read);
  assert.equal(first.count, 56);
  assert.equal(first.more, true);
  assert.equal(calls.length, 2);
  const second = await loadMediaQueuePage(Object.keys(sources), 1, read);
  assert.equal(second.count, 56);
  assert.equal(second.more, false);
  assert.deepEqual(second.rows, ['cost-50', 'cost-51', 'cost-52']);
  assert.equal(new Set([...first.rows, ...second.rows]).size, 56);
  const exhausted = await loadMediaQueuePage(Object.keys(sources), 2, read);
  assert.deepEqual(exhausted, { rows: [], count: 56, more: false });
});

test('empty queues stay empty and a failed count read is surfaced', async () => {
  assert.deepEqual(await loadMediaQueuePage(['supplier_invoice'], 1, async () => ({ rows: [], count: 0 })), { rows: [], count: 0, more: false });
  await assert.rejects(loadMediaQueuePage(['supplier_invoice'], 1, async (_, offset) => {
    if (!offset) throw Error('Queue unavailable');
    return { rows: [], count: 0 };
  }), /Queue unavailable/);
});
