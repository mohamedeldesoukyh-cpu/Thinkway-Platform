"use client";

import Link from "next/link";

import {
  CreatorIdentityCell,
  creatorProfileSourceFromAccounts,
} from "@/components/creator/creator-profile-link";
import {
  OperationalConfigurableTable,
  type OperationalConfigurableColumnDef,
  getOperationalTableColumnMetas,
} from "@/components/tables/operational-configurable-table";
import { DocumentNumber } from "@/components/ui/document-number";
import { VendorListStatusCell } from "@/features/vendors/components/vendor-list-status-cell";
import { VendorRowActions } from "@/features/vendors/components/vendor-row-actions";
import type { VendorsListResult } from "@/features/vendors/queries";
import { vendorDetailPath } from "@/lib/routing/entity-paths";
import { formatCountryCodeLabel } from "@/lib/creators/creator-display-utils";
import { mergeCountryCodes } from "@/lib/creators/country-inference";
import {
  formatCategoriesList,
  formatFollowers,
  formatPlatformsSummary,
  formatPricing,
  getTotalFollowers,
} from "../utils";

function formatVendorCountryLabels(
  countryCodes: string[] | null | undefined,
  countryCode: string | null | undefined
): string {
  const codes = mergeCountryCodes(countryCodes, countryCode);
  if (codes.length === 0) return "—";
  return codes.map(formatCountryCodeLabel).join(" · ");
}

type VendorsTableProps = {
  vendors: VendorsListResult["vendors"];
};

type VendorRow = VendorsListResult["vendors"][number];

export const VENDORS_TABLE_COLUMNS: OperationalConfigurableColumnDef<VendorRow>[] = [
  {
    id: "document_number",
    colWidth: "8%",
    label: "Vendor #",
    renderCell: (vendor) => (
      <Link href={vendorDetailPath({ ...vendor, name: vendor.display_name })} className="tw-id">
        <DocumentNumber value={vendor.document_number} />
      </Link>
    ),
  },
  {
    id: "creator",
    colWidth: "19%",
    label: "Creator",
    renderCell: (vendor) => (
      <CreatorIdentityCell
        source={creatorProfileSourceFromAccounts(vendor.display_name, vendor.platform_accounts, {
          avatarUrl: vendor.primary_avatar_url,
        })}
        size="sm"
        showHandle
        stopPropagation
        nameClassName="tw-nm"
        nameHref={vendorDetailPath({ ...vendor, name: vendor.display_name })}
      />
    ),
  },
  {
    id: "agency",
    colWidth: "9%",
    label: "Agency",
    renderCell: (vendor) =>
      vendor.legal_name?.trim() ? (
        <span className="tw-t">{vendor.legal_name}</span>
      ) : (
        <span className="tw-miss">none</span>
      ),
  },
  {
    id: "platforms",
    colWidth: "10%",
    label: "Platforms",
    renderCell: (vendor) => (
      <span className="tw-t">{formatPlatformsSummary(vendor.platform_accounts)}</span>
    ),
  },
  {
    id: "followers",
    colWidth: "6%",
    label: "Followers",
    headerClassName: "text-right",
    amountCell: true,
    renderCell: (vendor) => (
      <span className="tw-v">
        {formatFollowers(getTotalFollowers(vendor.platform_accounts))}
      </span>
    ),
  },
  {
    id: "assignments",
    colWidth: "5%",
    label: "Assign.",
    headerClassName: "text-right",
    amountCell: true,
    renderCell: (vendor) => (
      <span className={`tw-v${vendor.assignment_count ? "" : " z"}`}>{vendor.assignment_count}</span>
    ),
  },
  {
    id: "niche",
    colWidth: "10%",
    label: "Niche",
    renderCell: (vendor) => {
      const label = formatCategoriesList(vendor.categories);
      if (!label || label === "—") {
        return <span className="tw-miss">not set</span>;
      }
      return (
        <span className="tw-t block max-w-[170px] truncate" title={label}>
          {label}
        </span>
      );
    },
  },
  {
    id: "pricing",
    colWidth: "6%",
    label: "Pricing",
    headerClassName: "text-right",
    amountCell: true,
    renderCell: (vendor) => {
      const pricing = formatPricing(vendor.rate_card);
      if (!pricing || pricing === "—") {
        return <span className="tw-miss">no rate</span>;
      }
      return <span className="tw-v">{pricing}</span>;
    },
  },
  {
    id: "crm_status",
    colWidth: "6%",
    label: "CRM",
    renderCell: (vendor) => (
      <span className="tw-t capitalize">
        {vendor.crm_status?.replace(/_/g, " ") ??
          (vendor.has_commercial_profile ? "incomplete" : "—")}
      </span>
    ),
  },
  {
    id: "completeness",
    colWidth: "6%",
    label: "Complete",
    headerClassName: "text-right",
    amountCell: true,
    renderCell: (vendor) => {
      if (typeof vendor.completeness_score !== "number") {
        return <span className="tw-miss">—</span>;
      }
      const pct = Math.round(vendor.completeness_score);
      return (
        <details className="text-left text-xs">
          <summary className="cursor-pointer" aria-label={`Completeness for ${vendor.display_name}: ${pct}%`}>
        <span className={`tw-rdy2${pct ? "" : " z"}`} style={{ ["--p" as string]: `${pct}%` }}>
          <i />
          <b>{pct}%</b>
        </span>
          </summary>
          {vendor.completeness_missing?.length ? <ul className="mt-2 space-y-1">
            {vendor.completeness_missing.map(item => <li key={item.code}>{item.label}</li>)}
          </ul> : <span>All completeness requirements met</span>}
        </details>
      );
    },
  },
  {
    id: "status",
    colWidth: "5%",
    label: "Status",
    renderCell: (vendor) => <VendorListStatusCell status={vendor.status} />,
  },
  {
    id: "country",
    colWidth: "7%",
    label: "Country",
    renderCell: (vendor) => {
      const label = formatVendorCountryLabels(vendor.country_codes, vendor.country_code);
      if (label === "—") return <span className="tw-miss">not set</span>;
      return (
        <span className="tw-t" title={label}>
          {label}
        </span>
      );
    },
  },
  {
    id: "actions",
    colWidth: "3%",
    label: "Act",
    locked: true,
    headerClassName: "text-right",
    renderCell: (vendor) => (
      <span className="tw-act">
        <VendorRowActions vendor={vendor} />
      </span>
    ),
    cellClassName: "text-right",
  },
];

export const VENDORS_TABLE_COLUMN_METAS = getOperationalTableColumnMetas(VENDORS_TABLE_COLUMNS);

export function VendorsTable({ vendors }: VendorsTableProps) {
  return (
    <OperationalConfigurableTable
      columns={VENDORS_TABLE_COLUMNS}
      rows={vendors}
      rowKey={(vendor) => vendor.id}
    />
  );
}
