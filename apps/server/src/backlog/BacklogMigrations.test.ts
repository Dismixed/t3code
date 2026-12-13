import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { migrationManifest, runMigrations } from "../persistence/Migrations.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { BACKLOG_MIGRATIONS_TABLE, runBacklogMigrations } from "./BacklogMigrations.ts";

it.effect(
  "records backlog migrations in their own ledger so official builds still open the database",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const core = yield* sql<{ readonly id: number; readonly name: string }>`
      SELECT migration_id AS id, name FROM effect_sql_migrations ORDER BY migration_id
    `;
      assert.deepStrictEqual(
        core.map(({ id, name }) => [id, name]),
        migrationManifest.map(([id, name]) => [id, name]),
      );
      assert.deepStrictEqual(yield* runMigrations(), []);

      const ledger = yield* sql<{ readonly id: number; readonly name: string }>`
      SELECT migration_id AS id, name FROM ${sql(BACKLOG_MIGRATIONS_TABLE)} ORDER BY migration_id
    `;
      assert.deepStrictEqual(
        ledger.map(({ id, name }) => [id, name]),
        [
          [1, "Items"],
          [2, "ExtractedRuns"],
        ],
      );
      const tables = yield* sql<{ readonly name: string }>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'fork_backlog_%' ORDER BY name
    `;
      assert.deepStrictEqual(
        tables.map(({ name }) => name),
        [
          "fork_backlog_extracted_runs",
          "fork_backlog_history",
          "fork_backlog_item_threads",
          "fork_backlog_items",
          BACKLOG_MIGRATIONS_TABLE,
        ],
      );

      assert.deepStrictEqual(yield* runBacklogMigrations, []);
    }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
);
