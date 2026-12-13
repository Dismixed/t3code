import { BacklogError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Backlog from "../../../backlog/BacklogService.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { BacklogToolkit } from "./tools.ts";

const caller = Effect.gen(function* () {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const engine = yield* Orchestrator.OrchestratorV2;
  const thread =
    scope.thread === undefined
      ? undefined
      : yield* engine
          .getThreadShell(scope.thread.threadId)
          .pipe(Effect.orElseSucceed(() => undefined));
  return {
    id: scope.thread
      ? `agent:${scope.thread.providerInstanceId}`
      : `client:${scope.client?.label ?? "MCP"}`,
    requestNamespace: scope.thread?.threadId ?? scope.requestNamespace,
    ...(scope.thread ? { threadId: scope.thread.threadId } : {}),
    ...(thread
      ? {
          projectId: thread.projectId,
          ...(thread.activeRunId === null ? {} : { runId: thread.activeRunId }),
        }
      : {}),
  };
});
const makeHandlers = (backlog: Option.Option<Backlog.BacklogService["Service"]>) => {
  const required = Effect.fromOption(backlog).pipe(
    Effect.tapError(() => Effect.logWarning("Backlog tools are registered without the backlog")),
    Effect.mapError(() => new BacklogError({ reason: "storage" })),
  );
  return {
    backlog_find: McpToolAccess.reads((input) =>
      Effect.gen(function* () {
        const service = yield* required;
        if (input.id !== undefined) return yield* service.get(input.id);
        const actor = yield* caller;
        return yield* service.find({
          ...input,
          projectId: input.allProjects ? undefined : (input.projectId ?? actor.projectId),
        });
      }),
    ),
    backlog_capture: McpToolAccess.writes((input) =>
      Effect.gen(function* () {
        const service = yield* required;
        const actor = yield* caller;
        return yield* Effect.forEach(input.items, (item) => service.capture(item, actor), {
          concurrency: 1,
        });
      }),
    ),
    backlog_update: McpToolAccess.writes((input) =>
      Effect.gen(function* () {
        const service = yield* required;
        return yield* service.update(input, yield* caller);
      }),
    ),
  } satisfies McpToolAccess.Handlers<typeof BacklogToolkit.tools>;
};

// Resolved when the MCP server is built, so hosts without the backlog still start.
export const layer = McpToolAccess.toLayer(
  BacklogToolkit,
  Effect.map(Effect.serviceOption(Backlog.BacklogService), makeHandlers),
);
