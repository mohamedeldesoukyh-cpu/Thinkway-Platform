const entityLabels: Record<string, string> = {
  campaign_lines: "Assignment", campaign_headers: "Campaign", campaigns: "Campaign",
  campaign_deliverables: "Deliverable", campaign_publications: "Publication",
  vendor_ios: "Vendor IO", client_ios: "Client IO", invoices: "Invoice",
  payments: "Payment", receipts: "Receipt",
};

/** Display-only labels; original event codes and saved summaries remain unchanged. */
export function activityEntityLabel(entity: string | null | undefined): string {
  if (!entity) return "—";
  return entityLabels[entity] ?? entity.replace(/_/g, " ").replace(/^./, value => value.toUpperCase());
}

export function activityDisplayLabel(item: { summary?: string | null; action: string; entity_type: string }): string {
  const summary = item.summary?.trim();
  const generated = `${item.action} · ${item.entity_type}`;
  if (summary && summary !== generated && summary !== item.action) return summary;
  const action = ({ update: "updated", insert: "created", create: "created", delete: "deleted" } as Record<string, string>)[item.action];
  return action ? `${activityEntityLabel(item.entity_type)} ${action}` : `${activityEntityLabel(item.entity_type)} · ${item.action.replace(/_/g, " ")}`;
}
