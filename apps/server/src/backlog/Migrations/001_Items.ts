import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // A todo, follow-up, note or monitor. project_id NULL is global. status: suggested (from
  // extraction, awaiting review), open, done or dismissed; resolution holds the evidence or reason.
  // revision guards concurrent agent writes; dedupe_key makes retried captures idempotent.
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_backlog_items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      context TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 2,
      project_id TEXT,
      due_at TEXT,
      remind_at TEXT,
      reminded_at TEXT,
      source_thread_id TEXT,
      source_run_id TEXT,
      scheduled_task_id TEXT,
      resolution TEXT,
      dedupe_key TEXT,
      created_by TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      closed_at TEXT
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_backlog_items_status_project
    ON fork_backlog_items (status, project_id, priority, due_at)
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_backlog_items_pending_reminders
    ON fork_backlog_items (remind_at)
    WHERE status = 'open' AND remind_at IS NOT NULL AND reminded_at IS NULL
  `;
  yield* sql`
    CREATE UNIQUE INDEX IF NOT EXISTS fork_backlog_items_dedupe_key
    ON fork_backlog_items (dedupe_key)
    WHERE dedupe_key IS NOT NULL
  `;

  // Conversations an item was raised, discussed or continued in, beyond its source thread.
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_backlog_item_threads (
      item_id TEXT NOT NULL REFERENCES fork_backlog_items (id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL,
      linked_at TEXT NOT NULL,
      PRIMARY KEY (item_id, thread_id)
    ) WITHOUT ROWID
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_backlog_item_threads_thread
    ON fork_backlog_item_threads (thread_id)
  `;

  // Who changed what and why; change is a JSON object of the fields set.
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_backlog_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id TEXT NOT NULL REFERENCES fork_backlog_items (id) ON DELETE CASCADE,
      at TEXT NOT NULL,
      actor TEXT NOT NULL,
      thread_id TEXT,
      change TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_backlog_history_item
    ON fork_backlog_history (item_id, id)
  `;
});
