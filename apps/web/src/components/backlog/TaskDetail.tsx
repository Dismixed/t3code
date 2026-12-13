import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useAtomValue } from "@effect/atom-react";
import type {
  BacklogDetail,
  BacklogItem,
  BacklogUpdateInput,
  EnvironmentId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { BACKLOG_CONTEXT_MAX_LENGTH, BACKLOG_TITLE_MAX_LENGTH } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { MessageSquareIcon, SquarePenIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useThreadShell } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { backlogEnvironment } from "./state";
import {
  continuePrompt,
  fromLocalInputValue,
  newThreadPrompt,
  readHistoryChange,
  toLocalInputValue,
  validateBacklogDraft,
  type BacklogDraftIssue,
  type TaskField,
  type TaskHistoryChange,
} from "./tasks.logic";

const NO_PROJECT = "none";
const DAY_MS = 24 * 60 * 60 * 1000;

export function TaskDetail({
  environmentId,
  id,
  projects,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const detail = useEnvironmentQuery(backlogEnvironment.get({ environmentId, input: { id } }));
  return (
    <>
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b ps-4 pe-2">
        <h2 className="truncate text-sm font-medium">
          <T>Task</T>
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label={gt`Close task`} onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {detail.error !== null ? (
          <p className="p-4 text-sm text-destructive-foreground">{detail.error}</p>
        ) : detail.data === null ? (
          <p className="p-4 text-sm text-muted-foreground" role="status">
            <T>Loading task…</T>
          </p>
        ) : (
          <TaskEditor
            key={`${detail.data.item.id}:${detail.data.item.revision}`}
            environmentId={environmentId}
            detail={detail.data}
            projects={projects}
          />
        )}
      </ScrollArea>
    </>
  );
}

function TaskEditor({
  environmentId,
  detail,
  projects,
}: {
  readonly environmentId: EnvironmentId;
  readonly detail: BacklogDetail;
  readonly projects: ReadonlyArray<EnvironmentProject>;
}) {
  const gt = useGT();
  const m = useMessages();
  const { item } = detail;
  const canEdit = useAtomValue(backlogEnvironment.update.permissionAtom(environmentId));
  const update = useAtomCommand(backlogEnvironment.update);
  const [title, setTitle] = useState(item.title);
  const [context, setContext] = useState(item.context);
  const [projectId, setProjectId] = useState<ProjectId | null>(item.projectId);
  const [priority, setPriority] = useState(item.priority);
  const [dueAt, setDueAt] = useState(toLocalInputValue(item.dueAt));
  const [remindAt, setRemindAt] = useState(toLocalInputValue(item.remindAt));
  const [resolution, setResolution] = useState(item.resolution ?? "");
  const [saving, setSaving] = useState(false);

  const draftIssueMessage = (issue: BacklogDraftIssue): string => {
    switch (issue) {
      case "title_empty":
        return gt`Enter a title.`;
      case "title_too_long":
        return gt`Title is too long (max ${{ max: BACKLOG_TITLE_MAX_LENGTH }} characters).`;
      case "context_too_long":
        return gt`Text is too long (max ${{ max: BACKLOG_CONTEXT_MAX_LENGTH }} characters).`;
    }
  };

  const save = async (changes: Omit<BacklogUpdateInput, "id" | "revision">) => {
    const issue = validateBacklogDraft({
      title: changes.title ?? title.trim(),
      context: changes.context ?? context,
      ...(changes.resolution !== undefined
        ? { resolution: changes.resolution }
        : resolution.trim() === ""
          ? {}
          : { resolution: resolution.trim() }),
    });
    if (issue !== null) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not save task`,
          description: draftIssueMessage(issue),
        }),
      );
      return;
    }
    setSaving(true);
    const result = await update({
      environmentId,
      input: { id: item.id, revision: item.revision, ...changes },
    });
    setSaving(false);
    if (result._tag !== "Success") {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not save task`,
            description: thrownErrorMessage(error, m) ?? gt`An unexpected error occurred.`,
          }),
        );
      }
    }
  };
  const edits = {
    ...(title.trim() !== item.title && title.trim() !== "" ? { title: title.trim() } : {}),
    ...(context !== item.context ? { context } : {}),
    ...(projectId !== item.projectId ? { projectId } : {}),
    ...(priority !== item.priority ? { priority } : {}),
    ...(fromLocalInputValue(dueAt) !== normalized(item.dueAt)
      ? { dueAt: fromLocalInputValue(dueAt) }
      : {}),
    ...(fromLocalInputValue(remindAt) !== normalized(item.remindAt)
      ? { remindAt: fromLocalInputValue(remindAt) }
      : {}),
  };
  const dirty = Object.keys(edits).length > 0;
  const closing = (status: "done" | "dismissed") =>
    save({ ...edits, status, resolution: resolution.trim() === "" ? null : resolution.trim() });
  const disabled = !canEdit || saving;
  const projectTitle = (id: ProjectId | null) =>
    id === null ? null : (projects.find((project) => project.id === id)?.title ?? null);

  return (
    <div className="flex flex-col gap-4 p-4">
      <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        <T>Title</T>
        <Input
          size="sm"
          value={title}
          disabled={disabled}
          maxLength={BACKLOG_TITLE_MAX_LENGTH}
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        <T>Context and next step</T>
        <Textarea
          value={context}
          disabled={disabled}
          rows={6}
          maxLength={BACKLOG_CONTEXT_MAX_LENGTH}
          onChange={(event) => setContext(event.currentTarget.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          <T>Project</T>
          <Select
            value={projectId ?? NO_PROJECT}
            disabled={disabled}
            onValueChange={(value) =>
              setProjectId(projects.find((project) => project.id === value)?.id ?? null)
            }
          >
            <SelectTrigger size="sm">
              <SelectValue>{projectTitle(projectId) ?? gt`Any project`}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={NO_PROJECT}>
                <T>Any project</T>
              </SelectItem>
              {projects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.title}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          <T>Priority</T>
          <Select
            value={String(priority)}
            disabled={disabled}
            onValueChange={(value) => setPriority(value === "1" ? 1 : value === "3" ? 3 : 2)}
          >
            <SelectTrigger size="sm">
              <SelectValue>{priorityLabel(priority, gt)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {[1, 2, 3].map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {priorityLabel(value, gt)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          <T>Due</T>
          <Input
            size="sm"
            type="datetime-local"
            value={dueAt}
            disabled={disabled}
            onChange={(event) => setDueAt(event.currentTarget.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          <T>Remind me</T>
          <Input
            size="sm"
            type="datetime-local"
            value={remindAt}
            disabled={disabled}
            onChange={(event) => setRemindAt(event.currentTarget.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={disabled || !dirty} onClick={() => void save(edits)}>
          <T>Save</T>
        </Button>
        {item.remindAt === null ? (
          <Button
            size="sm"
            variant="outline"
            disabled={disabled || item.status !== "open"}
            onClick={() => void save({ remindAt: new Date(Date.now() + DAY_MS).toISOString() })}
          >
            <T>Remind tomorrow</T>
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => void save({ remindAt: null })}
          >
            <T>Clear reminder</T>
          </Button>
        )}
      </div>

      <section className="flex flex-col gap-2 border-t pt-4" aria-label={gt`Status`}>
        {item.status === "open" || item.status === "suggested" ? (
          <>
            <Textarea
              value={resolution}
              disabled={disabled}
              rows={2}
              maxLength={BACKLOG_CONTEXT_MAX_LENGTH}
              placeholder={gt`What happened (optional)`}
              aria-label={gt`Resolution`}
              onChange={(event) => setResolution(event.currentTarget.value)}
            />
            <div className="flex flex-wrap gap-2">
              {item.status === "suggested" ? (
                <Button
                  size="sm"
                  disabled={disabled}
                  onClick={() => void save({ ...edits, status: "open" })}
                >
                  <T>Accept</T>
                </Button>
              ) : (
                <Button size="sm" disabled={disabled} onClick={() => void closing("done")}>
                  <T>Complete</T>
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => void closing("dismissed")}
              >
                <T>Dismiss</T>
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            {item.resolution === null ? null : (
              <p className="text-sm whitespace-pre-wrap">{item.resolution}</p>
            )}
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => void save({ status: "open" })}
              >
                <T>Reopen</T>
              </Button>
            </div>
          </div>
        )}
      </section>

      <Conversations
        environmentId={environmentId}
        item={item}
        threads={detail.threads}
        fallbackProjectId={projects[0]?.id ?? null}
      />

      {detail.history.length === 0 ? null : (
        <section className="flex flex-col gap-1 border-t pt-4" aria-label={gt`History`}>
          <h3 className="text-xs text-muted-foreground">
            <T>History</T>
          </h3>
          <ol className="flex flex-col gap-1 text-xs text-muted-foreground">
            {detail.history.map((entry) => (
              <li key={entry.id} className="flex gap-2">
                <time className="shrink-0 tabular-nums" dateTime={entry.at}>
                  {new Date(entry.at).toLocaleString()}
                </time>
                <span className="min-w-0 truncate">
                  {entry.actor === "user" ? gt`You` : gt`Agent`} ·{" "}
                  {describeChange(readHistoryChange(entry.change), gt)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Conversations({
  environmentId,
  item,
  threads,
  fallbackProjectId,
}: {
  readonly environmentId: EnvironmentId;
  readonly item: BacklogItem;
  readonly threads: ReadonlyArray<ThreadId>;
  readonly fallbackProjectId: ProjectId | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const handleNewThread = useNewThreadHandler();
  const source = useThreadShell(
    item.sourceThreadId === null ? null : scopeThreadRef(environmentId, item.sourceThreadId),
  );
  const projectId = item.projectId ?? source?.projectId ?? fallbackProjectId;
  const open = (threadId: ThreadId) =>
    void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  const continueIn = (threadId: ThreadId) => {
    useComposerDraftStore
      .getState()
      .setPrompt(scopeThreadRef(environmentId, threadId), continuePrompt(item));
    open(threadId);
  };
  const others = threads.filter((threadId) => threadId !== item.sourceThreadId);

  return (
    <section className="flex flex-col gap-2 border-t pt-4" aria-label={gt`Conversations`}>
      {item.sourceThreadId === null ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => open(item.sourceThreadId!)}>
            <MessageSquareIcon />
            <span className="max-w-48 truncate">{source?.title ?? gt`Open conversation`}</span>
          </Button>
          {source === null ? null : (
            <Button size="sm" variant="ghost" onClick={() => continueIn(item.sourceThreadId!)}>
              <T>Continue there</T>
            </Button>
          )}
        </div>
      )}
      {projectId === null ? null : (
        <div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void handleNewThread(scopeProjectRef(environmentId, projectId), {
                prompt: newThreadPrompt(item, source?.title ?? null),
              })
            }
          >
            <SquarePenIcon />
            <T>Start a new thread</T>
          </Button>
        </div>
      )}
      {others.length === 0 ? null : (
        <p className="text-xs text-muted-foreground">
          {gt`Also linked to ${{ count: others.length }} other conversations.`}
        </p>
      )}
    </section>
  );
}

function normalized(iso: string | null): string | null {
  if (iso === null) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
}

function priorityLabel(value: number, gt: ReturnType<typeof useGT>): string {
  return value === 1 ? gt`High` : value === 3 ? gt`Low` : gt`Normal`;
}

function describeChange(change: TaskHistoryChange, gt: ReturnType<typeof useGT>): string {
  switch (change.kind) {
    case "created":
      return gt`created`;
    case "status":
      return change.status === "done"
        ? gt`completed`
        : change.status === "dismissed"
          ? gt`dismissed`
          : change.status === "suggested"
            ? gt`suggested`
            : gt`reopened`;
    case "edited":
      return change.fields.length === 0
        ? gt`edited`
        : gt`changed ${{ fields: change.fields.map((field) => fieldLabel(field, gt)).join(", ") }}`;
  }
}

function fieldLabel(field: TaskField, gt: ReturnType<typeof useGT>): string {
  switch (field) {
    case "title":
      return gt`title`;
    case "context":
      return gt`context`;
    case "kind":
      return gt({ context: "type of a task" })`kind`;
    case "project":
      return gt`project`;
    case "priority":
      return gt`priority`;
    case "due":
      return gt`due date`;
    case "reminder":
      return gt`reminder`;
  }
}
