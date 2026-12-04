import type { CustomColumn } from "@/lib/reports/custom/custom-report";

export const FIELD_GROUPS: { label: string; keys: CustomColumn[] }[] = [
  { label: "Campaign details", keys: ["campaignNumber", "group", "client", "brand", "campaign", "date", "plannedDate", "wentLive", "wentLiveDate"] },
  { label: "Actual · completed and invoiced", keys: ["revenue", "cost", "gp"] },
  { label: "ACC · completed, not invoiced", keys: ["accruedRevenue", "accruedCost", "accruedGp"] },
  { label: "BIH · Budget in hand", keys: ["bihRevenue", "bihCost", "bihGp"] },
  { label: "Total · Actual + ACC + BIH", keys: ["totalRevenue", "totalCost", "totalGp"] },
  { label: "Revenue share", keys: ["revenueShare"] },
  { label: "Creator details", keys: ["creator", "deliverables", "platform"] },
];
export const FIELD_DESCRIPTIONS: Record<CustomColumn, string> = {
  plannedDate: "Planned posting date or date range for this row",
  date: "Campaign start date", wentLive: "Yes when recorded activity has gone live", wentLiveDate: "First recorded live date for this row",
  campaignNumber: "Campaign document number", group: "Client holding group", client: "Billing client", brand: "Campaign brand", campaign: "Campaign title",
  revenue: "Actual revenue · service completed and invoiced", accruedRevenue: "ACC revenue · service completed but not invoiced", bihRevenue: "BIH revenue · not yet completed/went live, including advance invoices", totalRevenue: "Actual + ACC + BIH revenue; only Actual + ACC is recognized",
  cost: "Costs matching Actual revenue", accruedCost: "Costs matching ACC revenue", bihCost: "Costs matching BIH revenue", totalCost: "Actual + ACC + BIH costs",
  gp: "Actual revenue − Actual cost", accruedGp: "ACC revenue − ACC cost", bihGp: "BIH revenue − BIH cost", totalGp: "Actual + ACC + BIH gross profit",
  revenueShare: "Campaign revenue share (allocated per creator)", creator: "Turns on one row per creator", deliverables: "Deliverable quantities and types", platform: "Instagram, TikTok, and other platforms", vat: "Added by Include VAT · always last",
};
