/* ── GET /api/admin-health ────────────────────────────────────────────
   Live operational status for Admin → Salud: reminders, daily jobs,
   email delivery and the Edge Config switches. Counts and timestamps
   only, never recipients. */

import { requireAdmin, getServiceClient } from "./_admin.js";
import { withSentry } from "./_sentry.js";
import { getFlag } from "./_flags.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const FLAGS = [
  "cron_paused",
  "whatsapp_paused",
  "cardi_paused",
  "ocr_paused",
  "lifecycle_extra_paused",
  "encryption_setup_enabled",
];

const EMAIL_TYPES = {
  sent: "email.sent",
  delivered: "email.delivered",
  bounced: "email.bounced",
  complained: "email.complained",
};

async function handler(req: Row, res: Row) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const svc = getServiceClient();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();

  // A failed read must show up as "unknown", not as a reassuring zero.
  const count = async (query: Row): Promise<number | null> => {
    const { count: n, error } = await query;
    return error ? null : (n ?? 0);
  };
  const emailCount = (type: string) => count(
    svc.from("resend_events").select("id", { count: "exact", head: true })
      .eq("type", type).gte("event_at", monthAgo),
  );

  const [reminders24h, lastReminder, jobs, sent, delivered, bounced, complained, flagValues] = await Promise.all([
    count(svc.from("sent_reminders").select("id", { count: "exact", head: true }).gte("sent_at", dayAgo)),
    svc.from("sent_reminders").select("sent_at").order("sent_at", { ascending: false }).limit(1).maybeSingle(),
    svc.from("cron_state").select("job, last_run_at").order("job"),
    emailCount(EMAIL_TYPES.sent),
    emailCount(EMAIL_TYPES.delivered),
    emailCount(EMAIL_TYPES.bounced),
    emailCount(EMAIL_TYPES.complained),
    Promise.all(FLAGS.map((name) => getFlag(name))),
  ]);

  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    reminders: { last24h: reminders24h, lastSentAt: lastReminder.data?.sent_at || null },
    jobs: jobs.error ? null : (jobs.data || []).map((j: Row) => ({ job: j.job, lastRunAt: j.last_run_at })),
    email30d: { sent, delivered, bounced, complained },
    flags: Object.fromEntries(FLAGS.map((name, i) => [name, flagValues[i]])),
  });
}

export default withSentry(handler, { name: "admin-health" });
