'use client';
import { PostToAccounting } from '../redesign/PostToAccounting';
import { mediaPostingApi } from '../redesign/api';
import { useState } from 'react';
import { PrebillingWorkspace } from './prebilling-workspace';
export function AccountingPostingQueue({ company, manage, today }: {
  company: string | null; manage: boolean; today: string;
}) {
  const [tab, setTab] = useState<'documents' | 'prebilling'>('documents');
  return <><div className="mb-3 flex gap-2" aria-label="Posting workspace">
    <button className="rounded border px-4 py-2" aria-pressed={tab === 'documents'} onClick={() => setTab('documents')}>Documents</button>
    <button className="rounded border px-4 py-2" aria-pressed={tab === 'prebilling'} onClick={() => setTab('prebilling')}>Prebilling &amp; achievements</button>
  </div>{tab === 'documents' ? <PostToAccounting company={company} today={today}
    permissions={{ read: true, manage }} api={mediaPostingApi}/> : <PrebillingWorkspace company={company} manage={manage} today={today}/>}</>;
}
