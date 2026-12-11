# Phyllo Profile Analytics operations

The Discovery worker uses the synchronous Profile Analytics endpoint. A dispatch targets one platform account. The combined report and its PDF read saved data with zero credits. The All view shows linked accounts already saved in Thinkway. Creator Discovery and Email Lookup are separate APIs. Local reprocessing starts from IPL's saved response.

## Before enabling

- Phyllo confirmed one credit per successfully generated platform-account report, with free refreshes for that account within 30 days of the paid analysis. Empty responses and known provider failures release the local reservation. A connection interruption with no provider response can still require reconciliation.
- Configure the production work-platform IDs for Instagram, TikTok, YouTube, Snapchat and Facebook from the subscribed account. Facebook's existing Thinkway metrics remain available through the report when a Phyllo snapshot is unavailable.
- Apply the additive migrations in development, verify the existing Discovery worker, and exercise concurrent requests against mock responses. Production migration, deployment, and paid testing require separate authorization.
- Configure server-only environment variables in the app and worker as appropriate. Set PHYLLO_ENVIRONMENT, PHYLLO_CLIENT_ID, PHYLLO_CLIENT_SECRET, PHYLLO_CONFIRMATION_SECRET (32 or more characters, app only), and PHYLLO_WORK_PLATFORM_IDS (JSON keyed by Thinkway platform). Keep PHYLLO_WORKER_ENABLED, PHYLLO_GENERATION_ENABLED, and PHYLLO_BILLING_AND_RETENTION_VERIFIED disabled until approved. Use different credentials in staging and production.
- Add a verified period to profile_analytics_periods with exact start/end times, cap at or below 500, and reconciled external API usage. Leave accepting_requests false during setup. Phyllo resets the allowance on the first of each month and handles unused credit rollover. Keep the local cap separate from the provider's balance.
- Grant profile_analytics.read and profile_analytics.generate through existing roles. Reserve profile_analytics.admin for operators trusted to view billing information. Generation requires read and generate permission and selected account access.

## Verification and recovery

- Double confirmation or concurrent requests for one account return the in-progress ID. A stale confirmation cannot refresh a report that was published since the preview. A POST with an uncertain delivery retains the reservation.
- Match provider usage and invoices with IPL runs and premium requests. Record provider-confirmed external usage on the billing period. Do not treat the Control Center estimate as a provider balance.
- If a response was saved, retry local processing through the administrative reprocess action with the original request ID. Saved reports and history use the database.
- For an ambiguous request, obtain the provider's definitive reconciliation before an operator changes its disposition. The default is to hold its allocation. Never send a replacement POST automatically.
- To halt new submissions set PHYLLO_GENERATION_ENABLED=false in the app and worker and close the billing period. Leave the worker available to finish publishing already saved responses. Preserve historical records and use the approved retention process for any legally required deletion.
- The account foreign key blocks ordinary deletion of the active DNA account. Creator and account merges require checking affected report ownership before retiring either identity. Do not delete raw IPL data to clear application errors.
