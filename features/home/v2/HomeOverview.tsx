"use client";
import { useRouter } from "next/navigation";
import "./home.css";
/* ==========================================================================
   HomeOverview — the page.

   Replaces features/home/components/home-page.tsx.

   Reading order, which is also the DOM order and the mobile order:
     header (identity · nav · scope · section jumps)
     focus + the two action-linked balances          ← the signature band
     four performance metrics
     needs attention              |  recent campaigns
                                  |  operations
                                  |  VAT
                                  |  assigned creators
                                  |  quick access

   This component is presentational. It takes typed props, holds only
   client interaction state (theme, filters, disclosures) and performs no
   fetching and no finance maths of its own.
   ========================================================================== */
import React, { useMemo } from 'react';
import type { HomeOverviewProps } from './types';
import { alertCount, selectFocus } from './home-data';
import { HomeHeader } from './components/HomeHeader';
import { DailyFocus } from './components/DailyFocus';
import { FinancialSnapshot } from './components/FinancialSnapshot';
import { AttentionQueue } from './components/AttentionQueue';
import { RecentCampaigns } from './components/RecentCampaigns';
import { OperationsSummary } from './components/OperationsSummary';
import { VatSummary } from './components/VatSummary';
import { TopVendors } from './components/TopVendors';
import { QuickAccess } from './components/QuickAccess';
import {
  HomeEmptyWorkspace, HomeLoadError, HomeRestricted, HomeSkeleton,
} from './components/states';

export function HomeOverview(props: HomeOverviewProps) {
  const { snapshot, status, vat, vatStatus, loadedAt, onRetry } = props;
  const router = useRouter();
  const retry = onRetry ?? (() => router.refresh());
  const now = new Date(loadedAt);

  const focus = useMemo(
    () => (snapshot ? selectFocus(snapshot) : null), [snapshot]);
  const alerts = snapshot ? alertCount(snapshot) : 0;

  /* a workspace with genuinely nothing in it */
  const blank = !!snapshot
    && snapshot.active_campaigns === 0
    && snapshot.total_revenue === 0
    && snapshot.outstanding_revenue === 0
    && snapshot.unbilled === 0
    && snapshot.pipeline_revenue === 0
    && snapshot.po_total === 0
    && snapshot.recent_campaigns.length === 0
    && snapshot.top_vendors.length === 0
    && alerts === 0;

  const sections = [
    { href: '#attention', label: 'Needs attention', count: alerts },
    { href: '#campaigns', label: 'Campaigns' },
    { href: '#vat', label: 'VAT' },
    { href: '#quick-access', label: 'Quick access' },
  ];

  return (
    <div className="thinkway-home-v2">
      <HomeHeader
        currency={snapshot?.currency_code ?? '—'}
        now={now}
        loadedAt={loadedAt}
        serialNavigation={props.serialNavigation}
        accountNavigation={props.accountNavigation}
        sections={sections} />

      <div className="thw-main">
        <h1 className="thw-sr">Home overview</h1>
        {status === 'loading' ? (
          <HomeSkeleton />
        ) : status === 'forbidden' ? (
          <HomeRestricted />
        ) : status === 'error' || !snapshot || !focus ? (
          <HomeLoadError onRetry={retry} />
        ) : (<>
          {blank && <HomeEmptyWorkspace greetingName={snapshot.greetingName} />}

          {/* ---- the signature band: focus, asymmetric against balances -- */}
          <div className="thw-band">
            <DailyFocus
              greetingName={snapshot.greetingName}
              focus={focus}
              currency={snapshot.currency_code}
              alertCount={alerts} />
            <FinancialSnapshot snapshot={snapshot} part="balances" />
          </div>

          <FinancialSnapshot snapshot={snapshot} part="strip" />

          {/* ---- the working area, roughly 8/4 ---- */}
          <div className="thw-work">
            <div className="thw-work__a">
              <AttentionQueue snapshot={snapshot} />
            </div>
            <div className="thw-work__b">
              <RecentCampaigns snapshot={snapshot} />
              <OperationsSummary snapshot={snapshot} />
              <VatSummary data={vat} status={vatStatus} onRetry={retry} />
              <TopVendors snapshot={snapshot} />
              <QuickAccess currency={snapshot.currency_code} />
            </div>
          </div>
        </>)}
      </div>
    </div>
  );
}
