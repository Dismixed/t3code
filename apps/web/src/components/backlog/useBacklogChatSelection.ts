import { useAtomValue } from "@effect/atom-react";
import type { ContextMenuItem, ScopedThreadRef } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { ListTodoIcon } from "lucide-react";
import { type MouseEvent } from "react";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { captureAssistantTextSelection } from "../../lib/assistantTextSelection";
import { ensureLocalApi } from "../../localApi";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { useThreadShell } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useAtomCommand } from "../../state/use-atom-command";
import { captureChatSelectionAsTask } from "./captureChatSelectionAsTask";
import { backlogEnvironment, backlogHostsAtom } from "./state";

const MIN_SELECTION_CHARS = 3;
type SelectionMenuAction = "add-to-task";

function readSelectionText(viewport: HTMLElement, view: Window): string {
  const native = view.getSelection();
  const captured = captureAssistantTextSelection(viewport, native);
  if (captured?.selector.text.trim()) return captured.selector.text.trim();
  return native?.toString().trim() ?? "";
}

export function useBacklogChatSelection(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly viewport: HTMLElement | null;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const view = useOwnerWindow();
  const hosts = useAtomValue(backlogHostsAtom);
  const primary = usePrimaryEnvironmentId();
  const threadRef = input.threadRef;
  const shell = useThreadShell(threadRef);
  const capture = useAtomCommand(backlogEnvironment.capture);
  const permissionEnvironmentId = threadRef?.environmentId ?? primary;
  const canWrite = useAtomValue(backlogEnvironment.capture.permissionAtom(permissionEnvironmentId));
  const enabled =
    threadRef !== null &&
    canWrite &&
    hosts.some((host) => host.environmentId === threadRef.environmentId);

  async function addSelection(text: string) {
    if (!enabled || threadRef === null) return false;
    return captureChatSelectionAsTask({
      capture,
      threadRef,
      projectId: shell?.projectId ?? null,
      text,
      resolveMessage,
      gt,
    });
  }

  async function onAddToTaskFromToolbar() {
    if (!input.viewport) return;
    const text = readSelectionText(input.viewport, view);
    if (text.length < MIN_SELECTION_CHARS) return;
    if (await addSelection(text)) {
      view.getSelection()?.removeAllRanges();
    }
  }

  async function onViewportContextMenu(event: MouseEvent<HTMLElement>) {
    if (!enabled || !input.viewport || threadRef === null) return;
    const text = readSelectionText(input.viewport, view);
    if (text.length < MIN_SELECTION_CHARS) return;
    event.preventDefault();
    const api = ensureLocalApi();
    const items: ReadonlyArray<ContextMenuItem<SelectionMenuAction>> = [
      { id: "add-to-task", label: gt`Add to task` },
    ];
    const clicked = await api.contextMenu.show(
      items,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
    if (clicked === "add-to-task" && (await addSelection(text))) {
      view.getSelection()?.removeAllRanges();
    }
  }

  const toolbar = enabled
    ? {
        onAddToTask: onAddToTaskFromToolbar,
        addToTaskLabel: gt`Add to task`,
        AddToTaskIcon: ListTodoIcon,
      }
    : null;

  return { onViewportContextMenu, toolbar };
}
