import * as Migrator from "effect/sql/Migrator";

import Migration0001 from "./Migrations/001_Items.ts";
import Migration0002 from "./Migrations/002_ExtractedRuns.ts";

/**
 * The backlog keeps its own ledger. T3 refuses to start on a database whose
 * effect_sql_migrations holds an id its build does not know, so fork migrations
 * there would block both upstream upgrades and switching back to an official build.
 */
export const BACKLOG_MIGRATIONS_TABLE = "fork_backlog_migrations";

const loader = Migrator.fromRecord({
  "1_Items": Migration0001,
  "2_ExtractedRuns": Migration0002,
});

export const runBacklogMigrations = Migrator.make({})({
  loader,
  table: BACKLOG_MIGRATIONS_TABLE,
});
