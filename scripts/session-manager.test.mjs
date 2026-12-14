// Characterization tests (Feathers) for the two clusters of SessionManager that share the least
// state with the rest — the saved-messages queue and the Snapshot policy — written before they
// are extracted (docs/TECH-DEBT.md, fix 7). They drive SessionManager through its public surface
// (what the routes, the Agent tools and the UI call) with a real SQLite Db, a fake SandboxDocker
// and a stubbed `prompt`, so moving the code cannot change what is observed. Expected values are
// the ones observed today, not recomputed from the code. Run after `tsc -b`.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { DAEMON_ERROR_CODES, DAEMON_METHODS, ForkSessionRequest, MACOS_NO_SNAPSHOT, REVERT_TO_START, ROOT_BRANCH_ID, Settings, WINDOWS_NO_SNAPSHOT } from "../packages/protocol/dist/index.js";
import { DaemonRpcError } from "../apps/control-plane/dist/daemon-client.js";
import { Db } from "../apps/control-plane/dist/db.js";
import { MissingImageContentError } from "../apps/control-plane/dist/docker.js";
import { HttpError } from "../apps/control-plane/dist/http-error.js";
import { SessionManager } from "../apps/control-plane/dist/sessions.js";
import { sessionRow } from "./fixtures.mjs";

const MB = 1024 ** 2;

/** Lets the `void`ed continuations of a Daemon event (afterTurn, autoSnapshot, pumpQueue) run. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

/** A SandboxDocker that records what it is asked and answers from these fields. */
function fakeDocker() {
  const docker = {
    calls: [],
    commitImpl: async (_containerId, spec) => ({ imageId: `sha256:${spec.tag}`, sizeBytes: 2 * MB }),
    diskBytes: 4096,
    snapshotImageIds: [],
    commit(containerId, spec) {
      docker.calls.push(["commit", containerId, spec]);
      return docker.commitImpl(containerId, spec);
    },
    async removeImage(ref) {
      docker.calls.push(["removeImage", ref]);
      return true;
    },
    async listSnapshotImageIds() {
      return docker.snapshotImageIds;
    },
    async diskUsage(containerId) {
      docker.calls.push(["diskUsage", containerId]);
      return docker.diskBytes;
    },
    containerState: "running",
    /** Image refs Docker still has (what `fork` checks before reusing a Snapshot). */
    images: new Set(),
    async imageExists(ref) {
      return docker.images.has(ref);
    },
    async hasSysbox() {
      return false;
    },
    async state() {
      return docker.containerState;
    },
    // What `boot()` touches; nothing to do without a Docker.
    async detectReach() {
      return "host";
    },
    async ensureNetwork() {},
    async watchDeaths() {},
    /** The Sandbox images (ADR-0088): every reference is here; legacy (no labels) unless `imageProviders` names its Agents. */
    imageProviders: new Map(),
    async resolveImage(selector, snapshotImage) {
      docker.calls.push(["resolveImage", selector, snapshotImage]);
      const ref = snapshotImage ?? `ghcr.io/talayolabs/sessionboxer-sandbox:test-${selector}`;
      return { reference: ref, id: `sha256:${ref}`, providers: docker.imageProviders.get(ref) ?? null, runtime: null, payloads: [] };
    },
    async containerImage(containerId) {
      return `image-of-${containerId}`;
    },
    async removeHelpers() {
      docker.calls.push(["removeHelpers"]);
      return 0;
    },
    /** The Agent payloads of cross-Provider forks (ADR-0088 §9): `needImpl` says whether one is needed (null = the Agent is there) or throws. */
    payloads: {
      needImpl: async () => null,
      prepareImpl: async (need) => ({ ...need, env: { AGENT_HOME: "/opt/agent" } }),
      async need(provider, image, known) {
        docker.calls.push(["payload.need", provider, image, known]);
        return docker.payloads.needImpl(provider, image, known);
      },
      async prepare(need) {
        docker.calls.push(["payload.prepare", need.donor]);
        return docker.payloads.prepareImpl(need);
      },
      async inject(containerId, plan) {
        docker.calls.push(["payload.inject", containerId, plan.provider]);
        return { provider: plan.provider, version: "1.1.9", digest: "sha256:abc", bytes: 7 * MB, from: plan.donor };
      },
    },
    // Provisioning up to the Daemon connection, which fails against this fake (no endpoint).
    async create(spec) {
      docker.calls.push(["create", spec]);
      return `ctr-new-${spec.sessionId}`;
    },
    async start(containerId) {
      docker.calls.push(["start", containerId]);
    },
    async syncDaemon() {
      return [];
    },
    async stageCaCerts() {},
    async activateCaCerts() {},
  };
  return docker;
}

const managers = [];
after(async () => {
  for (const m of managers) await m.shutdown();
});

/** A SessionManager on an in-memory Db, with every side channel captured; `prompt` records calls instead of reaching a Daemon. */
function makeManager(settingsInput = {}) {
  const db = new Db(":memory:");
  const docker = fakeDocker();
  const settings = Settings.parse(settingsInput);
  const log = [];
  const broadcasts = [];
  const prompts = [];
  const vms = { diskUsage: async () => null, vmName: () => "", guestLabel: "VM", availability: async () => ({ available: false, reason: "test" }) };
  const manager = new SessionManager(db, docker, vms, vms, () => settings, (msg) => log.push(msg));
  managers.push(manager);
  manager.subscribe((msg) => broadcasts.push(msg));
  manager.prompt = async (id, req, origin) => {
    prompts.push({ id, text: req.text, origin });
  };
  let n = 0;
  return {
    manager,
    db,
    docker,
    settings,
    log,
    broadcasts,
    prompts,
    /** The Session as `createClaimed` would insert it once its Sandbox runs: idle, Claude Code, Linux Sandbox. */
    addSession(overrides = {}) {
      n++;
      const session = sessionRow(overrides.id ?? `s${n}`, overrides);
      db.insertSession(session);
      return session;
    },
    /** The Session's Daemon is reachable (what `connect` leaves behind once the socket is up). */
    connect(id) {
      manager.clients.set(id, { connected: true, close() {} });
    },
    /** A Snapshot row as `doSnapshot` writes it. */
    addSnapshot(sessionId, ordinal, reason, extra = {}) {
      const snapshot = {
        id: `snap-${sessionId}-${ordinal}`,
        sessionId,
        ordinal,
        reason,
        imageTag: `sessionboxer/snapshot:${sessionId}-${ordinal}`,
        imageId: `sha256:${sessionId}-${ordinal}`,
        providers: null,
        payloads: [],
        eventSeq: 0,
        branchId: ROOT_BRANCH_ID,
        sizeBytes: MB,
        queuedMessages: [],
        createdAt: `2026-01-01T00:00:0${ordinal}.000Z`,
        ...extra,
      };
      db.insertSnapshot(snapshot);
      return snapshot;
    },
    /** Another Session whose Sandbox was started from `snapshotId` (keeps that Snapshot's image). */
    addFork(originId, snapshotId) {
      return this.addSession({ workspaceSource: { type: "fork", sessionId: originId, snapshotId, label: "fork" } });
    },
    /** What the Daemon sends when a turn is over, as `DaemonClient` hands it to the manager. */
    turnEnded(id, seq = 1, stopReason = "end_turn") {
      manager.onDaemonEvent(id, { epoch: "e1", seq, ts: "2026-01-01T00:01:00.000Z", body: { type: "turn_ended", stopReason } });
    },
    types() {
      return broadcasts.map((b) => b.type);
    },
    savedTexts(id) {
      return db.listSavedMessages(id).map((m) => m.text);
    },
    commits() {
      return docker.calls.filter((c) => c[0] === "commit");
    },
    removedImages() {
      return docker.calls.filter((c) => c[0] === "removeImage").map((c) => c[1]);
    },
  };
}

const rejectsHttp = async (promise, status, message) => {
  await assert.rejects(promise, (e) => {
    assert.ok(e instanceof HttpError, `expected an HttpError, got ${String(e)}`);
    assert.equal(e.status, status);
    assert.equal(e.message, message);
    return true;
  });
};
const throwsHttp = (fn, status, message) => {
  assert.throws(fn, (e) => {
    assert.ok(e instanceof HttpError, `expected an HttpError, got ${String(e)}`);
    assert.equal(e.status, status);
    assert.equal(e.message, message);
    return true;
  });
};

test("the manager builds on a fresh Db with fakes and does not touch Docker or start work on its own", () => {
  const h = makeManager();
  assert.deepEqual(h.docker.calls, []);
  assert.deepEqual(h.log, []);
  assert.deepEqual(h.broadcasts, []);
  assert.deepEqual(h.manager.list(), []);
  throwsHttp(() => h.manager.get("nope"), 404, "session nope not found");
  throwsHttp(() => h.manager.savedMessages("nope"), 404, "session nope not found");
  throwsHttp(() => h.manager.snapshots("nope"), 404, "session nope not found");
});

// --- Queue --------------------------------------------------------------------

test("queue: a message enqueued on an idle, connected Session goes out at once and leaves the list", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  h.connect(id);
  const saved = await h.manager.enqueueMessage(id, "hello");
  assert.equal(saved.position, 0);
  assert.equal(saved.text, "hello");
  assert.deepEqual(h.prompts, [{ id, text: "hello", origin: undefined }]);
  assert.deepEqual(h.savedTexts(id), []);
  assert.deepEqual(h.types(), ["saved_messages", "session", "saved_messages"]);
  assert.equal(h.broadcasts[0].messages.length, 1);
  assert.equal(h.broadcasts[1].session.queueRunning, true);
  assert.deepEqual(h.broadcasts[2].messages, []);
  // Observed: the queue stays "running" after the last message went out; the pump after
  // `turn_ended` is what turns it off once it finds the list empty.
  assert.equal(h.manager.get(id).queueRunning, true);
});

test("queue: while a turn runs the message is kept and the queue is left playing", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "running" });
  h.connect(id);
  await h.manager.enqueueMessage(id, "later");
  assert.deepEqual(h.prompts, []);
  assert.deepEqual(h.savedTexts(id), ["later"]);
  assert.equal(h.manager.get(id).queueRunning, true);
});

test("queue: an idle Session whose Daemon is not connected keeps the message for `onDaemonConnected`", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  await h.manager.enqueueMessage(id, "when you are back");
  assert.deepEqual(h.prompts, []);
  assert.deepEqual(h.savedTexts(id), ["when you are back"]);
  assert.equal(h.manager.get(id).queueRunning, true);
});

test("queue: a paused queue with messages stays paused unless `resumePaused`", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "running" });
  h.connect(id);
  h.db.insertSavedMessage(id, "first");
  await h.manager.enqueueMessage(id, "second");
  assert.equal(h.manager.get(id).queueRunning, false, "paused: the user stopped it with messages in it");
  assert.deepEqual(h.savedTexts(id), ["first", "second"]);
  assert.deepEqual(h.types(), ["saved_messages"]);

  h.db.updateSession(id, { status: "idle" });
  await h.manager.enqueueMessage(id, "third", { resumePaused: true });
  assert.equal(h.manager.get(id).queueRunning, true);
  assert.deepEqual(h.prompts.map((p) => p.text), ["first"], "the oldest message goes first");
  assert.deepEqual(h.savedTexts(id), ["second", "third"]);
});

test("queue: a Session in error keeps the message without starting the queue", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "error", error: "boom" });
  h.connect(id);
  await h.manager.enqueueMessage(id, "x");
  assert.equal(h.manager.get(id).queueRunning, false);
  assert.deepEqual(h.savedTexts(id), ["x"]);
  assert.deepEqual(h.prompts, []);
});

test("queue: setQueueRunning(true) is 409 on an empty queue and on an errored Session", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  await rejectsHttp(h.manager.setQueueRunning(id, true), 409, "The queue is empty.");
  h.db.insertSavedMessage(id, "x");
  h.db.updateSession(id, { status: "error", error: "boom" });
  await rejectsHttp(h.manager.setQueueRunning(id, true), 409, "Session is in error state: boom");
  await rejectsHttp(h.manager.setQueueRunning("nope", false), 404, "session nope not found");
});

test("queue: pause then play; play pumps the first message and reports the Session as it is after", async () => {
  const h = makeManager();
  const { id } = h.addSession({ queueRunning: true });
  h.connect(id);
  h.db.insertSavedMessage(id, "a");
  h.db.insertSavedMessage(id, "b");
  const paused = await h.manager.setQueueRunning(id, false);
  assert.equal(paused.queueRunning, false);
  assert.deepEqual(h.types(), ["session"]);
  const playing = await h.manager.setQueueRunning(id, true);
  assert.equal(playing.queueRunning, true);
  assert.deepEqual(h.prompts.map((p) => p.text), ["a"]);
  assert.deepEqual(h.savedTexts(id), ["b"]);
  assert.deepEqual(h.types(), ["session", "session", "saved_messages"]);
});

test("queue: when the prompt fails the queue pauses, logs why and keeps the message", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  h.connect(id);
  h.db.insertSavedMessage(id, "a");
  h.manager.prompt = async () => {
    throw new HttpError(503, "Sandbox Daemon is not connected yet; retry in a moment.");
  };
  const s = await h.manager.setQueueRunning(id, true);
  assert.equal(s.queueRunning, false);
  assert.deepEqual(h.log, [`queue ${id} paused: Sandbox Daemon is not connected yet; retry in a moment.`]);
  assert.deepEqual(h.savedTexts(id), ["a"]);
  assert.deepEqual(h.broadcasts.map((b) => [b.type, b.session?.queueRunning]), [["session", true], ["session", false]]);
});

test("queue: a Session under a usage limit is not pumped (the queue stays playing for later)", async () => {
  const h = makeManager();
  const { id } = h.addSession({ usage: { limit: { message: "out of credit", resetsAt: null, hitAt: "2026-01-01T00:00:00.000Z", retry: null } } });
  h.connect(id);
  h.db.insertSavedMessage(id, "a");
  const s = await h.manager.setQueueRunning(id, true);
  assert.equal(s.queueRunning, true);
  assert.deepEqual(h.prompts, []);
  assert.deepEqual(h.savedTexts(id), ["a"]);
});

test("queue: updateSavedMessage reorders and renumbers; unknown ids are 404", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "running" });
  const a = h.db.insertSavedMessage(id, "a");
  h.db.insertSavedMessage(id, "b");
  const c = h.db.insertSavedMessage(id, "c");
  const moved = h.manager.updateSavedMessage(id, c.id, { position: 0 });
  assert.equal(moved.position, 0);
  assert.deepEqual(h.savedTexts(id), ["c", "a", "b"]);
  const renamed = h.manager.updateSavedMessage(id, a.id, { text: "A", position: 5 });
  assert.deepEqual([renamed.text, renamed.position], ["A", 2], "a position past the end lands last");
  assert.deepEqual(h.manager.savedMessages(id).map((m) => [m.text, m.position]), [["c", 0], ["b", 1], ["A", 2]]);
  throwsHttp(() => h.manager.updateSavedMessage(id, "nope", { text: "x" }), 404, "saved message nope not found");
  assert.deepEqual(h.types(), ["saved_messages", "saved_messages"]);
});

test("queue: deleteSavedMessage closes the gap; unknown ids are 404", () => {
  const h = makeManager();
  const { id } = h.addSession();
  const a = h.db.insertSavedMessage(id, "a");
  h.db.insertSavedMessage(id, "b");
  h.manager.deleteSavedMessage(id, a.id);
  assert.deepEqual(h.manager.savedMessages(id).map((m) => [m.text, m.position]), [["b", 0]]);
  throwsHttp(() => h.manager.deleteSavedMessage(id, a.id), 404, `saved message ${a.id} not found`);
  assert.deepEqual(h.types(), ["saved_messages"]);
});

test("queue: sendSavedMessage prompts with the text and drops the message; a failed prompt keeps it", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  h.connect(id);
  h.db.insertSavedMessage(id, "a");
  const b = h.db.insertSavedMessage(id, "b");
  await h.manager.sendSavedMessage(id, b.id);
  assert.deepEqual(h.prompts, [{ id, text: "b", origin: undefined }]);
  assert.deepEqual(h.savedTexts(id), ["a"]);
  assert.deepEqual(h.types(), ["saved_messages"]);
  await rejectsHttp(h.manager.sendSavedMessage(id, b.id), 404, `saved message ${b.id} not found`);
  h.manager.prompt = async () => {
    throw new HttpError(409, "The Agent is still working on the previous prompt.");
  };
  const [a] = h.db.listSavedMessages(id);
  await rejectsHttp(h.manager.sendSavedMessage(id, a.id), 409, "The Agent is still working on the previous prompt.");
  assert.deepEqual(h.savedTexts(id), ["a"]);
});

test("queue: a message another Agent queued keeps its origin until it is sent, then the sender may message again", async () => {
  const h = makeManager();
  const from = h.addSession({ id: "from" });
  const target = h.addSession({ id: "target", status: "running" });
  h.connect(target.id);
  assert.equal(await h.manager.promptFromAgent(from.id, target.id, "ping", "queue"), "queued");
  assert.deepEqual(h.savedTexts(target.id), ["ping"]);
  await rejectsHttp(
    h.manager.promptFromAgent(from.id, target.id, "again", "queue"),
    409,
    `Your previous message to “${target.title}” is still in flight (one at a time per Session); session_wait for its reply first.`,
  );
  h.db.updateSession(target.id, { status: "idle" });
  await h.manager.setQueueRunning(target.id, true);
  assert.deepEqual(h.prompts, [{ id: target.id, text: "ping", origin: { type: "agent", fromSessionId: from.id, fromTitle: from.title, hops: 1 } }]);
  assert.deepEqual(h.savedTexts(target.id), []);
  // Observed: the queue is still playing after its last message went out, so even `when: "now"` is queued.
  assert.equal(await h.manager.promptFromAgent(from.id, target.id, "again", "now"), "queued", "no 409: the origin was dropped with the message");
  assert.deepEqual(h.savedTexts(target.id), ["again"]);
});

test("queue: after a completed turn the next message is sent, and an empty list stops the queue", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "running", queueRunning: true });
  h.connect(id);
  h.db.insertSavedMessage(id, "next");
  h.turnEnded(id, 1);
  await settle();
  assert.deepEqual(h.prompts.map((p) => p.text), ["next"]);
  assert.equal(h.manager.get(id).queueRunning, true);
  h.db.updateSession(id, { status: "running" });
  h.turnEnded(id, 2);
  await settle();
  assert.equal(h.manager.get(id).queueRunning, false, "nothing left: the queue turns itself off");
  assert.deepEqual(h.prompts.length, 1);
});

test("queue: a cancelled turn pauses a playing queue", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "running", queueRunning: true });
  h.connect(id);
  h.db.insertSavedMessage(id, "next");
  h.turnEnded(id, 1, "cancelled");
  await settle();
  assert.deepEqual(h.prompts, []);
  assert.equal(h.manager.get(id).queueRunning, false);
  assert.deepEqual(h.log, [`queue ${id} paused after turn_ended`]);
});

// --- Snapshots ----------------------------------------------------------------

test("snapshot: commits the Sandbox with the Provider's secrets stripped and records what was in the Session", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  h.db.appendEvent(id, { type: "user_prompt", text: "hi" });
  h.db.appendEvent(id, { type: "turn_ended", stopReason: "end_turn" });
  h.db.insertSavedMessage(id, "queued one");
  const snapshot = await h.manager.snapshot(id, "manual");
  assert.deepEqual(h.commits(), [["commit", `ctr-${id}`, { snapshotId: snapshot.id, tag: `${id}-1`, stripEnv: ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY", "WINDSURF_API_KEY"], providers: null }]], "a legacy image carries every Agent: all their credentials are blanked");
  assert.match(snapshot.id, /^[0-9a-f]{12}$/);
  assert.equal(snapshot.sessionId, id);
  assert.equal(snapshot.ordinal, 1);
  assert.equal(snapshot.reason, "manual");
  assert.equal(snapshot.imageTag, `sessionboxer/snapshot:${id}-1`);
  assert.equal(snapshot.imageId, `sha256:${id}-1`);
  assert.equal(snapshot.eventSeq, 2, "the last event of the Session when no `eventSeq` is given");
  assert.equal(snapshot.branchId, ROOT_BRANCH_ID);
  assert.equal(snapshot.sizeBytes, 2 * MB);
  assert.deepEqual(snapshot.queuedMessages, ["queued one"]);
  assert.deepEqual(h.manager.snapshots(id), [snapshot]);
  assert.match(h.log[0], new RegExp(`^snapshot ${id}#1 2\\.0 MB in \\d+ ms$`));
  assert.deepEqual(h.types(), ["snapshotting", "snapshots", "session", "session", "snapshotting"]);
  assert.deepEqual([h.broadcasts[0].active, h.broadcasts[4].active], [true, false]);
  assert.equal(h.broadcasts[3].session.diskBytes, 4096, "the Sandbox's disk usage is re-measured after every Snapshot");

  const second = await h.manager.snapshot(id, "agent", 1);
  assert.deepEqual([second.ordinal, second.eventSeq, second.imageTag], [2, 1, `sessionboxer/snapshot:${id}-2`]);
});

test("snapshot: Snapshots of one Session are serialized; the next starts when the previous settles, even if it failed", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  const other = h.addSession();
  const pending = [];
  h.docker.commitImpl = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
  const first = h.manager.snapshot(id, "manual");
  const second = h.manager.snapshot(id, "manual");
  const elsewhere = h.manager.snapshot(other.id, "manual");
  await settle();
  assert.equal(h.commits().length, 2, "one per Session is in flight");
  assert.deepEqual(h.commits().map((c) => c[1]), [`ctr-${id}`, `ctr-${other.id}`]);
  pending[0].reject(new Error("docker is down"));
  await assert.rejects(first, { message: "docker is down" });
  await settle();
  assert.equal(h.commits().length, 3, "the second Snapshot of the Session started after the first failed");
  assert.equal(h.commits()[2][2].tag, `${id}-1`, "the failed Snapshot's ordinal was never used");
  pending[2].resolve({ imageId: "sha256:two", sizeBytes: MB });
  pending[1].resolve({ imageId: "sha256:other", sizeBytes: MB });
  assert.equal((await second).imageId, "sha256:two");
  assert.equal((await elsewhere).imageId, "sha256:other");
});

test("snapshot: refused unless the Sandbox runs; the message names the Session's status", async () => {
  const h = makeManager();
  const stopped = h.addSession({ status: "stopped" });
  await rejectsHttp(h.manager.snapshot(stopped.id, "manual"), 409, "Session is stopped; Snapshots need a running Sandbox.");
  const creating = h.addSession({ status: "creating", containerId: null });
  await rejectsHttp(h.manager.snapshot(creating.id, "manual"), 409, "Session is creating; Snapshots need a running Sandbox.");
  // Observed: an idle Session without a container is refused with the same wording, which blames the status.
  const noContainer = h.addSession({ containerId: null });
  await rejectsHttp(h.manager.snapshot(noContainer.id, "manual"), 409, "Session is idle; Snapshots need a running Sandbox.");
  await rejectsHttp(h.manager.snapshot("nope", "manual"), 404, "session nope not found");
  assert.deepEqual(h.commits(), []);
  assert.deepEqual(h.types(), [], "refusals before the commit do not announce a Snapshot");
});

test("snapshot: VM Sessions cannot be snapshotted", async () => {
  const h = makeManager();
  const windows = h.addSession({ sandbox: { environment: "qemu-windows" } });
  await rejectsHttp(h.manager.snapshot(windows.id, "manual"), 409, WINDOWS_NO_SNAPSHOT);
  assert.equal(WINDOWS_NO_SNAPSHOT, "Snapshots, forks and rebuilds are not available for Windows Sessions yet: the VM disk is outside the Sandbox's image.");
  const macos = h.addSession({ sandbox: { environment: "qemu-macos" } });
  await rejectsHttp(h.manager.snapshot(macos.id, "manual"), 409, MACOS_NO_SNAPSHOT);
  assert.equal(MACOS_NO_SNAPSHOT, "Snapshots, forks and rebuilds are not available for macOS Sessions yet: the VM disk is outside the Sandbox's image.");
});

test("snapshot: a Sandbox whose image lost content is told to rebuild; other commit failures pass through", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  h.docker.commitImpl = async () => {
    throw new MissingImageContentError("sha256:abcdef0123456789abcdef");
  };
  await rejectsHttp(
    h.manager.snapshot(id, "manual"),
    409,
    "This Sandbox needs a rebuild before it can be snapshotted again (Snapshots \u2192 Rebuild Sandbox): the Sandbox's image is missing sha256:abcdef012345 from Docker's content store.",
  );
  assert.deepEqual(h.types(), ["snapshotting", "snapshotting"]);
  assert.deepEqual(h.manager.snapshots(id), []);
  h.docker.commitImpl = async () => {
    throw new Error("docker is down");
  };
  await assert.rejects(h.manager.snapshot(id, "manual"), (e) => e instanceof Error && !(e instanceof HttpError) && e.message === "docker is down");
});

test("snapshot: automatic Snapshots are pruned to `snapshotKeep`, oldest first, never one a fork started from", async () => {
  const h = makeManager({ snapshotKeep: 2 });
  const { id } = h.addSession();
  for (const ordinal of [1, 2, 3, 4]) h.addSnapshot(id, ordinal, "turn");
  h.addSnapshot(id, 5, "manual");
  h.addFork(id, `snap-${id}-2`);
  const fresh = await h.manager.snapshot(id, "turn");
  assert.equal(fresh.ordinal, 6);
  assert.deepEqual(h.removedImages(), [`sha256:${id}-1`, `sha256:${id}-3`]);
  assert.deepEqual(h.manager.snapshots(id).map((s) => s.ordinal), [2, 4, 5, 6]);
  assert.equal(h.broadcasts.filter((b) => b.type === "snapshots")[0].snapshots.length, 4, "the list is broadcast after the prune");
});

test("snapshot: a manual Snapshot prunes the automatic ones too; the Session's `snapshotKeep` wins over the global one", async () => {
  const h = makeManager({ snapshotKeep: 1 });
  const loose = h.addSession({ settings: { snapshotKeep: 10 } });
  for (const ordinal of [1, 2, 3]) h.addSnapshot(loose.id, ordinal, "turn");
  await h.manager.snapshot(loose.id, "manual");
  assert.deepEqual(h.removedImages(), []);
  assert.deepEqual(h.manager.snapshots(loose.id).map((s) => s.ordinal), [1, 2, 3, 4]);

  const strict = h.addSession({ settings: { snapshotKeep: 1 } });
  for (const ordinal of [1, 2, 3]) h.addSnapshot(strict.id, ordinal, "turn");
  await h.manager.snapshot(strict.id, "manual");
  assert.deepEqual(h.removedImages(), [`sha256:${strict.id}-1`, `sha256:${strict.id}-2`]);
  assert.deepEqual(h.manager.snapshots(strict.id).map((s) => [s.ordinal, s.reason]), [[3, "turn"], [4, "manual"]]);
});

test("snapshot: `snapshotKeep: 0` prunes nothing", async () => {
  // Observed: zero is "keep everything", not "keep none".
  const h = makeManager({ snapshotKeep: 0 });
  const { id } = h.addSession();
  for (const ordinal of [1, 2, 3]) h.addSnapshot(id, ordinal, "turn");
  await h.manager.snapshot(id, "turn");
  assert.deepEqual(h.removedImages(), []);
  assert.equal(h.manager.snapshots(id).length, 4);
});

test("deleteSnapshot: removes the image and the row; refuses a fork's origin and the Sandbox's base image; 404 otherwise", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  const origin = h.addSnapshot(id, 1, "turn");
  const oldBase = h.addSnapshot(id, 2, "rebuild");
  const base = h.addSnapshot(id, 3, "rebuild");
  const plain = h.addSnapshot(id, 4, "manual");
  h.addFork(id, origin.id);
  await rejectsHttp(h.manager.deleteSnapshot(id, "nope"), 404, "snapshot nope not found");
  await rejectsHttp(h.manager.deleteSnapshot(id, origin.id), 409, "Snapshot 1 is the origin of 1 Session(s); delete them first.");
  await rejectsHttp(h.manager.deleteSnapshot(id, base.id), 409, "Snapshot 3 is the image the Sandbox runs on.");
  assert.deepEqual(h.removedImages(), []);
  await h.manager.deleteSnapshot(id, plain.id);
  // Observed: only the newest `rebuild` Snapshot counts as the base; an older one can go.
  await h.manager.deleteSnapshot(id, oldBase.id);
  assert.deepEqual(h.removedImages(), [plain.imageId, oldBase.imageId]);
  assert.deepEqual(h.manager.snapshots(id).map((s) => s.ordinal), [1, 3]);
  assert.deepEqual(h.types(), ["snapshots", "session", "snapshots", "session"]);
  await rejectsHttp(h.manager.deleteSnapshot("nope", plain.id), 404, "session nope not found");
});

test("deleteAllSnapshots: counts what went and what had to stay", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  const origin = h.addSnapshot(id, 1, "turn");
  h.addSnapshot(id, 2, "rebuild");
  h.addSnapshot(id, 3, "rebuild");
  h.addSnapshot(id, 4, "manual");
  h.addSnapshot(id, 5, "turn");
  h.addFork(id, origin.id);
  assert.deepEqual(await h.manager.deleteAllSnapshots(id), { deleted: 3, kept: 2 });
  assert.deepEqual(h.removedImages(), [`sha256:${id}-2`, `sha256:${id}-4`, `sha256:${id}-5`]);
  assert.deepEqual(h.manager.snapshots(id).map((s) => s.ordinal), [1, 3]);
  assert.deepEqual(h.types(), ["snapshots", "session"]);
  assert.deepEqual(await h.manager.deleteAllSnapshots(id), { deleted: 0, kept: 2 });
  await rejectsHttp(h.manager.deleteAllSnapshots("nope"), 404, "session nope not found");
});

test("boot: collects the Snapshot images no Session's row references, and only those", async () => {
  const h = makeManager();
  const { id } = h.addSession();
  const known = h.addSnapshot(id, 1, "manual");
  h.docker.snapshotImageIds = [known.imageId, "sha256:0123456789abcdef0123456789abcdef", "sha256:fedcba9876543210"];
  h.docker.containerState = "stopped"; // so boot() does not try to reach a Daemon
  await h.manager.boot();
  await settle();
  assert.deepEqual(h.removedImages(), ["sha256:0123456789abcdef0123456789abcdef", "sha256:fedcba9876543210"]);
  assert.deepEqual(h.log, ["sandbox reach: host", "removed orphan snapshot image 0123456789ab", "removed orphan snapshot image fedcba987654"]);
  assert.deepEqual(h.manager.snapshots(id), [known]);
  assert.equal(h.manager.get(id).status, "stopped");
});

test("autoSnapshot: a completed turn is snapshotted before the queue plays on", async () => {
  const h = makeManager({ autoSnapshot: true });
  const { id } = h.addSession({ status: "running", queueRunning: true });
  h.connect(id);
  h.db.insertSavedMessage(id, "next");
  let promptedAfterCommit = null;
  h.manager.prompt = async () => {
    promptedAfterCommit = h.commits().length === 1;
  };
  h.turnEnded(id, 7);
  await settle();
  const [snapshot] = h.manager.snapshots(id);
  assert.deepEqual([snapshot.reason, snapshot.eventSeq, snapshot.ordinal], ["turn", 1, 1], "`eventSeq` is the stored event's seq, not the Daemon's");
  assert.equal(promptedAfterCommit, true);
  assert.deepEqual(h.types().filter((t) => t !== "event"), ["session", "snapshotting", "snapshots", "session", "session", "snapshotting", "saved_messages"]);
});

test("autoSnapshot: off by default, on for a Session that asks for it, and never for one that is not idle or runs in a VM", async () => {
  const h = makeManager();
  const off = h.addSession({ status: "running" });
  h.turnEnded(off.id);
  const on = h.addSession({ status: "running", settings: { autoSnapshot: true } });
  h.turnEnded(on.id);
  const stopped = h.addSession({ status: "stopped", settings: { autoSnapshot: true } });
  h.turnEnded(stopped.id);
  const windows = h.addSession({ status: "running", settings: { autoSnapshot: true }, sandbox: { environment: "qemu-windows" } });
  h.turnEnded(windows.id);
  await settle();
  assert.deepEqual(h.commits().map((c) => c[1]), [`ctr-${on.id}`]);
  assert.deepEqual(h.broadcasts.filter((b) => b.type === "snapshot_failed"), []);
  assert.equal(h.manager.get(windows.id).status, "idle");
  assert.equal(h.manager.get(stopped.id).status, "stopped");
});

test("autoSnapshot: a failed automatic Snapshot is logged and announced, and the turn still settles", async () => {
  const h = makeManager({ autoSnapshot: true });
  const { id } = h.addSession({ status: "running" });
  h.docker.commitImpl = async () => {
    throw new Error("docker is down");
  };
  const settled = [];
  h.manager.onTurnSettled((sessionId, outcome) => settled.push([sessionId, outcome]));
  h.turnEnded(id);
  await settle();
  assert.deepEqual(h.log, [`auto snapshot ${id} failed: docker is down`]);
  assert.deepEqual(
    h.broadcasts.filter((b) => b.type === "snapshot_failed"),
    [{ type: "snapshot_failed", sessionId: id, message: "Automatic snapshot failed. docker is down" }],
  );
  assert.deepEqual(settled, [[id, "end_turn"]]);
  assert.deepEqual(h.manager.snapshots(id), []);
});

// --- fork() -------------------------------------------------------------------------------------
// Pinned before the method is split (docs/TECH-DEBT.md, fix 10). Both Providers below are "ready"
// through the Settings; `provision` runs after `fork` returns and fails against the fake Docker,
// which is observed as the fork ending in error — the row as `fork` inserted it is what is pinned.

const READY = { providerSecrets: { "claude-code": { CLAUDE_CODE_OAUTH_TOKEN: "tok" }, codex: { CODEX_AUTH_JSON: "{}" } } };
const forkReq = (req) => ForkSessionRequest.parse(req);
/** Event bodies, without the `status: error` the failed provisioning appends right after `fork` returns. */
const bodies = (events) => events.map((e) => e.body).filter((b) => b.type !== "status");

test("fork: what is refused, and why", async () => {
  const h = makeManager(READY);
  const { id } = h.addSession();
  const status = (code, message) => (e) => e instanceof HttpError && e.status === code && (message === undefined || e.message === message);
  await assert.rejects(() => h.manager.fork(id, forkReq({ snapshotId: "nope" })), status(404, "snapshot nope not found"));
  await assert.rejects(() => h.manager.fork(id, forkReq({ provider: "codex" })), status(400, "Codex cannot continue Claude Code's conversation; start a new one or hand off."));
  await assert.rejects(() => h.manager.fork(id, forkReq({ provider: "devin", conversation: "new" })), status(400));
  await assert.rejects(() => h.manager.fork(id, forkReq({ document: "doc" })), status(400, "A handoff document goes with conversation: handoff."));
  await assert.rejects(() => h.manager.fork(id, forkReq({ conversation: "handoff" })), status(503, 'Claude Code in "Session s1" is not reachable yet; retry in a moment.'));
  const windows = h.addSession({ sandbox: { environment: "qemu-windows" } });
  await assert.rejects(() => h.manager.fork(windows.id, forkReq({})), (e) => e instanceof HttpError && e.message === WINDOWS_NO_SNAPSHOT);
  const snapshot = await h.manager.snapshot(id, "manual");
  await assert.rejects(() => h.manager.fork(id, forkReq({ snapshotId: snapshot.id })), status(409, "The image of snapshot 1 is gone from Docker; delete the snapshot."));
  assert.equal(h.manager.list().length, 2, "no fork row was left behind");
});

test("fork: same Agent, continuing — takes a Snapshot now, copies the conversation, inherits the Settings and the folder", async () => {
  const h = makeManager(READY);
  const origin = h.addSession({ settings: { model: "opus", options: { effort: "high" }, instructions: "  keep it short  ", autoSnapshot: true, snapshotKeep: 3 } });
  h.db.appendEvent(origin.id, { type: "user_prompt", text: "hi" });
  h.db.appendEvent(origin.id, { type: "turn_ended", stopReason: "end_turn" });
  h.broadcasts.length = 0;

  const fork = await h.manager.fork(origin.id, forkReq({ savedMessages: ["first", "second"], prompt: "carry on" }));
  const snapshot = h.manager.snapshots(origin.id)[0];
  assert.equal(snapshot.reason, "manual");
  assert.match(fork.id, /^[0-9a-f]{12}$/);
  assert.equal(fork.title, "Session s1 (fork 1)");
  assert.equal(fork.provider, "claude-code");
  assert.equal(fork.status, "creating");
  assert.deepEqual(fork.workspaceSource, { type: "fork", sessionId: origin.id, snapshotId: snapshot.id, label: "Session s1 @ snapshot 1" });
  assert.deepEqual(fork.repos, []);
  assert.equal(fork.settings.model, "opus");
  assert.deepEqual(fork.settings.options, { effort: "high" });
  assert.equal(fork.settings.inspectLlm, false, "the origin's choice, not the default for a fresh Claude Code Session");
  assert.equal(fork.settings.instructions, "keep it short");
  assert.deepEqual([fork.settings.autoSnapshot, fork.settings.snapshotKeep], [true, 3]);
  assert.deepEqual(fork.settings.sandbox, { environment: "docker-linux", dockerMode: "none", cpus: null, memoryGb: null, gitIdentity: { name: "", email: "" } });
  assert.equal(fork.containerId, null);
  assert.equal(fork.queueRunning, true, "a fork with saved messages starts with its queue playing");
  assert.deepEqual([fork.createdBy, fork.pinned, fork.folderId, fork.activeBranchId], [null, false, null, ROOT_BRANCH_ID]);
  assert.deepEqual(h.db.listSavedMessages(fork.id).map((m) => m.text), ["first", "second"]);
  assert.deepEqual(bodies(h.manager.events(fork.id)), [
    { type: "user_prompt", text: "hi" },
    { type: "turn_ended", stopReason: "end_turn" },
    { type: "forked", fromSessionId: origin.id, fromTitle: "Session s1", snapshotId: snapshot.id, snapshotOrdinal: 1, conversation: "continue" },
  ]);
  const announced = h.broadcasts.findIndex((b) => b.type === "session" && b.session.id === fork.id);
  assert.ok(announced > 0, "the fork is announced after the Snapshot's broadcasts");
  assert.equal(h.broadcasts[announced + 1].event.body.type, "forked", "its marker event follows at once");
  assert.deepEqual(h.manager.pendingPrompts.get(fork.id), { text: "carry on" });

  await settle();
  assert.equal(h.db.getSession(fork.id).status, "error", "provisioning ran after the return and failed against the fake Docker");
});

test("fork: another Agent, new conversation — its own defaults, the origin's Provider named in the marker, Settings from the request win", async () => {
  const h = makeManager(READY);
  const origin = h.addSession({ settings: { model: "opus", options: { effort: "high" } } });
  h.db.appendEvent(origin.id, { type: "user_prompt", text: "hi" });
  const fork = await h.manager.fork(origin.id, forkReq({ provider: "codex", conversation: "new", settings: { instructions: "be brief", sandbox: { docker: true, cpus: 2 } } }), origin.id);
  assert.equal(fork.title, "Session s1 (Codex, fork 1)");
  assert.equal(fork.provider, "codex");
  assert.deepEqual([fork.settings.model, fork.settings.options, fork.settings.inspectLlm], [null, {}, false]);
  assert.equal(fork.settings.instructions, "be brief");
  assert.deepEqual([fork.settings.sandbox.dockerMode, fork.settings.sandbox.cpus, fork.settings.sandbox.memoryGb], ["privileged", 2, null]);
  assert.equal(fork.queueRunning, false);
  assert.deepEqual(fork.createdBy, { sessionId: origin.id });
  assert.deepEqual(bodies(h.manager.events(fork.id)), [
    { type: "forked", fromSessionId: origin.id, fromTitle: "Session s1", snapshotId: h.manager.snapshots(origin.id)[0].id, snapshotOrdinal: 1, conversation: "new", fromProvider: "claude-code" },
  ]);
  assert.equal(h.manager.pendingPrompts.has(fork.id), false);
});

test("fork: from an existing Snapshot with a written handoff — no new Snapshot, the document becomes the first prompt", async () => {
  const h = makeManager(READY);
  const origin = h.addSession();
  const snapshot = await h.manager.snapshot(origin.id, "manual");
  h.docker.images.add(snapshot.imageId);
  const fork = await h.manager.fork(origin.id, forkReq({ snapshotId: snapshot.id, conversation: "handoff", document: "## State\nhalf done", prompt: "finish it", title: "Second half" }));
  assert.equal(fork.title, "Second half");
  assert.equal(h.manager.snapshots(origin.id).length, 1, "the given Snapshot is reused");
  assert.deepEqual(bodies(h.manager.events(fork.id)).map((b) => [b.type, b.conversation]), [["forked", "handoff"]]);
  const pending = h.manager.pendingPrompts.get(fork.id);
  assert.equal(pending.origin, "handoff");
  assert.match(pending.text, /^You are taking over the work of a previous Claude Code session on this machine \(Session "Session s1", forked at snapshot 1/);
  assert.ok(pending.text.includes("## State\nhalf done"));
  assert.ok(pending.text.includes("finish it"));
});


// --- fork(): the target Agent's payload (ADR-0088 §9) --------------------------------------------

const payloadCalls = (h) => h.docker.calls.filter((c) => c[0].startsWith("payload."));

test("fork: the same Agent, or one the Snapshot's image carries, stages nothing — the payload code is not even asked", async () => {
  const h = makeManager(READY);
  const origin = h.addSession({ image: { reference: "img", id: "sha256:img", providers: ["claude-code", "codex"], runtime: "1.5.0", payloads: [] } });
  await h.manager.fork(origin.id, forkReq({}));
  await settle();
  assert.deepEqual(payloadCalls(h).map((c) => c[0]), ["payload.need"], "provisioning asks once for a Snapshot image (the answer is no)");
  h.docker.calls.length = 0;
  const snapshot = h.manager.snapshots(origin.id)[0];
  h.docker.images.add(snapshot.imageId);
  await h.manager.fork(origin.id, forkReq({ snapshotId: snapshot.id, provider: "codex", conversation: "new" }));
  await settle();
  assert.deepEqual(payloadCalls(h), [["payload.need", "codex", snapshot.imageId, ["claude-code", "codex"]], ["payload.need", "codex", snapshot.imageId, ["claude-code", "codex"]]], "the request check and provisioning both go by the Snapshot's recorded Agents");
  assert.deepEqual(h.docker.calls.filter((c) => c[0] === "create").map((c) => c[1].env.AGENT_HOME), [undefined], "nothing from a donor in the container's environment");
});

test("fork: another Agent the Snapshot lacks — its payload is staged into the stopped Sandbox before it starts, and the Session's image, transcript and next Snapshot say so", async () => {
  const h = makeManager(READY);
  const origin = h.addSession();
  const snapshot = h.addSnapshot(origin.id, 1, "manual", { providers: ["claude-code"] });
  h.docker.images.add(snapshot.imageId);
  h.docker.imageProviders.set(snapshot.imageId, ["claude-code"]);
  h.docker.payloads.needImpl = async (provider, image, known) => (known.includes(provider) ? null : { provider, donor: `ghcr.io/talayolabs/sessionboxer-sandbox:test-${provider}`, imageEnv: [] });
  const fork = await h.manager.fork(origin.id, forkReq({ snapshotId: snapshot.id, provider: "codex", conversation: "new" }));
  await settle();
  const order = h.docker.calls.map((c) => c[0]).filter((c) => ["payload.prepare", "resolveImage", "create", "payload.inject", "start"].includes(c));
  assert.deepEqual(order, ["payload.prepare", "resolveImage", "create", "payload.inject", "start"], "donor ready → image → container → payload → start");
  assert.deepEqual(h.docker.calls.find((c) => c[0] === "resolveImage").slice(1), ["base", snapshot.imageId], "the Snapshot's image is resolved as a runtime; the Agent comes with the payload");
  const create = h.docker.calls.find((c) => c[0] === "create")[1];
  assert.equal(create.env.AGENT_HOME, "/opt/agent", "what the donor image sets beyond the Snapshot's goes into the container's environment");
  assert.equal(create.env.SESSIONBOXER_PROVIDER, "codex");
  assert.deepEqual(h.docker.calls.find((c) => c[0] === "payload.inject").slice(1), [`ctr-new-${fork.id}`, "codex"]);
  const payload = { provider: "codex", version: "1.1.9", digest: "sha256:abc", bytes: 7 * MB, from: "ghcr.io/talayolabs/sessionboxer-sandbox:test-codex" };
  const after = h.db.getSession(fork.id);
  assert.deepEqual(after.image, { reference: snapshot.imageId, id: `sha256:${snapshot.imageId}`, providers: ["claude-code", "codex"], runtime: null, payloads: [payload] });
  assert.deepEqual(bodies(h.manager.events(fork.id)).map((b) => b.type), ["forked", "payload_injected"]);
  assert.deepEqual(bodies(h.manager.events(fork.id))[1], { type: "payload_injected", provider: "codex", version: "1.1.9", bytes: 7 * MB, from: payload.from });

  h.manager.setStatus(fork.id, "idle");
  h.docker.calls.length = 0;
  const next = await h.manager.snapshot(fork.id, "manual");
  assert.deepEqual(h.commits()[0][2], { snapshotId: next.id, tag: `${fork.id}-1`, stripEnv: ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"], providers: ["claude-code", "codex"] }, "the commit labels both Agents and blanks the origin Agent's credentials too");
  assert.deepEqual([next.providers, next.payloads], [["claude-code", "codex"], [payload]]);
  assert.deepEqual([h.db.getSnapshot(fork.id, next.id).providers, h.db.getSnapshot(fork.id, next.id).payloads], [["claude-code", "codex"], [payload]], "as stored");
});

test("fork: no payload to be had — the request is refused with the reason and leaves no fork; a donor that fails later puts the fork in error with it", async () => {
  const h = makeManager(READY);
  const origin = h.addSession();
  const snapshot = h.addSnapshot(origin.id, 1, "manual", { providers: ["claude-code"] });
  h.docker.images.add(snapshot.imageId);
  h.docker.payloads.needImpl = async () => {
    throw new HttpError(409, "Codex cannot be added to the fork: its Sandbox image x is not on this machine; pull it, or build it with `npm run build:image -- --provider codex`");
  };
  await rejectsHttp(h.manager.fork(origin.id, forkReq({ snapshotId: snapshot.id, provider: "codex", conversation: "new" })), 409, "Codex cannot be added to the fork: its Sandbox image x is not on this machine; pull it, or build it with `npm run build:image -- --provider codex`");
  assert.equal(h.manager.list().length, 1);
  assert.deepEqual(payloadCalls(h), [["payload.need", "codex", snapshot.imageId, ["claude-code"]]]);
  await rejectsHttp(h.manager.fork(origin.id, forkReq({ provider: "codex", conversation: "new" })), 409, "Codex cannot be added to the fork: its Sandbox image x is not on this machine; pull it, or build it with `npm run build:image -- --provider codex`");
  assert.deepEqual(payloadCalls(h).at(-1), ["payload.need", "codex", `image-of-${origin.containerId}`, null], "a fork from now goes by the origin's container image");
  assert.equal(h.manager.snapshots(origin.id).length, 1, "no Snapshot is taken for a fork that cannot get its Agent");

  h.docker.payloads.needImpl = async (provider) => ({ provider, donor: "ghcr.io/talayolabs/sessionboxer-sandbox:test-codex", imageEnv: [] });
  h.docker.payloads.prepareImpl = async () => {
    throw new Error("Codex cannot be added to the fork: pull of ghcr.io/talayolabs/sessionboxer-sandbox:test-codex failed: no route to host");
  };
  const fork = await h.manager.fork(origin.id, forkReq({ snapshotId: snapshot.id, provider: "codex", conversation: "new" }));
  await settle();
  const after = h.db.getSession(fork.id);
  assert.deepEqual([after.status, after.error], ["error", "Codex cannot be added to the fork: pull of ghcr.io/talayolabs/sessionboxer-sandbox:test-codex failed: no route to host"]);
  assert.equal(h.docker.calls.some((c) => c[0] === "create"), false, "no Sandbox without its Agent");
});

test("commitSpecFor: every Agent the Sandbox carries has its credentials blanked; a legacy image (all Agents) blanks them all", async () => {
  const { commitSpecFor } = await import("../apps/control-plane/dist/snapshots.js");
  const legacy = sessionRow("l", { provider: "codex" });
  assert.deepEqual(commitSpecFor(legacy, "id", "tag"), { snapshotId: "id", tag: "tag", stripEnv: ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY", "WINDSURF_API_KEY"], providers: null });
  const codexOnly = sessionRow("c", { provider: "codex", image: { reference: "r", id: "i", providers: ["codex"], runtime: "1.5.0", payloads: [] } });
  assert.deepEqual(commitSpecFor(codexOnly, "id", "tag"), { snapshotId: "id", tag: "tag", stripEnv: [], providers: ["codex"] });
});

test("boot: sweeps the payload donor containers a previous Control Plane left behind", async () => {
  const h = makeManager();
  h.docker.containerState = "stopped";
  await h.manager.boot();
  assert.deepEqual(h.docker.calls.filter((c) => c[0] === "removeHelpers"), [["removeHelpers"]]);
});

test("Claude API credential (ADR-0090): pushed to connected Claude Sessions only, guest VMs reported, Daemons without the method tolerated", async () => {
  const h = makeManager({ claudeApi: { credentialCommand: "gw token" } });
  const claude = h.addSession({ id: "claude" });
  const codex = h.addSession({ id: "codex", provider: "codex" });
  const guest = h.addSession({ id: "guest" });
  const old = h.addSession({ id: "old" });
  h.addSession({ id: "offline" });
  const calls = [];
  const client = (id, result) => ({
    connected: true,
    close() {},
    async request(method, params) {
      calls.push([id, method, params]);
      if (result instanceof Error) throw result;
      return result;
    },
  });
  h.manager.clients.set(claude.id, client(claude.id, { applied: true }));
  h.manager.clients.set(codex.id, client(codex.id, { applied: true }));
  h.manager.clients.set(guest.id, client(guest.id, { applied: false }));
  h.manager.clients.set(old.id, client(old.id, new DaemonRpcError(DAEMON_ERROR_CODES.method_not_found, "no such method")));
  let minted = 0;
  h.manager.claudeApiCredential = async () => `tok-${++minted}`;
  await h.manager.pushClaudeApiCredentialToAll();
  assert.deepEqual(calls, [
    ["claude", DAEMON_METHODS.claudeApiCredentialSet, { credential: "tok-1" }],
    ["guest", DAEMON_METHODS.claudeApiCredentialSet, { credential: "tok-2" }],
    ["old", DAEMON_METHODS.claudeApiCredentialSet, { credential: "tok-3" }],
  ]);
  assert.ok(h.log.some((l) => l.includes("guest") && l.includes("guest VM")), h.log.join("\n"));
  assert.ok(!h.log.some((l) => l.includes("tok-")), "the credential never reaches the log");
  h.manager.claudeApiCredential = async () => {
    throw new Error("gateway helper exited 1");
  };
  await h.manager.pushClaudeApiCredentialToAll();
  assert.equal(calls.length, 3, "a failing command pushes nothing");
  assert.ok(h.log.some((l) => l.includes("claude api credential push claude failed") && l.includes("gateway helper exited 1")));
});

test("Claude API gateway switch (ADR-0090): pushed to connected Claude Sessions, leaving the gateway clears the login notice, an older Daemon refuses to leave", async () => {
  const h = makeManager({ claudeApi: { credentialCommand: "gw token", loginCommand: "gw login" } });
  const on = h.addSession({ id: "on" });
  const off = h.addSession({ id: "off" });
  const old = h.addSession({ id: "old" });
  const calls = [];
  const client = (id, result) => ({
    connected: true,
    close() {},
    async request(method, params) {
      calls.push([id, method, params]);
      if (result instanceof Error) throw result;
      return result;
    },
  });
  h.manager.clients.set(on.id, client(on.id, { applied: true }));
  h.manager.clients.set(off.id, client(off.id, { applied: false }));
  h.manager.clients.set(old.id, client(old.id, new DaemonRpcError(DAEMON_ERROR_CODES.method_not_found, "no such method")));
  h.manager.update(off.id, { settings: { ...h.manager.get(off.id).settings, claudeGateway: false }, claudeAuthFailed: true });
  h.manager.update(old.id, { settings: { ...h.manager.get(old.id).settings, claudeGateway: false } });
  h.manager.update(on.id, { claudeAuthFailed: true });
  await h.manager.pushClaudeGateway(on.id);
  await h.manager.pushClaudeGateway(off.id);
  await assert.rejects(() => h.manager.pushClaudeGateway(old.id), (e) => e instanceof HttpError && e.status === 502);
  assert.deepEqual(calls, [
    ["on", DAEMON_METHODS.claudeGatewaySet, { enabled: true }],
    ["off", DAEMON_METHODS.claudeGatewaySet, { enabled: false }],
    ["old", DAEMON_METHODS.claudeGatewaySet, { enabled: false }],
  ]);
  assert.equal(h.manager.get(on.id).claudeGatewayPending, false);
  assert.equal(h.manager.get(on.id).claudeAuthFailed, true, "staying on the gateway keeps the notice");
  assert.equal(h.manager.get(off.id).claudeGatewayPending, true, "the Agent was busy: applied after the turn");
  assert.equal(h.manager.get(off.id).claudeAuthFailed, false, "leaving the gateway clears the notice");
  h.manager.clearClaudeAuthFailed();
  assert.equal(h.manager.get(on.id).claudeAuthFailed, false);
});

test("claudeAuthFailed (ADR-0090): a 401 Messages call or an auth-looking agent_error sets it on a gateway Session, a call that gets through or a reply clears it, other events leave it", () => {
  const h = makeManager({ claudeApi: { credentialCommand: "gw token" } });
  const on = h.addSession({ id: "on" });
  const off = h.addSession({ id: "off" });
  h.manager.update(off.id, { settings: { ...h.manager.get(off.id).settings, claudeGateway: false } });
  const call = (status, path = "/v1/messages?beta=true") => ({
    type: "llm_call",
    call: { id: `c${status}`, ordinal: 1, kind: "side", method: "POST", path, model: "claude", status, error: null, startedAt: "2026-01-01T00:01:00.000Z", durationMs: 1, requestBytes: 1, responseBytes: 1 },
  });
  let seq = 0;
  const feed = (id, body) => h.manager.onDaemonEvent(id, { epoch: "e1", seq: ++seq, ts: "2026-01-01T00:01:00.000Z", body });
  feed(on.id, call(401, "/api/hello"));
  assert.equal(h.manager.get(on.id).claudeAuthFailed, false, "only Messages calls count");
  feed(on.id, call(401));
  assert.equal(h.manager.get(on.id).claudeAuthFailed, true);
  feed(on.id, { type: "status", status: "idle" });
  feed(on.id, { type: "turn_ended", stopReason: "end_turn" });
  feed(on.id, call(500));
  assert.equal(h.manager.get(on.id).claudeAuthFailed, true, "unrelated events keep the notice");
  feed(on.id, call(200));
  assert.equal(h.manager.get(on.id).claudeAuthFailed, false);
  feed(on.id, { type: "agent_error", message: "API Error: 401 Proxy token is invalid or expired" });
  assert.equal(h.manager.get(on.id).claudeAuthFailed, true);
  feed(on.id, { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hi" } } });
  assert.equal(h.manager.get(on.id).claudeAuthFailed, false);
  feed(on.id, { type: "agent_error", message: "Rate limit reached" });
  assert.equal(h.manager.get(on.id).claudeAuthFailed, false);
  feed(off.id, call(401));
  feed(off.id, { type: "agent_error", message: "Authentication required" });
  assert.equal(h.manager.get(off.id).claudeAuthFailed, false, "off the gateway the 401 is Anthropic's, not the gateway's");
});

test("revert to the start (REVERT_TO_START): an empty ACP session on a new branch off the first prompt; the old branch stays switchable", async () => {
  const h = makeManager();
  const { id } = h.addSession({ status: "idle" });
  const calls = [];
  let acp = "acp-root";
  h.manager.clients.set(id, {
    connected: true,
    close() {},
    async waitConnected() {
      return true;
    },
    async request(method, params) {
      calls.push([method, params]);
      if (method === DAEMON_METHODS.status) return { epoch: "e1", lastSeq: 0, acpSessionId: acp, turnActive: false, agentInfo: null, ready: true, error: null };
      if (method === DAEMON_METHODS.sessionNew) return { acpSessionId: (acp = "acp-new"), method: "new" };
      if (method === DAEMON_METHODS.sessionSwitch) return { acpSessionId: (acp = params.acpSessionId) };
      return {};
    },
  });
  await rejectsHttp(h.manager.revert(id, REVERT_TO_START), 409, "This is already the beginning of the conversation; just send the first message.");
  h.db.appendEvent(id, { type: "mcp_changed", servers: ["desktop"] });
  const first = h.db.appendEvent(id, { type: "user_prompt", text: "hi" });
  h.db.appendEvent(id, { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } } });
  h.db.appendEvent(id, { type: "turn_ended", stopReason: "end_turn" });

  const s = await h.manager.revert(id, REVERT_TO_START);
  assert.deepEqual(
    calls.map((c) => c[0]),
    [DAEMON_METHODS.status, DAEMON_METHODS.sessionNew],
    "no fork, no replay prompt",
  );
  const branch = s.branches.find((b) => b.id === s.activeBranchId);
  assert.deepEqual([branch.parentId, branch.forkedAtSeq, branch.method], [ROOT_BRANCH_ID, first.seq - 1, "new"]);
  assert.deepEqual(
    h.db.listEvents(id, 0, h.db.activeScope(id)).map((e) => e.body.type),
    ["mcp_changed"],
    "what came before the first prompt stays visible",
  );
  assert.equal(h.db.branchAcpSessionId(id, ROOT_BRANCH_ID), "acp-root");
  assert.equal(h.db.branchAcpSessionId(id, branch.id), "acp-new");
  await rejectsHttp(h.manager.revert(id, REVERT_TO_START), 409, "This is already the beginning of the conversation; just send the first message.");
  await rejectsHttp(h.manager.revert(id, first.seq), 400, "Revert points must be a turn boundary of the current branch.");

  const back = await h.manager.switchBranch(id, ROOT_BRANCH_ID);
  assert.equal(back.activeBranchId, ROOT_BRANCH_ID);
  assert.deepEqual(
    calls.find((c) => c[0] === DAEMON_METHODS.sessionSwitch),
    [DAEMON_METHODS.sessionSwitch, { acpSessionId: "acp-root" }],
  );
  assert.equal(h.db.listEvents(id, 0, h.db.activeScope(id)).filter((e) => e.body.type === "user_prompt").length, 1);
});

test("fresh fork recovers chat and repos from a session whose container is missing", async () => {
  const h = makeManager(READY);
  h.docker.containerState = "missing";
  const origin = h.addSession({
    id: "missing-origin",
    title: "Lost box",
    status: "error",
    error: "Sandbox container is missing",
    containerId: "gone-cid",
    repos: [
      {
        id: "r1",
        name: "repo",
        source: { type: "git", url: "https://example.com/org/repo.git", ref: "main" },
        status: "ready",
        error: null,
        git: null,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });
  h.db.appendEvent(origin.id, { type: "user_prompt", text: "Fix the login redirect" });
  h.db.appendEvent(origin.id, { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Checking auth.ts now." } } });
  h.db.appendEvent(origin.id, { type: "turn_ended", stopReason: "end_turn" });

  // Snapshot + fresh together is rejected.
  await rejectsHttp(h.manager.fork(origin.id, ForkSessionRequest.parse({ fresh: true, snapshotId: "s1" })), 400, "Choose either a snapshot or a fresh Sandbox, not both.");

  // Stub provision so the fresh fork finishes without Docker.
  const provisioned = [];
  h.manager.provision = async (session, _env, _res, opts) => {
    provisioned.push({ id: session.id, repos: session.repos.map((r) => ({ name: r.name, status: r.status })), image: opts?.image });
    h.db.updateSession(session.id, { status: "idle", containerId: "fresh-cid" });
  };

  const forked = await h.manager.fork(origin.id, ForkSessionRequest.parse({ fresh: true, conversation: "continue" }));
  await settle();

  assert.deepEqual(forked.workspaceSource, {
    type: "fork",
    sessionId: origin.id,
    snapshotId: null,
    label: "Lost box (fresh Sandbox)",
  });
  assert.equal(provisioned.length, 1);
  assert.equal(provisioned[0].image, undefined, "fresh fork starts from the provider image, not a snapshot");
  assert.deepEqual(provisioned[0].repos, [{ name: "repo", status: "pending" }], "repos are reset to pending for re-cloning");

  const events = h.db.listEvents(forked.id, 0, h.db.activeScope(forked.id));
  const forkMarker = events.find((e) => e.body.type === "forked");
  assert.ok(forkMarker);
  assert.equal(forkMarker.body.snapshotId, null);
  assert.equal(forkMarker.body.snapshotOrdinal, null);
  assert.equal(events.some((e) => e.body.type === "user_prompt" && e.body.text === "Fix the login redirect"), true, "origin transcript is copied");

  // First prompt receives the recovery note; second prompt does not.
  const promptCalls = [];
  h.manager.clients.set(forked.id, {
    connected: true,
    close() {},
    async waitConnected() {
      return true;
    },
    async request(method, params) {
      if (method === DAEMON_METHODS.prompt) {
        promptCalls.push(params);
        h.db.appendEvent(forked.id, { type: "user_prompt", text: params.text });
      }
      return {};
    },
  });
  await SessionManager.prototype.prompt.call(h.manager, forked.id, { text: "Continue from there" });
  assert.equal(promptCalls.length, 1);
  assert.match(promptCalls[0].note ?? "", /<recovered_conversation>/);
  assert.match(promptCalls[0].note ?? "", /Fix the login redirect/);
  assert.match(promptCalls[0].note ?? "", /Checking auth\.ts now\./);

  h.db.updateSession(forked.id, { status: "idle" });
  await SessionManager.prototype.prompt.call(h.manager, forked.id, { text: "Second turn" });
  assert.equal(promptCalls.length, 2);
  assert.equal(promptCalls[1].note, undefined, "recovery note is injected only on the first prompt");

  // Fresh fork with conversation: "new" does not copy the transcript.
  const freshNew = await h.manager.fork(origin.id, ForkSessionRequest.parse({ fresh: true, conversation: "new" }));
  await settle();
  const newEvents = h.db.listEvents(freshNew.id, 0, h.db.activeScope(freshNew.id));
  assert.equal(newEvents.some((e) => e.body.type === "user_prompt"), false);
});

test("rebuild replaces a missing container in place, preserves chat, re-seeds repos, and injects recovery note once", async () => {
  const h = makeManager(READY);
  h.docker.containerState = "missing";
  const s = h.addSession({
    id: "rebuild-missing",
    status: "error",
    error: "Sandbox container is missing",
    containerId: "gone-cid",
    repos: [
      {
        id: "r1",
        name: "app",
        source: { type: "git", url: "https://example.com/org/app.git", ref: "main" },
        status: "ready",
        error: null,
        git: null,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });
  h.db.appendEvent(s.id, { type: "user_prompt", text: "Deploy the staging worker" });
  h.db.appendEvent(s.id, { type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Built the image." } } });
  h.db.appendEvent(s.id, { type: "turn_ended", stopReason: "end_turn" });

  // Resume still refuses a missing container, pointing to rebuild/fork/delete.
  await rejectsHttp(h.manager.resume(s.id), 409, "Sandbox container is missing; rebuild the container, fork the session, or delete it.");

  let provisionedRepos = null;
  h.manager.provision = async (session) => {
    provisionedRepos = session.repos.map((r) => ({ name: r.name, status: r.status }));
    h.db.updateSession(session.id, { status: "idle", containerId: "rebuilt-cid", error: null });
  };

  const rebuilt = await h.manager.rebuild(s.id);
  assert.equal(rebuilt.status, "idle");
  assert.equal(rebuilt.containerId, "rebuilt-cid");
  assert.deepEqual(provisionedRepos, [{ name: "app", status: "pending" }]);

  const events = h.db.listEvents(s.id, 0, h.db.activeScope(s.id));
  assert.equal(events.some((e) => e.body.type === "sandbox_rebuilt" && e.body.fresh === true), true);
  assert.equal(events.some((e) => e.body.type === "user_prompt" && e.body.text === "Deploy the staging worker"), true);

  const promptCalls = [];
  h.manager.clients.set(s.id, {
    connected: true,
    close() {},
    async waitConnected() {
      return true;
    },
    async request(method, params) {
      if (method === DAEMON_METHODS.prompt) {
        promptCalls.push(params);
        h.db.appendEvent(s.id, { type: "user_prompt", text: params.text });
      }
      return {};
    },
  });
  await SessionManager.prototype.prompt.call(h.manager, s.id, { text: "Now run the smoke test" });
  assert.equal(promptCalls.length, 1);
  assert.match(promptCalls[0].note ?? "", /<recovered_conversation>/);
  assert.match(promptCalls[0].note ?? "", /Deploy the staging worker/);

  h.db.updateSession(s.id, { status: "idle" });
  await SessionManager.prototype.prompt.call(h.manager, s.id, { text: "Follow-up" });
  assert.equal(promptCalls[1].note, undefined);
});
