/* ── Closing the day ──────────────────────────────────────────────────
   Decides when a day is ready to close and what is left to settle in it.
   Reads display rows and the balances the accounting layer already
   computed; it never does its own balance math. The answers are written
   through the same actions as everywhere else (status change, payment,
   note), so there is no second path to a patient's money. */

import { SESSION_STATUS } from "../data/constants";
import { formatShortDate, moneyRowISO, rowISO, toISODate } from "./dates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session/patient/payment/note rows
type Row = any;

/** Yesterday can still be closed until this hour. */
const GRACE_HOUR = 14;

export interface CloseDay { iso: string; isToday: boolean; sessions: Row[] }

export type PaymentState =
  /** Nothing recorded today and the patient owes: ask. */
  | "ask"
  /** A payment dated that day is already in. */
  | "recorded"
  /** Balance is at zero or in favour: nothing to ask. */
  | "covered";

export interface CloseRow {
  session: Row;
  patient: Row | null;
  payment: PaymentState;
  /** Recorded that day (payment === "recorded"). */
  recorded: number;
  /** Suggested amount (payment === "ask"). */
  amount: number;
  hasNote: boolean;
}

function minutes(time: string | null | undefined): number {
  const [h, m] = (time || "0:0").split(":");
  return (Number(h) || 0) * 60 + (Number(m) || 0);
}

const isDone = (s: Row) => s.status === SESSION_STATUS.CANCELLED || s.status === SESSION_STATUS.CHARGED;

function sessionsOn(sessions: Row[], day: Date): Row[] {
  const short = formatShortDate(day);
  const iso = toISODate(day);
  return (sessions || [])
    .filter(s => s.date === short && rowISO(s) === iso)
    .sort((a, b) => minutes(a.time) - minutes(b.time));
}

/** The day waiting to be closed: today once its last session has ended,
    or yesterday until early afternoon. Null when there is nothing to do. */
export function dayToClose(sessions: Row[] | null | undefined, now: Date, closed: ReadonlySet<string>): CloseDay | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todays = sessionsOn(sessions || [], today);
  const pending = todays.filter(s => !isDone(s));
  const iso = toISODate(today);
  if (pending.length > 0 && !closed.has(iso)) {
    // Same hour the balance uses: a session counts one hour after it starts.
    const lastEnd = Math.max(...pending.map(s => minutes(s.time) + Math.max(60, Number(s.duration) || 60)));
    if (now.getHours() * 60 + now.getMinutes() >= lastEnd) return { iso, isToday: true, sessions: todays };
  }
  if (now.getHours() < GRACE_HOUR) {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const yIso = toISODate(y);
    const ys = sessionsOn(sessions || [], y);
    if (!closed.has(yIso) && ys.some(s => !isDone(s))) return { iso: yIso, isToday: false, sessions: ys };
  }
  return null;
}

/** One row per session still open to a decision, with what we already know. */
export function closeRows({ day, patients, payments, notes }: {
  day: CloseDay; patients: Row[]; payments: Row[]; notes: Row[];
}): CloseRow[] {
  const byId = new Map((patients || []).map(p => [p.id, p]));
  const recordedBy = new Map<string, number>();
  for (const p of payments || []) {
    if (p.patient_id && moneyRowISO(p) === day.iso) recordedBy.set(p.patient_id, (recordedBy.get(p.patient_id) || 0) + p.amount);
  }
  const noted = new Set((notes || []).map(n => n.session_id).filter(Boolean));
  // Two sessions the same day must not both ask for the full balance.
  const left = new Map<string, number>();
  return day.sessions.filter(s => !isDone(s)).map(session => {
    const patient = byId.get(session.patient_id) || null;
    const recorded = patient ? recordedBy.get(patient.id) || 0 : 0;
    let payment: PaymentState = "covered";
    let amount = 0;
    if (recorded > 0) payment = "recorded";
    else if (patient) {
      const owed = left.has(patient.id) ? left.get(patient.id)! : Math.max(0, patient.amountDue || 0);
      const rate = session.rate ?? patient.rate ?? 0;
      amount = Math.min(owed, rate);
      if (amount > 0) { payment = "ask"; left.set(patient.id, owed - amount); }
    }
    return { session, patient, payment, recorded, amount, hasNote: noted.has(session.id) };
  });
}

/** Nothing to ask means no card: everyone marked, settled and noted. */
export function needsClosing(rows: CloseRow[]): boolean {
  return rows.some(r => r.payment === "ask" || r.session._autoCompleted || r.session.status === SESSION_STATUS.SCHEDULED);
}

/** How this patient usually pays, for a sensible default. */
export function usualMethod(payments: Row[] | null | undefined, patientId: string | null | undefined): string | null {
  let best: Row = null;
  for (const p of payments || []) {
    if (p.patient_id !== patientId || !p.method) continue;
    if (!best || moneyRowISO(p) > moneyRowISO(best)) best = p;
  }
  return best?.method || null;
}

