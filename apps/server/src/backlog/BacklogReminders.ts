import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as Backlog from "./BacklogService.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const scheduler = yield* Scheduler.Scheduler;
    const backlog = yield* Backlog.BacklogService;
    yield* scheduler.register("backlog-reminders", backlog.fireReminders);
  }),
);
