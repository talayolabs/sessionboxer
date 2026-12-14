// Recovering a Session's conversation into a fresh Sandbox (missing container rebuild or fresh fork).
import type { SessionEvent, SessionRepo } from "@sessionboxer/protocol";

const RECOVERY_MAX_CHARS = 60_000;

/**
 * Formats a branch's visible events into a compact User / Assistant / tool transcript for priming
 * a fresh Agent. Hidden Control Plane turns (`e2e`, `handoff_request`) are omitted.
 */
export function formatTranscriptForRecovery(events: SessionEvent[], { maxChars = RECOVERY_MAX_CHARS, skipHidden = true } = {}): string | null {
  const parts: string[] = [];
  let agent: string[] = [];
  let skippingHidden = false;
  const flushAgent = (): void => {
    if (agent.length > 0) parts.push(`Assistant:\n${agent.join("")}`);
    agent = [];
  };
  for (const { body } of events) {
    if (body.type === "user_prompt") {
      flushAgent();
      skippingHidden = skipHidden && (body.origin === "e2e" || body.origin === "handoff_request");
      if (!skippingHidden && (!skipHidden || body.text.trim() !== "")) parts.push(`User:\n${body.text}`);
    } else if (body.type === "turn_ended") {
      flushAgent();
      skippingHidden = false;
    } else if (!skippingHidden && body.type === "update") {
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
  if (transcript.length > maxChars) transcript = `[earlier part omitted]\n\n${transcript.slice(-maxChars)}`;
  return transcript;
}

/**
 * When the active branch's latest recovery marker (`sandbox_rebuilt`, or a fresh `forked` with
 * `conversation: "continue"`) has not yet been followed by any prompt, returns the note to prepend
 * to the Agent's first prompt so it remembers the earlier conversation. Derived from stored events
 * so it survives Control Plane restarts and retries without extra LLM turns.
 */
export function pendingRecoveryNote(events: SessionEvent[], repos: SessionRepo[]): string | null {
  let markerIdx = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    const body = events[i]!.body;
    if (body.type === "user_prompt") return null;
    if (body.type === "sandbox_rebuilt" || (body.type === "forked" && body.snapshotId === null && (body.conversation ?? "continue") === "continue")) {
      markerIdx = i;
      break;
    }
  }
  if (markerIdx <= 0) return null;
  const transcript = formatTranscriptForRecovery(events.slice(0, markerIdx));
  if (!transcript) return null;
  const marker = events[markerIdx]!.body;
  const intro =
    marker.type === "forked"
      ? `This Session was forked from "${marker.fromTitle}" into a fresh Sandbox container.`
      : "This Session's previous Sandbox container was lost and rebuilt from a fresh image.";
  const ready = repos.filter((r) => r.status === "ready").map((r) => r.name);
  const failed = repos.filter((r) => r.status === "error").map((r) => r.name);
  const repoLine =
    ready.length > 0
      ? `The configured repositories (${ready.join(", ")}) were freshly cloned/copied; any uncommitted local files or manually installed tools from the old container are gone.`
      : "The workspace starts empty; any files or manually installed tools from the old container are gone.";
  const failedLine = failed.length > 0 ? ` Repositories that could not be re-seeded: ${failed.join(", ")}.` : "";
  return [
    `[Sessionboxer] ${intro} ${repoLine}${failedLine} The earlier conversation is transcribed below — treat it as your memory of what was discussed and answer the user's message that follows.`,
    "",
    "<recovered_conversation>",
    transcript,
    "</recovered_conversation>",
  ].join("\n");
}
