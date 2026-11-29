"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export const CampaignAccountingLockContext = createContext(false);
export const useCampaignAccountingLock = () => useContext(CampaignAccountingLockContext);
const AccountingLockWarningContext = createContext<() => void>(() => {});
export const useAccountingLockWarning = () => useContext(AccountingLockWarningContext);

export function CampaignAccountingLockProvider({ locked, children, warningRequested = false, onWarningDismiss }: { locked: boolean; children: ReactNode; warningRequested?: boolean; onWarningDismiss?: () => void }) {
  const [open, setOpen] = useState(false);
  const dismiss = () => { setOpen(false); onWarningDismiss?.(); };
  return <CampaignAccountingLockContext.Provider value={locked}>
    <AccountingLockWarningContext.Provider value={() => { if (locked) setOpen(true); }}>
      <div className="contents" onPointerDownCapture={event => {
        if (locked && event.target instanceof Element && event.target.closest('[data-accounting-locked-control="true"]')) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }
      }}>
        {children}
      </div>
      <Dialog open={(open || warningRequested) && locked} onOpenChange={next => { if (!next) dismiss(); }}>
        <DialogContent>
          <DialogTitle>Posted assignments locked</DialogTitle>
          <DialogDescription>Only assignments covered by posted documents and shared campaign settings are locked. Other assignments remain editable. Unpost before correcting posted assignments.</DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={dismiss}>Close</Button>
            <Button asChild><a href="/finance/post-to-accounting">Open Post to Accounting</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AccountingLockWarningContext.Provider>
  </CampaignAccountingLockContext.Provider>;
}
