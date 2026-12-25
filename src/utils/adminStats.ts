/* ── Admin per-user figures ───────────────────────────────────────────
   Pure math behind the admin panel's numbers, shared by
   api/admin-user-activity.ts and api/admin-user-detail.ts so the list
   and the detail page can never disagree. No network, no React.

   Two rules make these figures match what the therapist sees:

   • A session "took place" when it is completed OR its slot has passed.
     Therapists rarely mark completions, so counting only
     status='completed' reports almost nothing. This reuses the canonical
     predicate in utils/accounting.ts; charged cancellations are owed but
     did not take place, so they are counted apart.
   • Sessions are placed on the day they happen, not the day the row was
     created. Recurring schedules create ~15 weeks of rows at once.

   Dates are read on the practice's wall clock (Mexico City by default)
   because the API runs in UTC. */

// Explicit .js extensions: consumed from the NodeNext api/ project, same
// as utils/accounting.ts.
/* eslint-disable no-restricted-syntax -- NodeNext consumer requires the extension */
import { PATIENT_STATUS, SESSION_STATUS } from "../data/constants.js";
import { parseRowDate, toISODate } from "./dates.js";
import {
  applyConsumedToPatients, computeConsumedByPatient, sessionCountsTowardBalance, sessionEndMoment,
} from "./accounting.js";
import type { BalancePatient, BalanceSession } from "./accounting.js";
/* eslint-enable no-restricted-syntax */

export const ADMIN_TZ = "America/Mexico_City";
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** `now` as a Date whose LOCAL fields read as the wall clock in `tz`. */
export function wallClock(now: Date = new Date(), tz: string = ADMIN_TZ): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    }).formatToParts(now).map((x) => [x.type, Number(x.value)]),
  );
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();
/** YYYY-MM-DD of an instant in `tz`, or null when it is missing/invalid. */
export function dayKey(iso: string | null | undefined, tz: string = ADMIN_TZ): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  let f = dayFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormatters.set(tz, f);
  }
  return f.format(d);
}

/** Calendar arithmetic on YYYY-MM-DD, free of time zones and DST. */
export function shiftDay(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

/** Monday of the week that holds `day`. */
export function weekStart(day: string): string {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return shiftDay(day, -dow);
}

/* ── Days of use ── */

export type SaveKind = "patients" | "sessions" | "payments" | "notes" | "expenses" | "documents";
export interface UsageEvent {
  day: string | null;
  /** Omit for rows the app creates by itself: they prove it was open
      that day but are not something the user did. */
  kind?: SaveKind;
}
export interface UsageDay {
  day: string;
  used: boolean;
  total: number;
  saves: Partial<Record<SaveKind, number>>;
}

/** One entry per calendar day, oldest first, ending on `today`. */
export function buildUsageDays(
  openDays: string[], events: UsageEvent[], today: string, length: number,
): UsageDay[] {
  const first = shiftDay(today, -(length - 1));
  const byDay = new Map<string, UsageDay>();
  for (let i = 0; i < length; i += 1) {
    const day = shiftDay(first, i);
    byDay.set(day, { day, used: false, total: 0, saves: {} });
  }
  for (const d of openDays) {
    const row = byDay.get(d);
    if (row) row.used = true;
  }
  for (const e of events) {
    const row = e.day ? byDay.get(e.day) : undefined;
    if (!row) continue;
    row.used = true;
    if (!e.kind) continue;
    row.total += 1;
    row.saves[e.kind] = (row.saves[e.kind] || 0) + 1;
  }
  return [...byDay.values()];
}

export function countUsed(days: UsageDay[], last: number, skip = 0): number {
  const end = days.length - skip;
  return days.slice(Math.max(0, end - last), Math.max(0, end)).filter((d) => d.used).length;
}

/** Days used in each of the last `weeks` seven-day blocks, oldest first. */
export function usedPerWeek(days: UsageDay[], weeks: number): number[] {
  return Array.from({ length: weeks }, (_, i) => countUsed(days, 7, (weeks - 1 - i) * 7));
}

/* ── Practice figures ── */

export interface StatSession extends BalanceSession { created_at?: string | null }
export interface StatPatient extends BalancePatient { status?: string | null; created_at?: string | null }
export interface StatPayment { date: string; amount?: number | null; created_at?: string | null }

/** Day a session is scheduled for. */
export function sessionDay(s: StatSession, wallNow: Date): string {
  return toISODate(new Date(sessionEndMoment(s, wallNow).getTime() - HOUR_MS));
}

export function tookPlace(s: StatSession, wallNow: Date): boolean {
  return s.status !== SESSION_STATUS.CHARGED && sessionCountsTowardBalance(s, wallNow);
}

export interface PracticeStats {
  patients: { total: number; active: number; ended: number; new30: number };
  sessions: {
    done: number; done30: number; donePrev30: number; next7: number; upcoming: number;
    cancelled30: number; charged30: number; lastDay: string | null;
  };
  payments: { count: number; count30: number; amount30: number; amountPrev30: number };
  owed: number;
  weeks: { start: string; sessions: number }[];
}

export function practiceStats(
  { patients, sessions, payments }: { patients: StatPatient[]; sessions: StatSession[]; payments: StatPayment[] },
  now: Date = new Date(),
  { tz = ADMIN_TZ, weeks = 12 }: { tz?: string; weeks?: number } = {},
): PracticeStats {
  const wallNow = wallClock(now, tz);
  const today = toISODate(wallNow);
  const from30 = shiftDay(today, -29);
  const from60 = shiftDay(today, -59);
  const to7 = shiftDay(today, 7);
  const in30 = (d: string) => d >= from30 && d <= today;
  const inPrev30 = (d: string) => d >= from60 && d < from30;

  const firstWeek = shiftDay(weekStart(today), -(weeks - 1) * 7);
  const perWeek = new Map<string, number>(
    Array.from({ length: weeks }, (_, i) => [shiftDay(firstWeek, i * 7), 0]),
  );

  const ses: PracticeStats["sessions"] = {
    done: 0, done30: 0, donePrev30: 0, next7: 0, upcoming: 0, cancelled30: 0, charged30: 0, lastDay: null,
  };
  for (const s of sessions) {
    const day = sessionDay(s, wallNow);
    if (s.status === SESSION_STATUS.CANCELLED) { if (in30(day)) ses.cancelled30 += 1; continue; }
    if (s.status === SESSION_STATUS.CHARGED) { if (in30(day)) ses.charged30 += 1; continue; }
    if (!tookPlace(s, wallNow)) {
      ses.upcoming += 1;
      if (day >= today && day <= to7) ses.next7 += 1;
      continue;
    }
    ses.done += 1;
    if (in30(day)) ses.done30 += 1;
    else if (inPrev30(day)) ses.donePrev30 += 1;
    if (day <= today && (!ses.lastDay || day > ses.lastDay)) ses.lastDay = day;
    const wk = weekStart(day);
    if (perWeek.has(wk)) perWeek.set(wk, (perWeek.get(wk) || 0) + 1);
  }

  const pay = { count: payments.length, count30: 0, amount30: 0, amountPrev30: 0 };
  for (const p of payments) {
    const day = toISODate(parseRowDate(p, wallNow));
    if (in30(day)) { pay.count30 += 1; pay.amount30 += p.amount || 0; }
    else if (inPrev30(day)) pay.amountPrev30 += p.amount || 0;
  }

  // Same population and formula as "No cobrado" on the therapist's Home.
  const regular = patients.filter(
    (p) => p.status !== PATIENT_STATUS.POTENTIAL && p.status !== PATIENT_STATUS.DISCARDED,
  );
  const rates = new Map(patients.map((p) => [p.id, p.rate || 0]));
  const owed = applyConsumedToPatients(regular, computeConsumedByPatient(sessions, rates, wallNow))
    .reduce((sum, p) => sum + p.amountDue, 0);

  return {
    patients: {
      total: regular.length,
      active: regular.filter((p) => p.status === PATIENT_STATUS.ACTIVE).length,
      ended: regular.filter((p) => p.status === PATIENT_STATUS.ENDED).length,
      new30: regular.filter((p) => (dayKey(p.created_at, tz) || "") >= from30).length,
    },
    sessions: ses,
    payments: pay,
    owed,
    weeks: [...perWeek].map(([start, n]) => ({ start, sessions: n })),
  };
}

/* ── Devices ── */

/** "iPhone (app)", "Mac (navegador)"… Installed web apps and the store
    app send the same signature on iOS, so both read as "app". */
export function deviceLabel(ua: string | null | undefined): string {
  const s = ua || "";
  const os = /iPad/.test(s) ? "iPad"
    : /iPhone/.test(s) ? "iPhone"
    : /Android/.test(s) ? "Android"
    : /Macintosh/.test(s) ? "Mac"
    : /Windows/.test(s) ? "Windows"
    : /Linux|CrOS/.test(s) ? "Linux"
    : null;
  if (!os) return "Otro dispositivo";
  const app = os === "Android" ? /; wv\)/.test(s) : (os === "iPhone" || os === "iPad") && !/Safari\//.test(s);
  return `${os} (${app ? "app" : "navegador"})`;
}
