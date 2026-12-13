import {
  BACKLOG_CONTEXT_MAX_LENGTH,
  BACKLOG_TITLE_MAX_LENGTH,
  type BacklogSummary,
} from "@t3tools/contracts";

type BacklogKind = BacklogSummary["kind"];

export const EXTRACTION_IDLE_MS = 2 * 60_000;
export const EXTRACTION_ASSISTANT_MAX_CHARS = 6_000;
export const EXTRACTION_MAX_SUGGESTIONS = 8;

export type ExtractionSkipReason =
  | "not-root"
  | "already-captured"
  | "empty-assistant"
  | "already-extracted";

export function shouldSkipExtraction(input: {
  readonly parentThreadId: unknown;
  readonly sideChat: boolean | undefined;
  readonly forkedFrom: unknown;
  readonly capturedInRun: boolean;
  readonly alreadyExtracted: boolean;
  readonly assistantText: string;
}): ExtractionSkipReason | null {
  if (input.parentThreadId != null || input.sideChat === true || input.forkedFrom != null) {
    return "not-root";
  }
  if (input.alreadyExtracted) return "already-extracted";
  if (input.capturedInRun) return "already-captured";
  if (input.assistantText.trim().length < 40) return "empty-assistant";
  return null;
}

export function runCapturedBacklog(toolNames: ReadonlyArray<string>): boolean {
  return toolNames.some((name) => /backlog_capture/i.test(name));
}

/** Keep the end of long assistant replies; deferred work usually lands there. */
export function truncateAssistantText(
  text: string,
  maxChars = EXTRACTION_ASSISTANT_MAX_CHARS,
): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `…${trimmed.slice(trimmed.length - maxChars)}`;
}

export function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isDuplicateSuggestion(
  title: string,
  existing: ReadonlyArray<Pick<BacklogSummary, "title" | "status">>,
): boolean {
  const key = normalizeTitleKey(title);
  if (key === "") return true;
  return existing.some(
    (item) =>
      (item.status === "open" || item.status === "suggested") &&
      normalizeTitleKey(item.title) === key,
  );
}

export function buildExtractionPrompt(input: {
  readonly assistantText: string;
  readonly existingTitles: ReadonlyArray<string>;
}): string {
  const existing =
    input.existingTitles.length === 0
      ? "(none)"
      : input.existingTitles.map((title) => `- ${title}`).join("\n");
  return [
    "Extract unresolved follow-up work from this finished agent reply for a persistent task backlog.",
    "Return suggestions only for meaningful deferred work, todos, monitors, or decisions that still need a future conversation.",
    "Do not suggest routine completed steps, narration, or work the agent already finished in this reply.",
    "If nothing belongs in the backlog, return an empty suggestions array.",
    `You may return up to ${EXTRACTION_MAX_SUGGESTIONS} suggestions, but prefer fewer (usually zero to three).`,
    "Only add another when it is a clearly separate deferred item; do not split one follow-up into many tasks.",
    "Each title must be short and actionable. Put next step, constraints, and relevant detail in context.",
    "",
    "Existing open or suggested task titles (do not duplicate these):",
    existing,
    "",
    "Agent reply:",
    truncateAssistantText(input.assistantText),
  ].join("\n");
}

export function sanitizeSuggestion(raw: {
  readonly title: string;
  readonly context: string;
  readonly kind?: BacklogKind | undefined;
  readonly priority?: 1 | 2 | 3 | undefined;
  readonly dueAt?: string | null | undefined;
}): {
  readonly title: string;
  readonly context: string;
  readonly kind: BacklogKind;
  readonly priority: 1 | 2 | 3;
  readonly dueAt: string | null;
} | null {
  const title = raw.title.trim().slice(0, BACKLOG_TITLE_MAX_LENGTH);
  if (title.length === 0) return null;
  const context = raw.context.trim().slice(0, BACKLOG_CONTEXT_MAX_LENGTH);
  const kind =
    raw.kind === "todo" || raw.kind === "follow-up" || raw.kind === "note" || raw.kind === "monitor"
      ? raw.kind
      : "follow-up";
  const priority = raw.priority === 1 || raw.priority === 3 ? raw.priority : 2;
  const dueAt =
    raw.dueAt != null &&
    /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw.dueAt) &&
    Number.isFinite(Date.parse(raw.dueAt))
      ? raw.dueAt
      : null;
  return { title, context, kind, priority, dueAt };
}
