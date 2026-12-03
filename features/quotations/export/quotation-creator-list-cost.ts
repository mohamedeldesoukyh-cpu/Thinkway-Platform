import { canonicalPlatformKey } from "@/lib/campaigns/deliverable-taxonomy";
import { descriptionHtml, descriptionPlainText, descriptionSlice } from "@/lib/quotations/service-description-format";
import { rateReportPlatformIcon } from "@/features/rate-cards/report-icons";
import { RATE_CARD_LOGO_CSS } from "@/features/rate-cards/report-styles";
import { renderCreatorListReport } from "@/features/discovery/shortlists/export/creator-list-html";
import { escapeHtml as e, safeProfileUrl } from "@/features/rate-cards/report";
import type { QuotationDocument, QuotationDocRow } from "./quotation-document";

type Service = { platforms: { label: string; icon: string | null; url: string | null }[]; label: string; description: string; cost: string; lines: number };
type CostCard = { name: string; handle: string; portrait: string | null; profileUrl: string | null; services: Service[]; continued: boolean };

/** Bound both explicit line breaks and long words so printed cards cannot overflow. */
function descriptionParts(value: string): string[] {
  value = value.replace(/\r/g, "");
  let offset = 0;
  const lines = descriptionPlainText(value).split("\n").flatMap(line => {
    const chunks = line.match(/.{1,64}(?:\s|$)|.{1,64}/gu) ?? [""];
    const styled = chunks.map(chunk => {
      const part = descriptionSlice(value, offset, offset + chunk.length);
      offset += chunk.length;
      return part;
    });
    offset++;
    return styled;
  });
  const parts: string[] = [];
  for (let i = 0; i < lines.length; i += 5) parts.push(lines.slice(i, i + 5).join("\n"));
  return parts.length ? parts : ["—"];
}

export function creatorCostCards(doc: QuotationDocument): CostCard[] {
  const cards: CostCard[] = [];
  const groups = [...doc.creatorGroups.map(group => ({ name: group.creator, handle: group.handle, portrait: group.avatarUrl,
    profileUrl: group.profileUrl, rows: group.rows, metrics: group.platformMetrics })),
    ...(doc.otherServiceRows ?? []).map(row => ({ name: row.creator || "Other service", handle: "Other service", portrait: null, profileUrl: null, rows: [row], metrics: [] }))];
  for (const group of groups) {
    let card: CostCard | undefined;
    let usedLines = 0;
    for (const row of group.rows) {
      const parts = descriptionParts(row.formattedServiceDescription || row.serviceDescription || row.deliverables || "Deliverables not recorded");
      parts.forEach((description, index) => {
        const lines = description.split("\n").length + 3;
        if (!card || usedLines + lines > 8) {
          card = { ...group, services: [], continued: Boolean(card) };
          cards.push(card);
          usedLines = 0;
        }
        const quoted = new Set((row.quotedPlatforms?.length ? row.quotedPlatforms : row.primaryPlatform ? [row.primaryPlatform] : []).map(canonicalPlatformKey));
        const platforms = group.metrics.filter(metric => row.allPlatforms || quoted.has(canonicalPlatformKey(metric.platform)))
          .map(metric => ({ label: metric.platform, icon: rateReportPlatformIcon(metric.platform), url: safeProfileUrl(metric.profileUrl) }));
        card.services.push({ platforms, label: `${row.collapseOptionLabel || row.option || "Deliverables"}${index ? " · continued" : ""}`,
          description, cost: index ? "Shown above" : internalCost(row), lines });
        usedLines += lines;
      });
    }
  }
  return cards;
}

function internalCost(row: QuotationDocRow): string {
  return row.isCollapsePackageFollower ? "Included in shared package" : row.unitCost ?? "Not recorded";
}

function portraitUrl(value: string | null): string | null {
  return value && (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(value) || /^https?:\/\//i.test(value)) ? value : null;
}

/** Internal renderer is intentionally separate from every client-facing projection. */
export function buildCreatorListCostHtml(doc: QuotationDocument): string {
  if (doc.audience !== "internal") throw new Error("Creator list cost requires an internal quotation document.");
  const cards = creatorCostCards(doc);
  const html = renderCreatorListReport({ name: doc.name, reference: doc.serial, issuedDate: doc.issueDateLabel,
    clientName: doc.clientName, partnerName: doc.reportPartnerName || doc.clientName, clientLogo: doc.clientLogo,
    creators: cards.map(card => ({ name: card.name, handle: card.handle, portrait: card.portrait, profileUrl: card.profileUrl, markets: [] })),
  }, {
    title: "Creator list cost · Internal use only", desktopLayout: true, cardsPerPage: 3, uniqueCreators: doc.creatorGroups.length,
    showClientLogoInHeader: true, coverLogoOnRight: true,
    coverSupplement: '<p class="internal-notice">INTERNAL COST · Agreed creator costs — not client prices</p>',
    closingContent: `<div class="end__hd"><span class="end__eye">Internal use only</span><h1>Creator list cost</h1><p>${e(doc.name)} · ${doc.creatorGroups.length} creators</p><p>Agreed internal costs for the selected services. Amounts are shown in their agreed currency.</p></div>`,
    wrapCard: (_html, _creator, index) => {
      const card = cards[index];
      const photo = portraitUrl(card.portrait);
      const url = safeProfileUrl(card.profileUrl);
      const identity = `<div class="cost-identity">${photo ? `<img src="${e(photo)}" alt="${e(card.name)}" />` : '<div class="cost-no-photo">No photo</div>'}<div><b dir="auto">${e(card.name)}</b><small dir="auto">${e(card.handle)}</small>${card.continued ? '<small>Continued</small>' : ''}</div></div>`;
      return `<article class="cost-card">${url ? `<a class="cost-profile" href="${e(url)}" target="_blank" rel="noopener noreferrer">${identity}</a>` : identity}<div class="cost-services"><div class="cost-columns"><b>Deliverables</b><b>Agreed internal cost</b></div>${card.services.map(service => `<div class="cost-service"><div><strong>${e(service.label)}</strong><p dir="auto">${descriptionHtml(service.description)}</p><div class="cost-platforms">${service.platforms.map(platform => { const icon = platform.icon ? `<img src="${e(platform.icon)}" alt="${e(platform.label)}" />` : e(platform.label); return platform.url ? `<a href="${e(platform.url)}" target="_blank" rel="noopener noreferrer" aria-label="${e(card.name)} on ${e(platform.label)}">${icon}</a>` : `<span title="Profile link not available">${icon}</span>`; }).join('')}</div></div><b class="cost-amount">${e(service.cost)}</b></div>`).join('')}</div></article>`;
    },
    extraCss: `
      ${RATE_CARD_LOGO_CSS}
      .cov .cov__client h1{font-size:52px;letter-spacing:-1px;line-height:1.1;max-width:28ch;overflow-wrap:anywhere}
      .cov__recipient{font-family:inherit;color:#fff;font-size:22px;line-height:1.35;margin:22px 0 12px;max-width:52ch;overflow-wrap:anywhere}
      .cov__count{margin-top:32px}
      .cov__client>.cover-client-logo{flex-basis:420px;width:420px;max-width:420px;height:420px;filter:drop-shadow(0 4px 1px rgba(0,0,0,.25)) drop-shadow(0 18px 18px rgba(0,0,0,.3))}
      .cards{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-content:start}
      .cost-card{height:224px;box-sizing:border-box;background:#fff;color:#080642;border-radius:16px;padding:18px;display:grid;grid-template-columns:290px minmax(0,1fr);gap:24px;break-inside:avoid}
      .cost-identity{display:flex;align-items:center;gap:16px;min-width:0;height:100%}.cost-identity img,.cost-no-photo{width:120px;height:150px;object-fit:cover;border-radius:10px;flex-shrink:0}.cost-no-photo{display:grid;place-items:center;background:#f0eef9;color:#625b80;font-size:14px}
      .cost-identity b{display:block;font-size:20px;line-height:1.3;overflow-wrap:anywhere}.cost-identity small{display:block;font-size:13px;color:#625b80;margin-top:8px;overflow-wrap:anywhere}.cost-profile{color:inherit;text-decoration:none;min-width:0}
      .cost-services{min-width:0}.cost-columns,.cost-service{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:24px}.cost-columns{font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#625b80;border-bottom:1px solid #ddd9eb;padding-bottom:8px;margin-bottom:7px}.cost-columns b:last-child{text-align:right}
      .cost-service{font-size:16px;line-height:20px;margin-top:5px}.cost-service strong{font-size:12px;color:#625b80}.cost-service p{font-family:inherit;font-size:16px;line-height:20px;text-align:start;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.cost-amount{text-align:right;font-size:21px;line-height:1.3;overflow-wrap:anywhere;align-self:center}
      .cost-platforms{display:flex;align-items:center;gap:10px;height:24px;margin-top:2px}.cost-platforms a,.cost-platforms span{display:inline-flex;align-items:center;font-size:12px}.cost-platforms img{display:block;width:22px;height:22px;object-fit:contain}
      .ph{height:64px}.ph__c{min-width:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 20px;direction:ltr}.ph__c>.report-heading,.ph__c>b{grid-column:1;grid-row:1}.ph__c>span{grid-column:1;grid-row:2}.ph__c>.report-client-logo{grid-column:2;grid-row:1 / span 2}.ph__c b{max-width:640px;white-space:normal;overflow-wrap:anywhere;font-size:16px;line-height:1.3}.ph__c span{letter-spacing:1px}.ph__c .report-heading{display:grid;gap:4px;min-width:0}.ph__c .report-client-name{font-size:12px;letter-spacing:.3px;text-transform:none}.ph .report-client-logo{width:120px;max-width:150px;height:48px;filter:none}.ph__r{display:none}.internal-notice{font-size:19px;color:#fff;margin-top:22px}
      footer:before{content:'INTERNAL USE ONLY';font-weight:700;letter-spacing:1px}
      @media print{.mosaic{filter:none!important}}
    `,
  });
  return html.replace(".creator-card .portrait > img", ".creator-card .portrait > img, .cost-identity > img");
}
