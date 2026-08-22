import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { config } from "dotenv";
import { sql } from "drizzle-orm";

import { createDatabase, type Database } from "../src/client.js";
import { ActivityRepository } from "../src/repositories/activity.repository.js";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const enabled =
  process.env.RUN_ACTIVITY_SCALE_TESTS === "true" &&
  Boolean(process.env.DATABASE_URL);

function planText(result: unknown) {
  if (!Array.isArray(result)) return "";
  return result
    .map((row) =>
      typeof row === "object" && row !== null && "QUERY PLAN" in row
        ? String(row["QUERY PLAN"])
        : "",
    )
    .filter(Boolean)
    .join("\n");
}

test(
  "Activity stays cursor-paginated with 10k series and 100k discoveries",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userId = randomUUID();
    const prefix = `activity-scale-${randomUUID()}`;
    const rollback = new Error("ROLLBACK_ACTIVITY_SCALE_FIXTURE");
    let elapsedMs = 0;

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`insert into auth.users (id) values (${userId}::uuid)`,
          );
          await transaction.execute(sql`
            insert into series (id, slug, title, type, status)
            select
              md5(${prefix} || ':series:' || generated::text)::uuid,
              'activity-scale-' || md5(${prefix}) || '-' || generated::text,
              'Activity Scale Series ' || generated::text,
              case generated % 3
                when 0 then 'MANGA'::series_type
                when 1 then 'MANHWA'::series_type
                else 'MANHUA'::series_type
              end,
              'ONGOING'::series_status
            from generate_series(1, 10000) generated
          `);
          await transaction.execute(sql`
            insert into library_entries
              (user_id, series_id, status, notify_new_chapters)
            select ${userId}::uuid, id, 'READING'::library_status, true
            from series
            where slug like ('activity-scale-' || md5(${prefix}) || '%')
          `);
          await transaction.execute(sql`
            insert into chapters
              (id, series_id, number, number_label, variant, published_at)
            select
              md5(${prefix} || ':chapter:' || generated::text || ':' || chapter::text)::uuid,
              md5(${prefix} || ':series:' || generated::text)::uuid,
              chapter::numeric,
              chapter::text,
              'main',
              '2026-08-21T00:00:00.000Z'::timestamptz
                - ((generated % 30)::text || ' days')::interval
            from generate_series(1, 10000) generated
            cross join generate_series(1, 10) chapter
          `);
          await transaction.execute(sql`
            insert into outbox_events
              (id, type, aggregate_id, idempotency_key, payload, created_at)
            select
              md5(${prefix} || ':batch:' || generated::text)::uuid,
              'CHAPTERS_DISCOVERED'::outbox_event_type,
              md5(${prefix} || ':series:' || generated::text)::uuid,
              ${prefix} || ':event:' || generated::text,
              jsonb_build_object('chapterIds', '[]'::jsonb),
              '2026-08-21T12:00:00.000Z'::timestamptz
            from generate_series(1, 10000) generated
          `);
          await transaction.execute(sql`
            insert into chapter_discoveries
              (series_id, chapter_id, batch_id, discovered_at, activity_at, date_source)
            select
              md5(${prefix} || ':series:' || generated::text)::uuid,
              md5(${prefix} || ':chapter:' || generated::text || ':' || chapter::text)::uuid,
              md5(${prefix} || ':batch:' || generated::text)::uuid,
              '2026-08-21T12:00:00.000Z'::timestamptz,
              '2026-08-21T00:00:00.000Z'::timestamptz
                - ((generated % 30)::text || ' days')::interval,
              'PUBLISHED'::activity_date_source
            from generate_series(1, 10000) generated
            cross join generate_series(1, 10) chapter
          `);

          const repository = new ActivityRepository(
            transaction as unknown as Database,
          );
          const startedAt = performance.now();
          const [all, following] = await Promise.all([
            repository.list({
              scope: "ALL",
              type: null,
              cursor: null,
              limit: 20,
              userId,
            }),
            repository.list({
              scope: "FOLLOWING",
              type: "MANHWA",
              cursor: null,
              limit: 20,
              userId,
            }),
          ]);
          elapsedMs = performance.now() - startedAt;
          assert.equal(all.items.length, 20);
          assert.equal(following.items.length, 20);
          assert.ok(all.items.every((item) => item.chapters.length === 10));
          assert.ok(following.nextCursor);
          const secondPage = await repository.list({
            scope: "FOLLOWING",
            type: "MANHWA",
            cursor: following.nextCursor,
            limit: 20,
            userId,
          });
          assert.equal(secondPage.items.length, 20);
          assert.ok(
            secondPage.items.every(
              (item) => !following.items.some(({ id }) => id === item.id),
            ),
          );
          assert.ok(
            elapsedMs < 5_000,
            `Activity queries exceeded 5s (${elapsedMs.toFixed(0)}ms)`,
          );

          const allPlan = planText(
            await transaction.execute(sql`
              explain (analyze, buffers, format text)
              select
                discovery.batch_id,
                discovery.activity_at,
                discovery.date_source,
                catalog_series.id,
                json_agg(catalog_chapter.id order by catalog_chapter.number)
              from chapter_discoveries discovery
              inner join chapters catalog_chapter
                on catalog_chapter.id = discovery.chapter_id
              inner join series catalog_series
                on catalog_series.id = discovery.series_id
              group by
                discovery.batch_id,
                discovery.activity_at,
                discovery.date_source,
                catalog_series.id
              order by
                discovery.activity_at desc nulls last,
                discovery.batch_id desc nulls last,
                discovery.date_source desc nulls last,
                catalog_series.id desc nulls last
              limit 21
            `),
          );
          const followingPlan = planText(
            await transaction.execute(sql`
              explain (analyze, buffers, format text)
              select
                discovery.batch_id,
                discovery.activity_at,
                discovery.date_source,
                catalog_series.id,
                json_agg(catalog_chapter.id order by catalog_chapter.number),
                bool_and(progress.chapter_id is not null)
              from chapter_discoveries discovery
              inner join chapters catalog_chapter
                on catalog_chapter.id = discovery.chapter_id
              inner join series catalog_series
                on catalog_series.id = discovery.series_id
              inner join library_entries entry
                on entry.series_id = discovery.series_id
                and entry.user_id = ${userId}::uuid
              left join chapter_progress progress
                on progress.chapter_id = discovery.chapter_id
                and progress.user_id = ${userId}::uuid
              where
                (entry.status = 'READING' or entry.notify_new_chapters = true)
                and catalog_series.type = 'MANHWA'
              group by
                discovery.batch_id,
                discovery.activity_at,
                discovery.date_source,
                catalog_series.id
              order by
                discovery.activity_at desc nulls last,
                discovery.batch_id desc nulls last,
                discovery.date_source desc nulls last,
                catalog_series.id desc nulls last
              limit 21
            `),
          );
          assert.match(allPlan, /chapter_discoveries_activity_cursor_idx/);
          assert.match(
            followingPlan,
            /library_entries_user_status_updated_idx/,
          );
          assert.match(
            followingPlan,
            /chapter_progress_user_(?:chapter_pk|read_at_idx)/,
          );
          console.info(
            `Activity repository pair: ${elapsedMs.toFixed(1)}ms\n` +
              `ALL EXPLAIN\n${allPlan}\nFOLLOWING EXPLAIN\n${followingPlan}`,
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );
    } finally {
      await connection.close();
    }
  },
);
