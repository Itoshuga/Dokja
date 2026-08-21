import { Module } from "@nestjs/common";

import { DatabasePushPersistence } from "./database-push.persistence";
import { PushController } from "./push.controller";
import { PUSH_PERSISTENCE } from "./push.contracts";
import { PushService } from "./push.service";

@Module({
  controllers: [PushController],
  providers: [
    PushService,
    DatabasePushPersistence,
    { provide: PUSH_PERSISTENCE, useExisting: DatabasePushPersistence },
  ],
})
export class PushModule {}
