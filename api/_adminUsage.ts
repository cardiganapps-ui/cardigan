/* Shared reads for the admin's per-user figures. */
import { dayKey } from "../src/utils/adminStats.js";
import type { UsageEvent } from "../src/utils/adminStats.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const PAGE = 1000;

/** Every row of a query. PostgREST silently stops at 1000, which would
 *  under-report any busy account. `build` must return a fresh query. */
export async function readAll(label: string, build: () => Row): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(`${label}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

export interface AppUsage {
  last: string | null;
  days: string[];
  devices?: { agent: string | null; last: string }[];
}

/** When each account opened the app (migration 088). Returns null while
 *  that function is missing, so the panel can say its dates are estimates
 *  instead of failing. */
export async function readAppUsage(svc: Row, uid: string | null = null): Promise<Record<string, AppUsage> | null> {
  const { data, error } = await svc.rpc("admin_app_usage", { p_uid: uid, p_days: 120 });
  if (!error) return data || {};
  if (error.code === "PGRST202" || error.code === "42883") return null;
  throw new Error(`admin_app_usage: ${error.message}`);
}

/** Everything the user saved, as dated events. Sessions from a recurring
 *  schedule and recurring expenses are created by the app when it opens,
 *  so they carry no `kind`. */
export async function readSaves(svc: Row, since: string, uid: string | null = null): Promise<(UsageEvent & { userId: string; at: string })[]> {
  const scoped = (q: Row) => (uid ? q.eq("user_id", uid) : q);
  const read = (table: string, columns: string, by = "created_at") => readAll(table, () =>
    scoped(svc.from(table).select(`id, user_id, ${columns}`)).gte(by, since));

  const [patients, sessions, payments, notes, versions, expenses, documents] = await Promise.all([
    read("patients", "created_at"),
    read("sessions", "created_at, is_recurring"),
    read("payments", "created_at"),
    read("notes", "updated_at", "updated_at"),
    read("note_versions", "created_at, note_id"),
    read("expenses", "created_at, recurring_id"),
    read("documents", "created_at, uploaded_by_user_id"),
  ]);

  const out: (UsageEvent & { userId: string; at: string })[] = [];
  const add = (r: Row, at: string, kind?: UsageEvent["kind"]) => out.push({ userId: r.user_id, at, day: dayKey(at), kind });
  for (const r of patients) add(r, r.created_at, "patients");
  for (const r of sessions) add(r, r.created_at, r.is_recurring ? undefined : "sessions");
  for (const r of payments) add(r, r.created_at, "payments");
  for (const r of expenses) add(r, r.created_at, r.recurring_id ? undefined : "expenses");
  // Patients can upload through their portal; that isn't the therapist.
  for (const r of documents) {
    if (!r.uploaded_by_user_id || r.uploaded_by_user_id === r.user_id) add(r, r.created_at, "documents");
  }
  // Autosave writes many versions: one note counts once per day.
  const seen = new Set<string>();
  for (const [r, noteId, at] of [
    ...notes.map((r: Row) => [r, r.id, r.updated_at]),
    ...versions.map((r: Row) => [r, r.note_id, r.created_at]),
  ] as [Row, string, string][]) {
    const key = `${noteId}|${dayKey(at)}`;
    if (!seen.has(key)) { seen.add(key); add(r, at, "notes"); }
    else out.push({ userId: r.user_id, at, day: dayKey(at) });
  }
  return out;
}

export function latest(...isos: (string | null | undefined)[]): string | null {
  let best = 0;
  for (const iso of isos) {
    const t = iso ? new Date(iso).getTime() : NaN;
    if (Number.isFinite(t) && t > best) best = t;
  }
  return best ? new Date(best).toISOString() : null;
}
