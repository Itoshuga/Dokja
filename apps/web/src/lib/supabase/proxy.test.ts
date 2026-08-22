import { describe, expect, it } from "vitest";

import { resolveSessionRedirect } from "./proxy";

describe("resolveSessionRedirect", () => {
  it("protects authenticated application routes", () => {
    expect(
      resolveSessionRedirect({ path: "/home", isAuthenticated: false }),
    ).toBe("LOGIN");
    expect(
      resolveSessionRedirect({ path: "/onboarding", isAuthenticated: false }),
    ).toBe("LOGIN");
    expect(
      resolveSessionRedirect({ path: "/explore", isAuthenticated: false }),
    ).toBeNull();
  });

  it("sends new users to onboarding and lets them resume it", () => {
    expect(
      resolveSessionRedirect({
        path: "/home",
        isAuthenticated: true,
        onboardingCompleted: false,
      }),
    ).toBe("ONBOARDING");
    expect(
      resolveSessionRedirect({
        path: "/onboarding",
        isAuthenticated: true,
        onboardingCompleted: false,
      }),
    ).toBeNull();
  });

  it("keeps existing users out of onboarding", () => {
    expect(
      resolveSessionRedirect({
        path: "/onboarding",
        isAuthenticated: true,
        onboardingCompleted: true,
      }),
    ).toBe("HOME");
    expect(
      resolveSessionRedirect({
        path: "/home",
        isAuthenticated: true,
        onboardingCompleted: true,
      }),
    ).toBeNull();
  });

  it("fails open on profile lookup errors without trapping login", () => {
    expect(
      resolveSessionRedirect({ path: "/home", isAuthenticated: true }),
    ).toBeNull();
    expect(
      resolveSessionRedirect({ path: "/login", isAuthenticated: true }),
    ).toBe("HOME");
  });
});
