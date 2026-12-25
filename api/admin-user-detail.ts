/* ── GET /api/admin-user-detail?uid=<> ─────────────────────────────────
   Composes a single JSON snapshot for the AdminUserDetail page.
   Replaces ~10 client-side queries with one server round-trip.

   Returned shape (PII boundary preserved — counts and metadata only,
   no patient names / note bodies / payment line items / filenames):

     {
       profile: { user_id, email, full_name, profession, is_patient,
                  signup_source, signup_source_detail,
                  signup_source_recorded_at, banned_until,
                  last_sign_in_at, created_at },
       subscription: { stripe_customer_id, stripe_subscription_id,
                       stripe_price_id, status, current_period_end,
                       cancel_at, cancel_at_period_end, trial_end,
                       trial_extension_days, comp_granted, comp_granted_at,
                       comp_reason, default_payment_method,
                       referral_code, referred_by, referral_rewards_count,
                       hosted_invoice_url, latest_invoice_id },
       invoices: [ { id, amount_cents, currency, paid_at, hosted_invoice_url,
                     created_at } ... up to 5 ],
       stats: PracticeStats (src/utils/adminStats.ts): patients, sessions
                that took place, payments, owed, sessions per week,
       usage: { exact, last_active_at, days_used_30, days_used_prev_30,
                days: [ { day, used, total, saves } ] },  // 12 weeks
       content: { notes, documents, documents_bytes, expenses, measurements },
       devices: { push_subscriptions: [ { id, endpoint_host, created_at } ],
                  calendar_token: { issued_at, last_accessed_at } | null,
                  apps: [ { label, last } ] },
       privacy: { encryption_enabled, latest_consent_version,
                  latest_consent_at }
     }

   Auth: requireAdmin (the only caller is the admin dashboard). */

import { requireAdmin, getServiceClient, isValidUserId } from "./_admin.js";
import { withSentry } from "./_sentry.js";
import { readAll, readAppUsage, readSaves, latest } from "./_adminUsage.js";
import {
  buildUsageDays, countUsed, dayKey, deviceLabel, practiceStats, shiftDay, wallClock, weekStart,
} from "../src/utils/adminStats.js";
import { toISODate } from "../src/utils/dates.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

async function handler(req: Row, res: Row) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const uid = String(req.query?.uid || "");
  if (!isValidUserId(uid)) {
    return res.status(400).json({ error: "Invalid uid" });
  }

  const svc = getServiceClient();
  const now = new Date();
  // Twelve whole weeks starting on a Monday, so the usage grid has no
  // ragged first column.
  const today = toISODate(wallClock(now));
  const firstDay = shiftDay(weekStart(today), -11 * 7);
  const dayCount = Math.round((Date.parse(today) - Date.parse(firstDay)) / 86_400_000) + 1;
  // A day of slack for the UTC offset.
  const savesSince = `${shiftDay(firstDay, -1)}T00:00:00Z`;

  // Fan out every read in parallel — each one is small and indexed.
  // Total wall-clock time is bounded by the slowest single query.
  const [
    authUser,
    profile,
    sub,
    invoices,
    sessions,
    payments,
    patients,
    documents,
    saves,
    appUsage,
    notesCount,
    expensesCount,
    measurementsCount,
    lastSave,
    linkedAsPatientCount,
    pushSubs,
    calendarToken,
    encKey,
    consents,
  ] = await Promise.all([
    svc.auth.admin.getUserById(uid),
    svc.from("user_profiles").select("*").eq("user_id", uid).maybeSingle(),
    svc.from("user_subscriptions").select("*").eq("user_id", uid).maybeSingle(),
    svc.from("stripe_invoices").select("id, amount_cents, currency, paid_at, hosted_invoice_url, created_at")
      .eq("user_id", uid).order("created_at", { ascending: false }).limit(5),
    // Only the columns the figures need: never names, never notes.
    readAll("sessions", () => svc.from("sessions").select("id, patient_id, date, time, status, rate, created_at").eq("user_id", uid)),
    readAll("payments", () => svc.from("payments").select("id, date, amount, created_at").eq("user_id", uid)),
    readAll("patients", () => svc.from("patients").select("id, status, rate, paid, opening_balance, created_at").eq("user_id", uid)),
    readAll("documents", () => svc.from("documents").select("id, file_size").eq("user_id", uid)),
    readSaves(svc, savesSince, uid),
    readAppUsage(svc, uid),
    svc.from("notes").select("id", { count: "exact", head: true }).eq("user_id", uid),
    svc.from("expenses").select("id", { count: "exact", head: true }).eq("user_id", uid),
    svc.from("measurements").select("id", { count: "exact", head: true }).eq("user_id", uid),
    // Accounts quiet for more than 12 weeks still need a last date.
    Promise.all([["sessions", "created_at"], ["payments", "created_at"], ["patients", "created_at"], ["notes", "updated_at"], ["expenses", "created_at"], ["documents", "created_at"]]
      .map(([table, col]) => svc.from(table).select(col).eq("user_id", uid)
        .order(col, { ascending: false }).limit(1).then((r: Row) => r.data?.[0]?.[col] || null))),
    // Linked-as-patient probe: any `patients` row whose
    // `patient_user_id` matches this auth user means they signed up
    // through a therapist's invite link and act as a patient.
    svc.from("patients").select("id", { count: "exact", head: true }).eq("patient_user_id", uid),
    svc.from("push_subscriptions").select("id, endpoint, created_at").eq("user_id", uid),
    svc.from("user_calendar_tokens").select("created_at, last_accessed_at").eq("user_id", uid).maybeSingle(),
    svc.from("user_encryption_keys").select("created_at, recovery_kid").eq("user_id", uid).maybeSingle(),
    svc.from("user_consents").select("policy_version, accepted_at").eq("user_id", uid)
      .order("accepted_at", { ascending: false }).limit(1),
  ]);

  if (authUser.error || !authUser.data?.user) {
    return res.status(404).json({ error: "User not found" });
  }
  const user = authUser.data.user;

  const app = appUsage?.[uid];
  const opens = [...(app?.days || [])];
  const signInDay = dayKey(user.last_sign_in_at);
  if (signInDay) opens.push(signInDay);
  const days = buildUsageDays(opens, saves, today, dayCount);

  // One line per kind of device, most recent first.
  const apps: Row[] = [];
  for (const d of app?.devices || []) {
    const label = deviceLabel(d.agent);
    if (!apps.some((x) => x.label === label)) apps.push({ label, last: d.last });
  }

  // Hostnames only — never the full push endpoint URL (which can
  // contain provider-specific identifiers we don't need to expose).
  const pushList = (pushSubs.data || []).map((p: Row) => {
    let host = null;
    try { host = new URL(p.endpoint).host; } catch { /* malformed, skip */ }
    return { id: p.id, endpoint_host: host, created_at: p.created_at };
  });

  return res.status(200).json({
    profile: {
      user_id: user.id,
      email: user.email,
      full_name: user.user_metadata?.full_name || null,
      profession: profile.data?.profession || null,
      // is_patient flips when the user signed up through a therapist
      // invite (/i/<token>) and got linked via patients.patient_user_id.
      // Mirrors the role split in src/hooks/useRoleDetection.js.
      is_patient: (linkedAsPatientCount.count || 0) > 0,
      signup_source: profile.data?.signup_source || null,
      signup_source_detail: profile.data?.signup_source_detail || null,
      signup_source_recorded_at: profile.data?.signup_source_recorded_at || null,
      banned_until: user.banned_until || null,
      last_sign_in_at: user.last_sign_in_at || null,
      email_confirmed: !!user.email_confirmed_at,
      created_at: user.created_at,
    },
    subscription: sub.data || null,
    invoices: invoices.data || [],
    stats: practiceStats({ patients, sessions, payments }, now),
    usage: {
      exact: appUsage !== null,
      last_active_at: latest(app?.last, user.last_sign_in_at, ...lastSave),
      days_used_30: countUsed(days, 30),
      days_used_prev_30: countUsed(days, 30, 30),
      days,
    },
    content: {
      notes: notesCount.count || 0,
      documents: documents.length,
      documents_bytes: documents.reduce((sum: number, d: Row) => sum + (d.file_size || 0), 0),
      expenses: expensesCount.count || 0,
      measurements: measurementsCount.count || 0,
    },
    devices: {
      push_subscriptions: pushList,
      calendar_token: calendarToken.data
        ? { issued_at: calendarToken.data.created_at, last_accessed_at: calendarToken.data.last_accessed_at }
        : null,
      apps,
    },
    privacy: {
      encryption_enabled: !!encKey.data,
      encryption_recovery_kid: encKey.data?.recovery_kid || null,
      latest_consent_version: consents.data?.[0]?.policy_version || null,
      latest_consent_at: consents.data?.[0]?.accepted_at || null,
    },
  });
}

export default withSentry(handler, { name: "admin-user-detail" });
