import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { getSupabaseConfig } from "./config";

export type SessionRedirect = "LOGIN" | "ONBOARDING" | "HOME" | null;

export function resolveSessionRedirect({
  path,
  isAuthenticated,
  onboardingCompleted,
}: {
  path: string;
  isAuthenticated: boolean;
  onboardingCompleted?: boolean | undefined;
}): SessionRedirect {
  const isAuthRequired =
    path.startsWith("/home") ||
    path.startsWith("/activity") ||
    path.startsWith("/library") ||
    path.startsWith("/profile") ||
    path.startsWith("/onboarding");
  const isAppRoute =
    isAuthRequired ||
    path.startsWith("/explore") ||
    path.startsWith("/series/");
  const isAuthPage = path === "/login" || path === "/signup";
  const isOnboarding = path === "/onboarding";

  if (isAuthRequired && !isAuthenticated) return "LOGIN";

  if (
    isAuthenticated &&
    onboardingCompleted !== undefined &&
    (isAppRoute || isAuthPage)
  ) {
    if (!onboardingCompleted && !isOnboarding) return "ONBOARDING";
    if (onboardingCompleted && isOnboarding) return "HOME";
  }

  if (isAuthPage && isAuthenticated) return "HOME";
  return null;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { key, url } = getSupabaseConfig();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values) => {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Unlike local JWT claim verification, getUser confirms that the Auth user
  // still exists. This makes old tabs fail closed immediately after deletion.
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id ?? null;
  const isAuthenticated = userId != null;
  const path = request.nextUrl.pathname;
  const isAppRoute =
    path.startsWith("/home") ||
    path.startsWith("/activity") ||
    path.startsWith("/library") ||
    path.startsWith("/profile") ||
    path.startsWith("/onboarding") ||
    path.startsWith("/explore") ||
    path.startsWith("/series/");
  const isAuthPage = path === "/login" || path === "/signup";

  const redirect = (destination: URL) => {
    const redirected = NextResponse.redirect(destination);
    response.cookies
      .getAll()
      .forEach((cookie) => redirected.cookies.set(cookie));
    return redirected;
  };

  const unauthenticatedRedirect = resolveSessionRedirect({
    path,
    isAuthenticated,
  });
  if (unauthenticatedRedirect === "LOGIN") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    destination.searchParams.set("next", path);
    return redirect(destination);
  }

  let onboardingCompleted: boolean | undefined;
  if (isAuthenticated && userId && (isAppRoute || isAuthPage)) {
    const { data: profile, error } = await supabase
      .from("user_profiles")
      .select("onboarding_completed_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (!error) {
      onboardingCompleted = profile?.onboarding_completed_at != null;
    }
  }

  const authenticatedRedirect = resolveSessionRedirect({
    path,
    isAuthenticated,
    onboardingCompleted,
  });
  if (authenticatedRedirect === "ONBOARDING")
    return redirect(new URL("/onboarding", request.url));
  if (authenticatedRedirect === "HOME")
    return redirect(new URL("/home", request.url));

  return response;
}
