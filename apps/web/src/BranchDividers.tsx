// The transcript's branch points: turn dividers and the start of the conversation, with "Revert to here" and branch switches.
import { useMemo, type ReactNode } from "react";
import { branchScope, type Branch } from "@sessionboxer/protocol";
import { formatTime } from "./format";
import type { TranscriptItem } from "./transcript-model";

export interface BranchActions {
  onRevert: (seq: number) => void;
  onSwitch: (branchId: string) => void;
}

/** Conversation branches as seen from the active one, for the turn dividers. */
export interface BranchView {
  branches: Branch[];
  activeBranchId: string;
  /** Branches that fork off at (branchId, seq) of the visible transcript. */
  forksAt: (branchId: string, seq: number) => Branch[];
  /** The ancestor whose own continuation resumes past (branchId, seq), if this is where the active lineage left it. */
  leftAt: (branchId: string, seq: number) => Branch | null;
  /** Idle, live Session: branching allowed right now. */
  canBranch: boolean;
  busy: boolean;
}

export function useBranchView(branches: Branch[], activeBranchId: string, canBranch: boolean, busy: boolean): BranchView {
  return useMemo(() => {
    const scope = branchScope(branches, activeBranchId);
    return {
      branches,
      activeBranchId,
      forksAt: (branchId, seq) => branches.filter((b) => b.parentId === branchId && b.forkedAtSeq === seq && b.id !== activeBranchId),
      leftAt: (branchId, seq) => {
        if (branchId === activeBranchId) return null;
        const entry = scope.find((s) => s.branchId === branchId);
        if (!entry || entry.uptoSeq !== seq) return null;
        return branches.find((b) => b.id === branchId) ?? null;
      },
      canBranch,
      busy,
    };
  }, [branches, activeBranchId, canBranch, busy]);
}

/** Adds the start divider to a branch started over from the beginning that has no prompt yet, so its parent stays one click away. */
export function withStartDivider(items: TranscriptItem[], branches: Branch[], activeBranchId: string): TranscriptItem[] {
  const active = branches.find((b) => b.id === activeBranchId);
  if (active?.method !== "new" || active.parentId === null || active.forkedAtSeq === null || items.some((i) => i.kind === "start")) return items;
  return [...items, { kind: "start", key: "start", seq: active.forkedAtSeq, branchId: active.parentId, tail: true }];
}

const REVERT_TITLES = {
  turn: "Continue the conversation from here; what follows is kept as a branch you can switch back to",
  start: "Start the conversation over with no context; what follows is kept as a branch you can switch back to",
};

const METHOD_LABELS: Record<NonNullable<Branch["method"]>, string> = { fork: "forked", replay: "replayed", new: "started over" };

/** A point of the transcript a branch can leave from: `revertSeq` is what "Revert to here" sends for it. */
export function BranchDivider({
  point,
  revertSeq,
  view,
  actions,
  children,
}: {
  point: { branchId: string; seq: number; tail: boolean; kind: string };
  revertSeq: number;
  view: BranchView;
  actions: BranchActions;
  children: ReactNode;
}) {
  const forks = view.forksAt(point.branchId, point.seq);
  const left = view.leftAt(point.branchId, point.seq);
  const disabled = !view.canBranch || view.busy;
  const why = view.busy ? "Switching branch…" : view.canBranch ? undefined : "Wait for the Agent to finish (needs a running, idle Session)";
  return (
    <div className={`turn-divider${point.tail ? " turn-divider-tail" : ""}`} data-branch={point.branchId} data-seq={point.seq}>
      <span className="turn-divider-line" />
      {children}
      {!point.tail && (
        <button
          type="button"
          className="small"
          disabled={disabled}
          title={why ?? (point.kind === "start" ? REVERT_TITLES.start : REVERT_TITLES.turn)}
          onClick={() => actions.onRevert(revertSeq)}
        >
          {"\u21B6"} Revert to here
        </button>
      )}
      {left && (
        <button
          type="button"
          className="small"
          disabled={disabled}
          title={why ?? `Back to how the conversation went on in "${left.name}"`}
          onClick={() => actions.onSwitch(left.id)}
        >
          {"\u21AA"} Continue on {left.name}
        </button>
      )}
      {forks.map((b) => (
        <button
          key={b.id}
          type="button"
          className="small"
          disabled={disabled}
          title={why ?? `Switch to "${b.name}" (${b.method ? METHOD_LABELS[b.method] : "branched"} from this point ${formatTime(b.createdAt)})`}
          onClick={() => actions.onSwitch(b.id)}
        >
          {"\u2387"} {b.name}
        </button>
      ))}
      <span className="turn-divider-line" />
    </div>
  );
}
