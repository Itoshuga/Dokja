import { createClient } from "@supabase/supabase-js";
import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import {
  latestPasswordAuthenticationAt,
  SupabaseAuthService,
} from "./supabase-auth.service";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn() }));

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

describe("SupabaseAuthService", () => {
  const getClaims = jest.fn();
  const getUser = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClient).mockReturnValue({
      auth: { getClaims, getUser },
    } as never);
    getClaims.mockResolvedValue({
      data: {
        claims: {
          sub: USER_ID,
          email: "reader@example.test",
          amr: [
            { method: "password", timestamp: 1_776_000_000 },
            { method: "token_refresh", timestamp: 1_776_003_600 },
          ],
        },
      },
      error: null,
    });
    getUser.mockResolvedValue({
      data: { user: { id: USER_ID, email: "reader@example.test" } },
      error: null,
    });
  });

  function service() {
    return new SupabaseAuthService(
      new ConfigService<ApiEnvironment, true>({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "browser-safe-anon-key",
      }),
    );
  }

  it("uses password AMR time and ignores automatic token refresh time", async () => {
    await expect(service().authenticate("verified-token")).resolves.toEqual({
      id: USER_ID,
      email: "reader@example.test",
      recentPasswordAuthenticationAt: new Date(1_776_000_000_000),
    });
    expect(getUser).toHaveBeenCalledWith("verified-token");
  });

  it("rejects a signed JWT when the Auth user no longer exists", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { code: "user_not_found" },
    });

    await expect(service().authenticate("old-token")).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it("returns no recent password time for non-password authentication", () => {
    expect(
      latestPasswordAuthenticationAt({
        amr: [{ method: "token_refresh", timestamp: 1_776_003_600 }],
      }),
    ).toBeNull();
  });
});
