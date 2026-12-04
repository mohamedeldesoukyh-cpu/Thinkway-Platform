import type { SupabaseClient } from "@supabase/supabase-js";
import { updateCampaignLineSchema } from "@/features/campaigns/schemas";
import { parseLineAssignment } from "@/lib/campaigns/line-assignment";
import { updateCampaignLine } from "@/lib/services/campaigns/campaign-line-service";
import { fetchCampaignLineById } from "@/lib/services/campaigns/repositories/campaign-line-query";
import { diffMasterChanges } from "./field-registry";
import { hasPermission } from "@/lib/auth/permissions";
import type { CommercialRevisionLineInput, RevisionAssignmentChange } from "./commercial-revision-types";

/** Financial approval may update row prices; only operational scope is compared. */
export function assignmentScopeSnapshot(row: Record<string, unknown>): string {
  const assignment = parseLineAssignment(row.metadata as Record<string, unknown> | null);
  return JSON.stringify({
    influencer: row.influencer_id ?? assignment?.influencer_id ?? null,
    start: row.start_date ?? null, end: row.end_date ?? null,
    pricing: assignment?.pricing_mode ?? "package",
    platforms: assignment?.platforms.map(p => [p.account_id, p.platform, p.deliverables]) ?? [],
    rows: (assignment?.commercial_rows ?? []).map(r => {
      const scope = r as unknown as Record<string, unknown>;
      return ["id", "platform", "deliverable_type", "quantity", "live_date", "notes", "schedule_mode", "post_schedules"]
        .map(key => scope[key] ?? null);
    }),
  });
}

export async function prepareRevisionAssignmentChange(
  supabase: SupabaseClient, form: Record<string, string>, campaignId: string, commercialLineId: string
): Promise<RevisionAssignmentChange> {
  const parsed = updateCampaignLineSchema.parse(form);
  if (parsed.campaign_id !== campaignId) throw new Error("Replacement belongs to a different campaign");
  const { data: existing, error } = await fetchCampaignLineById(supabase, parsed.line_id, campaignId);
  if (error || !existing || existing.source_quotation_item_id !== commercialLineId) {
    throw new Error("Replacement assignment does not belong to this Commercial Line");
  }
  const previousId = (existing as { influencer_id?: string | null }).influencer_id;
  if (previousId === parsed.influencer_id) throw new Error("Select a different replacement creator");
  const { data: creator, error: creatorError } = await supabase.from("influencers")
    .select("display_name").eq("id", parsed.influencer_id).single();
  if (creatorError || !creator) throw new Error("Replacement creator not found");
  const selection = JSON.parse(parsed.assignment_json) as { platforms?: Array<{ platform: string; deliverables: string[] }> };
  return {
    // Store only accepted assignment fields, never framework action metadata.
    form: Object.fromEntries(Object.entries(parsed).filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, value == null ? "" : String(value)])),
    expectedScope: assignmentScopeSnapshot(existing),
    previousCreator: parseLineAssignment(existing.metadata)?.influencer_name ?? previousId ?? "Previous creator",
    replacementCreator: creator.display_name,
    deliverables: (selection.platforms ?? []).flatMap(p => p.deliverables.map(d => `${p.platform}: ${d.replaceAll("_", " ")}`)),
  };
}

export async function validateRevisionAssignmentChange(
  supabase: SupabaseClient, line: CommercialRevisionLineInput, campaignId: string, actorId: string
): Promise<void> {
  const change = line.assignmentChange;
  if (!change) return;
  const [write, admin] = await Promise.all([hasPermission(supabase, "campaigns.write"), hasPermission(supabase, "campaigns.admin")]);
  if (!write && !admin) throw new Error("Applying a creator replacement also requires campaign edit permission");
  const parsed = updateCampaignLineSchema.parse(change.form);
  if (parsed.campaign_id !== campaignId || line.assignmentIds?.length !== 1 || line.assignmentIds[0] !== parsed.line_id) {
    throw new Error("Replacement requires the exact linked assignment; shared Commercial Lines must be separated first");
  }
  const { data: existing, error } = await fetchCampaignLineById(supabase, parsed.line_id, campaignId);
  if (error || !existing || existing.source_quotation_item_id !== line.commercialLineId) throw new Error("Replacement assignment linkage changed");
  if (assignmentScopeSnapshot(existing) !== change.expectedScope) throw new Error("The creator or deliverables changed after this revision was prepared. Review the assignment and submit a new revision.");
  const checked = await updateCampaignLine(supabase, actorId, parsed, { validationOnly: true });
  if (!checked.ok) throw new Error(checked.message);
  if (!checked.validatedCommercial) throw new Error("Could not validate replacement pricing");
  const expected = { ...line.oldValues, ...line.newValues };
  const differences = diffMasterChanges(expected, checked.validatedCommercial).fieldChanges;
  if (differences.length) throw new Error(`Replacement pricing must match the revision: ${differences.map(f => f.label).join(", ")}`);
}

export async function applyRevisionAssignmentChange(
  supabase: SupabaseClient, line: CommercialRevisionLineInput, campaignId: string, actorId: string
): Promise<void> {
  if (!line.assignmentChange) return;
  // Recheck scope and accounting locks immediately before the normal save path.
  await validateRevisionAssignmentChange(supabase, line, campaignId, actorId);
  const parsed = updateCampaignLineSchema.parse(line.assignmentChange.form);
  const saved = await updateCampaignLine(supabase, actorId, parsed);
  if (!saved.ok) throw new Error(`Approved prices were applied, but the replacement is not complete: ${saved.message}`);
}
