'use client';
import { PostToAccounting } from '../redesign/PostToAccounting';
import { mediaPostingApi } from '../redesign/api';
export function AccountingPostingQueue({ company, manage, today }: {
  company: string | null; manage: boolean; today: string;
}) {
  return <PostToAccounting company={company} today={today}
    permissions={{ read: true, manage }} api={mediaPostingApi}/>;
}
