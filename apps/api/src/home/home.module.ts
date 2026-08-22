import { Module } from "@nestjs/common";

import { DatabaseHomePersistence } from "./database-home.persistence";
import { HomeController } from "./home.controller";
import { HOME_PERSISTENCE } from "./home.contracts";
import { HomeService } from "./home.service";

@Module({
  controllers: [HomeController],
  providers: [
    HomeService,
    DatabaseHomePersistence,
    {
      provide: HOME_PERSISTENCE,
      useExisting: DatabaseHomePersistence,
    },
  ],
})
export class HomeModule {}
