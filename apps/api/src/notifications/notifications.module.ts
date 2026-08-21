import { Module } from "@nestjs/common";

import { DatabaseNotificationsPersistence } from "./database-notifications.persistence";
import { NotificationsController } from "./notifications.controller";
import { NOTIFICATIONS_PERSISTENCE } from "./notifications.contracts";
import { NotificationsService } from "./notifications.service";

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    DatabaseNotificationsPersistence,
    {
      provide: NOTIFICATIONS_PERSISTENCE,
      useExisting: DatabaseNotificationsPersistence,
    },
  ],
})
export class NotificationsModule {}
