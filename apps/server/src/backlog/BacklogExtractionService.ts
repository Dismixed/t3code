import { type ProjectId, type RunId, type ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as Backlog from "./BacklogService.ts";
import {
  EXTRACTION_IDLE_MS,
  EXTRACTION_MAX_SUGGESTIONS,
  buildExtractionPrompt,
  isDuplicateSuggestion,
  runCapturedBacklog,
  sanitizeSuggestion,
  shouldSkipExtraction,
} from "./extractionLogic.ts";

const extractorActor = (threadId: ThreadId, runId: RunId, projectId: ProjectId) => ({
  id: "extractor",
  threadId,
  runId,
  projectId,
  requestNamespace: `extract:${runId}`,
});

export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const backlog = yield* Backlog.BacklogService;
  const settings = yield* ServerSettings.ServerSettingsService;
  const textGeneration = yield* TextGeneration.TextGeneration;
  const fileSystem = yield* FileSystem.FileSystem;
  const sql = yield* SqlClient.SqlClient;

  const alreadyExtracted = Effect.fn("BacklogExtraction.alreadyExtracted")(function* (
    runId: RunId,
  ) {
    const [row] = yield* sql<{
      runId: string;
    }>`SELECT run_id AS "runId" FROM fork_backlog_extracted_runs WHERE run_id = ${runId}`;
    return row !== undefined;
  });

  const markExtracted = Effect.fn("BacklogExtraction.markExtracted")(function* (
    runId: RunId,
    threadId: ThreadId,
    suggestionCount: number,
  ) {
    const at = DateTime.formatIso(yield* DateTime.now);
    yield* sql`INSERT INTO fork_backlog_extracted_runs (run_id, thread_id, at, suggestion_count)
      VALUES (${runId}, ${threadId}, ${at}, ${suggestionCount})
      ON CONFLICT(run_id) DO NOTHING`;
  });

  const extractWhenDue = Effect.fn("BacklogExtraction.extractWhenDue")(
    function* (threadId: ThreadId, runId: RunId) {
      yield* Effect.sleep(Duration.millis(EXTRACTION_IDLE_MS));

      const thread = yield* projections.findThread(threadId);
      if (thread === null) return;

      const run = yield* projections.getRun(threadId, runId);
      if (run === undefined || run.status !== "completed") return;

      const current = yield* projections.getThreadRecords(threadId, ["runs"], {
        runStatuses: ["completed"],
      });
      const latestCompleted = current.runs.at(-1);
      if (latestCompleted === undefined || latestCompleted.id !== runId) return;

      const extracted = yield* alreadyExtracted(runId);
      const records = yield* projections.getThreadRecords(threadId, ["messages", "turnItems"], {
        messageRunIds: [runId],
        messageRoles: ["assistant"],
        turnItemRunIds: [runId],
      });
      const assistant = records.messages
        .filter((message) => message.streaming === false)
        .toSorted(
          (a, b) => DateTime.toEpochMillis(b.createdAt) - DateTime.toEpochMillis(a.createdAt),
        )[0];
      const assistantText = assistant?.text?.trim() ?? "";
      const toolNames = records.turnItems.flatMap((item) =>
        item.type === "dynamic_tool" && typeof item.toolName === "string" ? [item.toolName] : [],
      );

      const skip = shouldSkipExtraction({
        parentThreadId: thread.lineage.parentThreadId,
        sideChat: thread.lineage.sideChat,
        forkedFrom: thread.forkedFrom,
        capturedInRun: runCapturedBacklog(toolNames),
        alreadyExtracted: extracted,
        assistantText,
      });
      if (skip !== null) {
        if (skip !== "already-extracted") yield* markExtracted(runId, threadId, 0);
        return;
      }

      const existing = yield* backlog.find({
        projectId: thread.projectId,
        status: "all",
        limit: 50,
      });
      const openOrSuggested = existing.items.filter(
        (item) => item.status === "open" || item.status === "suggested",
      );
      const knownTitles = openOrSuggested.map((item) => ({
        title: item.title,
        status: item.status,
      }));
      const serverSettings = yield* settings.getSettings;
      const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-backlog-extract-" });
      const generated = yield* textGeneration.generateBacklogSuggestions({
        cwd,
        prompt: buildExtractionPrompt({
          assistantText,
          existingTitles: knownTitles.map((item) => item.title).slice(0, 8),
        }),
        modelSelection: serverSettings.textGenerationModelSelection,
        projectId: thread.projectId,
      });

      const actor = extractorActor(threadId, runId, thread.projectId);
      let created = 0;
      for (const [index, raw] of generated.suggestions
        .slice(0, EXTRACTION_MAX_SUGGESTIONS)
        .entries()) {
        const suggestion = sanitizeSuggestion(raw);
        if (suggestion === null) continue;
        if (isDuplicateSuggestion(suggestion.title, knownTitles)) continue;
        yield* backlog.capture(
          {
            title: suggestion.title,
            context: suggestion.context,
            kind: suggestion.kind,
            priority: suggestion.priority,
            dueAt: suggestion.dueAt,
            status: "suggested",
            projectId: thread.projectId,
            clientRequestId: `extract:${runId}:${index}`,
          },
          actor,
        );
        created += 1;
        knownTitles.push({ title: suggestion.title, status: "suggested" });
      }
      yield* markExtracted(runId, threadId, created);
    },
    (effect, threadId, runId) =>
      effect.pipe(
        Effect.scoped,
        Effect.catch((cause) =>
          Effect.logWarning("backlog extraction skipped", { threadId, runId, cause }).pipe(
            Effect.andThen(markExtracted(runId, threadId, 0).pipe(Effect.ignore)),
          ),
        ),
      ),
  );

  const start = Effect.fn("BacklogExtractionService.start")(function* () {
    const timers = yield* FiberMap.make<ThreadId>();
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
        event.type === "run.updated" && event.payload.status === "completed"
          ? FiberMap.run(timers, event.threadId, extractWhenDue(event.threadId, event.payload.id))
          : Effect.void,
      ),
    );
  });

  return { start };
});

export const layer = Layer.effectDiscard(make.pipe(Effect.flatMap((service) => service.start())));
