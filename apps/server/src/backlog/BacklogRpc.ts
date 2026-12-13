import {
  BACKLOG_METHODS,
  BacklogError,
  type BacklogCaptureInput,
  type BacklogFindInput,
  type BacklogUpdateInput,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { BacklogService } from "./BacklogService.ts";

/** Trace labels, spread into RpcInstrumentation's RPC_AGGREGATES. */
export const BACKLOG_RPC_AGGREGATES = {
  [BACKLOG_METHODS.find]: "backlog",
  [BACKLOG_METHODS.get]: "backlog",
  [BACKLOG_METHODS.capture]: "backlog",
  [BACKLOG_METHODS.update]: "backlog",
  [BACKLOG_METHODS.subscribe]: "backlog",
  [BACKLOG_METHODS.reminders]: "backlog",
} as const;

/**
 * The backlog's WebSocket handlers, spread into ws.ts. The service is optional so
 * upstream's ws test harness, which builds its own layers, keeps working unchanged.
 */
export const makeRpcHandlers = Effect.fn("BacklogRpc.makeHandlers")(function* (sessionId: string) {
  const service = Option.getOrUndefined(yield* Effect.serviceOption(BacklogService));
  const unavailable = new BacklogError({ reason: "storage" });
  const actor = { id: "user", requestNamespace: `client:${sessionId}` };
  return {
    [BACKLOG_METHODS.find]: (input: BacklogFindInput) =>
      service ? service.find(input) : Effect.fail(unavailable),
    [BACKLOG_METHODS.get]: (input: { readonly id: string }) =>
      service ? service.get(input.id) : Effect.fail(unavailable),
    [BACKLOG_METHODS.capture]: (input: BacklogCaptureInput) =>
      service ? service.capture(input, actor) : Effect.fail(unavailable),
    [BACKLOG_METHODS.update]: (input: BacklogUpdateInput) =>
      service ? service.update(input, actor) : Effect.fail(unavailable),
    [BACKLOG_METHODS.subscribe]: () => (service ? service.subscribe() : Stream.fail(unavailable)),
    [BACKLOG_METHODS.reminders]: () => (service ? service.reminders : Effect.fail(unavailable)),
  };
});
