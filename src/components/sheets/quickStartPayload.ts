/* What the quick-start review screen checks and what it sends to
   createPatients. Kept apart from the sheet so the money- and
   schedule-shaped decisions have tests. */

import { SCHEDULING_MODE, DEFAULT_RECURRENCE_FREQUENCY } from "../../data/constants";
import { DAY_ORDER } from "../../data/seedData";
import { phoneDigits } from "../../utils/contact";
import { nameKey, type ImportSlot, type ImportedPatient } from "../../utils/patientImport";
import { toISODate } from "../../utils/dates";

export interface DraftRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  /** Digits, or "" to use the shared price. */
  rate: string;
  slots: ImportSlot[];
  frequency: string;
}

export interface DraftDefaults { rate: string; duration: string; modality: string }

export type DraftIssue = "name" | "exists" | "repeated" | "time" | "rate";

export function toDraft(p: ImportedPatient, id: string): DraftRow {
  return { id, name: p.name, phone: p.phone, email: p.email, rate: p.rate == null ? "" : String(p.rate), slots: p.slots, frequency: p.frequency || DEFAULT_RECURRENCE_FREQUENCY };
}

/** What stops each row from being saved. Rows without an entry are ready. */
export function draftIssues(rows: DraftRow[], defaults: DraftDefaults, existingNames: string[]): Map<string, DraftIssue> {
  const issues = new Map<string, DraftIssue>();
  const taken = new Set(existingNames.map(nameKey));
  const seen = new Set<string>();
  for (const r of rows) {
    const k = nameKey(r.name);
    if (!k) issues.set(r.id, "name");
    else if (taken.has(k)) issues.set(r.id, "exists");
    else if (seen.has(k)) issues.set(r.id, "repeated");
    else if (r.slots.some(s => !/^\d{2}:\d{2}$/.test(s.time))) issues.set(r.id, "time");
    else if (r.rate === "" && defaults.rate === "") issues.set(r.id, "rate");
    seen.add(k);
  }
  return issues;
}

/** Rows that share an hour with someone else: worth a look, never blocked,
    because alternating weeks and joint sessions are real. */
export function draftOverlaps(rows: DraftRow[], sessions: { status?: string | null; day?: string | null; time?: string | null; patient?: string | null }[]): Map<string, string> {
  const owner = new Map<string, { id: string; name: string }>();
  for (const s of sessions) {
    if (s.status === "scheduled" && s.day && s.time) owner.set(`${s.day}|${s.time}`, { id: "", name: s.patient || "" });
  }
  const clash = new Map<string, string>();
  for (const r of rows) for (const s of r.slots) {
    if (!s.time) continue;
    const k = `${s.day}|${s.time}`;
    const other = owner.get(k);
    if (other && other.id !== r.id) clash.set(r.id, other.name);
    else owner.set(k, { id: r.id, name: r.name });
  }
  return clash;
}

/** First day to book. A slot whose hour has already gone by today starts
    next week: booking it today would create a session that never took
    place and charge for it. */
export function firstDay(slots: ImportSlot[], now: Date): string {
  const today = DAY_ORDER[(now.getDay() + 6) % 7];
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const gone = slots.some(s => s.day === today && s.time <= clock);
  const from = new Date(now);
  if (gone) from.setDate(from.getDate() + 1);
  return toISODate(from);
}

export function draftPayload(r: DraftRow, defaults: DraftDefaults, now: Date) {
  const recurring = r.slots.length > 0;
  return {
    name: r.name.trim(),
    rate: Number(r.rate !== "" ? r.rate : defaults.rate) || 0,
    phone: phoneDigits(r.phone),
    email: r.email.trim(),
    // No weekly hour means "booked visit by visit", which leaves the
    // agenda alone. The hour can be set later from their file.
    schedulingMode: recurring ? SCHEDULING_MODE.RECURRING : SCHEDULING_MODE.EPISODIC,
    recurring,
    schedules: r.slots.map(s => ({ day: s.day, time: s.time, duration: Number(defaults.duration) || 60, modality: defaults.modality, frequency: r.frequency })),
    startDate: recurring ? firstDay(r.slots, now) : undefined,
  };
}
