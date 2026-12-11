/** Exact stroked glyphs from docs/architecture/sidebar.html (stroke 1.7). */

export type SidebarIconKey =
  | "home"
  | "exec"
  | "camp"
  | "studio"
  | "ai"
  | "grp"
  | "client"
  | "brand"
  | "doc"
  | "quote"
  | "vendor"
  | "search"
  | "compass"
  | "list"
  | "match"
  | "imp"
  | "bill"
  | "po"
  | "cn"
  | "dn"
  | "coll"
  | "trez"
  | "post"
  | "vat"
  | "fx"
  | "per"
  | "plan"
  | "move"
  | "reas"
  | "rep"
  | "link"
  | "ops"
  | "users"
  | "sec"
  | "role"
  | "perm"
  | "acc"
  | "mail"
  | "info"
  | "heart"
  | "gauge"
  | "pin"
  | "collapse"
  | "chevron";

const ICON_NAMES: readonly string[] = ["compass","home","exec","camp","studio","ai","grp","client","brand","doc","quote","vendor","search","list","match","imp","bill","po","cn","dn","coll","trez","post","vat","fx","per","plan","move","reas","rep","link","ops","users","sec","role","perm","acc","mail","info","heart","gauge","pin","collapse","chevron"];

export function SidebarSuiteIcon({
  name,
  className,
}: {
  name: SidebarIconKey;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    ><use href={`/workspace-icons.svg#${ICON_NAMES.includes(name) ? name : "doc"}`} /></svg>
  );
}
