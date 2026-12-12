import dynamic from "next/dynamic";
import { CreatorCategoryEditor } from "../creator-category-editor";
import { hasUgcCategory, toggleUgcCategory } from "@/lib/creators/ugc-category";
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { CREATOR_COUNTRY_OPTIONS as COUNTRY_OPTIONS } from "@/lib/creators/country-options";
import { createPortal } from "react-dom";

import { formatDistanceToNow } from "date-fns";
import { BadgeCheckIcon, ChevronLeftIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { PlatformIcon } from "@/lib/performance/platform-icon";

/*
 * The pack's geometry — `.tw-cp__w` grid, `.tw-cp__av` 84px avatar circle,
 * `.tw-scrim` — lives in the frozen foundation sheet, which until now was
 * imported only by `app/(dashboard)/discovery/layout.tsx`. Rendered from any
 * other route (Studio creator details, quotations, campaign match, compare) the
 * markup arrived unstyled: `.tw-cp__av` had no size, so the avatar `<img>` fell
 * back to its intrinsic dimensions and covered the screen. The portal root
 * carries `.discovery-suite` itself, and every rule in the frozen sheet is
 * scoped under that class, so importing it here styles the pack wherever it
 * renders and changes nothing outside it. Same pattern as
 * `home-dashboard-pack`. The legacy suite sheet is deliberately NOT imported:
 * it carries one unscoped `.tip` rule that the app sidebar also uses.
 */
import "@/app/styles/discovery.css";
import "@/app/styles/discovery-suite-creator-profile.css";

import { CountryFlagBadge } from "@/components/creator/country-flag-badge";
import { CreatorAvatarImage } from "@/components/creator/creator-avatar-image";
import { AB, F, ini } from "@/lib/discovery/suite/helpers";
import { resolveCountryCode } from "@/lib/creators/country-code";
import {
  formatCreatorCountryLabels,
  normalizeCountryCode,
} from "@/lib/creators/creator-display-utils";
import { resolveCreatorRecencyIso } from "@/lib/creators/creator-hover-details";
import { cn } from "@/lib/utils";
import type { UnifiedCreatorPlatform } from "@/lib/creators/types";
import { creatorCardDensity, creatorCardV2 } from "@/lib/creators/creator-card-v2";

const ProfileAnalyticsActions = dynamic(
  () => import("@/features/profile-analytics/actions").then((module) => module.ProfileAnalyticsActions),
  { ssr: false },
);

export function formatDiscoveryPackRelativeAge(
  lastEnrichedAt?: string | null,
  updatedAt?: string | null
): string {
  const iso = resolveCreatorRecencyIso(lastEnrichedAt, updatedAt);
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return formatDistanceToNow(date, { addSuffix: true });
}

export type DiscoverySuiteCreatorProfileSimilarItem = {
  unifiedId: string;
  displayName: string;
  handle: string | null;
  score: number;
  updatedLabel: string;
  avatarUrl?: string | null;
  profileUrl?: string | null;
};

export type DiscoverySuiteCreatorProfilePlatformChip = {
  id: string;
  label: string;
  followers: number | null;
  selected: boolean;
};

type KvRow = { label: string; value: string };

type Props = {
  open: boolean;
  title: string;
  displayName: string;
  verified?: boolean;
  handleLabel: string | null;
  avatarUrl: string | null;
  profileUrl?: string | null;
  flagCode: string | null;
  metaLine: string;
  meta?: { location: string; freshness: string; freshnessTone: "fresh" | "ageing" | "stale" | "unknown" };
  investmentScore: number | null;
  investmentLabel: string;
  investmentSubline: string | null;
  sourceConfidence?: number;
  eciLoading: boolean;
  onSkipEciLoading?: () => void;
  platforms: DiscoverySuiteCreatorProfilePlatformChip[];
  onSelectPlatform: (id: string) => void;
  onRemovePlatform?: (id: string) => void;
  onAddPlatform: () => void;
  tierLabel: string | null;
  analyticsFacts?: UnifiedCreatorPlatform["profile_analytics_facts"];
  /** Canonical PR category — stored on influencers.categories. */
  categories?: string[];
  categoriesBusy?: boolean;
  onCategoriesChange?: (categories: string[]) => void | boolean | Promise<void | boolean>;
  countryCode?: string;
  countryBusy?: boolean;
  onCountryChange?: (country: string) => void;
  prChecked?: boolean;
  prBusy?: boolean;
  canEditPr?: boolean;
  onTogglePr?: (enabled: boolean) => void;
  kvRows: KvRow[];
  contextLabel: string;
  workspaceLabel?: string;
  creatorReference?: string;
  contextFooter?: ReactNode;
  headerActions: ReactNode;
  secondaryActions?: ReactNode;
  tabs: ReactNode;
  body: ReactNode;
  similar: DiscoverySuiteCreatorProfileSimilarItem[];
  similarLoading: boolean;
  renderSimilarAction?: (id: string, content: ReactNode) => ReactNode;
  stackDepth?: number;
  onClose: () => void;
  /** When true, scrim / Escape must not dismiss (nested dialogs open). */
  blockDismiss: boolean;
};

function InvestmentScoreBlock({
  score,
  label,
  subline,
  confidence,
  loading,
  onSkip,
}: {
  score: number | null;
  label: string;
  subline: string | null;
  confidence?: number;
  loading: boolean;
  onSkip?: () => void;
}) {
  if (loading) {
    return (
      <div className="tw-score">
        <span className="tw-spin" aria-hidden />
        <span>
          <i>Investment score</i>
          <b>Loading…</b>
          <span
            style={{
              fontSize: "10.5px",
              color: "rgba(255,255,255,.7)",
              display: "block",
              marginTop: 2,
            }}
          >
            Enterprise Creator Intelligence
          </span>
        </span>
        {onSkip ? (
          <button
            type="button"
            className="tw-b sm"
            style={{
              marginLeft: "auto",
              background: "rgba(255,255,255,.16)",
              borderColor: "rgba(255,255,255,.3)",
              color: "#fff",
            }}
            onClick={onSkip}
          >
            Skip
          </button>
        ) : null}
      </div>
    );
  }

  const pct = score != null ? Math.min(100, Math.max(0, score)) : 0;

  return (
    <div className="tw-score">
      <span
        className="tw-ring2"
        style={{
          background: `conic-gradient(#fff 0 ${pct}%, rgba(255,255,255,.22) ${pct}% 100%)`,
        }}
      >
        {creatorCardV2 && <svg viewBox="0 0 72 72" className="cc2-score-ring" aria-hidden="true">
          <circle cx="36" cy="36" r="32" pathLength="100" />
          {pct > 0 && <circle cx="36" cy="36" r="32" pathLength="100" strokeDasharray={pct + " 100"} />}
        </svg>}
        <span>{score != null ? score : "—"}</span>
      </span>
      <span>
        <i>Investment score</i>
        <b>{label}</b>
        {creatorCardV2 && typeof confidence === "number" && Number.isFinite(confidence) ? (
          <span className="cc2-confidence">
            <span aria-hidden="true"><span style={{ width: Math.max(0, Math.min(confidence, 100)) + "%" }} /></span>
            <small>{confidence}% conf.</small>
          </span>
        ) : subline ? (
          <span
            style={{
              fontSize: "10.5px",
              color: "rgba(255,255,255,.7)",
              display: "block",
              marginTop: 2,
            }}
          >
            {subline}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function SimilarRail({
  similar,
  loading,
  renderAction,
}: {
  renderAction?: (id: string, content: ReactNode) => ReactNode;
  similar: DiscoverySuiteCreatorProfileSimilarItem[];
  loading: boolean;
}) {
  if (loading) {
    return <div className="tw-cp__sim-loading">Finding similar creators…</div>;
  }
  if (similar.length === 0) {
    return <div className="tw-cp__sim-empty">No similar creators found.</div>;
  }
  return (
    <>
      {similar.slice(0, 8).map((item) => { const content = (
        <div className="tw-sim">
          {item.avatarUrl ? (
            <CreatorAvatarImage
              avatarUrl={item.avatarUrl}
              profileUrl={item.profileUrl}
              alt=""
              size="xs"
              sizeClassName="size-[30px]"
              className="a border-border/60"
            />
          ) : (
            <span className="a">{ini(item.displayName)}</span>
          )}
          <span style={{ minWidth: 0 }}>
            <b>{item.displayName}</b>
            {item.handle ? <u>@{item.handle.replace(/^@/, "")}</u> : null}
            <u style={{ fontFamily: "Geist, sans-serif", fontSize: "9.5px" }}>
              updated {item.updatedLabel}
            </u>
          </span>
          <span className="sc">{Math.round(item.score)}</span>
        </div>
      ); return <div key={item.unifiedId}>{renderAction ? renderAction(item.unifiedId, content) : content}</div>; })}
      <div className="tw-hint">
        Similarity is audience overlap plus category. Each row carries its own refresh date.
      </div>
    </>
  );
}

/**
 * Pack Overlay A — centered `.tw-scrim` + `.tw-cp` / `.tw-cp__w` (320 / flex / 232).
 * Must sit under `.discovery-suite` for frozen discovery.css selectors.
 */
export function DiscoverySuiteCreatorProfile({
  open,
  title,
  displayName,
  verified,
  handleLabel,
  avatarUrl,
  profileUrl = null,
  flagCode,
  metaLine,
  meta,
  investmentScore,
  investmentLabel,
  investmentSubline,
  sourceConfidence,
  eciLoading,
  onSkipEciLoading,
  platforms,
  onSelectPlatform,
  onRemovePlatform,
  onAddPlatform,
  tierLabel,
  analyticsFacts,
  countryCode = "",
  categories = [],
  categoriesBusy = false,
  onCategoriesChange,
  countryBusy = false,
  onCountryChange,
  prChecked = false,
  prBusy = false,
  canEditPr = false,
  onTogglePr,
  kvRows,
  contextLabel,
  workspaceLabel,
  creatorReference,
  contextFooter,
  headerActions,
  secondaryActions,
  tabs,
  body,
  similar,
  similarLoading,
  renderSimilarAction,
  stackDepth = 0,
  onClose,
  blockDismiss,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<"default" | "minimized" | "maximized">("default");
  const [editingProfile, setEditingProfile] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showMobileAbout, setShowMobileAbout] = useState(false);
  const [analyticsSummaryHost, setAnalyticsSummaryHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    rootRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, [open]);
  useEffect(() => {
    if (!open || size === "minimized") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      if (blockDismiss || event.defaultPrevented) return;
      const roots = document.querySelectorAll(".tw-cp-root");
      if (roots[roots.length - 1] !== rootRef.current) return;
      if (document.querySelector('[role="menu"][data-state="open"]')) return;
      const openMenu = rootRef.current?.querySelector<HTMLDetailsElement>("details.cc2-overflow[open]");
      if (event.key === "Escape" && openMenu) {
        event.preventDefault();
        openMenu.open = false;
        openMenu.querySelector("summary")?.focus();
        return;
      }
      if (event.key === "Tab") {
        const panel = rootRef.current?.querySelector<HTMLElement>(".tw-cp__w");
        const active = document.activeElement;
        // Nested Radix editors/history dialogs own their own focus scope.
        if (active instanceof Element && active.closest('[role="dialog"], [role="listbox"]') && !panel?.contains(active)) return;
        const controls = Array.from(panel?.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [tabindex]'
        ) ?? []).filter(control => control.tabIndex >= 0 &&
          !control.matches(":disabled, [aria-hidden='true']") &&
          control.getClientRects().length > 0 &&
          getComputedStyle(control).visibility !== "hidden");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first || !last) return;
        if (!panel?.contains(active) || (event.shiftKey ? active === first : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
        return;
      }
      event.preventDefault();
      onClose();
    }
    function onOutsideMenuClick(event: MouseEvent) {
      if (!(event.target instanceof Node)) return;
      const menu = rootRef.current?.querySelector<HTMLDetailsElement>("details.cc2-overflow[open]");
      if (!menu || menu.contains(event.target)) return;
      menu.open = false;
      if (event.target instanceof Element && event.target.matches(".tw-cp, .tw-scrim")) {
        event.preventDefault();
        event.stopPropagation();
        menu.querySelector("summary")?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onOutsideMenuClick, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onOutsideMenuClick, true);
    };
  }, [open, blockDismiss, onClose, size]);

  if (!open || typeof document === "undefined") return null;

  const resolvedFlag = analyticsFacts?.countryCode ??
    normalizeCountryCode(resolveCountryCode(flagCode)) ??
    normalizeCountryCode(resolveCountryCode(metaLine.split("·")[0]));

  const platformPicker = (
    <div className="tw-chips2 cc2-platforms" aria-label="Linked platforms">
      {platforms.map(platform => (
        <div key={platform.id} className={cn("tw-platform-chip", platform.selected && "on")}>
          <button type="button" className={cn("tw-pchip", platform.selected && "on")}
            aria-pressed={platform.selected} onClick={() => onSelectPlatform(platform.id)}>
            {creatorCardV2 && <PlatformIcon platform={platform.label} size="xs" className="cc2-platform-icon" />}
            {platform.label}<em>{platform.followers == null && creatorCardV2 ? "—" : AB(platform.followers)}</em>
          </button>
          {!creatorCardV2 && onRemovePlatform ? (
            <button type="button" className="tw-platform-chip__remove"
              aria-label={`Remove ${platform.label} profile`}
              title={platforms.length < 2 ? "Keep at least one platform for this creator" : `Remove ${platform.label} profile`}
              disabled={platforms.length < 2} onClick={() => onRemovePlatform(platform.id)}>
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </div>
      ))}
      <button type="button" className="tw-pchip add" aria-label="Add linked account" title="Add linked account" onClick={onAddPlatform}>
        {creatorCardV2 ? <PlusIcon size={17} aria-hidden /> : "+ Add"}
      </button>
    </div>
  );
  const activePlatform = platforms.find(platform => platform.selected);
  const creatorOptions = <>
    {headerActions}
    {onRemovePlatform && activePlatform && <button type="button" className="tw-b sm cc2-danger"
      disabled={platforms.length < 2} title={platforms.length < 2 ? "Keep at least one linked account" : undefined}
      onClick={() => onRemovePlatform(activePlatform.id)}>
      <Trash2Icon aria-hidden size={16} /> Remove {activePlatform.label} account
    </button>}
  </>;
  const analytics = platforms.filter(platform => platform.selected && /^[0-9a-f-]{36}$/i.test(platform.id)).map(platform => (
    <ProfileAnalyticsActions key={platform.id} accountId={platform.id} creatorReference={creatorReference} creatorCardLayout={creatorCardV2}
      creatorOptions={creatorCardV2 ? creatorOptions : undefined} summaryHost={analyticsSummaryHost} />
  ));
  const closeControl = <button type="button" className="tw-dr__x" aria-label="Close"
    onClick={() => { if (!blockDismiss) onClose(); }}><span aria-hidden="true">×</span></button>;
  const canEditProfile = Boolean(canEditPr || onCategoriesChange);
  const location = meta?.location ?? metaLine;
  const names = creatorCardV2 ? displayName.match(/^([^\p{Script=Arabic}]+?)\s+[-—|]\s+([\p{Script=Arabic}].*)$/u) : null;

  return createPortal(
    <div ref={rootRef} className="discovery-suite ds tw-cp-root" data-creator-card={creatorCardDensity("drawer")}
      data-card-size={creatorCardV2 ? size : undefined} data-creator-stack-depth={stackDepth} style={{ "--creator-stack-offset": `${Math.min(stackDepth, 5) * 24}px`, zIndex: 92 + stackDepth } as CSSProperties}>
      {creatorCardV2 && size === "minimized" && <button className="cc2-restore" type="button" onClick={() => {
        setSize("default");
        requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Minimize creator details"]')?.focus());
      }}>Restore <bdi>{displayName}</bdi></button>}
      <div
        className="tw-scrim"
        onClick={() => {
          if (!blockDismiss) onClose();
        }}
      />
      <div
        className="tw-cp"
        onClick={(event) => {
          if (event.target === event.currentTarget && !blockDismiss) onClose();
        }}
      >
        <div className="tw-cp__w" role="dialog" aria-modal="true" aria-label={title}>
          <div className="tw-cp__l">
            <div className="cc2-avatar-row">
            <div className="tw-cp__av">
              {avatarUrl ? (
                <CreatorAvatarImage
                  avatarUrl={avatarUrl}
                  profileUrl={profileUrl}
                  alt=""
                  sizeClassName="size-full"
                  className="!size-full border-0 bg-transparent"
                />
              ) : (
                ini(displayName)
              )}
              {resolvedFlag ? (
                <span className="fl" aria-label={creatorCardV2 ? resolvedFlag : undefined}>
                  <CountryFlagBadge
                    key={resolvedFlag}
                    countryCode={resolvedFlag}
                    size="sm"
                    className="size-full border-0 shadow-none"
                  />
                </span>
              ) : null}
            </div>
            {creatorCardV2 && verified && <span className="cc2-verified"><BadgeCheckIcon aria-hidden size={14} /> Verified</span>}
            </div>
            <div className="cc2-identity">
              <h2 dir="auto">{names?.[1] ?? displayName}</h2>
              {names && <div className="cc2-secondary-name" dir="rtl">{names[2]}</div>}
              {handleLabel ? <div className="hd" dir="auto">{handleLabel}</div> : null}
              {creatorCardV2 ? <div className="mt">
                <span>{location}</span>
                {meta && <span className="cc2-collabs">0 collaborations<span>0 with Thinkway</span></span>}
                {meta && <span className="cc2-rail-freshness" data-freshness={meta.freshnessTone}>{meta.freshness}</span>}
              </div> : <div className="mt">{metaLine}</div>}
              {creatorCardV2 && <span className="cc2-mobile-meta">{[location, tierLabel, verified && "Verified"].filter(Boolean).join(" · ")}</span>}
            </div>

            <InvestmentScoreBlock
              score={investmentScore}
              label={investmentLabel}
              subline={investmentSubline}
              confidence={sourceConfidence}
              loading={eciLoading}
              onSkip={onSkipEciLoading}
            />

            {!creatorCardV2 && platformPicker}
            {creatorCardV2 && <button type="button" className="cc2-mobile-about" aria-expanded={showMobileAbout}
              onClick={() => setShowMobileAbout(value => !value)}>About creator</button>}
            <div className="cc2-about" data-expanded={showMobileAbout}>
            {creatorCardV2 && <>
              <div className="cc2-profile-heading">
                <strong>Profile</strong>
                {canEditProfile && <button className="tw-b sm" type="button" aria-expanded={editingProfile}
                  aria-label={editingProfile ? "Done" : "Edit profile"}
                  onClick={() => setEditingProfile(value => !value)}>{editingProfile ? "Done" : "Edit"}</button>}
              </div>
              {!editingProfile && <>
                <dl className="cc2-profile-facts">
                  <div><dt>Tier</dt><dd>{tierLabel || "Not set"}</dd></div>
                  <div><dt>Country</dt><dd>{COUNTRY_OPTIONS.find(option => option.value === (analyticsFacts?.countryCode ?? countryCode))?.label ?? (analyticsFacts?.countryCode || countryCode || "Not set")}</dd></div>
                  <div><dt>PR</dt><dd>{prChecked ? "On" : "Off"}</dd></div>
                  <div><dt>UGC</dt><dd>{hasUgcCategory(categories) ? "On" : "Off"}</dd></div>
                  {analyticsFacts?.ageGroup && <div><dt>Age</dt><dd>{analyticsFacts.ageGroup}</dd></div>}
                  {analyticsFacts?.gender && <div><dt>Gender</dt><dd className="cc2-profile-value">{analyticsFacts.gender.toLowerCase()}</dd></div>}
                  {analyticsFacts?.city && <div><dt>City</dt><dd>{analyticsFacts.city}</dd></div>}
                  {analyticsFacts?.language && <div><dt>Language</dt><dd>{analyticsFacts.language}</dd></div>}
                  {analyticsFacts?.accountType && <div><dt>Account type</dt><dd className="cc2-profile-value">{analyticsFacts.accountType.toLowerCase()}</dd></div>}
                </dl>
                {categories.length > 0 && <div className="cc2-categories">
                  <strong>Categories · {categories.length}</strong>
                  <div>
                    {(showAllCategories ? categories : categories.slice(0, 6)).map(category => <span key={category} dir="auto">{category}</span>)}
                    {categories.length > 6 && <button type="button" aria-expanded={showAllCategories}
                      onClick={() => setShowAllCategories(value => !value)}>
                      {showAllCategories ? "Show fewer" : `+${categories.length - 6}`}
                    </button>}
                  </div>
                </div>}
              </>}
            </>}
            <div hidden={creatorCardV2 && !editingProfile}>
            <div className="tw-chips2 cc2-profile-fields">
              {tierLabel ? <span>{tierLabel}</span> : null}
              {hasUgcCategory(categories) ? <span title="User-generated content creator">UGC</span> : null}
              {canEditPr && onCountryChange ? (
                <label className="tw-country-edit">
                  <span>Country</span>
                  <select aria-label="Creator country" value={countryCode} disabled={countryBusy} onChange={event => onCountryChange(event.target.value)} title="Provider country data replaces this selection on refresh; otherwise it is kept.">
                    <option value="" disabled>Choose country</option>
                    {countryCode && !COUNTRY_OPTIONS.some(option => option.value === countryCode) ? <option value={countryCode}>{countryCode}</option> : null}
                    {COUNTRY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  {countryBusy ? <span role="status">Saving…</span> : null}
                </label>
              ) : null}
              {canEditPr ? (
                <label className="tw-pr-check" data-busy={prBusy ? "true" : undefined}>
                  <input
                    type="checkbox"
                    checked={prChecked}
                    disabled={prBusy}
                    onChange={(event) => onTogglePr?.(event.target.checked)}
                    aria-label="Mark as PR page"
                  />
                  PR
                </label>
              ) : prChecked ? (
                <span className="tw-pr-tag">PR</span>
              ) : null}
              {canEditPr && onCategoriesChange ? (
                <label className="tw-pr-check" title="User-generated content creator">
                  <input type="checkbox" aria-label="Mark as UGC creator"
                    checked={hasUgcCategory(categories)} disabled={categoriesBusy || prBusy}
                    onChange={(event) => onCategoriesChange(toggleUgcCategory(categories, event.target.checked))} />
                  UGC
                </label>
              ) : hasUgcCategory(categories) ? <span className="tw-pr-tag">UGC</span> : null}
            </div>

            </div>
            {(!creatorCardV2 || onCategoriesChange) && (
              <div hidden={creatorCardV2 && !editingProfile}>
                <CreatorCategoryEditor categories={categories} categoriesBusy={categoriesBusy} onCategoriesChange={onCategoriesChange} />
              </div>
            )}

            <div className="tw-cp__kv">
              {kvRows.map((row) => (
                <div key={row.label}>
                  <i>{row.label}</i>
                  <b>{row.value}</b>
                </div>
              ))}
            </div>
            </div>
          </div>

          <div className="tw-cp__m">
            {creatorCardV2 && <div className="cc2-window">
              <span className="cc2-breadcrumb">
                <button type="button" onClick={() => { if (!blockDismiss) onClose(); }}><ChevronLeftIcon size={15} aria-hidden />{workspaceLabel || "Creator workspace"}</button>
                <span aria-hidden="true">/</span><bdi>{displayName}</bdi>
              </span>
              <span className="tw-sp" />
              <button type="button" className="tw-dr__x" aria-label="Minimize creator details" title="Minimize" onClick={() => {
                if (blockDismiss) return;
                setSize("minimized");
                requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>(".cc2-restore")?.focus());
              }}>−</button>
              <button type="button" className="tw-dr__x" aria-label={size === "maximized" ? "Restore creator details" : "Maximize creator details"}
                title={size === "maximized" ? "Restore size" : "Maximize"} onClick={() => setSize(size === "maximized" ? "default" : "maximized")}>□</button>
              {closeControl}
            </div>}
            <div className="tw-cp__h">
              {creatorCardV2 ? <>
                <div className="cc2-account-bar">
                {platformPicker}
                <div className="cc2-actions">
                  {secondaryActions}
                  {analytics}
                  {!analytics.length && <details className="cc2-overflow">
                    <summary aria-label="Creator options">⋯</summary><div>{creatorOptions}</div>
                  </details>}
                </div>
                </div>
                {meta && <div className="cc2-provenance" data-freshness={meta.freshnessTone}><span><i />{meta.freshness}</span></div>}
              </> : <>
                <span className="tw-cs">{contextLabel}</span>
                <span className="tw-sp" />
                {headerActions}
                {analytics}
                {closeControl}
              </>}
            </div>
            <div className="tw-cp__t">{tabs}</div>
            <div className="tw-cp__b">
              {creatorCardV2 && <div className="cc2-summary" ref={setAnalyticsSummaryHost} />}
              {body}
            </div>
            {creatorCardV2 && contextFooter && <footer className="cc2-context-footer">{contextFooter}</footer>}
          </div>

          <div className="tw-cp__r">
            <div className="tw-lbl cc2-similar-title">
              Similar creators {creatorCardV2 && <span>Score</span>}
            </div>
            <SimilarRail similar={similar} loading={similarLoading} renderAction={renderSimilarAction} />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Build the left-rail meta line (country · collabs · selected-platform metric sync). */
export function buildDiscoveryPackCreatorMeta(input: {
  creator: Parameters<typeof formatCreatorCountryLabels>[0];
  platformName?: string | null;
  metricsLastSyncedAt?: string | null;
}) {
  const country = formatCreatorCountryLabels(input.creator);
  const countryPart = country !== "—" ? country : "Unknown";
  const platform = input.platformName?.trim() || "Platform";
  const syncedAt = input.metricsLastSyncedAt;
  const syncedTimestamp = syncedAt ? Date.parse(syncedAt) : NaN;
  const syncLabel = Number.isFinite(syncedTimestamp)
    ? `${platform} last synced ${formatDiscoveryPackRelativeAge(syncedAt)}`
    : "Sync date unknown";
  const daysSinceSync = (Date.now() - syncedTimestamp) / 86_400_000;
  const freshnessTone = !Number.isFinite(daysSinceSync) ? "unknown" : daysSinceSync <= 7 ? "fresh" : daysSinceSync <= 30 ? "ageing" : "stale";
  return { location: countryPart, freshness: syncLabel, freshnessTone } as const;
}

export function formatDiscoveryPackQuoteReference(input: {
  currency?: string | null;
  amount?: number | null;
}): string {
  if (input.amount == null || Number.isNaN(Number(input.amount))) return "—";
  const ccy = input.currency?.trim() || "EGP";
  return `${ccy} ${F(input.amount)}`;
}
