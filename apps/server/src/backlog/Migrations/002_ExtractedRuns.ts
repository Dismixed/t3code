import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // One row per completed run that extraction considered, including empty results, so we
  // do not re-spend text-generation tokens on the same turn after a restart.
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_backlog_extracted_runs (
      run_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      at TEXT NOT NULL,
      suggestion_count INTEGER NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_backlog_extracted_runs_thread
    ON fork_backlog_extracted_runs (thread_id, at)
  `;
});
