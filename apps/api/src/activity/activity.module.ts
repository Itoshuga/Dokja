import { Module } from "@nestjs/common";

import { ActivityController } from "./activity.controller";
import { ACTIVITY_PERSISTENCE } from "./activity.contracts";
import { ActivityService } from "./activity.service";
import { DatabaseActivityPersistence } from "./database-activity.persistence";

@Module({
  controllers: [ActivityController],
  providers: [
    ActivityService,
    DatabaseActivityPersistence,
    {
      provide: ACTIVITY_PERSISTENCE,
      useExisting: DatabaseActivityPersistence,
    },
  ],
})
export class ActivityModule {}
