/* ── Pure helpers for lifecycle cohort eligibility ────────────────
   Extracted from send-session-reminders.js so the date-window math
   and subscription-state predicate are unit-testable without
   mocking the Supabase client. The cron handler (which knows about
   pagination, dedupe, and rate limits) imports these and stays in
   send-session-reminders.js. */

/** Compute the [lower, upper) ISO window for a cohort that fires
 *  exactly `daysSince` days after the anchor event, with a
 *  `windowDays` grace tail.
 *
 *    lower = now − (daysSince + windowDays) days
 *    upper = now −  daysSince              days
 *
 *  A timestamp T qualifies when `T >= lower && T < upper`. Default
 *  `now` makes the function pure & easy to test. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/* Lifecycle emails that only make sense while a paid plan exists: they
   mention a trial ending, a price, or a referral reward. Everything
   else (onboarding, rating request) is plan-neutral. Stripe receipts
   (payment_failed, pro_*) are not listed: only a real subscription can
   trigger them, and checkout is closed while Cardigan is free. */
const PAID_PLAN_KINDS = new Set([
  "trial_day_25",
  "trial_winback_day_37",
  "referral_nudge_v1",
  "referral_nudge_v2",
  "referral_nudge_v3",
]);

/** False when `kind` would tell a user about a paid plan that does not
 *  currently exist. */
export function isLifecycleKindAllowed(kind: string, monetizationEnabled: boolean): boolean {
  return monetizationEnabled || !PAID_PLAN_KINDS.has(kind);
}

export function cohortWindow(daysSince: number, windowDays: number, now: number = Date.now()): Row {
  const upper = new Date(now - daysSince * 86_400_000).toISOString();
  const lower = new Date(now - (daysSince + windowDays) * 86_400_000).toISOString();
  return { lower, upper };
}

/** True iff `timestamp` falls in [lower, upper). Strings compare
 *  lexicographically when in matching ISO formats — no parsing
 *  needed. NaN-safe: missing timestamps are excluded. */
export function isInCohortWindow(timestamp: string, lower: string, upper: string): boolean {
  if (!timestamp) return false;
  return timestamp >= lower && timestamp < upper;
}

/** Build a Map<user_id, first_paid_at_iso> from a list of invoice
 *  rows ordered ASC by paid_at. The first invoice we see for each
 *  user is — by construction — their earliest. */
export function firstPaidByUser(invoices: Row): Map<string, string> {
  const out = new Map();
  for (const inv of invoices || []) {
    if (!inv.user_id || !inv.paid_at) continue;
    if (!out.has(inv.user_id)) out.set(inv.user_id, inv.paid_at);
  }
  return out;
}

/** Mirror of useSubscription.js::isPro on the cron side. Returns
 *  true when the user has any form of paying-or-equivalent access:
 *    - admin-granted comp
 *    - active or past_due Stripe sub
 *    - trialing sub with a real default_payment_method (not the
 *      Pro-without-card orphan state)
 *  Used to gate trial-stage cohorts off of users who've already
 *  converted. */
export function hasActiveSubscription(sub: Row): boolean {
  if (!sub) return false;
  if (sub.comp_granted) return true;
  if (sub.status === "active") return true;
  if (sub.status === "past_due") return true;
  if (sub.status === "trialing" && !!sub.default_payment_method) return true;
  return false;
}
