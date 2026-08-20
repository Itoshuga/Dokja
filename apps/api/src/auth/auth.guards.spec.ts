import type { ExecutionContext } from "@nestjs/common";
import { UnauthorizedException } from "@nestjs/common";

import { AuthenticatedGuard, OptionalAuthenticatedGuard } from "./auth.guards";
import type { RequestWithUser } from "./auth.types";
import type { SupabaseAuthService } from "./supabase-auth.service";

function context(request: RequestWithUser) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("Supabase auth guards", () => {
  const authenticate = jest.fn();
  const service = { authenticate } as unknown as SupabaseAuthService;

  beforeEach(() => jest.clearAllMocks());

  it("rejects a personal request without a bearer token", async () => {
    const guard = new AuthenticatedGuard(service);
    await expect(
      guard.canActivate(context({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("uses the verified JWT subject as the request identity", async () => {
    authenticate.mockResolvedValue({ id: "user-a", email: "a@example.fr" });
    const request: RequestWithUser = {
      headers: { authorization: "Bearer verified-token" },
    };
    const guard = new AuthenticatedGuard(service);

    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(authenticate).toHaveBeenCalledWith("verified-token");
    expect(request.user?.id).toBe("user-a");
  });

  it("keeps a public request anonymous and validates an optional token", async () => {
    const guard = new OptionalAuthenticatedGuard(service);
    await expect(guard.canActivate(context({ headers: {} }))).resolves.toBe(
      true,
    );
    expect(authenticate).not.toHaveBeenCalled();
  });
});
