"use client";
import { useState } from "react";
import { ChevronDownIcon } from 'lucide-react';
import styles from './vendor-io-register.module.css';
import type { VendorIoRow } from '@/features/io/types';
import { vendorIoEmailReadiness } from '@/lib/io/vendor-io-email-readiness';
import { VendorIoCampaignTermsEditor } from './vendor-io-campaign-terms-editor';
import { vendorIoRequirementDestination, type VendorIoRequirementTab } from '@/lib/io/vendor-io-requirement-destination';
import { useRefreshCampaignAfterOperationalMutation } from '@/features/campaigns/hooks/campaign-operational-refresh';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';

export function VendorIoReadinessChecklist({ row, onReview, onNavigate }: { row: VendorIoRow; onReview?: () => void; onNavigate?: (tab: VendorIoRequirementTab) => void }) {
  const [open, setOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const refresh = useRefreshCampaignAfterOperationalMutation();
  const issue = (item: string) => {
    const destination = vendorIoRequirementDestination(item, Boolean(row.creator_registration?.agency));
    const style = { display: 'block', width: '100%', padding: '9px 10px', border: '1px solid #dce3ed', borderRadius: 6, textAlign: 'left' as const, color: '#1754b8', background: '#fff', fontSize: 12 };
    if (destination.kind === 'payment') return <button type="button" style={style} disabled={Boolean(row.is_superseded || row.sent_at || row.delivered_at || row.approved_at)} onClick={() => { setOpen(false); setTermsOpen(true); onNavigate?.('terms'); }}>{item} →</button>;
    if (destination.kind === 'profile') {
      const params = new URLSearchParams({ tab: destination.profileTab, missing: destination.field, io: row.id, campaign: row.campaign_header_id });
      return <a style={style} onClick={() => setOpen(false)} href={`/vendors/${row.influencer_id}?${params}`} target="_blank" rel="noopener noreferrer" title="Opens creator profile in a new tab">{item} ↗<span className="sr-only"> — opens creator profile in a new tab</span></a>;
    }
    if (destination.kind === 'assignment') return <a style={style} onClick={() => setOpen(false)} href={`/campaigns/${row.campaign_header_id}?tab=lines&line=${row.assignment_id}`}>{item} →</a>;
    if (destination.kind === 'document') return <a style={style} href={`/ios/vendor?campaign=${row.campaign_header_id}&io=${row.id}#vendor-io-document-actions-${row.id}`} onClick={event => {
      setOpen(false);
      const target = document.getElementById(`vendor-io-document-actions-${row.id}`);
      if (target && target.getClientRects().length) { event.preventDefault(); onNavigate?.('activity'); target.scrollIntoView({ block: 'center' }); target.focus(); }
    }}>{item} — open document actions →</a>;
    return <button type="button" style={style} onClick={() => { setOpen(false); refresh(); }}>{item} — refresh ↻</button>;
  };
  const readiness = vendorIoEmailReadiness(row);
  const optional = row.optional_details_missing ?? [];
  if (readiness.ready && !optional.length) return <span className={`vio-readiness-ready ${styles.ready}`}>Ready to email</span>;
  const missing = readiness.missing;
  return <><Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" className={`vio-readiness-trigger ${styles.readiness}`} aria-label={`Review missing IO details for ${row.influencer_name}`}>
        {missing.length > 0 ? <span className={styles.required}>{missing.length} required</span> : <span className={readiness.ready ? styles.ready : styles.required}>{readiness.ready ? 'Ready to email' : 'Not ready'}</span>}
        {optional.length > 0 && <span className={styles.optional}>{optional.length} optional</span>}
        <ChevronDownIcon aria-hidden="true" size={13} />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" className="vio-readiness-panel" style={{ width: 330, maxWidth: "calc(100vw - 32px)", padding: 16, fontSize: 12, lineHeight: 1.5 }} onInteractOutside={event => { if (event.target instanceof Element && event.target.closest('[role="dialog"]')) event.preventDefault(); }}>
      <p className="font-semibold">{readiness.ready ? "Ready to email" : "Required before sending"}</p>
      {missing.length ? <ul style={{ listStyle: "none", padding: 0, margin: "10px 0", display: "grid", gap: 6 }}>{missing.map(item => <li key={item}>{issue(item)}</li>)}</ul> : !readiness.ready && <p>{readiness.reason}</p>}
      {optional.length > 0 && <><p className="mt-3 font-semibold">Optional details — these do not block sending</p><ul style={{ listStyle: "none", padding: 0, margin: "10px 0", display: "grid", gap: 6 }}>{optional.map(item => <li key={item}>{issue(item)}</li>)}</ul></>}
      <p className="text-xs text-muted-foreground">Identity and contact details are in the creator profile. Payment terms can be saved in the profile or under IO Terms. Deliverables are in the assignment.</p>
      <div className="vio-readiness-links" style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>

        {onReview && <Button type="button" size="sm" variant="outline" onClick={() => { setOpen(false); onReview(); }}>Review IO terms</Button>}
      </div>
    </PopoverContent>
  </Popover><VendorIoCampaignTermsEditor row={row} hideTrigger open={termsOpen} onOpenChange={setTermsOpen} /></>;
}
