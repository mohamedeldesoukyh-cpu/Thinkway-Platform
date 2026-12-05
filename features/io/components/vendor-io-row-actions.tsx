"use client";
import { DocumentWindowLink } from "@/components/navigation/document-window-link";


import { VendorIoReadinessChecklist } from "./vendor-io-readiness-checklist";
import { MoreHorizontalIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { VendorIoUngenerateTrigger } from "./vendor-io-ungenerate-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  canRecordVendorIoManualApproval,
  VendorIoManualApproveButton,
} from "@/features/io/components/vendor-io-manual-approve-button";
import { VendorIoSendButton } from "@/features/io/components/vendor-io-send-button";
import { VendorIoShareLink } from "./vendor-io-share-link";
import type { VendorIoRow } from "@/features/io/types";

import { VendorIoCancelTrigger } from "./vendor-io-cancel-dialog";
import { isActiveVendorIo } from "@/lib/io/active-vendor-io";
import { VendorIoUndoManualAcceptance } from './vendor-io-undo-manual-acceptance';

type Props = {
  row: VendorIoRow;
  onViewDetail: (ioId: string) => void;
  compact?: boolean;
};

/** Primary delivery action and the existing overflow options. */
export function VendorIoRowActions({ row, onViewDetail }: Props) {
  const openingDetails = useRef(false);
  const [feedback, setFeedback] = useState<{ pending: boolean; ok: boolean; message: string | undefined } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const signedUrl = row.attachment_url?.trim() || "";
  const canApprove = canRecordVendorIoManualApproval(row);


  return (
    <div className="vio-row-actions" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, minWidth: 350, textAlign: "left" }}>
      <div className="vio-action-toolbar" style={{ display: "flex", flexWrap: "nowrap", alignItems: "flex-start", justifyContent: "flex-end", gap: 8, width: "100%" }}>
      <Button type="button" size="sm" variant="outline" className="h-8 whitespace-nowrap text-xs" onClick={() => onViewDetail(row.id)}>Review &amp; complete IO</Button>
      <VendorIoSendButton row={row} variant="default" size="sm" mode="email" showReadiness={false} onFeedback={setFeedback} compact className="h-8 shrink-0 whitespace-nowrap px-3 text-xs font-semibold" />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0"
            aria-label="More Vendor IO actions"
          >
            <MoreHorizontalIcon className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-72"
          onCloseAutoFocus={(event) => {
            // Keep focus in the newly opened drawer instead of dismissing it
            // by returning focus to the menu trigger outside the drawer.
            if (openingDetails.current) {
              event.preventDefault();
              openingDetails.current = false;
            }
          }}
        >
          <DropdownMenuItem onSelect={() => {
            openingDetails.current = true;
            onViewDetail(row.id);
          }}>
            Review &amp; complete IO
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <DocumentWindowLink
              href={`/ios/vendor/${row.id}/preview`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View IO
            </DocumentWindowLink>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a
              href={`/api/vendor-ios/${row.id}/document?format=pdf&download=1`}
              download
            >
              Download PDF
            </a>
          </DropdownMenuItem>
          {signedUrl ? (
            <DropdownMenuItem asChild>
              <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                Open signed copy
              </a>
            </DropdownMenuItem>
          ) : null}
          <div className="px-2 py-1.5"><VendorIoSendButton row={row} mode="manual" compact /></div>
          {row.status === "sent" && <div className="px-2 py-1.5"><VendorIoShareLink id={row.id} /></div>}
          <div className="px-2 py-1.5"><VendorIoUndoManualAcceptance row={row} /></div>
          <VendorIoUngenerateTrigger row={row} variant="menu" disabled={!row.ungenerate_eligible} title={row.ungenerate_ineligible_reason ?? undefined} onBeforeOpen={() => { openingDetails.current = true; }} />
          {!row.ungenerate_eligible && <p className="px-2 pb-2 text-xs text-muted-foreground">{row.ungenerate_ineligible_reason || "This IO cannot be withdrawn in its current state."}</p>}
          {canApprove ? (
            <>
              <DropdownMenuSeparator />
              <div className="px-1.5 py-1" onClick={(event) => event.stopPropagation()}>
                <VendorIoManualApproveButton
                  row={row}
                  size="sm"
                  variant="outline"
                  className="h-8 w-full justify-center text-[11px]"
                />
              </div>
            </>
          ) : null}
          {isActiveVendorIo(row) ? <><DropdownMenuSeparator /><DropdownMenuItem className="text-red-600 focus:text-red-700 focus:bg-red-50" onSelect={() => { openingDetails.current = true; setCancelOpen(true); }}>Cancel IO</DropdownMenuItem></> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      </div>
      {feedback?.message && <p className="vio-row-feedback" style={{ fontSize: 11, lineHeight: 1.4, width: "100%", maxWidth: 390, overflowWrap: "anywhere", color: feedback.pending || feedback.ok ? undefined : "#b42318" }} role={feedback.pending || feedback.ok ? "status" : "alert"}>{feedback.message}</p>}
      {!feedback?.pending && <VendorIoReadinessChecklist row={row} onReview={() => onViewDetail(row.id)} />}
      <VendorIoCancelTrigger row={row} open={cancelOpen} onOpenChange={setCancelOpen} />
    </div>
  );
}
