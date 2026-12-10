/** Development-only integration: real save, persisted revision, reload, approval, readback. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parse } from "dotenv";
import { createCampaignLine, updateCampaignLine } from "../lib/services/campaigns/campaign-line-service";
import { updateCampaignLineSchema } from "../features/campaigns/schemas";
import { createSupabaseCommercialSyncPorts } from "../lib/services/commercial/supabase-ports";
import { createSupabaseRevisionPorts } from "../lib/services/commercial/commercial-revision-supabase-ports";
import { createCommercialRevisionService, buildRevisionLinesFromProposals } from "../lib/services/commercial/commercial-revision-service";
import { prepareRevisionAssignmentChange } from "../lib/services/commercial/revision-assignment-change";
import { parseLineAssignment } from "../lib/campaigns/line-assignment";
import { fromCampaignRow, toQuotationColumns } from "../lib/services/commercial/field-registry";
import { loadCampaignOperationalBilling } from "../lib/billing/operational-billing-query";
import { prepareCampaignCommercialForInvoice } from "../lib/billing/repair-invoice-create-pipeline";
import { insertPackageAssignmentLineItems } from "../lib/billing/invoice-from-deliverables";

async function main() {
  const env = parse(readFileSync(process.argv[2], "utf8"));
  const runnerRoot = dirname(resolve(process.argv[2]));
  const runner = resolve("scripts/psql-development.mjs");
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal(new URL(url).hostname, "hsxrewjcbvmbkqdlzjhs.supabase.co", "Development only");
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const db = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const campaign = randomUUID(), quotation = randomUUID(), item = randomUUID();
  const invoice = randomUUID();
  const oldCreator = randomUUID(), newCreator = randomUUID();
  const tag = `QA replacement revision ${randomUUID().slice(0, 8)}`;
  let actor: string | undefined;
  const required = async (query: PromiseLike<any>) => {
    const r = await query;
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  try {
    const email = `replacement-${randomUUID()}@thinkway.test`, password = `${randomUUID()}Aa!9`;
    const user = await required(admin.auth.admin.createUser({ email, password, email_confirm: true }));
    actor = user.user.id;
    const role = await required(admin.from("roles").select("id").eq("slug", "super_admin").single());
    await required(admin.from("profiles").upsert({ id: actor, email, role_id: role.id, is_active: true }));
    await required(db.auth.signInWithPassword({ email, password }));
    const template = await required(admin.from("campaign_headers").select("client_id, brand_id")
      .eq("id", "4b7b385c-ab84-45ff-83cd-321e26bcccfb").single());
    await required(admin.from("campaign_headers").insert({ id: campaign, name: tag, document_number: tag, ...template, currency_code: "EGP", created_by: actor }));
    await required(admin.from("quotations").insert({ id: quotation, name: tag, currency: "EGP", created_by: actor }));
    await required(admin.from("influencers").insert([
      { id: oldCreator, document_number: `${tag}-old`, display_name: `${tag} old`, vat_registered: false },
      { id: newCreator, document_number: `${tag}-new`, display_name: `${tag} new`, vat_registered: false },
    ]));
    const accounts = await required(admin.from("influencer_platform_accounts").insert([
      { influencer_id: oldCreator, platform: "tiktok", handle: "qa_old" },
      { influencer_id: newCreator, platform: "instagram", handle: "qa_new" },
    ]).select("*"));
    function selection(creator: string, type: string) {
      const a = accounts.find((p: any) => p.influencer_id === creator);
      return JSON.stringify({ platforms: [{ account_id: a.id, platform: a.platform, handle: a.handle,
        profile_url: null, follower_count: null, engagement_rate: null, audience_country: null, deliverables: [type] }] });
    }
    const base = { campaign_id: campaign, influencer_id: oldCreator, name: `${tag} old`, assignment_json: selection(oldCreator, "tiktok_video"),
      assignment_status: "assigned", po_amount: "0", revenue: "50000", cost: "25000", revenue_before_vat: "50000", cost_before_vat: "25000",
      agency_fee_percent: "0", usage_rights_amount: "0", usage_rights_cost: "0", revenue_vat_percent: "14", revenue_vat_exempt: "false",
      cost_vat_percent: "0", cost_vat_exempt: "true", currency_code: "EGP", pricing_mode: "package", start_date: "", end_date: "" };
    const parsed = updateCampaignLineSchema.parse({ ...base, line_id: randomUUID() });
    const created = await createCampaignLine(db, actor!, parsed);
    assert.ok(created.ok, created.message);
    const lineId = created.lineId;
    assert.ok(lineId);
    console.log("Created dev assignment");
    const initial = await required(admin.from("campaign_lines").select("*").eq("id", lineId).single());
    const quoteColumns = toQuotationColumns(fromCampaignRow(initial));
    delete quoteColumns.commercial_input_mode;
    await required(admin.from("quotation_items").insert({ id: item, quotation_id: quotation, ...quoteColumns }));
    await required(db.from("campaign_lines").update({ source_quotation_item_id: item }).eq("id", lineId));
    execFileSync(process.execPath, [runner, "-v", "ON_ERROR_STOP=1", "-c",
      `INSERT INTO campaign_purchase_orders(campaign_header_id,po_number,po_currency) VALUES('${campaign}','${tag}','EGP');`],
      { cwd: runnerRoot, stdio: "pipe" });
    console.log("Linked dev quotation and finance fixture");

    const vendorAssignment = await required(admin.from("campaign_influencers").select("id").eq("campaign_line_id", lineId).single());
    const io = await required(db.from("vendor_ios").insert({ assignment_id: vendorAssignment.id, campaign_header_id: campaign,
      influencer_id: oldCreator, amount: 25000, currency_code: "EGP", status: "generated", document_number: `${tag}-VIO`,
      terms_html: "Old creator document", terms_text: "Old creator-specific terms", generated_pdf_url: "old-document.pdf",
      created_by: actor, updated_by: actor }).select("id").single());
    await required(db.from("vendor_io_lines").insert({ vendor_io_id: io.id, campaign_line_id: lineId }));
    await required(db.from("campaign_lines").update({ vendor_io_id: io.id }).eq("id", lineId));

    const form = { ...base, line_id: lineId, influencer_id: newCreator, name: `${tag} new`,
      assignment_json: selection(newCreator, "instagram_reel"), cost: "40000", cost_before_vat: "40000" };
    const saved = await updateCampaignLine(db, actor!, updateCampaignLineSchema.parse(form));
    assert.equal(saved.ok, false);
    if (saved.ok) throw new Error("Expected finance revision");
    assert.equal(saved.code, "FINANCE_LOCKED", saved.message);
    const sync = createSupabaseCommercialSyncPorts(db as never);
    const current = await sync.loadQuotationMaster(item);
    assert.ok(current);
    const change = await prepareRevisionAssignmentChange(db, form, campaign, item);
    const service = createCommercialRevisionService(createSupabaseRevisionPorts(db as never), sync);
    const revision = await service.createRevision({ actorId: actor!, campaignHeaderId: campaign, quotationId: quotation, reason: tag,
      lines: buildRevisionLinesFromProposals([{ commercialLineId: item, assignmentIds: [lineId], current, proposed: { creator_cost: 40000 }, assignmentChange: change }]) });
    assert.ok(revision.ok, revision.ok ? undefined : revision.message);
    assert.ok((await service.submitRevision(revision.data.id, actor!)).ok);
    const pending = await required(admin.from("campaign_lines").select("cost_before_vat,metadata").eq("id", lineId).single());
    assert.equal(Number(pending.cost_before_vat), 25000);
    assert.equal(parseLineAssignment(pending.metadata)?.influencer_id, oldCreator);

    const reopened = createCommercialRevisionService(createSupabaseRevisionPorts(db as never), createSupabaseCommercialSyncPorts(db as never));
    await required(db.from("campaign_lines").update({ end_date: "2026-12-10" }).eq("id", lineId));
    const stale = await reopened.approveAndApplyRevision(revision.data.id, actor!);
    assert.equal(stale.ok, false, "A changed assignment must be reviewed before approval");
    const unchanged = await required(admin.from("campaign_lines").select("cost_before_vat").eq("id", lineId).single());
    assert.equal(Number(unchanged.cost_before_vat), 25000);
    await required(db.from("campaign_lines").update({ end_date: null }).eq("id", lineId));
    const applied = await reopened.approveAndApplyRevision(revision.data.id, actor!);
    assert.ok(applied.ok, applied.ok ? undefined : applied.message);
    const result = await required(admin.from("campaign_lines").select("cost_before_vat,revenue_before_vat,metadata").eq("id", lineId).single());
    assert.equal(Number(result.cost_before_vat), 40000);
    assert.equal(Number(result.revenue_before_vat), 50000);
    assert.equal(parseLineAssignment(result.metadata)?.influencer_id, newCreator);
    const linked = await required(admin.from("campaign_influencers").select("influencer_id").eq("campaign_line_id", lineId));
    assert.deepEqual(linked.map((r: any) => r.influencer_id), [newCreator]);
    const ads = await required(admin.from("assignment_deliverables").select("platform,deliverable_type").eq("campaign_line_id", lineId));
    assert.deepEqual(ads, [{ platform: "instagram", deliverable_type: "instagram_reel" }]);
    const currentIo = await required(db.from("vendor_ios").select("influencer_id,amount,terms_html,terms_text,generated_pdf_url,approved_at,status")
      .eq("id", io.id).single());
    assert.equal(currentIo.influencer_id, newCreator);
    assert.equal(Number(currentIo.amount), 40000);
    assert.equal(currentIo.terms_html, null);
    assert.equal(currentIo.terms_text, null);
    assert.equal(currentIo.generated_pdf_url, null);
    assert.equal(currentIo.approved_at, null);
    assert.equal(currentIo.status, "draft");
    console.log("PASS: dev revision persisted, reopened, approved; creator, scope and cost applied; client revenue unchanged");
    // Revenue-only price correction follows the same Approve & apply path.
    const revenueCurrent = await sync.loadQuotationMaster(item);
    assert.ok(revenueCurrent);
    const priceRevision = await service.createRevision({ actorId: actor!, campaignHeaderId: campaign, quotationId: quotation, reason: `${tag} price change`,
      lines: buildRevisionLinesFromProposals([{ commercialLineId: item, assignmentIds: [lineId], current: revenueCurrent, proposed: { client_revenue: 50434.7826 } }]) });
    assert.ok(priceRevision.ok, priceRevision.ok ? undefined : priceRevision.message);
    assert.ok((await service.submitRevision(priceRevision.data.id, actor!)).ok);
    const priceApplied = await reopened.approveAndApplyRevision(priceRevision.data.id, actor!);
    assert.ok(priceApplied.ok, priceApplied.ok ? undefined : priceApplied.message);
    const priceResult = await required(db.from("campaign_lines").select("revenue_before_vat,cost_before_vat").eq("id", lineId).single());
    assert.equal(Number(priceResult.revenue_before_vat), 50434.78);
    assert.equal(Number(priceResult.cost_before_vat), 40000);
    console.log("PASS: revenue-only Approve & apply updates the price with two-decimal rounding and preserves creator cost");
    // Match a fresh worker's persisted token after earlier approvals in a warm worker.
    for (const nextRevenue of [13636.36, 13043.47, 0, 50434.78]) {
      const persisted = await required(db.from("quotation_items")
        .select("id,cost,revenue,af_pct,cost_currency,fx_rate_to_egp,gp_pct,gp_value").eq("id", item).single());
      const expectedToken = JSON.stringify(persisted);
      const freshSync = createSupabaseCommercialSyncPorts(db as never);
      assert.equal(await freshSync.loadConcurrencyToken(item), expectedToken, "Warm and fresh instances must use the saved row");
      const before = await freshSync.loadQuotationMaster(item);
      assert.ok(before);
      console.log("Testing billing correction", before.client_revenue, "->", nextRevenue);
      const next = await service.createRevision({ actorId: actor!, campaignHeaderId: campaign, quotationId: quotation,
        reason: tag + " sequential price correction", concurrencyTokens: { [item]: expectedToken },
        lines: buildRevisionLinesFromProposals([{ commercialLineId: item, assignmentIds: [lineId], current: before,
          proposed: { client_revenue: nextRevenue, agency_fee_percent: 15 } }]) });
      assert.ok(next.ok, next.ok ? undefined : next.message);
      assert.ok((await service.submitRevision(next.data.id, actor!)).ok);
      await required(admin.from("quotation_items").update({ revenue: Number(persisted.revenue) + 1 }).eq("id", item));
      const conflicted = await reopened.approveAndApplyRevision(next.data.id, actor!);
      assert.equal(conflicted.ok, false, "A real intervening price edit must remain blocked");
      if (!conflicted.ok) assert.equal(conflicted.code, "CONCURRENCY_CONFLICT");
      await required(admin.from("quotation_items").update({ revenue: persisted.revenue }).eq("id", item));
      const approved = await reopened.approveAndApplyRevision(next.data.id, actor!);
      assert.ok(approved.ok, approved.ok ? undefined : approved.message);
      const savedLine = await required(db.from("campaign_lines").select("revenue_before_vat").eq("id", lineId).single());
      assert.equal(Number(savedLine.revenue_before_vat), nextRevenue);
      const expectedBillable = Math.round((nextRevenue + Math.round(nextRevenue * 15) / 100) * 100) / 100;
      // Reads must be correct immediately after approval, before any invoice preparation writes.
      const billing = await loadCampaignOperationalBilling(db, campaign);
      assert.equal(billing.error, undefined);
      assert.equal(billing.operational_rows.find(row => row.id === lineId)?.billable_amount, expectedBillable);
      assert.equal(billing.groups.find(row => row.line_id === lineId)?.total_value, expectedBillable);
      await prepareCampaignCommercialForInvoice(db, campaign);
      const allocations = await required(db.from("assignment_deliverables").select("billable_amount,remaining_amount").eq("campaign_line_id", lineId));
      assert.equal(Math.round(allocations.reduce((sum: number, row: any) => sum + Number(row.billable_amount), 0) * 100) / 100, expectedBillable);
      const prepared = await loadCampaignOperationalBilling(db, campaign);
      assert.equal(prepared.operational_rows.find(row => row.id === lineId)?.billable_amount, expectedBillable);
      assert.equal(Number((await freshSync.loadQuotationMaster(item))?.client_revenue), nextRevenue, "Quotation and assignment must keep the same revised price");
    }
    console.log("PASS: successive price revisions use persisted tokens; real concurrent changes remain blocked");
    await required(admin.from("invoices").insert({ id: invoice, document_number: `${tag}-INV`, client_id: template.client_id,
      issue_date: "2026-12-10", currency: "EGP", subtotal: 0, tax_amount: 0, total: 0, created_by: actor }));
    const generated = await insertPackageAssignmentLineItems(db, invoice, campaign, [lineId], { defaultVatRate: 14 });
    assert.equal(generated.error, undefined);
    assert.equal(generated.inserted, 1, "One total assignment line, not one line per deliverable");
    const invoiceTotals = await required(db.from("invoices").select("revenue_before_vat,revenue_vat_amount,revenue_after_vat").eq("id", invoice).single());
    assert.equal(Number(invoiceTotals.revenue_before_vat), 58000);
    assert.equal(Number(invoiceTotals.revenue_vat_amount), 8120);
    assert.equal(Number(invoiceTotals.revenue_after_vat), 66120);
    console.log("PASS: actual invoice generation matches revised assignment + 15% fees + 14% VAT");

  } catch (error) {
    console.error("Regression failure:", error instanceof Error ? error.message : error);
    throw error;
  } finally {
    // Only this run's UUIDs are targeted. No shared fixture or business data is removed.
    const cleanupErrors: string[] = [];
    async function remove(query: PromiseLike<any>) { const r = await query; if (r.error) cleanupErrors.push(r.error.message); }
    await remove(admin.from("invoice_line_items").delete().eq("invoice_id", invoice));
    await remove(admin.from("invoices").delete().eq("id", invoice));
    // These tables deliberately do not grant service-role deletion. The dev-only
    // SQL runner verifies the project ref and cleans up just this test campaign.
    execFileSync(process.execPath, [runner, "-v", "ON_ERROR_STOP=1", "-c",
      `BEGIN; DELETE FROM commercial_revision_lines WHERE revision_id IN (SELECT id FROM commercial_revisions WHERE campaign_header_id='${campaign}'); DELETE FROM commercial_revisions WHERE campaign_header_id='${campaign}'; DELETE FROM campaign_purchase_orders WHERE campaign_header_id='${campaign}'; DELETE FROM vendor_io_lines WHERE vendor_io_id IN (SELECT id FROM vendor_ios WHERE campaign_header_id='${campaign}'); UPDATE campaign_lines SET vendor_io_id=NULL WHERE campaign_header_id='${campaign}'; DELETE FROM vendor_ios WHERE campaign_header_id='${campaign}'; COMMIT;`],
      { cwd: runnerRoot, stdio: "pipe" });
    for (const table of ["campaign_commercial_snapshots", "assignment_deliverables", "campaign_influencers", "campaign_lines"]) {
      await remove(admin.from(table).delete().eq("campaign_header_id", campaign));
    }
    await remove(admin.from("campaign_headers").delete().eq("id", campaign));
    await remove(admin.from("quotation_items").delete().eq("quotation_id", quotation));
    await remove(admin.from("quotations").delete().eq("id", quotation));
    await remove(admin.from("influencer_platform_accounts").delete().in("influencer_id", [oldCreator, newCreator]));
    await remove(admin.from("influencers").delete().in("id", [oldCreator, newCreator]));
    if (actor) await remove(admin.auth.admin.deleteUser(actor));
    if (cleanupErrors.length) throw new Error(`QA cleanup: ${cleanupErrors.join("; ")}`);
    console.log("Development fixtures cleaned up");
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
