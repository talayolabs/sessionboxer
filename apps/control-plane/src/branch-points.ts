// Where "Revert to here" cuts the conversation, and how the Agent's memory is rewound to it.
import { DAEMON_METHODS, REVERT_TO_START, type DaemonSessionForkParams, type SessionEvent } from "@sessionboxer/protocol";
import { HttpError } from "./http-error.js";

/** Longest transcript handed to an Agent that cannot fork (the tail is kept). */
const REPLAY_MAX_CHARS = 60_000;

/** The new branch's fork point on `branchId`, and the conversation it keeps (`null`: none, it starts from the beginning). */
export interface RevertPoint {
  branchId: string;
  seq: number;
  kept: SessionEvent[] | null;
}

/**
 * Checks a revert target against the active branch's events (`visible`, in seq order): a `turn_ended`
 * of it, or `REVERT_TO_START` (right before the first prompt); either way something must follow it.
 */
export function revertPoint(visible: SessionEvent[], seq: number): RevertPoint {
  let point: { branchId: string; seq: number };
  if (seq === REVERT_TO_START) {
    const first = visible.find((e) => e.body.type === "user_prompt");
    if (!first) throw new HttpError(409, "This is already the beginning of the conversation; just send the first message.");
    point = { branchId: first.branchId, seq: first.seq - 1 };
  } else {
    const target = visible.find((e) => e.seq === seq);
    if (target?.body.type !== "turn_ended") throw new HttpError(400, "Revert points must be a turn boundary of the current branch.");
    point = { branchId: target.branchId, seq };
  }
  if (!visible.some((e) => e.seq > point.seq && isConversational(e))) {
    throw new HttpError(409, "This is already the end of the conversation; just send the next message.");
  }
  return { ...point, kept: seq === REVERT_TO_START ? null : visible.filter((e) => e.seq <= point.seq) };
}

/** The Daemon RPC that rewinds the Agent to `point`: a fork (or replay) of what is kept, or an empty session. */
export function rewindCall(point: RevertPoint): { method: string; params: DaemonSessionForkParams | Record<string, never> } {
  if (!point.kept) return { method: DAEMON_METHODS.sessionNew, params: {} };
  return { method: DAEMON_METHODS.sessionFork, params: { messageId: lastAssistantMessageId(point.kept), replay: replayPrompt(point.kept) } };
}

/** Something was said or done (not status/usage/title bookkeeping). */
function isConversational({ body }: SessionEvent): boolean {
  if (body.type === "user_prompt") return true;
  if (body.type !== "update") return false;
  switch (body.update.sessionUpdate) {
    case "user_message_chunk":
    case "agent_message_chunk":
    case "agent_thought_chunk":
    case "tool_call":
    case "tool_call_update":
    case "plan":
      return true;
    default:
      return false;
  }
}

/** `messageId` of the last assistant message in the transcript prefix: where an ACP point-fork cuts. */
function lastAssistantMessageId(events: SessionEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const body = events[i]?.body;
    if (body?.type === "update" && body.update.sessionUpdate === "agent_message_chunk" && body.update.messageId) {
      return body.update.messageId;
    }
  }
  return null;
}

/** The transcript prefix as one prompt that primes a fresh Agent session (Providers without `session/fork`). */
function replayPrompt(events: SessionEvent[]): string | null {
  const parts: string[] = [];
  let agent: string[] = [];
  const flushAgent = (): void => {
    if (agent.length > 0) parts.push(`Assistant:\n${agent.join("")}`);
    agent = [];
  };
  for (const { body } of events) {
    if (body.type === "user_prompt") {
      flushAgent();
      parts.push(`User:\n${body.text}`);
    } else if (body.type === "update") {
      const u = body.update;
      if (u.sessionUpdate === "agent_message_chunk" && u.content.type === "text") agent.push(u.content.text);
      else if (u.sessionUpdate === "tool_call") {
        flushAgent();
        parts.push(`[Assistant used a tool: ${u.title}]`);
      }
    }
  }
  flushAgent();
  if (parts.length === 0) return null;
  let transcript = parts.join("\n\n");
  if (transcript.length > REPLAY_MAX_CHARS) transcript = `[earlier part omitted]\n\n${transcript.slice(-REPLAY_MAX_CHARS)}`;
  return (
    "We are resuming an earlier conversation between you (Assistant) and the user, transcribed below. " +
    "Treat it as your own memory of what was said and done; the files in the workspace are in the state that conversation left them. " +
    'Do not repeat or redo any of it now: reply with exactly "OK" and wait for the user\'s next message.\n\n' +
    transcript
  );
}
