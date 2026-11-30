import { builtinReportIdForPath, canSeeBuiltinReport, type BuiltinReportSettings } from "@/lib/reports/builtin-report-settings";
import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import {
  authorizeCronRequest,
  isApiPath,
  isCronPath,
  isPublicPath,
} from "@/lib/auth/routes";
import {
  getSupabaseCookieOptions,
  mergeSupabaseCookieOptions,
} from "@/lib/security/cookie-options";
import {
  authorizeWorkspacePath,
  portalHomePath,
} from "@/lib/security/workspace-auth";
import {
  isPortalActor,
  resolveWorkspaceActor,
} from "@/lib/security/workspace-actor";
import { classifyApiPath } from "@/lib/security/workspace-classify";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";
import type { Database } from "@/types/database";
import { loadModuleAccess, isAccountingPath, moduleHome } from "@/lib/auth/module-access";
import { isTransientAuthError } from "@/lib/auth/transient-auth-error";
import { authenticatedDiscoveryRequestGuard } from "@/lib/security/request-guard";

function copyResponseCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie.name, cookie.value);
  });
}

/**
 * Server Actions POST to the page URL. Middleware redirects return HTML/307 and
 * break the action protocol ("An unexpected response was received from the server").
 * Still refresh the session — just skip navigation redirects for these requests.
 */
function isServerActionRequest(request: NextRequest): boolean {
  if (request.headers.has("next-action") || request.headers.has("Next-Action")) {
    return true;
  }
  const accept = request.headers.get("accept") ?? "";
  return request.method === "POST" && accept.includes("text/x-component");
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookieOptions: getSupabaseCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({
          request,
        });

        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(
            name,
            value,
            mergeSupabaseCookieOptions(options)
          );
        });

        Object.entries(headers).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  const pathname = request.nextUrl.pathname;
  const publicPath = isPublicPath(pathname);
  const serverAction = isServerActionRequest(request);

  // Skip Auth round-trip on public pages when there is no session cookie.
  const hasSupabaseAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));
  if (!hasSupabaseAuthCookie && publicPath) {
    return supabaseResponse;
  }

  // Login/sign-in actions must not wait on getUser(). A dead or slow Auth host
  // otherwise blocks SIGN IN for 40s+ before signInAction even runs.
  if (serverAction && publicPath) {
    return supabaseResponse;
  }

  // Login page should always render immediately. Stale auth cookies + Auth
  // outages previously made GET /login hang (~40s) before the form was usable.
  if (!serverAction && (pathname === "/login" || pathname.startsWith("/login/"))) {
    return supabaseResponse;
  }

  if (
    !serverAction &&
    (pathname === "/creator-invite" || pathname.startsWith("/creator-invite/"))
  ) {
    return supabaseResponse;
  }

  // Do not add logic between createServerClient and getUser().
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (user) {
    const limited = authenticatedDiscoveryRequestGuard(request, user.id);
    if (limited) {
      supabaseResponse.cookies.getAll().forEach((cookie) => limited.cookies.set(cookie));
      return limited;
    }
  }

  // Fail closed without treating a temporary backend outage as a logout.
  // Do not propagate cookie deletions from a failed authentication request.
  if (!user && !publicPath && !serverAction && isTransientAuthError(authError)) {
    return new NextResponse("Authentication is temporarily unavailable. Please refresh this page shortly. Your session has not been signed out.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" },
    });
  }

  // Refresh cookies only — never redirect Server Action POSTs.
  if (serverAction) {
    if (user && !publicPath) {
      const actor = await resolveWorkspaceActor(supabase,user.id);
      if (!isPortalActor(actor.kind)) {
        try {
          const access = await loadModuleAccess(supabase);
          if (!access.media) return NextResponse.json({error:"TW Media access required for this action"},{status:403});
        } catch { return NextResponse.json({error:"Module access unavailable"},{status:503}); }
      }
    }
    return supabaseResponse;
  }

  if (!user && !publicPath) {
    if (isCronPath(pathname) && authorizeCronRequest(request)) {
      return supabaseResponse;
    }

    if (isApiPath(pathname)) {
      const unauthorized = NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
      copyResponseCookies(supabaseResponse, unauthorized);
      return unauthorized;
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    const nextPath = `${pathname}${request.nextUrl.search}`;
    loginUrl.search = "";
    loginUrl.searchParams.set("next", nextPath);
    const redirectResponse = NextResponse.redirect(loginUrl);
    copyResponseCookies(supabaseResponse, redirectResponse);
    return redirectResponse;
  }

  // Service cron credentials bypass session-based workspace checks.
  if (isCronPath(pathname) && authorizeCronRequest(request)) {
    return supabaseResponse;
  }

  // P4: fail-closed unclassified APIs + portal → internal isolation.
  if (user && isApiPath(pathname) && !isCronPath(pathname)) {
    const apiClass = classifyApiPath(pathname);
    if (apiClass === null) {
      const denied = NextResponse.json(
        { error: "Unclassified API route", code: "API_UNCLASSIFIED" },
        { status: 403 }
      );
      copyResponseCookies(supabaseResponse, denied);
      return denied;
    }
  }

  if (user && !publicPath) {
    const actor = await resolveWorkspaceActor(supabase, user.id);
    const decision = authorizeWorkspacePath(pathname, actor.kind);

    if (!isPortalActor(actor.kind) && pathname !== "/modules" && pathname !== "/api/modules" && !isCronPath(pathname)) {
      try {
        const access = await loadModuleAccess(supabase);
        const allowed = isAccountingPath(pathname) ? access.accounting : access.media;
        if (!allowed) {
          const denied = isApiPath(pathname)
            ? NextResponse.json({error:"This module is not assigned to your user"},{status:403})
            : NextResponse.redirect(new URL(moduleHome(access),request.url));
          copyResponseCookies(supabaseResponse,denied);
          return denied;
        }
      } catch { return NextResponse.json({error:"Module access could not be verified"},{status:503}); }
    }

    if (!decision.allowed) {
      if (isApiPath(pathname)) {
        const forbidden = NextResponse.json(
          {
            error: decision.reason ?? "Forbidden",
            code: "WORKSPACE_FORBIDDEN",
          },
          { status: 403 }
        );
        copyResponseCookies(supabaseResponse, forbidden);
        return forbidden;
      }

      if (isPortalActor(actor.kind)) {
        const home = request.nextUrl.clone();
        home.pathname = portalHomePath(actor.kind);
        home.search = "";
        const redirectResponse = NextResponse.redirect(home);
        copyResponseCookies(supabaseResponse, redirectResponse);
        return redirectResponse;
      }

      const forbiddenPage = NextResponse.redirect(new URL("/login", request.url));
      copyResponseCookies(supabaseResponse, forbiddenPage);
      return forbiddenPage;
    }
  }

  const reportId = builtinReportIdForPath(pathname);
  if (user && reportId) {
    const [settings, role] = await Promise.all([
      supabase.from("builtin_report_settings").select("*").eq("id", reportId).maybeSingle(),
      supabase.rpc("is_admin"),
    ]);
    if (settings.error || role.error || (settings.data && !canSeeBuiltinReport(settings.data as BuiltinReportSettings, user.id, role.data === true))) {
      const denied = NextResponse.json({ error: "This report is not available to your account." }, { status: 403 });
      copyResponseCookies(supabaseResponse, denied);
      return denied;
    }
    if (settings.data && !isApiPath(pathname) && !serverAction && !request.nextUrl.searchParams.has("currency")) {
      const target = request.nextUrl.clone(); target.searchParams.set("currency", settings.data.currency);
      const redirect = NextResponse.redirect(target); copyResponseCookies(supabaseResponse, redirect); return redirect;
    }
  }
  return supabaseResponse;
}
