import { createBacklogEnvironmentAtoms } from "@t3tools/client-runtime/state/backlog";
import { Atom } from "effect/reactivity";
import { connectionAtomRuntime } from "../../connection/runtime";
import { environmentPresentations } from "../../state/presentation";

export const backlogEnvironment = createBacklogEnvironmentAtoms(connectionAtomRuntime);
export const backlogHostsAtom = Atom.make((get) =>
  [...get(environmentPresentations.serverConfigsAtom)]
    .filter(([, config]) => config.environment.capabilities.backlog === true)
    .map(([environmentId, config]) => ({ environmentId, label: config.environment.label })),
);
