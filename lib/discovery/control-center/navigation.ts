export const CONTROL_CENTER = "/settings/discovery-engine";

export const CONTROL_TABS = [
  { id: "overview", label: "Overview" },
  { id: "phyllo", label: "Phyllo Analytics" },
  { id: "apify", label: "Apify" },
  { id: "dna", label: "Creator DNA" },
  { id: "policies", label: "Settings & Policies" },
] as const;

export type ControlTab = typeof CONTROL_TABS[number]["id"];

export function controlCenterHref(tab: ControlTab, anchor?: string) {
  return (tab === "overview" ? CONTROL_CENTER : CONTROL_CENTER + "?tab=" + tab) +
    (anchor ? "#" + anchor : "");
}

const hashTabs: Partial<Record<string, ControlTab>> = {
  "phyllo-settings": "phyllo", "phyllo-credits": "phyllo", "phyllo-billing": "phyllo", "phyllo-provider": "phyllo",
  "apify-settings": "apify", "creator-dna-settings": "dna", "discovery-policies": "policies",
};

export function resolveControlTab(requested: unknown, available: readonly ControlTab[], hash?: string): ControlTab {
  const tab = requested ?? hashTabs[hash ?? ""];
  return available.find(item => item === tab) ?? "overview";
}
