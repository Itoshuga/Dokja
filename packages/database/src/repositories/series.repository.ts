import type { CanonicalSeriesImport, Provider } from "@dokja/domain";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";

import type { Database } from "../client.js";
import { series, seriesSources, seriesTitles } from "../schema/catalog.js";

class SeriesSourceClaimedDuringImportError extends Error {}

export type SeriesImportResult = Readonly<{
  series: typeof series.$inferSelect;
  source: typeof seriesSources.$inferSelect;
  created: boolean;
}>;

export type LandingCoverRecord = Readonly<{
  id: string;
  slug: string;
  title: string;
  coverUrl: string;
}>;

export class SeriesRepository {
  constructor(private readonly db: Database) {}

  async listLandingCovers(limit: number): Promise<LandingCoverRecord[]> {
    const rows = await this.db
      .select({
        id: series.id,
        slug: series.slug,
        title: series.title,
        coverUrl: series.coverUrl,
      })
      .from(series)
      .where(and(isNotNull(series.coverUrl), ne(series.coverUrl, "")))
      .orderBy(desc(series.updatedAt), desc(series.id))
      .limit(limit);

    return rows.flatMap((row) =>
      row.coverUrl
        ? [
            {
              id: row.id,
              slug: row.slug,
              title: row.title,
              coverUrl: row.coverUrl,
            },
          ]
        : [],
    );
  }

  async findBySource(
    provider: Provider,
    externalId: string,
  ): Promise<SeriesImportResult | null> {
    const [record] = await this.db
      .select({ series, source: seriesSources })
      .from(seriesSources)
      .innerJoin(series, eq(series.id, seriesSources.seriesId))
      .where(
        and(
          eq(seriesSources.provider, provider),
          eq(seriesSources.externalId, externalId),
        ),
      )
      .limit(1);

    return record ? { ...record, created: false } : null;
  }

  async importCanonicalSeries(
    input: CanonicalSeriesImport,
  ): Promise<SeriesImportResult> {
    const existing = await this.findBySource(
      input.source.provider,
      input.source.externalId,
    );

    if (existing) return existing;

    try {
      return await this.db.transaction(async (transaction) => {
        const [createdSeries] = await transaction
          .insert(series)
          .values({
            coverUrl: input.series.coverUrl ?? null,
            description: input.series.description ?? null,
            originalLanguage: input.series.originalLanguage ?? null,
            publicationYear: input.series.publicationYear ?? null,
            slug: input.series.slug,
            status: input.series.status,
            title: input.series.title,
            type: input.series.type,
          })
          .returning();

        if (!createdSeries) {
          throw new Error("La création de la série n'a retourné aucune ligne.");
        }

        const [createdSource] = await transaction
          .insert(seriesSources)
          .values({
            externalId: input.source.externalId,
            externalUrl: input.source.externalUrl ?? null,
            lastSyncAttemptAt: input.source.lastSyncedAt ?? null,
            lastSyncStatus: input.source.lastSyncedAt
              ? "SUCCESS"
              : "NEVER_SYNCED",
            lastSyncedAt: input.source.lastSyncedAt ?? null,
            provider: input.source.provider,
            rawData: input.source.rawData ?? null,
            seriesId: createdSeries.id,
          })
          .onConflictDoNothing({
            target: [seriesSources.provider, seriesSources.externalId],
          })
          .returning();

        if (!createdSource) {
          throw new SeriesSourceClaimedDuringImportError();
        }

        if (input.series.alternativeTitles?.length) {
          await transaction.insert(seriesTitles).values(
            input.series.alternativeTitles.map((title) => ({
              language: title.language,
              seriesId: createdSeries.id,
              title: title.title,
              type: title.type,
            })),
          );
        }

        return {
          created: true,
          series: createdSeries,
          source: createdSource,
        };
      });
    } catch (error) {
      // Une contrainte unique peut avoir été gagnée par un import concurrent.
      // La transaction perdante est annulée, puis relit la source gagnante.
      const concurrentResult = await this.findBySource(
        input.source.provider,
        input.source.externalId,
      );

      if (concurrentResult) return concurrentResult;
      throw error;
    }
  }
}
