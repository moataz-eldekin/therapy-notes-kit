import { blockingIssues } from "./checks";
import type { TherapySession } from "./types";

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min ${r} s` : `${r} s`;
}

export function formatMoney(n: number): string {
  return n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}

export type SessionStatus = "new" | "working" | "review" | "ready" | "signed" | "error";

export function sessionStatus(d: Pick<TherapySession, "draft" | "signed">): SessionStatus {
  if (d.signed) return "signed";
  if (d.draft.status === "running") return "working";
  if (d.draft.status === "error") return "error";
  const r = d.draft.result;
  if (!r) return "new";
  return blockingIssues(r.issues).length ? "review" : "ready";
}

export const STATUS_LABELS: Record<SessionStatus, string> = {
  new: "No note yet",
  working: "Writing the note",
  review: "Note needs review",
  ready: "Ready to sign",
  signed: "Signed",
  error: "Needs attention",
};

/** Total Sully cost of a session, from the recorded calls. */
export function totalCost(d: Pick<TherapySession, "calls">): number {
  return d.calls.reduce((n, c) => n + (c.cost ?? 0), 0);
}
