# Media financial reporting

Service completion / confirmed went-live status controls revenue recognition.
An invoice, payment, commercial approval or planned posting date alone does not.

| Category | Revenue | Matching cost |
| --- | --- | --- |
| Actual | Completed service covered by an active invoice | Same proportion of the completed service's cost |
| ACC | Completed service not yet invoiced | Remaining completed service cost |
| BIH | Workspace service not yet completed / live, including advance-invoiced work | Full cost of that unfinished service |

Recognized revenue and cost are Actual + ACC. Total workspace value is
Actual + ACC + BIH. GP for each category is its revenue minus matching cost.
All these amounts exclude VAT. Collection and payable balances remain separate.

The shared implementation is `lib/analytics/queries/media-financial-buckets.ts`.
It allocates assignment commercials to their deliverables/posts, respects recorded
assignment went-live dates, and partitions partial invoices by their narrowest
linked scope: post, deliverable, then assignment. Assignment-level installments
are allocated proportionally. An invoice on unfinished work cannot offset another
service's ACC. Unlinked invoice items never clear an arbitrary campaign's ACC.
Voided/replaced invoices and invoices after the as-of date are excluded.
Invoice coverage is calculated in invoice currency with the assignment's negotiated
FX and then applied to reporting revenue and cost. Payments do not affect coverage.

Overview, custom reports, their HTML/PDF/Excel exports, Home and the shared
analytics snapshot use these definitions. Executive recognized-revenue measures
continue to include both Actual and ACC. Current unbilled balances are all-time ACC;
period performance metrics follow completion dates. BIH is a current workspace
balance. Overview's explicit completion-date filter excludes BIH; clear it to view
all three categories. Custom reports retain their selected row-date basis.
The as-of option uses current commercial values, not historical ledger snapshots.

Approved-IO pipeline remains a separate subset of unfinished work, not an alias
for all BIH. Accounting journals, invoice receivables, PO budgets and collection
balances retain their existing meanings and are not rewritten by this projection.
Existing saved field selections remain supported; BIH fields are available to add.

Regression coverage includes partial completion/invoices, advance invoices,
cross-assignment isolation, cancellation, as-of dates, negotiated FX, native currency,
matching costs, rollups, filters, and document/UI presentation. CI runs the media
classification suite before building. Production verification is read-only.
