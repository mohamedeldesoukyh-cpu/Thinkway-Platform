import { creatorRegistration } from "@/lib/vendors/creator-registration";
import type { VendorDetail } from "@/types/database";
import { VendorLegalAttachment } from './vendor-legal-attachment';

export function VendorLegalSummary({ vendor, managed }: { vendor: VendorDetail; managed?: boolean }) {
  const registration = creatorRegistration(managed === undefined ? vendor : {...vendor, metadata:{...vendor.metadata,has_management_agency:managed}});
  const rows = [
    ["Creator legal / registered name", vendor.legal_name],
    [registration.documentLabel, registration.documentNumber],
    ["Document expiry", registration.documentExpiry],
    ["Creator Tax ID", registration.taxId],
    ["Creator VAT number", registration.vatNumber],
    ["Registered address", registration.address],
  ];
  const agency = registration.agency;
  const agencyRows = agency ? [["Agency legal name", agency.name], ["Agency contact", agency.contact], ["Agency email", agency.email], ["Agency phone", agency.phone], ["Agency registered address", agency.address], ["Agency Trade License / CR", agency.registrationNumber], ["Company license expiry", agency.licenseExpiry], ["Agency Tax ID", agency.taxNumber], ["Agency VAT number", agency.vatNumber]] : [];
  const details = (items: (string | null | undefined)[][]) => <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{items.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{value}</dd></div>)}</dl>;
  return <section aria-label="Saved legal registration" className="rounded-xl border bg-card p-5">
    <h2 className="text-sm font-semibold">Saved legal registration</h2>
    <p className="mb-4 mt-1 text-xs text-muted-foreground">Shared with Legal &amp; contracts, creator invoices and new Vendor IOs. Representative details stay separate from personal details.</p>
    <div className={agency ? "opacity-50" : undefined}>{agency && <p className="mb-2 text-xs text-muted-foreground">Creator legal details retained; company details below are used for new IOs.</p>}{details(rows)}</div>
    {agency && <div className="mt-4 border-t pt-4"><h3 className="mb-3 text-sm font-semibold">Management agency</h3>{details(agencyRows)}</div>}
    <div className="mt-4 grid gap-3">
      <VendorLegalAttachment vendor={vendor} type={agency?'agency_trade_license':'trade_license'} label="CR"/>
      <VendorLegalAttachment vendor={vendor} type={agency?'agency_vat_certificate':'vat_certificate'} label="VAT certificate"/>
      <VendorLegalAttachment vendor={vendor} type={agency?'agency_tax_card':'tax_card'} label="tax card"/>
    </div>
  </section>;
}
