import { Inject, Injectable } from "@nestjs/common";

import { HOME_PERSISTENCE, type HomePersistence } from "./home.contracts";

@Injectable()
export class HomeService {
  constructor(
    @Inject(HOME_PERSISTENCE)
    private readonly persistence: HomePersistence,
  ) {}

  async getHome(userId: string) {
    return { data: await this.persistence.getDashboard(userId) };
  }
}
