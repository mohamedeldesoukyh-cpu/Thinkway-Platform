import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { canAccessOperationsCenter } from "@/features/operations-center/roles";
import { NAV_SECTIONS } from "@/components/layout/app-navigation";
import { searchPermissions } from "./permissions";
import { accountingGroups, accountingNavigation } from "@/features/accounting/navigation";
import type { ModuleAccess } from "@/lib/auth/module-access";
import { CONTROL_CENTER, controlCenterHref } from "@/lib/discovery/control-center/navigation";
import type { SearchItem } from "./navigation";

const pageAliases: Record<string, string> = {
  [CONTROL_CENTER]: "discovery engine overview اكتشاف مركز التحكم",
  "/media": "home الرئيسية",
  "/dashboard": "executive dashboard لوحة القيادة",
  "/campaigns": "campaign marketing الحملات حملة",
  "/discovery/search": "creator influencer instagram اكتشاف البحث المبدعين المؤثرين",
  "/discovery/shortlists": "shortlist selection القائمة المختصرة ترشيحات",
  "/discovery/quotations": "quote estimate quotation عروض الأسعار عرض سعر",
  "/clients": "client customer agency العملاء عميل",
  "/brands": "brand trademarks العلامات التجارية",
  "/vendors": "suppliers vendor agency الموردين مورد",
  "/ios/client": "client insertion order أمر إدراج العميل",
  "/ios/vendor": "supplier vendor insertion order أمر إدراج المورد",
  "/finance/po-tracker": "purchase order PO tracker امر شراء اوامر الشراء",
  "/finance/invoices": "invoice bills فواتير فاتورة",
  "/collections": "receivables collection payments التحصيل مدفوعات",
  "/accounting": "ledger bookkeeping محاسبة الحسابات",
  "/reports": "report finances تقارير تقرير",
  "/settings/users": "users members employee المستخدمين مستخدم",
  "/settings/roles": "roles access الأدوار دور",
  "/settings/permissions": "permissions privileges الصلاحيات أذونات",
};

export async function getNavigationCatalog(supabase: SupabaseClient, modules: ModuleAccess, roleSlug: string | null) {
  const permissions = modules.media ? await searchPermissions(supabase, [
    "discovery.admin", "discovery.read", "profile_analytics.admin", "settings.read",
    "operations.write", "finance.read", "client_ios.read", "rate_cards.read",
    "clients.write", "campaigns.write",
  ]) : new Set<string>();
  const can = (name: string) => permissions.has(name);
  const controlCenter = can("discovery.admin") || can("profile_analytics.admin");
  const allowed = (href: string) => {
    if (href !== "/accounting" && !modules.media) return false;
    if (href === CONTROL_CENTER) return controlCenter;
    if (href === "/accounting") return modules.accounting;
    if (href.startsWith("/system/")) return roleSlug === "admin" || roleSlug === "super_admin";
    if (href === "/operations") return canAccessOperationsCenter(roleSlug);
    if (href === "/settings/security") return true;
    if (href.startsWith("/settings/") && href !== "/settings/about") return can("settings.read");
    if (href.startsWith("/operations")) return can("operations.write");
    if (href.startsWith("/discovery/")) return can("discovery.read");
    if (href === "/rate-cards") return can("rate_cards.read");
    if (href === "/ios/client") return can("client_ios.read");
    if (/^\/(finance|billing|treasury|collections|reports|planning|ios\/vendor)(\/|$)/.test(href)) return can("finance.read");
    return true;
  };
  const results: SearchItem[] = [];
  let group = "";
  for (const section of NAV_SECTIONS) {
    group = section.group ?? group;
    for (const item of section.items) {
      if (allowed(item.href)) results.push({
        ...item,
        category: item.href.startsWith("/settings/") ? "Settings" : "Pages",
        description: section.subgroup ?? group,
        keywords: pageAliases[item.href],
      });
    }
  }
  function add(enabled: boolean, href: string, label: string, description: string, icon: SearchItem["icon"], keywords: string, category = "Pages") {
    if (enabled) results.push({ href, label, description, icon, keywords, category });
  }

  add(can("profile_analytics.admin"), controlCenterHref("phyllo", "phyllo-credits"), "Phyllo Credit Meter", "Monthly allocation and API usage", "gauge", "API credits credit meter balance analytics usage رصيد الاستهلاك اعتمادات", "Features");
  add(can("profile_analytics.admin"), controlCenterHref("phyllo"), "Phyllo Analytics", "Premium creator intelligence", "rep", "Phyllo analytics audience insight تحليل الملف تحليلات الجمهور", "Features");
  add(can("profile_analytics.admin"), controlCenterHref("phyllo", "phyllo-provider"), "Phyllo API Configuration", "Provider settings and connection status", "sec", "API configuration provider credentials إعدادات الاتصال", "Settings");
  add(can("discovery.admin"), controlCenterHref("apify", "apify-settings"), "Apify Settings", "Discovery provider and cost protection", "sec", "scraping API provider extraction كشط استخراج إعدادات", "Settings");
  add(can("profile_analytics.admin"), controlCenterHref("phyllo", "phyllo-billing"), "Phyllo Billing & Allocation", "Subscription periods and the monthly cap", "bill", "billing dates reset cap invoice فاتورة اشتراك", "Settings");
  add(can("discovery.admin"), controlCenterHref("dna", "creator-dna-settings"), "Creator DNA", "DNA health, policy and data freshness", "rep", "creator dna completeness enrichment intelligence اكتمال البيانات المبدعين", "Settings");
  add(can("discovery.admin"), controlCenterHref("policies", "discovery-policies"), "Discovery Settings & Policies", "Discovery source, search priority and coverage", "sec", "engine coverage rules policy source settings إعدادات اكتشاف سياسة", "Settings");
  add(can("discovery.admin"), "/settings/discovery-diagnostics", "Discovery Diagnostics", "Discovery provider and queue health", "gauge", "diagnostics apify jobs الطوابير التشخيص", "Settings");
  add(can("discovery.read"), "/discovery/compare", "Compare Creators", "Discovery", "match", "influencers comparison مقارنة المؤثرين");
  add(can("discovery.read"), "/discovery/intelligence/library", "Intelligence Library", "Discovery", "rep", "analytics research مكتبة التحليلات");
  add(can("clients.write"), "/clients?new=1", "Add Client", "Open the new client form", "client", "create customer new client إضافة عميل إنشاء عميل", "Actions");
  add(can("campaigns.write"), "/campaigns?new=1", "Create Campaign", "Open the new campaign form", "camp", "add campaign new campaign إنشاء حملة إضافة حملة", "Actions");
  for (const item of accountingNavigation) {
    if (!item.navigation || !item.view || item.status !== "Ready") continue;
    const group = accountingGroups.find(entry => entry.id === item.parent);
    const synonyms = item.view === "reconciliation" ? "bank statement match reconcile مطابقة البنوك" :
      item.view === "journals" ? "journal entries transactions دفتر اليومية القيود المحاسبية" : "";
    add(modules.accounting && (item.permission !== "admin" || modules.admin),
      "/accounting#" + item.view, item.en, "TW Accounting · " + (group?.en ?? ""),
      "post", item.ar + " " + (group?.ar ?? "") + " " + synonyms);
  }
  const financialPages = [
    ["billing/creator-invoices", "Creator Invoices", "supplier invoice فواتير الموردين"],
    ["finance/aging", "Aging", "receivables aging أعمار الديون"],
    ["finance/credit-limit", "Credit Limits", "exposure credit limit حدود الائتمان"],
    ["finance/posting-center", "Posting Center", "post ledger الترحيل"],
    ["reports/client-profitability", "Client Profitability", "margin ربحية العملاء"],
    ["reports/custom", "Custom Reports", "builder تقارير مخصصة"],
    ["reports/daily", "Daily Reports", "daily report التقارير اليومية"],
    ["reports/overview", "Reports Overview", "summary ملخص التقارير"],
    ["reports/pnl", "Profit and Loss", "pnl income statement الأرباح والخسائر"],
    ["reports/revenue-by-function", "Revenue by Function", "sales revenue الإيرادات"],
    ["reports/settings", "Report Settings", "report configuration إعدادات التقارير"],
    ["reports/spending-by-category", "Spending by Category", "expenses المصروفات"],
    ["reports/statements", "Financial Statements", "client vendor statement كشف الحساب القوائم المالية"],
    ["reports/unsettled", "Statement of Unsettled", "open invoices accounts receivable كشف غير المسدد"],
    ["reports/top-clients", "Top Clients", "customer ranking أكبر العملاء"],
    ["reports/top-influencers", "Top Influencers", "top creators أفضل المؤثرين"],
    ["reports/vr", "VR Report", "vendor reconciliation تقرير الموردين"],
  ];
  for (const [path, label, keywords] of financialPages) {
    add(can("finance.read"), "/" + path, label, path.startsWith("reports/") ? "Reports" : "Finance", "rep", keywords);
  }
  return results;
}
