import { createClient } from "@supabase/supabase-js";
import { ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import { SupabaseAccountDeletionGateway } from "./supabase-account-deletion.gateway";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn() }));

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

describe("SupabaseAccountDeletionGateway", () => {
  const deleteUser = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClient).mockReturnValue({
      auth: { admin: { deleteUser } },
    } as never);
    deleteUser.mockResolvedValue({ data: {}, error: null });
  });

  function configuredGateway() {
    return new SupabaseAccountDeletionGateway(
      new ConfigService<ApiEnvironment, true>({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role",
      }),
    );
  }

  it("uses the server-only admin API for a hard delete", async () => {
    await configuredGateway().hardDeleteAuthUser(USER_ID);

    expect(createClient).toHaveBeenCalledWith(
      "https://project.supabase.co",
      "server-only-service-role",
      expect.objectContaining({ auth: expect.any(Object) }),
    );
    expect(deleteUser).toHaveBeenCalledWith(USER_ID, false);
  });

  it("treats a missing user as an idempotent success", async () => {
    deleteUser.mockResolvedValue({
      data: { user: null },
      error: { code: "user_not_found", status: 404 },
    });

    await expect(
      configuredGateway().hardDeleteAuthUser(USER_ID),
    ).resolves.toBeUndefined();
  });

  it("fails closed when the admin deletion is unavailable", async () => {
    deleteUser.mockResolvedValue({
      data: { user: null },
      error: { code: "unexpected_failure", status: 500 },
    });

    await expect(
      configuredGateway().hardDeleteAuthUser(USER_ID),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("cannot run without a service-role configuration", async () => {
    const gateway = new SupabaseAccountDeletionGateway(
      new ConfigService<ApiEnvironment, true>({}),
    );

    await expect(gateway.hardDeleteAuthUser(USER_ID)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(createClient).not.toHaveBeenCalled();
  });
});
