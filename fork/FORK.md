# Backlog fork

This fork adds a persistent backlog to T3 Code. Agents capture todos, follow-ups, notes and monitors through T3's MCP server, and you review them on a native Tasks page in the desktop app. It is an internal server module that reuses T3's database, auth, MCP server, scheduler and event history. It does not run a separate service.

Upstream base: `v0.1.16`

## Branches

- `main` mirrors `upstream/main`. Never commit to it.
- `backlog` is the fork: the upstream base tag plus a short series of fork commits.
- Sync only with stable releases (`vX.Y.Z`), never nightlies or `main`.

## Syncing a stable release

```sh
git config rerere.enabled true        # once per clone: reuse conflict resolutions
git fetch upstream --tags
git switch backlog
git rebase vNEW                       # stable tags are on one line, so vOLD is an ancestor
# update "Upstream base" above to vNEW
node fork/check-patch-surface.mjs
vp i && vp test run apps/server/src/backlog && vp run check:changed
git push --force-with-lease origin backlog
```

When a rebase conflicts, the conflict is in a file listed below. Keep each hook as small as it was: resolve toward upstream's code, then re-add the hook line.

## Rules

- Put fork code in owned folders. Touch an upstream file only to add a hook (a few lines that call into owned code), and list it below. `fork/check-patch-surface.mjs` enforces this in CI.
- Database tables are prefixed `fork_backlog_` and record their migrations in `fork_backlog_migrations`, never in `Migrations.ts`. T3 refuses to start on unknown ids in its own ledger, so a fork migration there would block upgrades and official builds. Official builds ignore the fork's tables, so switching between the fork and an official build is safe and keeps the data.
- Never edit or renumber a backlog migration after it has run on a real database; add a new one.
- Desktop only. Mobile clients and the hosted web app are upstream builds and will not show the Tasks page.

## Desktop builds and updates

A desktop build made locally (`vp run dist:desktop:dmg:arm64`; needs Rust 1.85 or newer, and `RUSTUP_TOOLCHAIN=<version>` picks one without changing your default) has no update feed, so it never updates itself back to an official release. A build made in GitHub Actions publishes and updates from the repository it ran in (`GITHUB_REPOSITORY`, or `T3CODE_DESKTOP_UPDATE_REPOSITORY`). The official app uses the same app id and data folder, so install one or the other, not both.

## Patch surface

Owned folders (new files only):

| Path                                                         | Contents                                                                              |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `apps/server/src/backlog/`                                   | service, extraction, RPC handlers, reminders, migrations, tests                       |
| `apps/server/src/mcp/toolkits/backlog/`                      | `backlog_find`, `backlog_capture` and `backlog_update` MCP tools                      |
| `apps/web/src/components/backlog/`                           | Tasks page, task detail, sidebar item, reminder notifications, chat selection capture |
| `apps/web/src/components/chat/MessagesTimeline.tsx`          | selection toolbar and context menu “Add to task” on the timeline                      |
| `apps/web/src/components/chat/AssistantSelectionToolbar.tsx` | optional “Add to task” action beside cite / side chat                                 |
| `fork/`                                                      | this document and the patch surface check                                             |

New files outside owned folders, kept where upstream's layout expects them:

| Path                                           | Why                                                   |
| ---------------------------------------------- | ----------------------------------------------------- |
| `packages/contracts/src/backlog.ts`            | wire schemas, methods and scopes                      |
| `packages/client-runtime/src/state/backlog.ts` | client query, subscription and command atoms          |
| `apps/web/src/routes/_chat.tasks.tsx`          | `/tasks` route; file routes must live in `routes/`    |
| `.github/workflows/fork-patch-surface.yml`     | runs the patch surface check on fork pushes           |
| `evals/mcp-tool-use/cases/backlog.ndjson`      | eval cases for the backlog instruction line and tools |

Upstream files with fork hooks:

| Path                                                             | Hook                                                       |
| ---------------------------------------------------------------- | ---------------------------------------------------------- |
| `apps/server/src/persistence/Sqlite.ts`                          | runs backlog migrations after T3's own                     |
| `apps/server/src/orchestration-v2/runtimeLayer.ts`               | provides the backlog service, reminder tick and extraction |
| `apps/server/src/ws.ts`                                          | adds the backlog RPC handlers                              |
| `apps/server/src/auth/RpcAuthorization.ts`                       | read scopes for backlog methods                            |
| `apps/server/src/observability/RpcInstrumentation.ts`            | metrics aggregate for backlog methods                      |
| `apps/server/src/environment/ServerEnvironment.ts`               | advertises the `backlog` capability                        |
| `apps/server/src/mcp/McpHttpServer.ts`                           | registers the backlog toolkit                              |
| `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`   | first turn of a new thread lists up to three open tasks    |
| `apps/server/src/provider/agentContextBudget.json`               | measured size of agent context with the backlog tools      |
| `packages/provider-core/src/server/orchestrationInstructions.ts` | one instruction line on when to use the backlog            |
| `packages/provider-core/src/server/textGeneration.ts`            | backlog suggestion text-generation operation               |
| `packages/provider-core/src/server/textGenerationOperations.ts`  | fromRunner wiring for backlog suggestions                  |
| `apps/server/src/textGeneration/TextGeneration.ts`               | facade method for backlog suggestions                      |
| `apps/server/src/textGeneration/CodexTextGeneration.ts`          | Codex thread-source label for backlog suggestions          |
| `packages/provider-muse/src/server/textGeneration.ts`            | Muse implementation of backlog suggestions                 |
| `packages/provider-kiro/src/server/driver.ts`                    | unsupported stub for backlog suggestions                   |
| `packages/provider-fx/src/server/driver.ts`                      | unsupported stub for backlog suggestions                   |
| `packages/provider-opencode/src/server/driver.ts`                | OpenCode wrapper for backlog suggestions                   |
| `apps/server/src/provider/Drivers/CodexManagedProvider.ts`       | Codex managed wrapper for backlog suggestions              |
| `apps/server/src/git/GitManager.test.ts`                         | fake text-generation stub includes backlog suggestions     |
| `apps/server/src/textGeneration/CodexTextGeneration.test.ts`     | fake text-generation stub includes backlog suggestions     |
| `apps/server/src/speech/http.test.ts`                            | fake text-generation stub includes backlog suggestions     |
| `packages/contracts/src/index.ts`                                | exports `backlog.ts`                                       |
| `packages/contracts/src/rpc.ts`                                  | adds backlog RPCs to the WebSocket group                   |
| `packages/contracts/src/clientRpcPermissions.ts`                 | write scopes, so the UI gates editing                      |
| `packages/contracts/src/environment.ts`                          | optional `backlog` capability flag                         |
| `packages/client-runtime/package.json`                           | `./state/backlog` export                                   |
| `packages/client-runtime/src/rpc/client.ts`                      | `backlog.subscribe` is a subscription method               |
| `apps/web/src/components/sidebar/SidebarChrome.tsx`              | Tasks item in the sidebar footer                           |
| `apps/web/src/routeTree.gen.ts`                                  | generated; includes `/tasks`                               |
| `evals/mcp-tool-use/run.ts`                                      | gives eval agents the backlog tools                        |

## Hooks that fail silently

- `ProviderTurnStartService.ts` has two parts: the task note must count toward `carriesPendingContext`, or plain first turns skip the delivery path and the note never reaches the agent. It also resolves the service when the layer is built, because turns run on fibers that lack it. After a sync, check it with a cheap real turn: start a thread in a project with an open task and ask the agent, without tools, which tasks it was given.

## Resolving conflicts in generated files

- `apps/web/src/routeTree.gen.ts`: take upstream's version, then regenerate it (`vp run dev` or any web build regenerates it) and check that `/tasks` is back.
- `apps/server/src/provider/agentContextBudget.json`: take upstream's version, run `vp test run apps/server/src/provider/AgentContextBudget.test.ts`, and copy the measured sizes it reports.
- Translations: Tasks page copy is not in the generated catalogs, so other languages show it in English. Do not regenerate upstream's catalogs on the fork branch; they would conflict on every sync. For the same reason, the `i18n` step of `vp run check:changed` fails on this branch.
