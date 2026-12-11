# Phyllo Profile Analytics operations

The Discovery worker processes requests reserved through the Global Creator Profile. It uses the synchronous Profile Analytics endpoint so one dispatch requires one provider POST. A timed-out dispatch is never replayed. Local reprocessing starts from IPL's saved response.

## Before enabling

- Get written confirmation of the exact per-POST charge, including failures, the monthly reset, external consumption, and the provider-side overage cap. Each Thinkway request reserves one analysis. Keep generation disabled if a single synchronous POST can consume more than one unit.
- Confirm the subscribed platform IDs and payloads, the permitted report recipients, and the retention and deletion rules. Obtain already generated fixtures where available.
- Apply the additive migrations in development, verify the existing Discovery worker, and exercise concurrent requests against mock responses. Production migration, deployment, and paid testing require separate authorization.
- Configure server-only environment variables in the app and worker as appropriate. Set PHYLLO_ENVIRONMENT, PHYLLO_CLIENT_ID, PHYLLO_CLIENT_SECRET, PHYLLO_CONFIRMATION_SECRET (32 or more characters, app only), and PHYLLO_WORK_PLATFORM_IDS (JSON keyed by Thinkway platform). Keep PHYLLO_WORKER_ENABLED, PHYLLO_GENERATION_ENABLED, and PHYLLO_BILLING_AND_RETENTION_VERIFIED disabled until approved. Use different credentials in staging and production.
- Add a verified period to profile_analytics_periods with exact start/end times, cap at or below 500, and reconciled external API usage. Leave accepting_requests false during setup. The Control Center allows authorized admins to adjust the current cap. A new period remains closed until an operator configures it.
- Grant profile_analytics.read and profile_analytics.generate through existing roles. Reserve profile_analytics.admin for operators trusted to view billing information. Generation requires read and generate permission and selected account access.

## Verification and recovery

- Double confirmation or concurrent requests for one account return the in-progress ID. A stale confirmation cannot refresh a report that was published since the preview. A POST with an uncertain delivery retains the reservation.
- Match provider usage and invoices with IPL runs and premium requests. Record provider-confirmed external usage on the billing period. Do not treat the Control Center estimate as a provider balance.
- If a response was saved, retry local processing through the administrative reprocess action with the original request ID. Saved reports and history use the database.
- For an ambiguous request, obtain the provider's definitive reconciliation before an operator changes its disposition. The default is to hold its allocation. Never send a replacement POST automatically.
- To halt new submissions set PHYLLO_GENERATION_ENABLED=false in the app and worker and close the billing period. Leave the worker available to finish publishing already saved responses. Preserve historical records and use the approved retention process for any legally required deletion.
- The account foreign key blocks ordinary deletion of the active DNA account. Creator and account merges require checking affected report ownership before retiring either identity. Do not delete raw IPL data to clear application errors.
