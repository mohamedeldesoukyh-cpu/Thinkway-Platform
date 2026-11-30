import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyShortlistMutationPatch } from './mutation-patch';
import type { ShortlistDetail } from './types';
const fixture = () => ({ id: 'shortlist', name: 'Untouched name', creators: [
  { item_id: 'a', recommendationRank: 1, creator: { categories: [] }, amount: 123 },
  { item_id: 'b', recommendationRank: 2, creator: { categories: [] }, amount: 456 },
  { item_id: 'c', creator: { categories: [] }, amount: 789 },
], movements: [{ id: 'old' }], linkedQuotations: [{ id: 'quote' }] }) as unknown as ShortlistDetail;
test('removal applies only confirmed IDs and preserves skipped rows and related data', () => {
  const before = fixture();
  const after = applyShortlistMutationPatch(before, { removedIds: ['a', 'missing'] });
  assert.deepEqual(after.creators.map(x => x.item_id), ['b', 'c']);
  assert.equal(after.creators[0], before.creators[1]);
  assert.equal(after.linkedQuotations, before.linkedQuotations);
  assert.equal(after.movements, before.movements);
  assert.equal(before.creators.length, 3);
});
test('recommendation patch replaces all ranks and retains commercial/profile values', () => {
  const before = fixture();
  const after = applyShortlistMutationPatch(before, { recommendationIds: ['c', 'a'] });
  assert.deepEqual(after.creators.map(x => [x.item_id, x.recommendationRank]), [['c', 1], ['a', 2], ['b', undefined]]);
  for (const item of after.creators) assert.deepEqual({ ...item, recommendationRank: undefined }, { ...before.creators.find(x => x.item_id === item.item_id), recommendationRank: undefined });
  const cleared = applyShortlistMutationPatch(after, { recommendationIds: [] });
  assert.ok(cleared.creators.every(x => x.recommendationRank === undefined));
});
test('confirmed audit rows replace the displayed history', () => {
  const movements = [{ id: 'new' }] as ShortlistDetail['movements'];
  assert.equal(applyShortlistMutationPatch(fixture(), { movements }).movements, movements);
});
