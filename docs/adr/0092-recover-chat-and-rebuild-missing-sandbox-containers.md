# Recovering chat and config when a Sandbox container is missing

When a Docker Sandbox container disappears (for example after `docker system prune`, a Docker Desktop reset, or moving `~/.sessionboxer/db.sqlite` to another host), the Control Plane still holds the Session's full chat transcript, configured repositories, and settings in SQLite. Previously, both `resume()` and `rebuild()` refused with `Sandbox container is missing; delete the session.`, and `fork()` required a running container or an existing Snapshot image — forcing the user to delete a Session whose conversation was still right in front of them.

## Decision

**In-place fresh rebuild.** `SessionManager.rebuild()` already handles repairing a broken image chain when a container still exists. When the container is missing (`containerId === null` or Docker reports `missing`), `doRebuildFresh()` now clears the dead container reference, resets configured repositories to `pending`, appends a `{ type: "sandbox_rebuilt", fresh: true }` event, and runs normal `provision()` to create an empty Sandbox from the provider's image and re-clone/copy the repositories.

**Fresh-container fork.** `ForkSessionRequest` gains `fresh?: boolean` (mutually exclusive with `snapshotId`). With `fresh: true`, `fork()` skips snapshotting and starts a new Session in a fresh Sandbox from the chosen provider's image with the origin's settings and repositories (reset to `pending`). `WorkspaceSource.fork.snapshotId`, `SessionInfo.forkedFrom.snapshotId`, and `SessionEventBody` (`type: "forked"`) allow `snapshotId: null` and `snapshotOrdinal: null` so no DB migration is required. Because the fresh Agent does not load the origin's ACP session state, `conversation: "continue"` works even when switching to a different Agent.

**First-prompt transcript recovery.** A fresh container has an empty Agent memory. On the first `prompt()` sent after a `sandbox_rebuilt` event or a fresh `forked` event with `conversation: "continue"`, `pendingRecoveryNote()` (`apps/control-plane/src/recovery.ts`) formats the visible conversation before that marker (capped at 60,000 characters, skipping hidden `e2e` and `handoff_request` turns) into a `<recovered_conversation>` prompt note that also explains the container is fresh and uncommitted files/tools from the lost box are gone. Once any prompt is sent after the marker, the note is no longer attached.

**UI affordances.** Sessions with a missing container show **Rebuild container** and **Fork to new machine…** directly on the error banner, replace **Resume** with **Rebuild** in the header, and keep **Fork…** enabled with **Fresh Sandbox** pre-selected (which is also available as a Fork point for any Session). The transcript renders a marker for `sandbox_rebuilt` and fresh-Sandbox forks.

## Consequences

- Users no longer have to delete a Session when Docker loses its container; they can rebuild in place or fork into a new machine (optionally with another Agent) while keeping their chat, repositories, and settings.
- Uncommitted files, local edits, and manually installed tools from the lost container cannot be recovered; both the UI copy and the Agent's recovery note state this explicitly.
- Existing Snapshot-backed forks and existing container-present rebuilds (`docker export` / `import`) are unchanged.
- Existing rows in SQLite stay valid without a schema migration.
