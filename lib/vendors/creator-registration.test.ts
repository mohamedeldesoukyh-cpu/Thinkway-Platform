import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creatorIoContact } from './creator-registration';
test('IO recipient follows explicit representation without changing creator email', () => {
  const source = {email:'creator@example.test',metadata:{has_management_agency:true,agency_email:'agency@example.test'}};
  assert.equal(creatorIoContact(source),'agency@example.test');
  assert.equal(source.email,'creator@example.test');
  assert.equal(creatorIoContact({...source,metadata:{...source.metadata,has_management_agency:false}}),'creator@example.test');
  assert.equal(creatorIoContact({...source,metadata:{has_management_agency:true}}),null);
});
