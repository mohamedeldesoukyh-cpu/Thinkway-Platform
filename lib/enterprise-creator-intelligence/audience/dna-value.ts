/** Canonical DNA fields are envelopes; retain support for older scalar fields. */
export function audienceDnaValue(field: unknown): unknown {
  return field && typeof field === "object" && "value" in field
    ? (field as { value: unknown }).value
    : field;
}
