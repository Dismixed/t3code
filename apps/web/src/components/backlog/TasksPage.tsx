import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  BacklogFindInput,
  BacklogSummary,
  EnvironmentId,
  ProjectId,
} from "@t3tools/contracts";
import { BACKLOG_CONTEXT_MAX_LENGTH } from "@t3tools/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  BellIcon,
  CircleCheckIcon,
  CircleIcon,
  ListTodoIcon,
  MessageSquareIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { isElectron } from "~/env";
import { usePrimarySettings } from "~/hooks/useSettings";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn, randomUUID } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useProjects } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { PageEmptyState } from "../PageEmptyState";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { TaskDetail } from "./TaskDetail";
import { backlogEnvironment, backlogHostsAtom } from "./state";
import {
  isOverdue,
  quickAddCaptureFields,
  type TaskStatusFilter,
  type TasksSearch,
} from "./tasks.logic";

const ALL_PROJECTS = "all";
const SEARCH_DELAY_MS = 200;

export function TasksPage() {
  const search = useSearch({ from: "/_chat/tasks" });
  const navigate = useNavigate();
  const gt = useGT();
  const hosts = useAtomValue(backlogHostsAtom);
  const primary = usePrimaryEnvironmentId();
  const environmentId =
    hosts.find((host) => host.environmentId === search.env)?.environmentId ??
    hosts.find((host) => host.environmentId === primary)?.environmentId ??
    hosts[0]?.environmentId ??
    null;
  const status: TaskStatusFilter = search.status ?? "open";
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const projectId = projects.find((project) => project.id === search.project)?.id;
  const [queryText, setQueryText] = useState("");
  const [query, setQuery] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = (next: Partial<TasksSearch>) => {
    void navigate({ to: "/tasks", search: { ...search, ...next } });
  };
  const onQueryChange = (value: string) => {
    setQueryText(value);
    if (searchTimer.current !== null) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setQuery(value.trim()), SEARCH_DELAY_MS);
  };

  const input: BacklogFindInput = {
    status,
    limit: 100,
    ...(projectId === undefined ? {} : { projectId }),
    ...(query === "" ? {} : { query }),
  };
  const list = useEnvironmentQuery(
    environmentId === null ? null : backlogEnvironment.find({ environmentId, input }),
  );
  const projectTitle = (id: ProjectId | null) =>
    id === null ? null : (projects.find((project) => project.id === id)?.title ?? null);

  return (
    <SidebarInset
      {...workspaceAreaProps("tasks", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <WorkspaceBreadcrumb ariaLabel={gt`Tasks breadcrumb`} className="flex-1">
            <WorkspaceBreadcrumbItem current>
              <h1 className="truncate">
                <T>Tasks</T>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          {environmentId === null ? null : (
            <>
              <Select
                value={projectId ?? ALL_PROJECTS}
                onValueChange={(value) =>
                  go({ project: value === ALL_PROJECTS || value === null ? undefined : value })
                }
              >
                <SelectTrigger size="sm" className="w-auto max-w-56" aria-label={gt`Project`}>
                  <SelectValue>
                    {projectId === undefined ? gt`All projects` : projectTitle(projectId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value={ALL_PROJECTS}>
                    <T>All projects</T>
                  </SelectItem>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.title}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <ToggleGroup
                aria-label={gt`Which tasks to show`}
                size="sm"
                value={[status]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "open" || value === "suggested" || value === "done") {
                    go({ status: value === "open" ? undefined : value, task: undefined });
                  } else if (value === "dismissed") {
                    go({ status: value, task: undefined });
                  }
                }}
              >
                <Toggle value="open">
                  <T context="tasks still to do">Open</T>
                </Toggle>
                <Toggle value="suggested">
                  <T context="tasks an agent proposed, waiting for review">Suggested</T>
                </Toggle>
                <Toggle value="done">
                  <T context="completed tasks">Done</T>
                </Toggle>
                <Toggle value="dismissed">
                  <T context="tasks the user dropped">Dismissed</T>
                </Toggle>
              </ToggleGroup>
            </>
          )}
        </WorkspacePageHeader>
        {environmentId === null ? (
          <PageEmptyState
            icon={<ListTodoIcon />}
            className="my-auto"
            title={gt`No environment connected`}
            description={gt`Connect an environment that keeps tasks to see them here.`}
          />
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
                <QuickAdd
                  environmentId={environmentId}
                  projectId={projectId ?? null}
                  onAdded={(id) => go({ status: undefined, task: id })}
                />
                <Input
                  size="sm"
                  className="max-w-56"
                  type="search"
                  value={queryText}
                  placeholder={gt`Search tasks`}
                  aria-label={gt`Search tasks`}
                  onChange={(event) => onQueryChange(event.currentTarget.value)}
                />
              </div>
              <ScrollArea className="min-h-0 flex-1">
                <TaskList
                  items={list.data?.items ?? null}
                  error={list.error}
                  selectedId={search.task ?? null}
                  showProject={projectId === undefined}
                  projectTitle={projectTitle}
                  environmentId={environmentId}
                  onSelect={(id) => go({ task: id === search.task ? undefined : id })}
                />
              </ScrollArea>
            </div>
            {search.task === undefined ? null : (
              <aside className="flex w-[26rem] min-w-0 shrink-0 flex-col border-l">
                <TaskDetail
                  key={search.task}
                  environmentId={environmentId}
                  id={search.task}
                  projects={projects}
                  onClose={() => go({ task: undefined })}
                />
              </aside>
            )}
          </div>
        )}
      </div>
    </SidebarInset>
  );
}

function QuickAdd({
  environmentId,
  projectId,
  onAdded,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly onAdded: (id: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const canAdd = useAtomValue(backlogEnvironment.capture.permissionAtom(environmentId));
  const capture = useAtomCommand(backlogEnvironment.capture);
  const add = async () => {
    const fields = quickAddCaptureFields(title.trim());
    if (fields === null || saving) {
      if (title.trim() !== "" && fields === null) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not add task`,
            description: gt`Text is too long (max ${{ max: BACKLOG_CONTEXT_MAX_LENGTH }} characters).`,
          }),
        );
      }
      return;
    }
    setSaving(true);
    const result = await capture({
      environmentId,
      input: { ...fields, projectId, clientRequestId: randomUUID() },
    });
    setSaving(false);
    if (result._tag !== "Success") {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not add task`,
            description: thrownErrorMessage(error, m) ?? gt`An unexpected error occurred.`,
          }),
        );
      }
      return;
    }
    setTitle("");
    onAdded(result.value.id);
  };
  return (
    <Input
      size="sm"
      className="flex-1"
      value={title}
      disabled={!canAdd || saving}
      maxLength={BACKLOG_CONTEXT_MAX_LENGTH}
      placeholder={gt`Add a task and press Enter`}
      aria-label={gt`New task title`}
      onChange={(event) => setTitle(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") void add();
      }}
    />
  );
}

function TaskList({
  items,
  error,
  selectedId,
  showProject,
  projectTitle,
  environmentId,
  onSelect,
}: {
  readonly items: ReadonlyArray<BacklogSummary> | null;
  readonly error: string | null;
  readonly selectedId: string | null;
  readonly showProject: boolean;
  readonly projectTitle: (id: ProjectId | null) => string | null;
  readonly environmentId: EnvironmentId;
  readonly onSelect: (id: string) => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const canEdit = useAtomValue(backlogEnvironment.update.permissionAtom(environmentId));
  const update = useAtomCommand(backlogEnvironment.update);
  const now = Date.parse(useNowMinute());
  if (error !== null) {
    return <p className="p-6 text-sm text-destructive-foreground">{error}</p>;
  }
  if (items === null) {
    return (
      <p className="p-6 text-sm text-muted-foreground" role="status">
        <T>Loading tasks…</T>
      </p>
    );
  }
  if (items.length === 0) {
    return (
      <PageEmptyState
        icon={<ListTodoIcon />}
        className="py-16"
        title={gt`Nothing here`}
        description={gt`Agents add tasks here as they find work worth coming back to. You can add one above.`}
      />
    );
  }
  return (
    <ul className="divide-y" aria-label={gt`Tasks`}>
      {items.map((item) => {
        const overdue = isOverdue(item, now);
        const project = showProject ? projectTitle(item.projectId) : null;
        return (
          <li
            key={item.id}
            className={cn("flex items-center gap-1 pe-4", selectedId === item.id && "bg-accent")}
          >
            <button
              type="button"
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground disabled:cursor-default disabled:opacity-64"
              disabled={!canEdit || (item.status !== "open" && item.status !== "done")}
              aria-label={
                item.status === "done"
                  ? gt`Reopen ${{ title: item.title }}`
                  : gt`Complete ${{ title: item.title }}`
              }
              onClick={() =>
                void update({
                  environmentId,
                  input: {
                    id: item.id,
                    revision: item.revision,
                    status: item.status === "done" ? "open" : "done",
                  },
                })
              }
            >
              {item.status === "done" ? (
                <CircleCheckIcon className="size-4 text-success-foreground" />
              ) : (
                <CircleIcon className="size-4" />
              )}
            </button>
            <button
              type="button"
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 text-start"
              aria-current={selectedId === item.id ? "true" : undefined}
              onClick={() => onSelect(item.id)}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn(
                    "truncate text-sm",
                    item.status === "done" && "text-muted-foreground line-through",
                  )}
                >
                  {item.priority === 1 ? (
                    <span className="me-1.5 text-warning-foreground" aria-label={gt`High priority`}>
                      !
                    </span>
                  ) : null}
                  {item.title}
                </span>
                {project === null ? null : (
                  <span className="truncate text-xs text-muted-foreground">{project}</span>
                )}
              </span>
              {item.remindedAt !== null && item.status === "open" ? (
                <BellIcon
                  className="size-3.5 shrink-0 text-warning-foreground"
                  aria-label={gt`Reminder`}
                />
              ) : null}
              {item.sourceThreadId === null ? null : (
                <MessageSquareIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-label={gt`From a conversation`}
                />
              )}
              {item.dueAt === null ? null : (
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    overdue ? "text-destructive-foreground" : "text-muted-foreground",
                  )}
                >
                  {overdue
                    ? gt`Overdue · ${{ date: formatUpcomingTimestamp(item.dueAt, timestampFormat, now, undefined, resolve) }}`
                    : formatUpcomingTimestamp(item.dueAt, timestampFormat, now, undefined, resolve)}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
