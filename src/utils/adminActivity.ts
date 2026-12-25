/* ── Admin activity helpers ───────────────────────────────────────────
   Pure logic behind the admin panel's "is this account alive?" view.
   No network, no React, so the thresholds are unit-tested.

   "Last active" is the last time the account opened the app (migration
   088), or the last thing it saved if that is later. Never the sign-in
   date alone: people stay signed in for months, so it goes stale. */

export type UserStatus = "active" | "at_risk" | "inactive" | "not_activated";

/** Practices run on a weekly or biweekly rhythm, so two quiet weeks is
 *  the first sign of trouble and a full month is a lost habit. */
export const ACTIVE_DAYS = 14;
export const AT_RISK_DAYS = 30;

const DAY_MS = 86_400_000;

export interface ActivityAccount {
  userId: string;
  /** Every patient ever added; decides whether the account activated. */
  patientCount?: number;
  patientsActive?: number;
  firstSeen?: string | null;
  lastActiveAt?: string | null;
  accountType?: string;
  blocked?: boolean;
  status?: UserStatus | null;
}

/** Whole days since `iso`, or null when it is missing or invalid. */
export function daysSince(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / DAY_MS));
}

export function userStatus(
  account: Pick<ActivityAccount, "patientCount" | "lastActiveAt" | "accountType">,
  now: number = Date.now(),
): UserStatus | null {
  // Patient logins belong to a therapist's practice; retention doesn't apply.
  if (account.accountType === "patient") return null;
  if (!account.patientCount) return "not_activated";
  const days = daysSince(account.lastActiveAt, now);
  if (days == null) return "inactive";
  if (days <= ACTIVE_DAYS) return "active";
  if (days <= AT_RISK_DAYS) return "at_risk";
  return "inactive";
}

export interface CohortRow {
  month: string; // YYYY-MM
  signups: number;
  activated: number;
  active: number;
}

/** Signups per month → how many added a patient → how many are active now.
 *  Newest month first. */
export function buildCohorts(accounts: ActivityAccount[]): CohortRow[] {
  const byMonth = new Map<string, CohortRow>();
  for (const a of accounts) {
    if (a.accountType === "patient" || !a.firstSeen) continue;
    const d = new Date(a.firstSeen);
    if (Number.isNaN(d.getTime())) continue;
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const row = byMonth.get(month) || { month, signups: 0, activated: 0, active: 0 };
    row.signups += 1;
    if ((a.patientCount || 0) > 0) row.activated += 1;
    if (a.status === "active") row.active += 1;
    byMonth.set(month, row);
  }
  return [...byMonth.values()].sort((x, y) => y.month.localeCompare(x.month));
}

export function countByStatus(accounts: ActivityAccount[]): Record<UserStatus, number> {
  const out: Record<UserStatus, number> = { active: 0, at_risk: 0, inactive: 0, not_activated: 0 };
  for (const a of accounts) if (a.status) out[a.status] += 1;
  return out;
}

/** Who is worth a personal message today: established users going quiet
 *  first (largest practice first), then recent signups who never added a
 *  patient. Old never-activated accounts are left out on purpose. */
export function pickContactList<T extends ActivityAccount>(
  accounts: T[],
  { excludeId = null, limit = 8, now = Date.now() }: { excludeId?: string | null; limit?: number; now?: number } = {},
): T[] {
  const pool = accounts.filter((a) => a.userId !== excludeId && !a.blocked);
  const atRisk = pool
    .filter((a) => a.status === "at_risk")
    .sort((a, b) => (b.patientCount || 0) - (a.patientCount || 0));
  const stuck = pool
    .filter((a) => {
      if (a.status !== "not_activated") return false;
      const d = daysSince(a.firstSeen, now);
      return d != null && d >= 1 && d <= 45;
    })
    .sort((a, b) => (b.firstSeen || "").localeCompare(a.firstSeen || ""));
  return [...atRisk, ...stuck].slice(0, limit);
}

/** Calendar days between `iso` and now, on the reader's clock: 11 pm
 *  yesterday is "ayer" at 8 am, not "hoy". */
function calendarDays(iso: string, now: number): number {
  const midnight = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.max(0, Math.round((midnight(now) - midnight(new Date(iso).getTime())) / DAY_MS));
}

/** "hoy" / "ayer" / "hace 5 días" / "hace 3 meses" */
export function relativeDays(iso: string | null | undefined, now: number = Date.now()): string {
  if (daysSince(iso, now) == null) return "—";
  const d = calendarDays(iso as string, now);
  if (d === 0) return "hoy";
  if (d === 1) return "ayer";
  if (d < 60) return `hace ${d} días`;
  const months = Math.floor(d / 30);
  if (months < 24) return `hace ${months} meses`;
  return `hace ${Math.floor(d / 365)} años`;
}

/** relativeDays plus the time while it still matters: "hoy, 8:12". */
export function lastSeen(iso: string | null | undefined, now: number = Date.now()): string {
  const rel = relativeDays(iso, now);
  if (rel !== "hoy" && rel !== "ayer") return rel;
  const at = new Date(iso as string);
  return `${rel}, ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
}

/** "3 más que los 30 días previos" for a KPI's second line. */
export function vsPrevious(current: number, previous: number): string {
  const diff = current - previous;
  if (diff === 0) return "igual que antes";
  return `${Math.abs(diff).toLocaleString("es-MX")} ${diff > 0 ? "más" : "menos"} que los 30 días previos`;
}

export const STATUS_LABEL: Record<UserStatus, string> = {
  active: "Activo",
  at_risk: "En riesgo",
  inactive: "Inactivo",
  not_activated: "Sin activar",
};
