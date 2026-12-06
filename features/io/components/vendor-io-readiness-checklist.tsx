"use client";
import { ChevronDownIcon } from 'lucide-react';
import type { VendorIoRow } from '@/features/io/types';
import { vendorIoEmailReadiness } from '@/lib/io/vendor-io-email-readiness';
import { VendorIoInfluencerCell } from './vendor-io-influencer-cell';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';

export function VendorIoReadinessChecklist({ row, onReview }: { row: VendorIoRow; onReview?: () => void }) {
  const readiness = vendorIoEmailReadiness(row);
  const optional = row.optional_details_missing ?? [];
  if (readiness.ready && !optional.length) return <span className="vio-readiness-ready" style={{ fontSize: 11, lineHeight: "18px", color: "#14775d" }}>Ready to email</span>;
  const missing = readiness.missing;
  return <Popover>
    <PopoverTrigger asChild>
      <button type="button" className="vio-readiness-trigger" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "none", border: 0, padding: 0, fontSize: 11, lineHeight: "18px", color: readiness.ready ? "#14775d" : "#9a5b0a", cursor: "pointer" }} aria-label={`Review missing IO details for ${row.influencer_name}`}>
        {missing.length ? `${missing.length} required ${missing.length === 1 ? "detail" : "details"} missing` : readiness.ready ? `Ready to email · ${optional.length} optional ${optional.length === 1 ? "detail" : "details"} missing` : 'Not ready to email'}<ChevronDownIcon aria-hidden="true" size={13} />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" className="vio-readiness-panel" style={{ width: 330, maxWidth: "calc(100vw - 32px)", padding: 16, fontSize: 12, lineHeight: 1.5 }} onInteractOutside={event => { if (event.target instanceof Element && event.target.closest('[role="dialog"]')) event.preventDefault(); }}>
      <p className="font-semibold">{readiness.ready ? "Ready to email" : "Required before sending"}</p>
      {missing.length ? <ul style={{ listStyle: "disc", paddingLeft: 18, margin: "10px 0" }}>{missing.map(item => <li key={item}>{item}</li>)}</ul> : !readiness.ready && <p>{readiness.reason}</p>}
      {optional.length > 0 && <><p className="mt-3 font-semibold">Optional details — these do not block sending</p><ul style={{ listStyle: "disc", paddingLeft: 18, margin: "10px 0" }}>{optional.map(item => <li key={item}>{item}</li>)}</ul></>}
      <p className="text-xs text-muted-foreground">Identity and contact details are in the creator profile. Payment terms can be saved in the profile or under IO Terms. Deliverables are in the assignment.</p>
      <div className="vio-readiness-links" style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
        <VendorIoInfluencerCell creatorId={row.influencer_id} name={row.influencer_name} triggerLabel="Edit creator details" />
        {onReview && <Button type="button" size="sm" variant="outline" onClick={onReview}>Review IO terms</Button>}
      </div>
    </PopoverContent>
  </Popover>;
}
