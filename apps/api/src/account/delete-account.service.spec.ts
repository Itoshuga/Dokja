import { ForbiddenException } from "@nestjs/common";

import type { AuthenticatedUser } from "../auth/auth.types";
import type { AccountDeletionGateway } from "./account.contracts";
import {
  ACCOUNT_DELETION_REAUTH_MAX_AGE_MS,
  DeleteAccountService,
} from "./delete-account.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

function user(authenticatedAt: Date | null): AuthenticatedUser {
  return {
    id: USER_ID,
    email: "reader@example.test",
    recentPasswordAuthenticationAt: authenticatedAt,
  };
}

describe("DeleteAccountService", () => {
  const hardDeleteAuthUser = jest.fn<Promise<void>, [string]>();
  const gateway = { hardDeleteAuthUser } as AccountDeletionGateway;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date("2026-08-22T12:00:00Z"));
    hardDeleteAuthUser.mockResolvedValue();
  });

  afterEach(() => jest.useRealTimers());

  it("hard-deletes only the identity from the authenticated request", async () => {
    const service = new DeleteAccountService(gateway);

    await expect(
      service.execute(user(new Date(Date.now() - 60_000))),
    ).resolves.toBeUndefined();

    expect(hardDeleteAuthUser).toHaveBeenCalledWith(USER_ID);
  });

  it.each([
    ["missing", null],
    ["stale", new Date(Date.now() - ACCOUNT_DELETION_REAUTH_MAX_AGE_MS - 1)],
    ["from the future", new Date(Date.now() + 1)],
  ])(
    "rejects a %s password authentication",
    async (_label, authenticatedAt) => {
      const service = new DeleteAccountService(gateway);

      await expect(
        service.execute(user(authenticatedAt)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(hardDeleteAuthUser).not.toHaveBeenCalled();
    },
  );

  it("never reports success when Supabase Auth deletion fails", async () => {
    const failure = new Error("admin unavailable");
    hardDeleteAuthUser.mockRejectedValue(failure);

    await expect(
      new DeleteAccountService(gateway).execute(
        user(new Date(Date.now() - 60_000)),
      ),
    ).rejects.toBe(failure);
  });

  it("is safe to invoke again when the gateway is idempotent", async () => {
    const service = new DeleteAccountService(gateway);
    const authenticated = user(new Date(Date.now() - 60_000));

    await service.execute(authenticated);
    await service.execute(authenticated);

    expect(hardDeleteAuthUser).toHaveBeenCalledTimes(2);
  });
});
