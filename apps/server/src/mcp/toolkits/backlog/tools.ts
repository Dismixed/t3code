import * as Threads from "../../../orchestration-v2/ThreadManagementService.ts";
import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import {
  BacklogCaptureInput,
  BacklogUpdateInput,
  BacklogFindInput,
  BacklogList,
  BacklogItem,
  BacklogDetail,
  BacklogError,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const Find = Tool.make("backlog_find", {
  description:
    "Find persistent todos and follow-ups. Defaults to open items in your project plus global items. Pass id for full context, revision and history. Search before creating duplicates; retrieve relevant outstanding work when starting or revisiting it.",
  parameters: Schema.Struct({
    ...BacklogFindInput.fields,
    id: Schema.optional(Schema.String),
    allProjects: Schema.optional(Schema.Boolean),
  }),
  success: Schema.Union([BacklogList, BacklogDetail]),
  failure: Schema.Union([BacklogError, OrchestratorMcpFailure]),
  failureMode: "return",
  dependencies: [
    Orchestrator.OrchestratorV2,
    Threads.ThreadManagementService,
    McpInvocationContext.McpInvocationContext,
  ],
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
const Capture = Tool.make("backlog_capture", {
  description:
    "Save meaningful unresolved todos, deferred improvements or findings for future conversations. Include why it matters, what was tried, what remains and the next useful step in context. Capture proactively while working; do not save routine completed steps. Source conversation is attached automatically. Reuse clientRequestId on retry.",
  parameters: Schema.Struct({
    items: Schema.Array(BacklogCaptureInput).check(Schema.isMinLength(1), Schema.isMaxLength(10)),
  }),
  success: Schema.Array(BacklogItem),
  failure: Schema.Union([BacklogError, OrchestratorMcpFailure]),
  failureMode: "return",
  dependencies: [
    Orchestrator.OrchestratorV2,
    Threads.ThreadManagementService,
    McpInvocationContext.McpInvocationContext,
  ],
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
const Update = Tool.make("backlog_update", {
  description:
    "Update a saved task using its current revision from backlog_find. Mark done only with evidence in resolution; dismissed work stays dismissed unless explicitly reopened. Other fields remain unchanged. Dates use ISO timestamps with timezone; null clears a date.",
  parameters: BacklogUpdateInput,
  success: BacklogItem,
  failure: Schema.Union([BacklogError, OrchestratorMcpFailure]),
  failureMode: "return",
  dependencies: [
    Orchestrator.OrchestratorV2,
    Threads.ThreadManagementService,
    McpInvocationContext.McpInvocationContext,
  ],
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);
export const BacklogToolkit = Toolkit.make(Find, Capture, Update);
