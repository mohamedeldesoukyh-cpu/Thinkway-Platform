import { formatDocumentNumberForDisplay } from "@/lib/documents/format-document-number";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderTermsListHtml } from "@/lib/io/client-io-terms";
import { IO_CLASSIC_DOCUMENT_STYLES } from "@/lib/io/io-classic-document-styles";
import { THINKWAY_AGENCY_DEFAULTS } from "@/lib/io/thinkway-agency-defaults";
import type { VendorIoDocumentData } from "@/lib/io/vendor-io-document-types";
import { formatMoneyDetail } from "@/lib/finance/currency-format";
import { applyThinkwayLogoToDocumentHtml } from "@/lib/reports/document/thinkway-report-logo";
import { ARABIC_REPORT_FONT_CSS } from "@/lib/reports/document/arabic-report-font";
import endorsementAssets from "@/lib/io/client-io-endorsement-assets.json";

const TEMPLATE_PATH = join(process.cwd(), "lib/io/templates/Thinkway_IO_Global.html");

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function display(value: string | null | undefined, fallback = "——"): string {
  const trimmed = value?.trim();
  return trimmed ? escapeHtml(trimmed) : fallback;
}

function formatMoney(amount: number, currency: string): string {
  return formatMoneyDetail(amount, currency);
}

function formatDuration(start: string | null, end: string | null): string {
  const fmt = (d: string | null) => {
    if (!d) return null;
    const parsed = new Date(`${d}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return d;
    return parsed.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };
  const from = fmt(start);
  const to = fmt(end);
  if (from && to) return `${from} – ${to}`;
  return from || to || "——";
}

function platformLabel(platform: string): string {
  const map: Record<string, string> = {
    twitter: "X (Twitter)",
    x: "X (Twitter)",
  };
  const key = platform.toLowerCase();
  if (map[key]) return map[key];
  return platform.charAt(0).toUpperCase() + platform.slice(1);
}

function paymentDetail(data: VendorIoDocumentData, key: string): string {
  const details = data.influencer.paymentDetails;
  const value = details[key];
  return typeof value === "string" ? value : "";
}

function fld(k: string, v: string): string {
  return `<div class="qf"><span class="k">${escapeHtml(k)}</span><span class="v">${v}</span></div>`;
}

function card(t: string, inner: string): string {
  return `<div class="qcard"><div class="ct">${escapeHtml(t)}</div>${inner}</div>`;
}

function sec(n: string, t: string, inner: string): string {
  return `<section class="qsec section"><div class="qh"><span class="qnum">${n}</span><h3 class="section-title">${escapeHtml(t)}</h3></div>${inner}</section>`;
}

function renderDeliverableRows(data: VendorIoDocumentData): string {
  if (data.deliverables.length === 0) {
    return `<tr><td colspan="5" class="muted">No deliverables on linked assignment lines.</td></tr>`;
  }
  return data.deliverables
    .map(
      (row) => `
          <tr>
            <td class="hh">${escapeHtml(platformLabel(row.platform))}</td>
            <td>${display(row.deliverableType)}</td>
            <td class="r">${row.quantity}</td>
            <td>${display(row.handle)}</td>
            <td class="r">${display(row.scheduledDates)}</td>
          </tr>`
    )
    .join("");
}

/** Shell kept for PDF print-CSS contract tests / parity. */
export function loadVendorIoTemplate(): string {
  return readFileSync(TEMPLATE_PATH, "utf8");
}

export function renderVendorIoHtml(data: VendorIoDocumentData): string {
  const agency = { ...THINKWAY_AGENCY_DEFAULTS, authorizedSignatory: "Mohamed Mostafa El Desouky" };
  const docNum = escapeHtml(formatDocumentNumberForDisplay(data.documentNumber));
  const currency = data.currencyCode;
  const influencerName = display(
    data.influencer.legalName ?? data.influencer.displayName
  );
  const paymentSchedule = display(
    paymentDetail(data, "payment_schedule") || agency.paymentSchedule
  );
  const paymentMethod = display(paymentDetail(data, "method") || "Bank transfer");
  const beneficiary = display(
    paymentDetail(data, "beneficiary_name") ||
      data.influencer.legalName ||
      data.influencer.displayName
  );
  const bank = display(
    [paymentDetail(data, "bank_name"), paymentDetail(data, "bank_branch")]
      .filter(Boolean)
      .join(" — ") || null
  );

  const duration = formatDuration(data.campaign.startDate, data.campaign.endDate);
  const hasValue = (value: string | null | undefined) => Boolean(value?.trim() && !/^[—–\s-]+$/.test(value.trim()));
  const headerBadges = [
    hasValue(data.campaign.brandName) ? 'Brand · ' + display(data.campaign.brandName) : null,
    hasValue(duration) ? duration : null,
    hasValue(data.campaign.channels) ? display(data.campaign.channels) : null,
  ].filter(Boolean).map(value => '<span class="hp">' + value + '</span>').join('');
  const hero = `<div class="hero"><div class="mkw"><span class="mk"></span><div class="logo-text">THINKWAY</div></div>
  <div class="htype"><div class="lbl">Vendor Insertion Order · ${docNum}</div><h1>${display(data.campaign.brandName)}</h1>
  ${headerBadges ? `<div class="hpills">${headerBadges}</div>` : ""}</div></div>`;

  const parties = sec(
    "1",
    "Parties",
    `<div class="qgrid2">
   ${card(
     "Influencer / Agency",
     fld("Creator", influencerName) +
       (data.influencer.registration?.agency
         ? Object.entries({"Company":data.influencer.registration.agency.name,"Representative":data.influencer.registration.agency.contact,"Email":data.influencer.registration.agency.email,"Phone":data.influencer.registration.agency.phone,"Address":data.influencer.registration.agency.address,"Trade License / CR":data.influencer.registration.agency.registrationNumber,"Tax / VAT":data.influencer.registration.agency.taxNumber}).filter(([,value])=>value).map(([label,value])=>fld(label,display(value))).join("")
         : fld(data.influencer.registration?.documentLabel ?? "National ID / Trade License", display(data.influencer.nationalId)) +
           (data.influencer.registration?.taxId ? fld("Tax ID", display(data.influencer.registration.taxId)) : "") +
           (data.influencer.registration?.vatNumber ? fld("VAT number", display(data.influencer.registration.vatNumber)) : "") +
           fld("Email", display(data.influencer.email)) + fld("Address", display(data.influencer.address)))
   )}
   ${card(
     "Agency",
     fld("Company", "Thinkway") +
       fld("Commercial Register", escapeHtml(agency.commercialRegister)) +
       fld(
         "Tax Reg. · VAT",
         `${escapeHtml(agency.taxRegistration)} · ${escapeHtml(agency.vatNumber)}`
       ) +
       fld("Email", escapeHtml(agency.email)) +
       `<div class="qf"><span class="k">Address</span><span class="v" style="max-width:60%">${escapeHtml(agency.registeredAddress)}</span></div>`
   )}
 </div>`
  );

  const campaign = sec(
    "2",
    "Campaign Details",
    `<div class="qgrid2">
   ${card(
     "Brief",
     fld("Brand", display(data.campaign.brandName)) +
       fld("Duration", duration)
   )}
   ${card(
     "Engagement",
     fld("Channel", display(data.campaign.channels)) +
       fld("Usage rights / usage period", display(data.usageRights?.trim() || data.campaign.usagePeriod?.trim(), "No usage rights")) +
       fld("Boosting", display(data.boostingTerms, "No boosting")) +
       fld("Exclusivity", display(data.exclusivity, "Non-exclusive")) +
       fld("Currency", escapeHtml(currency))
   )}
 </div>`
  );

  const profile = sec(
    "3",
    "Influencer Profile",
    `<div class="qgrid2">
   ${card(
     "Identity",
     fld("Full Name / Handle", display(data.influencerMetrics.handle)) +
       fld("Platform(s)", display(data.influencerMetrics.platforms)) +
       fld("Follower Count", display(data.influencerMetrics.followerCount))
   )}
   ${card(
     "Audience",
     fld("Content Niche", display(data.influencerMetrics.niche)) +
       fld("Primary Audience", display(data.influencerMetrics.audience)) +
       fld("Avg. Engagement Rate", display(data.influencerMetrics.engagementRate))
   )}
 </div>`
  );

  const deliverables = sec(
    "4",
    "Deliverables",
    `<table class="qtable deliv-table"><thead><tr><th>Platform</th><th>Deliverable</th><th class="r">Qty</th><th>Handle</th><th class="r">Publishing date</th></tr></thead><tbody>${renderDeliverableRows(data)}</tbody></table>`
  );

  const pricing = sec(
    "5",
    "Pricing & Fees",
    `<div class="fee-block">
      <div class="fee-line"><span>Content Creation Fee</span><b class="tabular">${escapeHtml(formatMoney(data.pricing.contentCreationFee, currency))}</b></div>
      <div class="fee-line"><span>Usage Rights Fee</span><b class="tabular">${escapeHtml(formatMoney(data.pricing.usageRightsFee, currency))}</b></div>
    </div>
    <div class="qtotals"><div class="qtbox">
      <div class="qtrow"><span>VAT (${data.pricing.vatPercent}%)</span><b class="tabular">${escapeHtml(formatMoney(data.pricing.vatAmount, currency))}</b></div>
      <div class="qgrand"><span class="gk">Total Amount Due · ${escapeHtml(currency)}</span><span class="gv tabular">${escapeHtml(formatMoney(data.pricing.totalDue, currency))}</span></div>
    </div></div>`
  );

  const payment = sec(
    "6",
    "Vendor Payment Details",
    `<div class="qgrid2">
   ${card(
     "Schedule & Method",
     fld("Schedule", paymentSchedule) +
       fld("Method", paymentMethod) +
       fld("VAT", escapeHtml(`${data.pricing.vatPercent}% Applicable`))
   )}
   ${card(
     "Beneficiary Bank",
     fld("Beneficiary", beneficiary) +
       fld("Bank", bank) +
       fld("Account", display(paymentDetail(data, "account_number"))) +
       fld("SWIFT", display(paymentDetail(data, "swift"))) +
       fld("IBAN", display(paymentDetail(data, "iban")))
   )}
 </div>`
  );

  const signature = sec(
    "7",
    "Acknowledgement & Signature",
    `<div class="sig-grid">
      <div class="sig-box">
        <div class="slabel">Thinkway</div>
        <div class="srow"><span class="sk">Authorized</span><span class="sv">${escapeHtml(agency.authorizedSignatory)}</span></div>
        <div class="srow"><span class="sk">Title</span><span class="sv">${escapeHtml(agency.authorizedTitle)}</span></div>
        ${["draft", "generated"].includes(data.status) ? `<div data-vendor-io-endorsement="1" aria-label="Thinkway signature and company stamp" style="display:flex;align-items:center;justify-content:space-between;gap:4mm;margin-top:10px;break-inside:avoid">
          <img alt="Thinkway authorized signature" src="${endorsementAssets.signature}" style="display:block;width:40mm;height:30mm;object-fit:contain;max-width:55%"/>
          <img alt="Thinkway company stamp" src="${endorsementAssets.stamp}" style="display:block;width:30mm;height:30mm;object-fit:contain;max-width:40%"/>
        </div>` : ""}
      </div>
      <div class="sig-box party">
        <div class="slabel">Influencer / Agency</div>
        <div class="srow"><span class="sk">Name</span><span class="sv">${influencerName}</span></div>
        <div class="srow"><span class="sk">Signature</span><span class="sv muted">————————</span></div>
      </div>
    </div>`
  );

  const terms = `<section class="qsec section terms-section"><div class="qh"><span class="qnum">8</span><h3 class="section-title">Terms &amp; Conditions</h3></div><ul class="terms-list">${renderTermsListHtml(data.terms)}</ul></section>`;

  const foot = `<div class="qfoot">Thinkway (<span lang="ar" dir="rtl" class="agency-arabic">ثنكواى</span>) · CR ${escapeHtml(agency.commercialRegister)} · VAT ${escapeHtml(agency.vatNumber)} · Tax Reg. ${escapeHtml(agency.taxRegistration)} · ${escapeHtml(agency.registeredAddress)}<br>${escapeHtml(agency.email)} · CONFIDENTIAL &amp; PROPRIETARY — THINKWAY 2026 · ${docNum}</div>`;

  const printFooter = JSON.stringify(`Thinkway (ثنكواى) · CR ${agency.commercialRegister} · VAT ${agency.vatNumber} · Tax Reg. ${agency.taxRegistration} · ${agency.registeredAddress}\n${agency.email} · CONFIDENTIAL & PROPRIETARY — THINKWAY 2026 · ${data.documentNumber}`).replace(/\\n/g, "\\a ");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Thinkway · Vendor Insertion Order · ${docNum}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>
${IO_CLASSIC_DOCUMENT_STYLES}
${ARABIC_REPORT_FONT_CSS}
.vendor-io-document .agency-arabic { font-family: "Report Arabic"; letter-spacing: normal; }
.vendor-io-document [data-vendor-io-endorsement] img { mix-blend-mode: multiply; }
/* Use the A4 printable width in both preview and export, avoiding PDF reflow. */
@page { size: A4; margin: 5mm 0 15mm; @bottom-center { content: ${printFooter}; font-family: Inter, "Report Arabic", sans-serif; font-size: 9px; line-height: 1.5; color: #7c88a4; white-space: pre; text-align: center; } }
@page :first { margin-top: 0; }
.vendor-io-document .paper { width: 210mm; }
.vendor-io-document .hero { padding: 18px 32px; }
.vendor-io-document .qsec,.vendor-io-document .section { padding: 12px 32px; }
.vendor-io-document .qfoot { padding: 12px 32px; font-size: 9px; line-height: 1.5; letter-spacing: normal; }
.vendor-io-document .htype { margin-top: 14px; }
.vendor-io-document .htype h1 { font-size: 26px; }
.vendor-io-document .hpills { margin-top: 10px; }
.vendor-io-document .qh { margin-bottom: 9px; }
.vendor-io-document .qcard { padding: 10px 13px; }
.vendor-io-document .qf { padding: 3px 0; }
.vendor-io-document .qcard .ct { margin-bottom: 5px; }
.vendor-io-document .qtable { table-layout: fixed; }
.vendor-io-document .qtable th,.vendor-io-document .qtable td { padding: 8px; overflow-wrap: anywhere; }
.vendor-io-document .qtable th:nth-child(1) { width: 16%; }
.vendor-io-document .qtable th:nth-child(2) { width: 32%; }
.vendor-io-document .qtable th:nth-child(3) { width: 8%; }
.vendor-io-document .qtable th:nth-child(4) { width: 24%; }
.vendor-io-document .qtable th:nth-child(5) { width: 20%; }
.vendor-io-document .qtotals { margin-top: 8px; }
.vendor-io-document .qtrow { padding: 5px 0; }
.vendor-io-document .qgrand { padding: 12px 16px; margin-top: 8px; }
.vendor-io-document .sig-box { padding: 12px; }
.vendor-io-document .sig-box .srow { padding: 3px 0; }
.vendor-io-document .terms-list li { padding: 7px 0; line-height: 1.5; overflow-wrap: anywhere; }
.vendor-io-document .qgrid2 { grid-template-columns: minmax(0,1fr) minmax(0,1fr); }
.vendor-io-document .terms-list li > span:last-child { white-space: pre-line; }
.vendor-io-document .qgrand { gap: 12px; }
.vendor-io-document .qgrand .gv { white-space: nowrap; font-size: 24px; }
@media print {
  .vendor-io-document .paper { width: 100%; }
  .vendor-io-document .qfoot { display: none; }
}
@media print {
  /* Let growing sections flow; only keep individual cards, table rows and signatures together. */
  .vendor-io-document .qsec { break-inside: auto; page-break-inside: auto; }
  .vendor-io-document .qsec:has(> .fee-block),.vendor-io-document .sig-grid { break-inside: avoid; page-break-inside: avoid; }
  .vendor-io-document .qtable thead { break-after: avoid; }
}
</style>
</head>
<body class="vendor-io-document">
<div class="paper"><div class="doc">
${hero}
${parties}${campaign}${profile}${deliverables}${pricing}${payment}${signature}${terms}
${foot}
</div></div>
</body>
</html>`;

  return applyThinkwayLogoToDocumentHtml(html);
}
