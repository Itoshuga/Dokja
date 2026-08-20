export const SYNC_TIERS = ["HOT", "WARM", "COLD", "DORMANT"] as const;
export type SyncTier = (typeof SYNC_TIERS)[number];

export const DEFAULT_SYNC_FRESHNESS_ENVIRONMENT = {
  hotFollowers: 100,
  warmFollowers: 10,
  coldFollowers: 1,
  hotIntervalMinutes: 15,
  warmIntervalMinutes: 60,
  coldIntervalMinutes: 360,
  dormantIntervalMinutes: 1_440,
  jitterPercent: 10,
} as const;

export const DEFAULT_SYNC_FRESHNESS = {
  thresholds: {
    hotFollowers: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.hotFollowers,
    warmFollowers: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.warmFollowers,
    coldFollowers: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.coldFollowers,
  },
  intervalsMs: {
    HOT: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.hotIntervalMinutes * 60 * 1_000,
    WARM: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.warmIntervalMinutes * 60 * 1_000,
    COLD: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.coldIntervalMinutes * 60 * 1_000,
    DORMANT:
      DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.dormantIntervalMinutes * 60 * 1_000,
  },
  jitterRatio: DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.jitterPercent / 100,
} as const;

export type SyncFreshnessConfig = Readonly<{
  thresholds: Readonly<{
    hotFollowers: number;
    warmFollowers: number;
    coldFollowers: number;
  }>;
  intervalsMs: Readonly<Record<SyncTier, number>>;
  jitterRatio: number;
}>;

export type SyncFreshnessEnvironment = Readonly<{
  hotFollowers: number;
  warmFollowers: number;
  coldFollowers: number;
  hotIntervalMinutes: number;
  warmIntervalMinutes: number;
  coldIntervalMinutes: number;
  dormantIntervalMinutes: number;
  jitterPercent: number;
}>;

export function createSyncFreshnessConfig(
  environment: SyncFreshnessEnvironment,
): SyncFreshnessConfig {
  return {
    thresholds: {
      hotFollowers: environment.hotFollowers,
      warmFollowers: environment.warmFollowers,
      coldFollowers: environment.coldFollowers,
    },
    intervalsMs: {
      HOT: environment.hotIntervalMinutes * 60 * 1_000,
      WARM: environment.warmIntervalMinutes * 60 * 1_000,
      COLD: environment.coldIntervalMinutes * 60 * 1_000,
      DORMANT: environment.dormantIntervalMinutes * 60 * 1_000,
    },
    jitterRatio: environment.jitterPercent / 100,
  };
}

export class SyncFreshnessPolicy {
  constructor(
    private readonly config: SyncFreshnessConfig = DEFAULT_SYNC_FRESHNESS,
  ) {
    const { hotFollowers, warmFollowers, coldFollowers } = config.thresholds;
    if (
      !Number.isInteger(hotFollowers) ||
      !Number.isInteger(warmFollowers) ||
      !Number.isInteger(coldFollowers) ||
      hotFollowers <= warmFollowers ||
      warmFollowers <= coldFollowers ||
      coldFollowers < 1
    ) {
      throw new TypeError(
        "Les seuils de fraîcheur doivent respecter HOT > WARM > COLD >= 1.",
      );
    }
    if (
      Object.values(config.intervalsMs).some(
        (interval) => !Number.isFinite(interval) || interval <= 0,
      )
    ) {
      throw new TypeError(
        "Les intervalles de fraîcheur doivent être positifs.",
      );
    }
    if (config.jitterRatio < 0 || config.jitterRatio > 0.5) {
      throw new TypeError(
        "Le jitter de fraîcheur doit être compris entre 0 et 0,5.",
      );
    }
  }

  classify(followerCount: number): SyncTier {
    if (!Number.isInteger(followerCount) || followerCount < 0) {
      throw new TypeError(
        "Le nombre de followers doit être un entier positif ou nul.",
      );
    }

    if (followerCount >= this.config.thresholds.hotFollowers) return "HOT";
    if (followerCount >= this.config.thresholds.warmFollowers) return "WARM";
    if (followerCount >= this.config.thresholds.coldFollowers) return "COLD";
    return "DORMANT";
  }

  nextSyncAt(
    tier: SyncTier,
    syncedAt: Date,
    random: () => number = Math.random,
  ): Date {
    const randomValue = random();
    if (randomValue < 0 || randomValue > 1) {
      throw new TypeError(
        "La source aléatoire doit produire une valeur entre 0 et 1.",
      );
    }

    const interval = this.config.intervalsMs[tier];
    const jitterFactor = 1 + (randomValue * 2 - 1) * this.config.jitterRatio;
    return new Date(syncedAt.getTime() + Math.round(interval * jitterFactor));
  }

  isStale(nextSyncAt: Date | null, now: Date): boolean {
    return nextSyncAt === null || nextSyncAt.getTime() <= now.getTime();
  }
}
