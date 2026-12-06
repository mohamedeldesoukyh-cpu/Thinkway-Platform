"use client";

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import {AccountingLockReferences} from './accounting-lock-references';
import type {AccountingLockReference} from '../accounting-lock-reference';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export const CampaignAccountingLockContext = createContext(false);
export const useCampaignAccountingLock = () => useContext(CampaignAccountingLockContext);
const AccountingLockWarningContext = createContext<() => void>(() => {});
export const useAccountingLockWarning = () => useContext(AccountingLockWarningContext);

export function CampaignAccountingLockProvider({ campaignId, locked, children, warningRequested = false, onWarningDismiss }: { campaignId:string; locked: boolean; children: ReactNode; warningRequested?: boolean; onWarningDismiss?: () => void }) {
  const [open, setOpen] = useState(false);
  const [documents,setDocuments]=useState<AccountingLockReference[]|null>(null),[error,setError]=useState('');
  const visible=(open||warningRequested)&&locked;
  useEffect(()=>{if(!visible)return;const controller=new AbortController();
    void fetch('/api/campaigns/accounting-locks?campaign='+encodeURIComponent(campaignId),{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setDocuments(data);setError('');}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();
  },[visible,campaignId]);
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
          <p>Posted documents in this campaign:</p>
          {error?<p role="alert">{error}</p>:documents===null?<p role="status">Loading posted references…</p>:documents.length?<AccountingLockReferences documents={documents}/>:<p>No posted documents remain. Refresh the campaign to update its lock status.</p>}
          <DialogFooter>
            <Button variant="outline" onClick={dismiss}>Close</Button>
            <Button asChild><a href="/finance/post-to-accounting">Open Post to Accounting</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AccountingLockWarningContext.Provider>
  </CampaignAccountingLockContext.Provider>;
}
