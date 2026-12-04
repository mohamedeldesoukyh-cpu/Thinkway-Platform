# Undo manual acceptance

Eligible Vendor IOs expose **Undo manual acceptance** in their row actions and
detail footer. The confirmation requires a reason and does not send an email.
After undo, use **Send by Email** (or **Resend**) to request creator approval.

Eligibility requires a matching manual-approval audit event for the current
acceptance timestamp, write permission, campaign access, a current revision,
and no electronic signature. The database checks these conditions again under
a row lock. Stale acceptance timestamps are rejected.

Undo clears acceptance fields and invalidates any old approval token, returns
the IO to sent/awaiting acceptance, and records the previous approval and reason
in io_notifications. Delivery history, document number, terms, prices and
attachments are preserved. Re-sending creates a fresh token. Narrow accounting
guard exceptions allow this audited correction and re-delivery of the unchanged
snapshot; commercial changes and signed-document substitution remain blocked.

Validation: rollback-only dev SQL regression covers provenance, signed approval
protection, stale timestamps, unchanged commercial/document fields, audit,
repeat undo eligibility, and fresh send token creation. Existing six Vendor IO
lifecycle tests and targeted ESLint passed. Local full typecheck reports only
existing missing svix/pdf-lib dependencies and the installed Next.js cssChunking
type mismatch.

Migration 20261204070000 is applied to dev only. No existing production IO was
changed and no emails were sent. UI/application changes await release.
