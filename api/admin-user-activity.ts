/* ── GET /api/admin-user-activity ─────────────────────────────────────
   When was each account last active? Feeds the status column, the
   retention table and the contact list in the admin panel.

   Returns { users: { [uid]: { lastActiveAt, lastSignInAt, emailConfirmed } } }.
   Timestamps only: no patient names, note text or amounts leave here.

   Reads just (user_id, timestamp) pairs from the last year, page by page
   because PostgREST caps a response at 1000 rows. If this ever gets slow,
   replace it with a grouped SQL function. */

import { requireAdmin, getServiceClient } from "./_admin.js";
import { withSentry } from "./_sentry.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const PAGE = 1000;
const LOOKBACK_DAYS = 365;

// Notes, expenses and documents are edited in place, so their
// updated_at is the better signal.
const SOURCES: [table: string, column: string][] = [
  ["patients", "created_at"],
  ["sessions", "created_at"],
  ["payments", "created_at"],
  ["notes", "updated_at"],
  ["expenses", "updated_at"],
  ["documents", "updated_at"],
];

async function readSource(svc: Row, table: string, column: string, since: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await svc
      .from(table)
      .select(`user_id, ${column}`)
      .gte(column, since)
      .order(column, { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    for (const r of data || []) rows.push({ userId: r.user_id, at: r[column] });
    if (!data || data.length < PAGE) return rows;
  }
}

async function readUsers(svc: Row): Promise<Row[]> {
  const users: Row[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(`users: ${error.message}`);
    const batch = data?.users || [];
    users.push(...batch);
    if (batch.length < PAGE) return users;
  }
}

async function handler(req: Row, res: Row) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const svc = getServiceClient();
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();

  const [users, ...sources] = await Promise.all([
    readUsers(svc),
    ...SOURCES.map(([table, column]) => readSource(svc, table, column, since)),
  ]);

  const latest = new Map<string, number>();
  const bump = (uid: string, iso: string | null | undefined) => {
    const t = iso ? new Date(iso).getTime() : NaN;
    if (uid && Number.isFinite(t) && t > (latest.get(uid) || 0)) latest.set(uid, t);
  };
  for (const u of users) bump(u.id, u.last_sign_in_at);
  for (const rows of sources) for (const r of rows) bump(r.userId, r.at);

  const out: Record<string, Row> = {};
  for (const u of users) {
    const t = latest.get(u.id);
    out[u.id] = {
      lastActiveAt: t ? new Date(t).toISOString() : null,
      lastSignInAt: u.last_sign_in_at || null,
      emailConfirmed: !!u.email_confirmed_at,
    };
  }
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({ users: out });
}

export default withSentry(handler, { name: "admin-user-activity" });
