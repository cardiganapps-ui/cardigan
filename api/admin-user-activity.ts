/* ── GET /api/admin-user-activity ─────────────────────────────────────
   One row of usage figures per account for the admin list, plus the
   daily totals behind the overview charts.

   {
     exact: boolean,  // false = app opens unavailable, dates are estimates
     users: { [uid]: { lastActiveAt, lastSignInAt, emailConfirmed,
                       daysUsed30, usedWeeks[8], patientsActive, sessions30 } },
     daily: [ { day, users, sessions, signups } ]  // 30 days, admin excluded
   }

   Counts and timestamps only: no names, note text or amounts. */

import { requireAdmin, getServiceClient } from "./_admin.js";
import { withSentry } from "./_sentry.js";
import { readAll, readAppUsage, readSaves, latest } from "./_adminUsage.js";
import {
  buildUsageDays, countUsed, dayKey, sessionDay, shiftDay, tookPlace, usedPerWeek, wallClock,
} from "../src/utils/adminStats.js";
import { toISODate } from "../src/utils/dates.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const WEEKS = 8;
const LOOKBACK_DAYS = 365;

async function readUsers(svc: Row): Promise<Row[]> {
  const users: Row[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`users: ${error.message}`);
    const batch = data?.users || [];
    users.push(...batch);
    if (batch.length < 1000) return users;
  }
}

async function handler(req: Row, res: Row) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const svc = getServiceClient();
  const now = new Date();
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString();

  const [users, usage, saves, patients, sessions] = await Promise.all([
    readUsers(svc),
    readAppUsage(svc),
    readSaves(svc, since),
    readAll("patients", () => svc.from("patients").select("id, user_id, status")),
    readAll("sessions", () => svc.from("sessions")
      .select("id, user_id, date, time, status, created_at").gte("created_at", since)),
  ]);

  const wallNow = wallClock(now);
  const today = toISODate(wallNow);
  const first = shiftDay(today, -29);
  const daily = new Map<string, Row>(Array.from({ length: 30 }, (_, i) => {
    const day = shiftDay(first, i);
    return [day, { day, users: 0, sessions: 0, signups: 0 }];
  }));

  const group = (rows: Row[], key: string) => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const list = m.get(r[key]);
      if (list) list.push(r); else m.set(r[key], [r]);
    }
    return m;
  };
  const savesBy = group(saves, "userId");
  const sessionsBy = group(sessions, "user_id");
  const patientsBy = group(patients, "user_id");

  const out: Record<string, Row> = {};
  for (const u of users) {
    const mine = savesBy.get(u.id) || [];
    const app = usage?.[u.id];
    const opens = [...(app?.days || [])];
    const signInDay = dayKey(u.last_sign_in_at);
    if (signInDay) opens.push(signInDay);
    const days = buildUsageDays(opens, mine, today, WEEKS * 7);

    let sessions30 = 0;
    for (const s of sessionsBy.get(u.id) || []) {
      const day = sessionDay(s, wallNow);
      if (day < first || day > today || !tookPlace(s, wallNow)) continue;
      sessions30 += 1;
      if (u.id !== admin.id) daily.get(day).sessions += 1;
    }
    if (u.id !== admin.id) {
      for (const d of days) if (d.used && daily.has(d.day)) daily.get(d.day).users += 1;
      const signup = dayKey(u.created_at);
      if (signup && daily.has(signup)) daily.get(signup).signups += 1;
    }

    let lastSave: string | null = null;
    for (const s of mine) if (!lastSave || s.at > lastSave) lastSave = s.at;
    out[u.id] = {
      lastActiveAt: latest(app?.last, lastSave, u.last_sign_in_at),
      lastSignInAt: u.last_sign_in_at || null,
      emailConfirmed: !!u.email_confirmed_at,
      daysUsed30: countUsed(days, 30),
      usedWeeks: usedPerWeek(days, WEEKS),
      patientsActive: (patientsBy.get(u.id) || []).filter((p) => p.status === "active").length,
      sessions30,
    };
  }

  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({ exact: usage !== null, users: out, daily: [...daily.values()] });
}

export default withSentry(handler, { name: "admin-user-activity" });
