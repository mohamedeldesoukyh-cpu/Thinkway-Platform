import assert from 'node:assert/strict';
import test from 'node:test';
import { groupQuotationVersions, latestQuotationVersions } from './quotation-versions';

test('register keeps only the latest snapshot, including its own status and amounts', () => {
  const rows = [
    {id:'v1', serial_number:'QT-2026-0060', version_number:1, status:'approved', total:100},
    {id:'v2', serial_number:'QT-2026-0060-V2', parent_quotation_id:'v1', version_number:2, status:'draft', total:120},
    {id:'other', serial_number:'QT-2026-0061', version_number:1, status:'draft', total:50},
  ];
  const latest = latestQuotationVersions(rows);
  assert.deepEqual(latest.map(row => row.id), ['v2', 'other']);
  assert.equal(latest.reduce((sum, row) => sum + row.total, 0), 170);
  assert.equal(latest[0].status, 'draft');
  assert.equal(rows[0].total, 100);
  assert.equal(rows[0].status, 'approved');
});

test('exact serial families do not mix quotations with common prefixes or names', () => {
  const rows = ['QT-2026-0010', 'QT-2026-0010-V2', 'QT-2026-00100', 'QT-2026-00101']
    .map((serial_number, index) => ({id:String(index), serial_number, name:'Same campaign'}));
  assert.deepEqual(groupQuotationVersions(rows).map(group => group.map(row => row.id)), [['1','0'],['2'],['3']]);
});

test('nested ancestry and legacy serials keep all snapshots in numeric version order', () => {
  const rows = [
    {id:'v1', serial_number:'QT-2026-20'},
    {id:'v2', serial_number:'QT-2026-20-V2', parent_quotation_id:'v1'},
    {id:'v3', serial_number:null, parent_quotation_id:'v2', version_number:3},
    {id:'v10', serial_number:'QT-2026-20-V10'},
    {id:'unnumbered', serial_number:null},
  ];
  assert.deepEqual(groupQuotationVersions(rows).map(group => group.map(row => row.id)), [['v10','v3','v2','v1'], ['unnumbered']]);
});

test('archived latest version never causes the approved predecessor to resurface', () => {
  const rows = [
    {id:'v1', serial_number:'QT-2026-20', status:'approved'},
    {id:'v2', serial_number:'QT-2026-20-V2', status:'archived'},
  ];
  assert.deepEqual(latestQuotationVersions(rows).map(row => row.id), ['v2']);
});

test('partial RLS-visible families and cyclic legacy parent links resolve safely', () => {
  assert.equal(groupQuotationVersions([
    {id:'v2', parent_quotation_id:'missing', version_number:2},
    {id:'v3', parent_quotation_id:'missing', version_number:3},
  ])[0][0].id, 'v3');
  assert.equal(groupQuotationVersions([
    {id:'a', parent_quotation_id:'b'}, {id:'b', parent_quotation_id:'a'},
  ]).length, 1);
});
