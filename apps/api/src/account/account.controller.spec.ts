import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import type { AuthenticatedUser } from "../auth/auth.types";
import { SupabaseAuthService } from "../auth/supabase-auth.service";
import { AccountController } from "./account.controller";
import { DeleteAccountService } from "./delete-account.service";

const USER_A = "00000000-0000-4000-8000-0000000000a1";
const USER_B = "00000000-0000-4000-8000-0000000000b2";
const authenticatedUser: AuthenticatedUser = {
  id: USER_A,
  email: "reader@example.test",
  recentPasswordAuthenticationAt: new Date("2026-08-22T12:00:00Z"),
};

describe("AccountController", () => {
  let app: INestApplication;
  const authenticate = jest.fn();
  const deleteAccount = { execute: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AccountController],
      providers: [
        AuthenticatedGuard,
        { provide: SupabaseAuthService, useValue: { authenticate } },
        { provide: DeleteAccountService, useValue: deleteAccount },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    authenticate.mockResolvedValue(authenticatedUser);
    deleteAccount.execute.mockResolvedValue(undefined);
  });

  afterAll(async () => app.close());

  it("returns 401 to an anonymous request", async () => {
    await request(app.getHttpServer()).delete("/me").expect(401);
    expect(deleteAccount.execute).not.toHaveBeenCalled();
  });

  it("ignores an arbitrary victim id and uses only the verified bearer identity", async () => {
    const response = await request(app.getHttpServer())
      .delete("/me")
      .set("Authorization", "Bearer fresh-token")
      .send({ userId: USER_B })
      .expect(204);

    expect(response.text).toBe("");
    expect(authenticate).toHaveBeenCalledWith("fresh-token");
    expect(deleteAccount.execute).toHaveBeenCalledWith(authenticatedUser);
  });
});
