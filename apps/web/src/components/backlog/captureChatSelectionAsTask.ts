import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type {
  BacklogCaptureInput,
  BacklogItem,
  ProjectId,
  ScopedThreadRef,
} from "@t3tools/contracts";
import type { useGT } from "gt-react";

import type { MessageResolver } from "../../i18n/messages";
import { randomUUID } from "../../lib/utils";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { quickAddCaptureFields } from "./tasks.logic";

export async function captureChatSelectionAsTask(input: {
  readonly capture: (args: {
    readonly environmentId: ScopedThreadRef["environmentId"];
    readonly input: BacklogCaptureInput;
  }) => Promise<AtomCommandResult<BacklogItem, unknown>>;
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId | null;
  readonly text: string;
  readonly resolveMessage: MessageResolver;
  readonly gt: ReturnType<typeof useGT>;
}): Promise<boolean> {
  const fields = quickAddCaptureFields(input.text.trim());
  if (fields === null) {
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: input.gt`Could not add task`,
        description: input.gt`Selection is empty or too long.`,
      }),
    );
    return false;
  }
  const result = await input.capture({
    environmentId: input.threadRef.environmentId,
    input: {
      ...fields,
      projectId: input.projectId,
      sourceThreadId: input.threadRef.threadId,
      clientRequestId: randomUUID(),
    },
  });
  if (result._tag !== "Success") {
    const error = squashAtomCommandFailure(result);
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: input.gt`Could not add task`,
        description:
          thrownErrorMessage(error, input.resolveMessage) ??
          input.gt`An unexpected error occurred.`,
      }),
    );
    return false;
  }
  toastManager.add(
    stackedThreadToast({
      type: "success",
      title: input.gt`Task saved`,
      description: fields.title,
    }),
  );
  return true;
}
