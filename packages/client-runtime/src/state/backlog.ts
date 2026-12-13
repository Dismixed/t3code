import { BACKLOG_METHODS, type EnvironmentId } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";
import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

export function createBacklogEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const changes = createEnvironmentRpcSubscriptionAtomFamily(runtime, {
    label: "environment-data:backlog:changes",
    tag: BACKLOG_METHODS.subscribe,
  });
  const refreshTrigger = (target: { readonly environmentId: EnvironmentId }) =>
    changes({ environmentId: target.environmentId, input: {} });
  return {
    changes,
    find: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:backlog:find",
      tag: BACKLOG_METHODS.find,
      refreshTrigger,
    }),
    get: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:backlog:get",
      tag: BACKLOG_METHODS.get,
      refreshTrigger,
    }),
    reminders: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:backlog:reminders",
      tag: BACKLOG_METHODS.reminders,
      refreshTrigger,
    }),
    capture: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:backlog:capture",
      tag: BACKLOG_METHODS.capture,
    }),
    update: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:backlog:update",
      tag: BACKLOG_METHODS.update,
    }),
  };
}
