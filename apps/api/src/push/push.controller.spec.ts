import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { PushController } from "./push.controller";
import { PushService } from "./push.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("PushController", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const push = {
    configForClient: jest.fn(),
    subscribe: jest.fn(),
    status: jest.fn(),
    unsubscribe: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PushController],
      providers: [
        { provide: PushService, useValue: push },
        { provide: AuthenticatedGuard, useValue: guard },
      ],
    })
      .overrideGuard(AuthenticatedGuard)
      .useValue(guard)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    guard.authorized = true;
    push.configForClient.mockReturnValue({
      data: { available: true, publicKey: "public-key" },
    });
    push.subscribe.mockResolvedValue({ data: { subscribed: true } });
    push.status.mockResolvedValue({
      data: { subscribedThisDevice: true },
    });
    push.unsubscribe.mockResolvedValue({
      data: { removed: true, subscribed: false },
    });
  });

  afterAll(async () => app.close());

  it("derives ownership from the authenticated session", async () => {
    const body = {
      endpoint: "https://push.example.test/subscription-a",
      keys: {
        auth: "abcdefghijklmnopqrstuv",
        p256dh:
          "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
      },
    };
    await request(app.getHttpServer())
      .post("/push/subscriptions")
      .send(body)
      .expect(201);
    expect(push.subscribe).toHaveBeenCalledWith(USER_ID, body);
  });

  it("rejects malformed subscriptions and anonymous requests", async () => {
    await request(app.getHttpServer())
      .post("/push/subscriptions")
      .send({ endpoint: "javascript:alert(1)", keys: {} })
      .expect(400);
    expect(push.subscribe).not.toHaveBeenCalled();

    guard.authorized = false;
    await request(app.getHttpServer())
      .post("/push/subscriptions")
      .send({})
      .expect(403);
  });

  it("derives ownership for status and idempotent removal", async () => {
    const endpoint = "https://push.example.test/subscription-a";
    await request(app.getHttpServer())
      .post("/push/subscriptions/status")
      .send({ endpoint })
      .expect(201);
    expect(push.status).toHaveBeenCalledWith(USER_ID, endpoint);

    await request(app.getHttpServer())
      .delete("/push/subscriptions")
      .send({ endpoint })
      .expect(200);
    expect(push.unsubscribe).toHaveBeenCalledWith(USER_ID, endpoint);
  });
});
