import { describe, expect, it } from "vite-plus/test";

import { BACKLOG_CONTEXT_MAX_LENGTH, BACKLOG_TITLE_MAX_LENGTH } from "@t3tools/contracts";

import {
  fromLocalInputValue,
  needsAttention,
  quickAddCaptureFields,
  readHistoryChange,
  tasksSearchFromUrl,
  toLocalInputValue,
  validateBacklogDraft,
} from "./tasks.logic";

describe("tasks.logic", () => {
  it("flags backlog drafts that exceed contract limits", () => {
    expect(validateBacklogDraft({ title: "ok" })).toBeNull();
    expect(validateBacklogDraft({ title: "   " })).toBe("title_empty");
    expect(validateBacklogDraft({ title: "x".repeat(BACKLOG_TITLE_MAX_LENGTH + 1) })).toBe(
      "title_too_long",
    );
    expect(validateBacklogDraft({ context: "c".repeat(BACKLOG_CONTEXT_MAX_LENGTH + 1) })).toBe(
      "context_too_long",
    );
  });

  it("splits a long quick-add paste into title and context", () => {
    const long = "a".repeat(BACKLOG_TITLE_MAX_LENGTH + 40);
    expect(quickAddCaptureFields(long)).toEqual({
      title: "a".repeat(BACKLOG_TITLE_MAX_LENGTH),
      context: long,
    });
    expect(quickAddCaptureFields("short")).toEqual({ title: "short", context: "" });
    expect(quickAddCaptureFields("")).toBeNull();
    expect(quickAddCaptureFields("x".repeat(BACKLOG_CONTEXT_MAX_LENGTH + 1))).toBeNull();
  });

  it("drops unknown statuses and leaves the default status out of the URL", () => {
    expect(tasksSearchFromUrl({ status: "open", task: "", project: "p" })).toEqual({
      env: undefined,
      project: "p",
      status: undefined,
      task: undefined,
    });
    expect(tasksSearchFromUrl({ status: "archived" }).status).toBeUndefined();
    expect(tasksSearchFromUrl({ status: "done" }).status).toBe("done");
  });

  it("round-trips a datetime-local value through an ISO time", () => {
    const iso = fromLocalInputValue("2026-12-14T09:30");
    expect(iso).not.toBeNull();
    expect(toLocalInputValue(iso)).toBe("2026-12-14T09:30");
    expect(fromLocalInputValue("")).toBeNull();
  });

  it("flags open tasks whose reminder fired or whose due date passed", () => {
    const now = Date.parse("2026-12-14T10:00:00Z");
    const base = { status: "open" as const, dueAt: null, remindedAt: null };
    expect(needsAttention(base, now)).toBe(false);
    expect(needsAttention({ ...base, dueAt: "2026-12-14T09:00:00Z" }, now)).toBe(true);
    expect(needsAttention({ ...base, remindedAt: "2026-12-14T09:00:00Z" }, now)).toBe(true);
    expect(needsAttention({ ...base, status: "done", dueAt: "2026-12-14T09:00:00Z" }, now)).toBe(
      false,
    );
  });

  it("reads stored history entries as created, status or field changes", () => {
    expect(readHistoryChange('{"title":"a","context":"","clientRequestId":"r"}')).toEqual({
      kind: "created",
    });
    expect(readHistoryChange('{"id":"x","revision":1,"status":"done"}')).toEqual({
      kind: "status",
      status: "done",
    });
    expect(readHistoryChange('{"id":"x","revision":2,"dueAt":null,"title":"b"}')).toEqual({
      kind: "edited",
      fields: ["title", "due"],
    });
  });
});
