import * as Schema from "effect/Schema";
import { Rpc } from "effect/rpc";
import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "./auth.ts";
import { ProjectId, ThreadId, RunId } from "./baseSchemas.ts";

export const BACKLOG_TITLE_MAX_LENGTH = 240;
export const BACKLOG_CONTEXT_MAX_LENGTH = 12_000;
const Title = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(BACKLOG_TITLE_MAX_LENGTH),
);
const Context = Schema.String.check(Schema.isMaxLength(BACKLOG_CONTEXT_MAX_LENGTH));
export const BacklogStatus = Schema.Literals(["suggested", "open", "done", "dismissed"]);
export const BacklogKind = Schema.Literals(["todo", "follow-up", "note", "monitor"]);
export const BacklogPriority = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3 }));
export const BacklogDate = Schema.String.check(
  Schema.makeFilter((value) =>
    /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value))
      ? true
      : "Use an ISO date and time with a timezone.",
  ),
);

export const BacklogSummary = Schema.Struct({
  id: Schema.String,
  kind: BacklogKind,
  title: Title,
  status: BacklogStatus,
  priority: BacklogPriority,
  projectId: Schema.NullOr(ProjectId),
  dueAt: Schema.NullOr(BacklogDate),
  remindAt: Schema.NullOr(BacklogDate),
  remindedAt: Schema.NullOr(BacklogDate),
  sourceThreadId: Schema.NullOr(ThreadId),
  sourceRunId: Schema.NullOr(RunId),
  revision: Schema.Int,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  closedAt: Schema.NullOr(Schema.String),
});
export type BacklogSummary = typeof BacklogSummary.Type;
export const BacklogItem = Schema.Struct({
  ...BacklogSummary.fields,
  context: Context,
  resolution: Schema.NullOr(Context),
});
export type BacklogItem = typeof BacklogItem.Type;
export const BacklogDetail = Schema.Struct({
  item: BacklogItem,
  threads: Schema.Array(ThreadId),
  history: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      at: Schema.String,
      actor: Schema.String,
      threadId: Schema.NullOr(ThreadId),
      change: Schema.String,
    }),
  ),
});
export type BacklogDetail = typeof BacklogDetail.Type;

export const BacklogFindInput = Schema.Struct({
  projectId: Schema.optional(ProjectId),
  status: Schema.optional(Schema.Literals(["suggested", "open", "done", "dismissed", "all"])),
  query: Schema.optional(Schema.String.check(Schema.isMaxLength(240))),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
  offset: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))),
});
export type BacklogFindInput = typeof BacklogFindInput.Type;
export const BacklogList = Schema.Struct({
  items: Schema.Array(BacklogSummary),
  total: Schema.Int,
});
export type BacklogList = typeof BacklogList.Type;
export const BacklogCaptureInput = Schema.Struct({
  title: Title,
  context: Context,
  kind: Schema.optional(BacklogKind),
  /** Agents create open tasks; extraction creates suggested ones awaiting review. */
  status: Schema.optional(Schema.Literals(["open", "suggested"])),
  projectId: Schema.optional(Schema.NullOr(ProjectId)),
  priority: Schema.optional(BacklogPriority),
  dueAt: Schema.optional(Schema.NullOr(BacklogDate)),
  remindAt: Schema.optional(Schema.NullOr(BacklogDate)),
  sourceThreadId: Schema.optional(ThreadId),
  sourceRunId: Schema.optional(RunId),
  clientRequestId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128)),
});
export type BacklogCaptureInput = typeof BacklogCaptureInput.Type;
export const BacklogUpdateInput = Schema.Struct({
  id: Schema.String,
  revision: Schema.Int,
  title: Schema.optional(Title),
  context: Schema.optional(Context),
  kind: Schema.optional(BacklogKind),
  status: Schema.optional(BacklogStatus),
  projectId: Schema.optional(Schema.NullOr(ProjectId)),
  priority: Schema.optional(BacklogPriority),
  dueAt: Schema.optional(Schema.NullOr(BacklogDate)),
  remindAt: Schema.optional(Schema.NullOr(BacklogDate)),
  resolution: Schema.optional(Schema.NullOr(Context)),
  linkThreadId: Schema.optional(ThreadId),
});
export type BacklogUpdateInput = typeof BacklogUpdateInput.Type;
export class BacklogError extends Schema.TaggedError<BacklogError>()("BacklogError", {
  reason: Schema.Literals(["not-found", "conflict", "invalid", "storage"]),
}) {
  override get message(): string {
    switch (this.reason) {
      case "not-found":
        return "This task no longer exists.";
      case "conflict":
        return "This task changed. Reload it before saving.";
      case "invalid":
        return "Check the task title, project, dates and linked conversation.";
      case "storage":
        return "Tasks could not be saved or loaded. Try again.";
    }
  }
}
export const BACKLOG_METHODS = {
  find: "backlog.find",
  get: "backlog.get",
  capture: "backlog.capture",
  update: "backlog.update",
  subscribe: "backlog.subscribe",
  reminders: "backlog.reminders",
} as const;
/** Spread into the server's RPC_REQUIRED_SCOPES; client queries cannot use guarded methods. */
export const BACKLOG_READ_SCOPES = {
  [BACKLOG_METHODS.find]: AuthOrchestrationReadScope,
  [BACKLOG_METHODS.get]: AuthOrchestrationReadScope,
  [BACKLOG_METHODS.subscribe]: AuthOrchestrationReadScope,
  [BACKLOG_METHODS.reminders]: AuthOrchestrationReadScope,
} as const;
/** Spread into CLIENT_GUARDED_RPC_SCOPES so the UI gates edits on the operate scope. */
export const BACKLOG_WRITE_SCOPES = {
  [BACKLOG_METHODS.capture]: AuthOrchestrationOperateScope,
  [BACKLOG_METHODS.update]: AuthOrchestrationOperateScope,
} as const;
export const BacklogRpcs = [
  Rpc.make(BACKLOG_METHODS.find, {
    payload: BacklogFindInput,
    success: BacklogList,
    error: BacklogError,
  }),
  Rpc.make(BACKLOG_METHODS.get, {
    payload: Schema.Struct({ id: Schema.String }),
    success: BacklogDetail,
    error: BacklogError,
  }),
  Rpc.make(BACKLOG_METHODS.capture, {
    payload: BacklogCaptureInput,
    success: BacklogItem,
    error: BacklogError,
  }),
  Rpc.make(BACKLOG_METHODS.update, {
    payload: BacklogUpdateInput,
    success: BacklogItem,
    error: BacklogError,
  }),
  Rpc.make(BACKLOG_METHODS.subscribe, {
    payload: Schema.Struct({}),
    success: Schema.Int,
    error: BacklogError,
    stream: true,
  }),
  Rpc.make(BACKLOG_METHODS.reminders, {
    payload: Schema.Struct({}),
    success: Schema.Array(BacklogSummary),
    error: BacklogError,
  }),
] as const;
