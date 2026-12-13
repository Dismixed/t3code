import { assert, describe, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as Backlog from "./BacklogService.ts";

const layer = Backlog.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory));
const agent = { id: "agent:codex", requestNamespace: "thread:a" };
const projectA = ProjectId.make("project:a");
const projectB = ProjectId.make("project:b");

const addProject = (projectId: ProjectId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO projection_projects (project_id, title, workspace_root, scripts_json, created_at, updated_at)
      VALUES (${projectId}, ${projectId}, '/tmp', '[]', '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z')`;
  });

describe("BacklogService", () => {
  it.effect("a retried capture returns the same task instead of a duplicate", () =>
    Effect.gen(function* () {
      const backlog = yield* Backlog.BacklogService;
      const input = { title: "Rotate the API key", context: "Expires soon.", clientRequestId: "1" };

      const first = yield* backlog.capture(input, agent);
      const retried = yield* backlog.capture(input, agent);
      const fromOtherThread = yield* backlog.capture(input, {
        ...agent,
        requestNamespace: "thread:b",
      });

      assert.strictEqual(retried.id, first.id);
      assert.notStrictEqual(fromOtherThread.id, first.id);
      assert.strictEqual((yield* backlog.find({})).total, 2);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("extraction can capture a suggested task awaiting review", () =>
    Effect.gen(function* () {
      const backlog = yield* Backlog.BacklogService;
      const item = yield* backlog.capture(
        {
          title: "Weekend rescore",
          context: "Settle priceSize and soccer caps.",
          status: "suggested",
          clientRequestId: "extract:1",
        },
        { id: "extractor", requestNamespace: "extract:run-1" },
      );

      assert.strictEqual(item.status, "suggested");
      assert.strictEqual((yield* backlog.find({ status: "suggested" })).total, 1);
      assert.strictEqual((yield* backlog.find({ status: "open" })).total, 0);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("an update from a stale revision is refused and changes nothing", () =>
    Effect.gen(function* () {
      const backlog = yield* Backlog.BacklogService;
      const item = yield* backlog.capture(
        { title: "Flaky test", context: "", clientRequestId: "1" },
        agent,
      );
      const done = yield* backlog.update(
        { id: item.id, revision: item.revision, status: "done", resolution: "Fixed in #12" },
        agent,
      );

      const stale = yield* Effect.flip(
        backlog.update({ id: item.id, revision: item.revision, status: "open" }, agent),
      );

      assert.strictEqual(stale.reason, "conflict");
      assert.strictEqual((yield* backlog.get(item.id)).item.status, "done");
      assert.isNotNull(done.closedAt);
      assert.lengthOf((yield* backlog.get(item.id)).history, 2);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("a project's view includes global tasks but not other projects' tasks", () =>
    Effect.gen(function* () {
      const backlog = yield* Backlog.BacklogService;
      yield* addProject(projectA);
      yield* addProject(projectB);
      for (const [projectId, title] of [
        [projectA, "A"],
        [projectB, "B"],
        [null, "Global"],
      ] as const) {
        yield* backlog.capture({ title, context: "", projectId, clientRequestId: title }, agent);
      }

      const titles = (yield* backlog.find({ projectId: projectA })).items.map((item) => item.title);
      const unknownProject = yield* Effect.flip(
        backlog.capture(
          { title: "C", context: "", projectId: ProjectId.make("project:c"), clientRequestId: "C" },
          agent,
        ),
      );

      assert.sameMembers(titles, ["A", "Global"]);
      assert.strictEqual((yield* backlog.find({})).total, 3);
      assert.strictEqual(unknownProject.reason, "invalid");
    }).pipe(Effect.provide(layer)),
  );

  it.effect("a reminder fires once when due, and again only after it is rescheduled", () =>
    Effect.gen(function* () {
      const backlog = yield* Backlog.BacklogService;
      const item = yield* backlog.capture(
        {
          title: "Check the canary",
          context: "",
          remindAt: "1970-01-01T01:00:00Z",
          clientRequestId: "1",
        },
        agent,
      );

      yield* backlog.fireReminders;
      assert.lengthOf(yield* backlog.reminders, 0);
      yield* TestClock.adjust("2 hours");
      yield* backlog.fireReminders;
      const [fired] = yield* backlog.reminders;
      assert.strictEqual(fired?.id, item.id);

      yield* backlog.update(
        { id: item.id, revision: fired!.revision, remindAt: "1970-01-01T05:00:00Z" },
        agent,
      );
      yield* backlog.fireReminders;
      assert.lengthOf(yield* backlog.reminders, 0);
    }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "the first-turn note lists at most three open tasks and nothing when none are open",
    () =>
      Effect.gen(function* () {
        const backlog = yield* Backlog.BacklogService;
        yield* addProject(projectA);
        assert.strictEqual(yield* backlog.turnContext(projectA), "");

        for (const title of ["one", "two", "three", "four"]) {
          yield* backlog.capture(
            { title, context: "x".repeat(5000), clientRequestId: title },
            agent,
          );
        }
        const note = yield* backlog.turnContext(projectA);

        assert.include(note, "<outstanding_tasks>");
        assert.include(note, "</outstanding_tasks>");
        assert.notInclude(note, "xxxxx");
        assert.lengthOf(
          note.split("\n").filter((line) => line.startsWith("{")),
          3,
        );

        const firstTurn = yield* Backlog.makeFirstTurnContext;
        const root = { projectId: projectA, lineage: {}, forkedFrom: null };
        assert.strictEqual(yield* firstTurn(root, 1, false), note);
        assert.strictEqual(yield* firstTurn(root, 2, false), "");
        assert.strictEqual(yield* firstTurn(root, 1, true), "");
        assert.strictEqual(
          yield* firstTurn({ ...root, lineage: { parentThreadId: "thread:parent" } }, 1, false),
          "",
        );
        assert.strictEqual(yield* firstTurn({ ...root, forkedFrom: "thread:x" }, 1, false), "");
      }).pipe(Effect.provide(layer)),
  );
});
