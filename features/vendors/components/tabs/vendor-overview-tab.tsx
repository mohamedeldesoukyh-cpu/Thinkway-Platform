"use client";
import { useVendorUndoState } from "@/features/vendors/components/vendor-undo-state";
import { hasCreatorManagementAgency } from "@/lib/vendors/creator-registration";
import { VendorLegalSummary } from "../vendor-legal-summary";
import { VendorAgencyCard } from "../vendor-agency-card";

import { useActionState, useEffect, useState } from "react";
import { FileTextIcon, UserIcon } from "lucide-react";
import { toast } from "sonner";

import { FieldError } from "@/components/forms/field-error";
import { SearchableSelect } from "@/components/forms/searchable-select";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ClientIoTermsEditor } from "@/features/io/components/client-io-terms-editor";
import { IoTermsSourceBadge } from "@/features/io/components/io-terms-source-badge";
import {
  updateVendorOverviewAction,
  type FormActionState,
} from "@/features/vendors/actions";
import {
  COUNTRY_OPTIONS,
  GENDER_OPTIONS,
  NATIONALITY_OPTIONS,
  VENDOR_STATUS_OPTIONS,
} from "@/features/vendors/constants";
import {
  VendorFormField,
  VendorFormGrid,
  VendorFormKeyboardShortcuts,
  VendorFormSection,
  VendorProfileTabShell,
  VENDOR_FORM_INPUT_CLASS,
  VENDOR_FORM_SELECT_TRIGGER_CLASS,
  VENDOR_FORM_TEXTAREA_CLASS,
} from "@/features/vendors/components/vendor-form-ui";
import { VENDOR_IO_DEFAULT_TERMS } from "@/lib/io/vendor-io-default-terms";
import {
  parseTermsText,
  resolveIoTermsSource,
  serializeTermsText,
  termsAreEqual,
  type ClientIoTerm,
} from "@/lib/io/client-io-terms";
import type { InfluencerStatus, VendorDetail } from "@/types/database";
import { cn } from "@/lib/utils";

export function VendorOverviewTab({
  vendor,
  portalAccessPanel,
  onCancel,
  shortcutsEnabled = true,
}: {
  vendor: VendorDetail;
  portalAccessPanel?: React.ReactNode;
  onCancel?: () => void;
  shortcutsEnabled?: boolean;
}) {
  const [managed, setManaged] = useState(hasCreatorManagementAgency(vendor));
  const [status, setStatus] = useVendorUndoState(vendor.status);
  const [country, setCountry] = useVendorUndoState(vendor.country_code ?? "");
  const [nationality, setNationality] = useVendorUndoState(vendor.nationality ?? "");
  const [gender, setGender] = useVendorUndoState(vendor.gender ?? "");
  const [ioTerms, setIoTerms] = useVendorUndoState<ClientIoTerm[]>(
    () => parseTermsText(vendor.vendor_io_terms_text) ?? VENDOR_IO_DEFAULT_TERMS
  );
  const [usePlatformIoTerms, setUsePlatformIoTerms] = useVendorUndoState(
    () => !parseTermsText(vendor.vendor_io_terms_text)
  );

  const [state, formAction, isPending] = useActionState(
    updateVendorOverviewAction,
    { ok: false } satisfies FormActionState
  );

  useEffect(() => {
    if (!state.message) {
      return;
    }
    if (state.ok) {
      toast.success(state.message);
      return;
    }
    toast.error(state.message);
  }, [state]);

  useEffect(() => {
    setIoTerms(parseTermsText(vendor.vendor_io_terms_text) ?? VENDOR_IO_DEFAULT_TERMS);
    setUsePlatformIoTerms(!parseTermsText(vendor.vendor_io_terms_text));
  }, [vendor.vendor_io_terms_text]);

  const vendorIoTermsPayload =
    usePlatformIoTerms || termsAreEqual(ioTerms, VENDOR_IO_DEFAULT_TERMS)
      ? ""
      : serializeTermsText(ioTerms);

  const termsSource = resolveIoTermsSource(
    usePlatformIoTerms ? null : ioTerms,
    null
  );

  return (
    <>
      <VendorFormKeyboardShortcuts
        formId="vendor-overview-form"
        enabled={shortcutsEnabled}
        disabled={isPending}
      />
      <VendorProfileTabShell
        title="Creator overview"
        description="Profile details, contact information, and operational status."
        onCancel={onCancel}
        saveFormId="vendor-overview-form"
        saveLabel="Save overview"
        saveDisabled={isPending}
        isSaving={isPending}
      >
        <div className="tw-vtwo">
          <form id="vendor-overview-form" action={formAction} className="grid gap-[11px]">
          <input type="hidden" name="influencer_id" value={vendor.id} />
          <input type="hidden" name="status" value={status} />
          <input type="hidden" name="country_code" value={country} />
          <input type="hidden" name="nationality" value={nationality} />
          <input type="hidden" name="gender" value={gender} />
          <input type="hidden" name="vendor_io_terms_text" value={vendorIoTermsPayload} />

          <VendorLegalSummary vendor={vendor} />
          <VendorFormSection
            icon={UserIcon}
            title="Profile"
            description="Edit creator details below, then save overview to apply your changes."
            toolbar={<button type="submit" className="tw-b sm pri" disabled={isPending}>{isPending ? "Saving…" : "Save overview"}</button>}
          >
            <VendorFormGrid>
              <VendorFormField label="Creator name" htmlFor="display_name">
                <Input
                  id="display_name"
                  name="display_name"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.display_name}
                  required
                  disabled={isPending}
                />
                <FieldError messages={state.fieldErrors?.display_name} />
              </VendorFormField>
              <VendorFormField label="Legal / registered name" htmlFor="legal_name" hint="Required for IO. You can save the profile without it; a saved bank beneficiary name is used when this is blank.">
                <Input
                  id="legal_name"
                  readOnly={managed}
                  aria-disabled={managed}
                  style={managed ? {opacity:0.5} : undefined}
                  name="legal_name"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.legal_name ?? ""}
                  disabled={isPending}
                />
              </VendorFormField>
            </VendorFormGrid>

            <VendorFormGrid className="lg:grid-cols-3">
              <VendorFormField label="Status" required>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as InfluencerStatus)}
                  disabled={isPending}
                >
                  <SelectTrigger className={cn(VENDOR_FORM_SELECT_TRIGGER_CLASS, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VENDOR_STATUS_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </VendorFormField>
              <VendorFormField label="Gender">
                <Select
                  value={gender}
                  onValueChange={setGender}
                  disabled={isPending}
                >
                  <SelectTrigger className={cn(VENDOR_FORM_SELECT_TRIGGER_CLASS, "w-full")}>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {GENDER_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </VendorFormField>
              <VendorFormField label="City" htmlFor="city">
                <Input
                  id="city"
                  readOnly={managed}
                  aria-disabled={managed}
                  style={managed ? {opacity:0.5} : undefined}
                  name="city"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.city ?? ""}
                  disabled={isPending}
                />
              </VendorFormField>
            </VendorFormGrid>

            <VendorFormGrid>
              <VendorFormField label="Country">
                <SearchableSelect
                  id="creator-country"
                  value={country}
                  onValueChange={setCountry}
                  options={COUNTRY_OPTIONS}
                  disabled={isPending}
                />
              </VendorFormField>
              <VendorFormField label="Nationality">
                <SearchableSelect
                  value={nationality}
                  onValueChange={setNationality}
                  options={NATIONALITY_OPTIONS}
                  disabled={isPending}
                />
              </VendorFormField>
            </VendorFormGrid>

            <VendorFormGrid>
              <VendorFormField label="Email" htmlFor="email">
                <Input
                  id="email"
                  readOnly={managed}
                  aria-disabled={managed}
                  style={managed ? {opacity:0.5} : undefined}
                  name="email"
                  type="email"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.email ?? ""}
                  disabled={isPending}
                />
              </VendorFormField>
              <VendorFormField label="Phone" htmlFor="phone">
                <Input
                  id="phone"
                  readOnly={managed}
                  aria-disabled={managed}
                  style={managed ? {opacity:0.5} : undefined}
                  name="phone"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.phone ?? ""}
                  disabled={isPending}
                />
              </VendorFormField>
            </VendorFormGrid>

            <VendorFormField label="Portfolio / URL" htmlFor="influencer_url">
              <Input
                id="influencer_url"
                name="influencer_url"
                type="url"
                className={VENDOR_FORM_INPUT_CLASS}
                defaultValue={vendor.influencer_url ?? ""}
                disabled={isPending}
              />
              <FieldError messages={state.fieldErrors?.influencer_url} />
            </VendorFormField>

            <VendorFormGrid>
              <VendorFormField label="Categories / niche" htmlFor="categories">
                <Input
                  id="categories"
                  name="categories"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.categories?.join(", ") ?? ""}
                  placeholder="beauty, lifestyle"
                  disabled={isPending}
                />
                <p className="text-[11.5px] text-muted-foreground">Comma-separated</p>
              </VendorFormField>
              <VendorFormField label="Languages" htmlFor="languages">
                <Input
                  id="languages"
                  name="languages"
                  className={VENDOR_FORM_INPUT_CLASS}
                  defaultValue={vendor.languages?.join(", ") ?? ""}
                  placeholder="en, ar"
                  disabled={isPending}
                />
                <p className="text-[11.5px] text-muted-foreground">
                  Comma-separated language codes (e.g. en, ar)
                </p>
              </VendorFormField>
            </VendorFormGrid>

            <VendorFormField label="Notes" htmlFor="notes">
              <Textarea
                id="notes"
                name="notes"
                rows={3}
                className={VENDOR_FORM_TEXTAREA_CLASS}
                defaultValue={vendor.notes ?? ""}
                disabled={isPending}
              />
            </VendorFormField>
            <VendorAgencyCard vendor={vendor} disabled={isPending} onManagedChange={setManaged}/>
          </VendorFormSection>

          <VendorFormSection
            icon={FileTextIcon}
            title="Vendor IO Default Terms"
            description="These become the default for all new Vendor IOs with this influencer. Save overview to apply your changes."
            toolbar={<button type="submit" className="tw-b sm pri" disabled={isPending}>{isPending ? "Saving…" : "Save overview"}</button>}
          >
            <div className="mb-3 flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">Current source</span>
              <IoTermsSourceBadge source={termsSource} />
            </div>
            <ClientIoTermsEditor
              terms={ioTerms}
              onChange={(next) => {
                setIoTerms(next);
                setUsePlatformIoTerms(false);
              }}
              onRecover={() => {
                setIoTerms(VENDOR_IO_DEFAULT_TERMS);
                setUsePlatformIoTerms(true);
              }}
              recoverLabel="Restore Platform Default"
              disabled={isPending}
            />
          </VendorFormSection>
          {state.fieldErrors && Object.entries(state.fieldErrors).filter(([field]) => field.startsWith("agency_")).map(([field, errors]) => <div role="alert" key={field} className="text-sm text-red-700">{field.replaceAll("_", " ")}: {errors?.join(" ")}</div>)}
          </form>
          <div className="grid gap-[11px]">
            {portalAccessPanel}
          </div>
        </div>
      </VendorProfileTabShell>
    </>
  );
}
