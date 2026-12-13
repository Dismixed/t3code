import { describe, expect, it } from "vite-plus/test";

import {
  buildExtractionPrompt,
  isDuplicateSuggestion,
  runCapturedBacklog,
  sanitizeSuggestion,
  shouldSkipExtraction,
  truncateAssistantText,
} from "./extractionLogic.ts";

describe("extractionLogic", () => {
  it("skips children, captures, empty replies, and already-extracted runs", () => {
    const base = {
      parentThreadId: null,
      sideChat: undefined,
      forkedFrom: null,
      capturedInRun: false,
      alreadyExtracted: false,
      assistantText: "After tonight, revisit the player-props evaluation that was queued.",
    };
    expect(shouldSkipExtraction(base)).toBeNull();
    expect(shouldSkipExtraction({ ...base, parentThreadId: "child" })).toBe("not-root");
    expect(shouldSkipExtraction({ ...base, sideChat: true })).toBe("not-root");
    expect(shouldSkipExtraction({ ...base, forkedFrom: { threadId: "x" } })).toBe("not-root");
    expect(shouldSkipExtraction({ ...base, capturedInRun: true })).toBe("already-captured");
    expect(shouldSkipExtraction({ ...base, alreadyExtracted: true })).toBe("already-extracted");
    expect(shouldSkipExtraction({ ...base, assistantText: "ok" })).toBe("empty-assistant");
  });

  it("detects backlog_capture tool names across providers", () => {
    expect(runCapturedBacklog(["mcp__t3-code__backlog_capture"])).toBe(true);
    expect(runCapturedBacklog(["backlog_find", "backlog_update"])).toBe(false);
    expect(runCapturedBacklog(["Read", "Shell"])).toBe(false);
  });

  it("keeps the end of long assistant text", () => {
    expect(truncateAssistantText(`${"a".repeat(100)}TAIL`, 8)).toBe("…aaaaTAIL");
    expect(truncateAssistantText("short")).toBe("short");
  });

  it("builds a prompt that includes existing titles and the reply", () => {
    const prompt = buildExtractionPrompt({
      assistantText: "Defer the weekend rescore until Tuesday.",
      existingTitles: ["Caps planner misreads custom caps"],
    });
    expect(prompt).toContain("Caps planner misreads custom caps");
    expect(prompt).toContain("Defer the weekend rescore until Tuesday.");
  });

  it("sanitizes suggestions and drops empty titles", () => {
    expect(sanitizeSuggestion({ title: "  ", context: "x" })).toBeNull();
    expect(
      sanitizeSuggestion({
        title: "x".repeat(300),
        context: "detail",
        kind: "todo",
        priority: 1,
        dueAt: "2026-12-15T12:00:00Z",
      }),
    ).toEqual({
      title: "x".repeat(240),
      context: "detail",
      kind: "todo",
      priority: 1,
      dueAt: "2026-12-15T12:00:00Z",
    });
    expect(
      sanitizeSuggestion({ title: "Later", context: "", dueAt: "not-a-date" })?.dueAt,
    ).toBeNull();
  });

  it("treats matching open or suggested titles as duplicates", () => {
    const existing = [
      { title: "Weekend rescore", status: "suggested" as const },
      { title: "Other", status: "done" as const },
    ];
    expect(isDuplicateSuggestion("weekend  rescore", existing)).toBe(true);
    expect(isDuplicateSuggestion("Other", existing)).toBe(false);
    expect(isDuplicateSuggestion("Fresh task", existing)).toBe(false);
  });
});
