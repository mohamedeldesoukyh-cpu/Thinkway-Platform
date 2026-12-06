"use client";
import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";


import { useState, useTransition } from "react";
import { useRefreshCampaignAfterOperationalMutation } from "@/features/campaigns/hooks/campaign-operational-refresh";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { VendorIoRow } from "@/features/io/types";
import { updateVendorIoCampaignTermsAction } from "@/features/io/update-vendor-io-campaign-terms-action";
import { VENDOR_IO_PAYMENT_PRESETS } from "@/lib/io/vendor-io-campaign-terms";
import { normalizeVendorIoCountry, resolveVendorIoCountry, vendorIoCountryLabel } from "@/lib/io/vendor-io-country";

import { VendorIoPublishingCell, VendorIoPaymentDateCell } from "./vendor-io-publishing-cell";
import { vendorIoPaymentDate } from "@/lib/io/vendor-io-dates";
import { usageRightsText } from "@/lib/io/vendor-io-scope-terms";

type Field = "payment" | "usage" | "boosting" | "country" | "exclusivity";
const selectClass = "min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function CampaignTermsForm({ row, field, onSaved }: { row: VendorIoRow; field: Field; onSaved: () => void }) {
  const refreshCampaign = useRefreshCampaignAfterOperationalMutation();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const current = row.special_payment_terms?.trim() ?? "";
  const [payment, setPayment] = useState(!current ? "inherit" : VENDOR_IO_PAYMENT_PRESETS.some(p => p === current) ? current : "custom");
  const [manual, setManual] = useState(current);
  const [exclusivity, setExclusivity] = useState(row.exclusivity ?? "");
  const [usage, setUsage] = useState(usageRightsText(row.usage_rights));
  const automaticBoosting = row.automatic_boosting_terms ?? "No boosting";
  const [boosting, setBoosting] = useState(row.boosting_terms?.trim() || automaticBoosting);
  const [customBoosting, setCustomBoosting] = useState(Boolean(row.boosting_terms?.trim()));
  const [country, setCountry] = useState(row.compliance_country_code ?? "");
  const selectedPaymentTerms = payment === "inherit" ? (row.vendor_payment_terms ?? "") : payment === "custom" ? manual : payment;
  const paymentDate = vendorIoPaymentDate(row, selectedPaymentTerms);
  const inheritedCountry = normalizeVendorIoCountry(row.creator_country_code);

  return (
    <form className="min-h-0 flex-1" style={{ display: "flex", flexDirection: "column", overflow: "hidden" }} onSubmit={event => {
      event.preventDefault();
      setMessage("");
      startTransition(async () => {
        try {
          const result = await updateVendorIoCampaignTermsAction({
            id: row.id, campaign_header_id: row.campaign_header_id, updated_at: row.updated_at,
            usage_rights: usage, exclusivity, boosting_terms: customBoosting ? boosting : "",
            special_payment_terms: payment === "inherit" ? "" : payment === "custom" ? manual : payment,
            compliance_country_code: country,
          });
          if (!result.ok) { setMessage(result.message); return; }
          toast.success(result.message);
          refreshCampaign();
          onSaved();
        } catch {
          setMessage("Could not save the terms. Please try again.");
        }
      });
    }}>
      <div style={{ overflowY: "auto", minHeight: 0, padding: "18px 20px" }}>
      <section className="space-y-4" aria-labelledby={`publishing-payment-${row.id}`}>
        <h3 id={`publishing-payment-${row.id}`} className="text-sm font-semibold">Publishing &amp; payment</h3>
        <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-muted/20 p-3">
          <div className="space-y-2"><p className="text-xs font-medium text-muted-foreground">Publishing date</p><VendorIoPublishingCell row={row} /></div>
          <div className="space-y-2"><p className="text-xs font-medium text-muted-foreground">Payment date</p><VendorIoPaymentDateCell row={row} terms={selectedPaymentTerms} /></div>
          <p className="col-span-2 text-xs text-muted-foreground" style={{ lineHeight: 1.5 }}>{paymentDate.reason}</p>
        </div>
      <div className="space-y-2">
        <Label htmlFor={`payment-${row.id}`}>Payment terms</Label>
        <select id={`payment-${row.id}`} className={selectClass} value={payment}
          onChange={e => setPayment(e.target.value)} disabled={pending} autoFocus={field === "payment"}>
          <option value="inherit">Use creator profile — {row.vendor_payment_terms ? row.vendor_payment_terms_label : "Not set"}</option>
          <optgroup label="From supplier invoice">{VENDOR_IO_PAYMENT_PRESETS.filter(value => /from invoice/i.test(value)).map(value => <option key={value} value={value}>{value}</option>)}</optgroup>
          <optgroup label="From publishing date">{VENDOR_IO_PAYMENT_PRESETS.filter(value => /from publication/i.test(value)).map(value => <option key={value} value={value}>{value}</option>)}</optgroup>
          <optgroup label="Other terms">{VENDOR_IO_PAYMENT_PRESETS.filter(value => !/from (invoice|publication)/i.test(value)).map(value => <option key={value} value={value}>{value}</option>)}</optgroup>
          <option value="custom">Custom / manual input</option>
        </select>
        {payment === "custom" && <div className="space-y-2">
          <Label htmlFor={`manual-payment-${row.id}`}>Custom payment schedule</Label>
          <Textarea id={`manual-payment-${row.id}`} value={manual} onChange={e => setManual(e.target.value)}
            maxLength={500} rows={3} required disabled={pending} />
        </div>}
      </div>
      </section>
      <section className="mt-5 space-y-4 border-t border-border pt-4" aria-labelledby={`permissions-${row.id}`}>
        <h3 id={`permissions-${row.id}`} className="text-sm font-semibold">Usage &amp; permissions</h3>
      <div className="space-y-2">
        <Label htmlFor={`usage-${row.id}`}>Usage rights</Label>
        <Textarea id={`usage-${row.id}`} value={usage} onChange={e => setUsage(e.target.value)}
          maxLength={2000} rows={3} autoFocus={field === "usage"} disabled={pending}
          placeholder="No usage rights" />
        <p className="text-xs text-muted-foreground">Defaults to No usage rights. Edit only to reflect the agreed usage rights.</p>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`boosting-${row.id}`}>Boosting</Label>
          <span className="text-xs text-muted-foreground">{customBoosting ? "Custom" : "From deliverables"}</span>
        </div>
        <Textarea id={`boosting-${row.id}`} value={boosting} onChange={e => { setBoosting(e.target.value); setCustomBoosting(true); }}
          maxLength={2000} rows={3} autoFocus={field === "boosting"} disabled={pending} placeholder="No boosting" />
        <p className="text-xs text-muted-foreground">Filled from this assignment’s boosting deliverables. Edit to use different IO wording.</p>
        {customBoosting && <Button type="button" variant="outline" size="sm" style={{ minHeight: 44 }} disabled={pending} onClick={() => { setBoosting(automaticBoosting); setCustomBoosting(false); }}>Reset to deliverables</Button>}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`exclusivity-${row.id}`}>Exclusivity</Label>
        <Textarea id={`exclusivity-${row.id}`} value={exclusivity} onChange={e => setExclusivity(e.target.value)}
          maxLength={2000} rows={2} autoFocus={field === "exclusivity"} disabled={pending}
          placeholder="Non-exclusive, or specify the agreed category, territory and period" />
        <p className="text-xs text-muted-foreground">Leave blank for non-exclusive. Appears in the IO’s Engagement section.</p>
      </div>
      </section>
      <section className="mt-5 space-y-3 border-t border-border pt-4" aria-labelledby={`compliance-${row.id}`}>
        <h3 id={`compliance-${row.id}`} className="text-sm font-semibold">Compliance</h3>
      <div className="space-y-2">
        <Label htmlFor={`country-${row.id}`}>Local compliance country</Label>
        <select id={`country-${row.id}`} className={selectClass} value={country}
          onChange={e => setCountry(e.target.value)} disabled={pending} autoFocus={field === "country"}>
          <option value="">{inheritedCountry ? `Use creator country — ${vendorIoCountryLabel(inheritedCountry)}` : "Use existing default — Egypt"}</option>
          <option value="AE">United Arab Emirates</option>
          <option value="EG">Egypt</option>
        </select>
        <p className="text-xs text-muted-foreground">Sets the local-compliance clause. The governing-law clause remains Egypt.</p>
      </div>
      </section>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background px-5 py-3">
        <Button type="button" variant="outline" style={{ minHeight: 44 }} onClick={onSaved} disabled={pending}>Cancel</Button>
        <Button type="submit" style={{ minHeight: 44 }} disabled={pending || (payment === "custom" && !manual.trim())}>
          {pending ? "Saving…" : "Save IO terms"}
        </Button>
      </div>
    </form>
  );
}

export function VendorIoCampaignTermsEditor({ row, field = "payment", triggerLabel, onNavigate, open: controlledOpen, onOpenChange, hideTrigger = false }: { row: VendorIoRow; field?: Field; triggerLabel?: string; onNavigate?: () => void; open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean }) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (value: boolean) => { setLocalOpen(value); onOpenChange?.(value); };
  const label = field === "usage" ? usageRightsText(row.usage_rights)
    : field === "boosting" ? row.boosting_terms?.trim() || row.automatic_boosting_terms || "No boosting"
    : field === "exclusivity" ? row.exclusivity?.trim() || "Non-exclusive"
    : field === "country" ? vendorIoCountryLabel(resolveVendorIoCountry(row.compliance_country_code, row.creator_country_code))
    : row.effective_payment_terms_label || "Set payment terms";
  return <Dialog open={open} onOpenChange={value => { setOpen(value); if (value) onNavigate?.(); }}>
    {!hideTrigger && <DialogTrigger asChild>
      <button type="button" disabled={Boolean(row.is_superseded || row.sent_at || row.delivered_at || row.approved_at)}
        title={row.is_superseded || row.sent_at || row.delivered_at || row.approved_at ? "Issued IO terms are protected. Create a revision to change them." : undefined}
        aria-label={`Edit ${field === "usage" ? "usage rights" : field === "boosting" ? "boosting" : field === "exclusivity" ? "exclusivity" : field === "country" ? "compliance country" : "payment terms"} for ${row.influencer_name}`}
        className="min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-left text-sm leading-snug text-primary hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
        {triggerLabel ?? label}
      </button>
    </DialogTrigger>}
    <DialogContent style={{ display: "flex", flexDirection: "column" }} className="max-h-[90dvh] overflow-hidden rounded-xl border border-border bg-background p-0 sm:max-w-xl">
      <DialogHeader className="shrink-0 border-b border-border bg-muted/30 px-5 py-4 pr-12">
        <DialogTitle className="text-base font-bold tracking-tight">Campaign IO terms</DialogTitle>
        <DialogDescription>{row.influencer_name} · {formatDocumentNumberForDisplay(row.document_number)}. Changes apply only to this IO in {row.campaign_name}.</DialogDescription>
      </DialogHeader>
      {open && <CampaignTermsForm key={`${row.id}:${row.updated_at}`} row={row} field={field} onSaved={() => setOpen(false)} />}
    </DialogContent>
  </Dialog>;
}
