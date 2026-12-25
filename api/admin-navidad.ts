/* ── /api/admin-navidad ───────────────────────────────────────────────
   The Christmas 2026 email: who gets it, previews, a test, the send.

   GET                       → { recipients: [{ userId, name, segment, status, reason }] }
   GET  ?preview=<uid>&assets=<origin> → { subject, html }
   POST { action: "test", userId }     → sends that version to the admin
   POST { action: "tests" }            → sends the admin one of each version
   POST { action: "send" }             → sends the next batch
                                         → { sent, failed, remaining }

   Each account can receive it once: the slot in lifecycle_emails
   (user_id, 'navidad_2026') is claimed before sending, so a double tap or
   a retry can't write twice. The browser calls "send" until nothing
   remains, which keeps every request short. */

import { requireAdmin, getServiceClient } from "./_admin.js";
import { withSentry } from "./_sentry.js";
import { sendTransactionalEmail } from "./_email.js";
import { composeNavidad, firstNameFrom } from "./_navidadEmail.js";
import type { NavidadData, NavidadSegment } from "./_navidadEmail.js";
import { latest, readAll, readAppUsage, readSaves } from "./_adminUsage.js";
import { OPT_OUT_KIND, unsubscribeUrl } from "./_optout.js";
import { practiceStats } from "../src/utils/adminStats.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const KIND = "navidad_2026";
const BATCH = 12;
const PAUSE_MS = 550; // Resend allows two a second
const SITE = "https://cardigan.mx";
/** Included at the owner's request (25 Dec 2026) although one never
 *  confirmed their address and the other's Apple relay had bounced.
 *  Opt-outs, spam complaints and blocks still apply to them. */
const INCLUDE_ANYWAY = new Set([
  "4eb3762c-681e-48f4-9267-92bd1a49208e",
  "1261b0eb-f742-408f-a233-b4888746b528",
]);

interface Person {
  userId: string;
  email: string;
  name: string;
  segment: NavidadSegment;
  status: "pending" | "sent" | "excluded";
  reason: string | null;
  data: NavidadData;
}

function groupBy(rows: Row[], key: string): Map<string, Row[]> {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const list = m.get(r[key]);
    if (list) list.push(r); else m.set(r[key], [r]);
  }
  return m;
}

async function loadPeople(svc: Row, adminId: string): Promise<Person[]> {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const users: Row[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`users: ${error.message}`);
    users.push(...(data?.users || []));
    if ((data?.users || []).length < 1000) break;
  }
  const plain = async (label: string, q: Row): Promise<Row[]> => {
    const { data, error } = await q;
    if (error) throw new Error(`${label}: ${error.message}`);
    return data || [];
  };
  const [usage, saves, patients, sessions, notes, profiles, mail, events] = await Promise.all([
    readAppUsage(svc),
    readSaves(svc, since),
    readAll("patients", () => svc.from("patients").select("id, user_id, status, rate, paid, opening_balance, created_at, patient_user_id")),
    readAll("sessions", () => svc.from("sessions").select("id, user_id, patient_id, date, time, status, rate, created_at")),
    readAll("notes", () => svc.from("notes").select("id, user_id")),
    plain("user_profiles", svc.from("user_profiles").select("user_id, profession")),
    plain("lifecycle_emails", svc.from("lifecycle_emails").select("user_id, kind")
      .in("kind", [KIND, OPT_OUT_KIND, "trial_day_25", "trial_winback_day_37"])),
    readAll("resend_events", () => svc.from("resend_events").select("id, type, to_addr, event_at")
      .in("type", ["email.bounced", "email.complained", "email.delivered"])),
  ]);

  const savesBy = groupBy(saves, "userId");
  const patientsBy = groupBy(patients, "user_id");
  const sessionsBy = groupBy(sessions, "user_id");
  const notesBy = groupBy(notes, "user_id");
  const mailBy = groupBy(mail, "user_id");
  const profession = new Map(profiles.map((p) => [p.user_id, p.profession]));
  const portalUsers = new Set(patients.map((p) => p.patient_user_id).filter(Boolean));
  // The last thing that happened to each address: arrived, bounced, or spam.
  const lastEvent = new Map<string, Row>();
  for (const e of events) {
    const addr = String(e.to_addr || "").toLowerCase();
    const prev = lastEvent.get(addr);
    if (e.type === "email.complained" || !prev || (prev.type !== "email.complained" && e.event_at > prev.event_at)) lastEvent.set(addr, e);
  }

  return users.map((u): Person => {
    const mine = patientsBy.get(u.id) || [];
    const kinds = new Set((mailBy.get(u.id) || []).map((r) => r.kind));
    const lastActive = latest(
      usage?.[u.id]?.last, u.last_sign_in_at,
      ...(savesBy.get(u.id) || []).map((s) => s.at),
    );
    // Counted up to their last day of use. Recurring schedules keep
    // running for months after someone leaves; thanking them for sessions
    // that never happened would be wrong.
    const asOf = lastActive ? new Date(lastActive) : new Date();
    const stats = practiceStats({ patients: mine, sessions: sessionsBy.get(u.id) || [], payments: [] }, asOf);
    const recent = !!lastActive && Date.now() - asOf.getTime() <= 30 * 86_400_000;
    const segment: NavidadSegment = stats.patients.total === 0 ? "fresh" : recent ? "active" : "paused";
    const firstName = firstNameFrom(u.user_metadata?.full_name);

    const email = String(u.email || "");
    const event = lastEvent.get(email.toLowerCase())?.type;
    const asked = INCLUDE_ANYWAY.has(u.id);
    const reason = u.id === adminId ? "Es tu cuenta"
      : !email ? "Sin correo"
      : !u.email_confirmed_at && !asked ? "Nunca confirmó su correo"
      : u.banned_until && new Date(u.banned_until).getTime() > Date.now() ? "Cuenta bloqueada"
      : kinds.has(OPT_OUT_KIND) ? "Pidió no recibir correos"
      : event === "email.bounced" && !asked ? "Su correo rebota"
      : event === "email.complained" ? "Marcó un correo como spam"
      : portalUsers.has(u.id) && !profession.get(u.id) ? "Es paciente de un usuario"
      : null;

    return {
      userId: u.id, email, segment, reason,
      name: u.user_metadata?.full_name || email,
      status: kinds.has(KIND) ? "sent" : reason ? "excluded" : "pending",
      data: {
        firstName, segment, profession: profession.get(u.id),
        sessions: stats.sessions.done, patients: stats.patients.total, notes: (notesBy.get(u.id) || []).length,
        createdAt: u.created_at,
        toldAboutTrial: kinds.has("trial_day_25") || kinds.has("trial_winback_day_37"),
        unsubscribeUrl: unsubscribeUrl(u.id),
      },
    };
  });
}

/** The email points at pictures and a page on the live site. Sending
 *  before they are published would deliver a broken card. */
async function artworkIsLive(): Promise<boolean> {
  try {
    const r = await fetch(`${SITE}/navidad/renos.jpg`, { method: "HEAD" });
    return r.ok && (r.headers.get("content-type") || "").startsWith("image/");
  } catch { return false; }
}

async function deliver(to: string, data: NavidadData, prefix = ""): Promise<Row> {
  const { subject, html, text } = composeNavidad(data);
  return sendTransactionalEmail({
    to, subject: prefix + subject, html, text, replyTo: "hola@cardigan.mx",
    headers: {
      "List-Unsubscribe": `<${data.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
}

/** A test is a real person's email in the admin's inbox. Its unsubscribe
 *  link must be the admin's: tapping it there would otherwise opt that
 *  person out. */
const asTest = (p: Person, adminId: string): NavidadData => ({ ...p.data, unsubscribeUrl: unsubscribeUrl(adminId) });

async function handler(req: Row, res: Row) {
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  res.setHeader("Cache-Control", "private, no-store");

  const svc = getServiceClient();
  const people = await loadPeople(svc, admin.id);

  if (req.method === "GET") {
    const uid = req.query?.preview;
    if (uid) {
      const p = people.find((x) => x.userId === uid);
      if (!p) return res.status(404).json({ error: "User not found" });
      const assets = String(req.query?.assets || "");
      // Only our own deployments: this URL ends up in the admin's page.
      const assetBase = /^https:\/\/([a-z0-9-]+\.vercel\.app|cardigan\.mx)$/.test(assets) ? assets : undefined;
      const { subject, html } = composeNavidad({ ...p.data, assetBase });
      return res.status(200).json({ subject, html });
    }
    return res.status(200).json({
      recipients: people.map(({ userId, name, segment, status, reason }) => ({ userId, name, segment, status, reason })),
    });
  }

  const { action, userId } = req.body || {};
  if (action !== "test" && action !== "tests" && action !== "send") return res.status(400).json({ error: "Invalid action" });
  if (!(await artworkIsLive())) {
    return res.status(409).json({ error: "La tarjeta aún no está publicada en cardigan.mx. Publica los cambios y vuelve a intentarlo." });
  }

  if (action === "test") {
    const p = people.find((x) => x.userId === userId) || people.find((x) => x.userId === admin.id);
    if (!p || !admin.email) return res.status(400).json({ error: "No recipient" });
    const r = await deliver(admin.email, asTest(p, admin.id), "[Prueba] ");
    return r.ok ? res.status(200).json({ ok: true }) : res.status(502).json({ error: r.error });
  }

  if (action === "tests") {
    if (!admin.email) return res.status(400).json({ error: "No recipient" });
    // The fullest account of each kind shows the most of the design.
    const samples = (["active", "paused", "fresh"] as NavidadSegment[])
      .map((s) => people.filter((p) => p.segment === s && !p.reason).sort((a, b) => b.data.sessions - a.data.sessions)[0])
      .filter(Boolean);
    let sent = 0;
    for (const p of samples) {
      const r = await deliver(admin.email, asTest(p, admin.id), `[Prueba ${sent + 1} de ${samples.length}] `);
      if (!r.ok) return res.status(502).json({ error: sent ? `Se enviaron ${sent} de ${samples.length}. ${r.error}` : r.error });
      sent += 1;
      await new Promise((ok) => setTimeout(ok, PAUSE_MS));
    }
    return res.status(200).json({ sent });
  }

  const pending = people.filter((p) => p.status === "pending");
  let sent = 0;
  let failed = 0;
  for (const p of pending.slice(0, BATCH)) {
    const { error: claim } = await svc.from("lifecycle_emails").insert({ user_id: p.userId, kind: KIND });
    if (claim) {
      if (claim.code !== "23505") failed += 1; // 23505: another request has it
      continue;
    }
    const r = await deliver(p.email, p.data);
    if (r.ok) {
      sent += 1;
      if (r.id) await svc.from("lifecycle_emails").update({ resend_id: r.id }).eq("user_id", p.userId).eq("kind", KIND);
    } else {
      failed += 1;
      await svc.from("lifecycle_emails").delete().eq("user_id", p.userId).eq("kind", KIND);
    }
    await new Promise((ok) => setTimeout(ok, PAUSE_MS));
  }
  return res.status(200).json({ sent, failed, remaining: Math.max(0, pending.length - sent) });
}

export default withSentry(handler, { name: "admin-navidad" });
