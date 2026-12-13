import {
  BACKLOG_CONTEXT_MAX_LENGTH,
  BACKLOG_TITLE_MAX_LENGTH,
  type BacklogItem,
  type BacklogSummary,
} from "@t3tools/contracts";

export type TaskStatusFilter = "open" | "suggested" | "done" | "dismissed";

export interface TasksSearch {
  readonly env?: string | undefined;
  readonly project?: string | undefined;
  readonly status?: TaskStatusFilter | undefined;
  readonly task?: string | undefined;
}

const STATUSES: ReadonlyArray<TaskStatusFilter> = ["open", "suggested", "done", "dismissed"];
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export type BacklogDraftIssue = "title_empty" | "title_too_long" | "context_too_long";

export function validateBacklogDraft(input: {
  readonly title?: string;
  readonly context?: string;
  readonly resolution?: string | null;
}): BacklogDraftIssue | null {
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title === "") return "title_empty";
    if (title.length > BACKLOG_TITLE_MAX_LENGTH) return "title_too_long";
  }
  if (input.context !== undefined && input.context.length > BACKLOG_CONTEXT_MAX_LENGTH) {
    return "context_too_long";
  }
  if (
    input.resolution !== undefined &&
    input.resolution !== null &&
    input.resolution.length > BACKLOG_CONTEXT_MAX_LENGTH
  ) {
    return "context_too_long";
  }
  return null;
}

/** Quick-add keeps a short title and puts overflow (or the full paste) in context. */
export function quickAddCaptureFields(trimmed: string): { title: string; context: string } | null {
  if (trimmed === "") return null;
  if (trimmed.length <= BACKLOG_TITLE_MAX_LENGTH) {
    return { title: trimmed, context: "" };
  }
  if (trimmed.length > BACKLOG_CONTEXT_MAX_LENGTH) return null;
  return { title: trimmed.slice(0, BACKLOG_TITLE_MAX_LENGTH), context: trimmed };
}

export function tasksSearchFromUrl(search: Record<string, unknown>): TasksSearch {
  const status = STATUSES.find((candidate) => candidate === search.status);
  return {
    env: text(search.env),
    project: text(search.project),
    status: status === "open" ? undefined : status,
    task: text(search.task),
  };
}

export function isOverdue(item: Pick<BacklogSummary, "status" | "dueAt">, nowMs: number): boolean {
  return item.status === "open" && item.dueAt !== null && Date.parse(item.dueAt) <= nowMs;
}

export function needsAttention(
  item: Pick<BacklogSummary, "status" | "dueAt" | "remindedAt">,
  nowMs: number,
): boolean {
  return item.status === "open" && (item.remindedAt !== null || isOverdue(item, nowMs));
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The value of a `datetime-local` input in the viewer's time zone. */
export function toLocalInputValue(iso: string | null): string {
  if (iso === null) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A `datetime-local` value, read in the viewer's time zone, as an ISO time; empty clears it. */
export function fromLocalInputValue(value: string): string | null {
  if (value === "") return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** The first message of a thread started from a task. Sent to an agent, so it stays English. */
export function newThreadPrompt(item: BacklogItem, sourceTitle: string | null): string {
  return [
    `Work on this saved task (backlog id ${item.id}).`,
    "",
    `Task: ${item.title}`,
    ...(item.context.trim() === "" ? [] : ["", item.context.trim()]),
    ...(sourceTitle === null ? [] : ["", `It came from the conversation "${sourceTitle}".`]),
    "",
    "Read it with backlog_find first. When it is finished, mark it done with backlog_update and put the evidence in resolution.",
  ].join("\n");
}

/** Composer text for picking a task back up in the conversation it came from. */
export function continuePrompt(item: BacklogItem): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- sent to the agent
  return `Let's pick up the saved task "${item.title}" (backlog id ${item.id}). Read it with backlog_find, continue the work, and update it with backlog_update when it is done.`;
}

export type TaskField = "title" | "context" | "kind" | "project" | "priority" | "due" | "reminder";
export type TaskHistoryChange =
  | { readonly kind: "created" }
  | { readonly kind: "status"; readonly status: TaskStatusFilter }
  | { readonly kind: "edited"; readonly fields: ReadonlyArray<TaskField> };

const FIELD_KEYS: ReadonlyArray<readonly [string, TaskField]> = [
  ["title", "title"],
  ["context", "context"],
  ["kind", "kind"],
  ["projectId", "project"],
  ["priority", "priority"],
  ["dueAt", "due"],
  ["remindAt", "reminder"],
];

/** Reads a stored history entry: the capture or update input that made the change. */
export function readHistoryChange(change: string): TaskHistoryChange {
  let value: unknown;
  try {
    value = JSON.parse(change);
  } catch {
    return { kind: "edited", fields: [] };
  }
  if (typeof value !== "object" || value === null) return { kind: "edited", fields: [] };
  const record = value as Record<string, unknown>;
  if ("clientRequestId" in record) return { kind: "created" };
  const status = STATUSES.find((candidate) => candidate === record.status);
  if (status !== undefined) return { kind: "status", status };
  return {
    kind: "edited",
    fields: FIELD_KEYS.filter(([key]) => key in record).map(([, field]) => field),
  };
}
