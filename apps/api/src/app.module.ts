import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { resolve } from "node:path";

import { validateApiEnvironment } from "./config/env";
import { CatalogModule } from "./catalog/catalog.module";
import { AuthModule } from "./auth/auth.module";
import { HealthController } from "./health/health.controller";
import { TrackingModule } from "./tracking/tracking.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { PushModule } from "./push/push.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      envFilePath: [resolve(process.cwd(), "../../.env"), ".env"],
      isGlobal: true,
      validate: validateApiEnvironment,
    }),
    AuthModule,
    CatalogModule,
    TrackingModule,
    NotificationsModule,
    PushModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
