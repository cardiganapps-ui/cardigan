/* ── Admin activity helpers ───────────────────────────────────────────
   Pure logic behind the admin panel's "is this account alive?" view.
   No network, no React, so the thresholds are unit-tested.

   "Last active" is the most recent of: a sign-in, or any patient,
   session, payment, note, expense or document the user saved. A sign-in
   alone is not enough because sessions persist for months, and saved
   rows alone would miss someone who only looks at their agenda. */

export type UserStatus = "active" | "at_risk" | "inactive" | "not_activated";

/** Practices run on a weekly or biweekly rhythm, so two quiet weeks is
 *  the first sign of trouble and a full month is a lost habit. */
export const ACTIVE_DAYS = 14;
export const AT_RISK_DAYS = 30;

const DAY_MS = 86_400_000;

export interface ActivityAccount {
  userId: string;
  patientCount?: number;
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

/** "hoy" / "ayer" / "hace 5 d" / "hace 3 meses" */
export function relativeDays(iso: string | null | undefined, now: number = Date.now()): string {
  const d = daysSince(iso, now);
  if (d == null) return "—";
  if (d === 0) return "hoy";
  if (d === 1) return "ayer";
  if (d < 60) return `hace ${d} d`;
  return `hace ${Math.floor(d / 30)} meses`;
}

export const STATUS_LABEL: Record<UserStatus, string> = {
  active: "Activo",
  at_risk: "En riesgo",
  inactive: "Inactivo",
  not_activated: "Sin activar",
};
