# Invoice posting repair — 4 December 2026

Two independent failures were reported: Output VAT configuration on reposting
invoices 8 and 13, and a positive-version validation error on first posting
invoice 14.

## Request validation

New queue entries legitimately have version zero. Posting is protected by the
source token; it does not pass a version to the database. The route now uses
operation-specific validation. Unposting and allocation retain positive-version
requirements. Invalid requests receive a readable error instead of raw Zod JSON.

## VAT maintenance

The VAT third-party migration changed the required account to Control/Customer
without converting existing accounts. Production account 231001 was still a
Posting account, with 11 posted and two pending VAT lines. Changing its
classification is prohibited once it has posted activity.

After a local backup, the scoped maintenance script created real account 231002,
Output VAT - Customer control, under the same tax parent and mapped output_vat
to it. It did not reclassify 231001, move balances, or post any invoice. Historical
tax balances remain in 231001; subsequent posting uses 231002. Tax reconciliation
must include both accounts.

Production company: ffb50378-b70e-4d15-b837-b183ead87ba6.
The before/after backup is in C:/thinkway/description-qa/vat-production-*.json.
All 13 existing VAT lines compared identical after maintenance. Read-only posting
previews for both affected Tikka invoices passed using the new account.

## Validation

- Four request-validation tests passed; posting token and unpost/allocate
  concurrency validation remain enforced.
- ESLint passed for the route and new validation files.
- Dev-only rollback test reproduced the legacy VAT mismatch, then verified first
  posting, repeat-request idempotency, tax/customer trace, journal balance,
  unposting and reposting with the same JV ID and voucher number.
- Dev's existing 231001 was already configured correctly; maintenance was a no-op.

The API change has not yet been deployed. Production invoices were not posted as
a test. The user can retry invoices 8 and 13 after refreshing the queue; invoice
14 requires the API release first.
