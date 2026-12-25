/* ── The month in numbers ─────────────────────────────────────────────
   A summary to look back on, not an accounting screen. Income is
   payments by date and "held" is completed or auto-completed sessions,
   so both match Finanzas and the agenda. */

import { SESSION_STATUS, SESSION_TYPE } from "../data/constants";
import { moneyRowISO, rowISO } from "./dates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session/payment/patient rows
type Row = any;

export interface MonthRecap {
  year: number;
  /** 0–11 */
  month: number;
  sessions: number;
  hours: number;
  income: number;
  people: number;
  /** People whose first session on record falls in this month. */
  newPeople: number;
  /** Held ÷ (held + cancelled), 0–100. Null with fewer than 4 sessions. */
  attendance: number | null;
  /** Held sessions per weekday, Monday first. */
  byWeekday: number[];
  busiest: number | null;
  notes: number;
  /** Change against the month before; null when that month was empty. */
  sessionsDelta: number | null;
  incomeDelta: number | null;
  empty: boolean;
}

const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;
const held = (s: Row) => s.status === SESSION_STATUS.COMPLETED;

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const d = new Date(year, month + by, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function monthRecap({ sessions, payments, notes, year, month }: {
  sessions: Row[] | null | undefined;
  payments: Row[] | null | undefined;
  notes?: Row[] | null;
  year: number;
  month: number;
}): MonthRecap {
  const cur = key(year, month);
  const before = shiftMonth(year, month, -1);
  const prev = key(before.year, before.month);

  let count = 0, prevCount = 0, minutes = 0, missed = 0;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  const people = new Set<string>();
  const first = new Map<string, string>();
  const groupSlots = new Set<string>();
  for (const s of sessions || []) {
    const iso = rowISO(s);
    const ym = iso.slice(0, 7);
    if (held(s)) {
      const who = s.patient_id || s.patient;
      if (who && (!first.has(who) || iso < first.get(who)!)) first.set(who, iso);
    }
    if (ym !== cur && ym !== prev) continue;
    if (!held(s)) {
      // Charged = missed but paid for. It still wasn't a session held.
      if (ym === cur && (s.status === SESSION_STATUS.CANCELLED || s.status === SESSION_STATUS.CHARGED)) missed++;
      continue;
    }
    // A group hour is one session of work, however many people came.
    if (s.group_id) {
      const slot = `${s.group_id}|${iso}|${s.time}`;
      if (ym === cur) people.add(s.patient_id || s.patient);
      if (groupSlots.has(slot)) continue;
      groupSlots.add(slot);
    }
    if (ym === prev) { prevCount++; continue; }
    count++;
    minutes += Number(s.duration) || 60;
    byWeekday[(new Date(`${iso}T12:00:00`).getDay() + 6) % 7]++;
    if (s.session_type !== SESSION_TYPE.INTERVIEW || s.patient_id) people.add(s.patient_id || s.patient);
  }

  let income = 0, prevIncome = 0;
  for (const p of payments || []) {
    const ym = moneyRowISO(p).slice(0, 7);
    if (ym === cur) income += p.amount;
    else if (ym === prev) prevIncome += p.amount;
  }
  let written = 0;
  for (const n of notes || []) {
    if (!n.created_at) continue;
    const d = new Date(n.created_at);
    if (d.getFullYear() === year && d.getMonth() === month) written++;
  }

  const peak = Math.max(...byWeekday);
  const total = count + missed;
  return {
    year, month,
    sessions: count,
    hours: Math.round(minutes / 6) / 10,
    income,
    people: people.size,
    newPeople: [...people].filter(p => first.get(p)?.slice(0, 7) === cur).length,
    attendance: total >= 4 ? Math.round((count / total) * 100) : null,
    byWeekday,
    busiest: peak > 0 ? byWeekday.indexOf(peak) : null,
    notes: written,
    sessionsDelta: prevCount > 0 ? count - prevCount : null,
    incomeDelta: prevIncome > 0 ? income - prevIncome : null,
    empty: count === 0 && income === 0,
  };
}

/** The month to offer: last month during the first ten days, else none. */
export function recapToOffer(now: Date): { year: number; month: number } | null {
  return now.getDate() <= 10 ? shiftMonth(now.getFullYear(), now.getMonth(), -1) : null;
}
