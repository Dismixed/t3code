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

A desktop build made locally (`vp run dist:desktop:dmg:arm64`) has no update feed, so it never updates itself back to an official release. A build made in GitHub Actions publishes and updates from the repository it ran in (`GITHUB_REPOSITORY`, or `T3CODE_DESKTOP_UPDATE_REPOSITORY`). The official app uses the same app id and data folder, so install one or the other, not both.

## Patch surface

Owned folders (new files only):

| Path                       | Contents                                  |
| -------------------------- | ----------------------------------------- |
| `apps/server/src/backlog/` | server module, migrations and tests       |
| `fork/`                    | this document and the patch surface check |

Files outside owned folders that the fork adds or changes:

| Path                                       | Why                                         |
| ------------------------------------------ | ------------------------------------------- |
| `apps/server/src/persistence/Sqlite.ts`    | runs backlog migrations after T3's own      |
| `.github/workflows/fork-patch-surface.yml` | runs the patch surface check on fork pushes |
