/* ── What comes next ──────────────────────────────────────────────────
   Picks the one session worth showing first on Inicio, and how far away
   it is. Display only. */

import { SESSION_STATUS } from "../data/constants";
import { rowISO, toISODate } from "./dates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session rows
type Row = any;

/** Beyond this the agenda is the better place to look. */
const HORIZON_DAYS = 14;

export type NextPhase = "now" | "soon" | "today" | "tomorrow" | "later";

export interface NextSession {
  session: Row;
  start: Date;
  end: Date;
  phase: NextPhase;
  /** Whole minutes until it starts; 0 once it has. */
  minutes: number;
}

export function sessionSpan(s: Row): { start: Date; end: Date } {
  const [h = "0", m = "0"] = (s.time || "0:0").split(":");
  const start = new Date(`${rowISO(s)}T00:00:00`);
  start.setHours(Number(h) || 0, Number(m) || 0, 0, 0);
  return { start, end: new Date(start.getTime() + (Number(s.duration) || 60) * 60_000) };
}

export function findNextSession(sessions: Row[] | null | undefined, now: Date): NextSession | null {
  const from = toISODate(now);
  const limit = new Date(now);
  limit.setDate(limit.getDate() + HORIZON_DAYS);
  const to = toISODate(limit);
  let best: { session: Row; start: Date; end: Date } | null = null;
  for (const s of sessions || []) {
    // A long session keeps running after the balance counts it as taken.
    const running = s.status === SESSION_STATUS.COMPLETED && s._autoCompleted;
    if (s.status !== SESSION_STATUS.SCHEDULED && !running) continue;
    const iso = rowISO(s);
    if (iso < from || iso > to) continue;
    const span = sessionSpan(s);
    if (span.end <= now) continue;
    if (!best || span.start < best.start) best = { session: s, ...span };
  }
  if (!best) return null;
  const mins = Math.max(0, Math.ceil((best.start.getTime() - now.getTime()) / 60_000));
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const iso = toISODate(best.start);
  const phase: NextPhase = best.start <= now ? "now"
    : mins <= 90 ? "soon"
    : iso === from ? "today"
    : iso === toISODate(tomorrow) ? "tomorrow" : "later";
  return { ...best, phase, minutes: mins };
}

/** The latest note about a patient that can actually be read. While the
    notes are locked, encrypted rows hold ciphertext and are skipped. */
export function lastReadableNote(notes: Row[] | null | undefined, patientId: string | null | undefined, unlocked: boolean): Row | null {
  if (!patientId) return null;
  let best: Row = null;
  for (const n of notes || []) {
    if (n.patient_id !== patientId || (n.encrypted && !unlocked)) continue;
    if (!(n.content || "").trim() && !(n.title || "").trim()) continue;
    if (!best || (n.created_at || "") > (best.created_at || "")) best = n;
  }
  return best;
}

/** Note text without its formatting marks, on one line. */
export function notePreview(content: string | null | undefined, max = 140): string {
  const plain = (content || "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+]\s+(?:\[[ xX]\]\s*)?|\d+\.\s+|#{1,6}\s+|>\s?)/gm, "")
    .replace(/[*~`]|__/g, "")
    .replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[\s.,;:]+$/, "")}…`;
}
