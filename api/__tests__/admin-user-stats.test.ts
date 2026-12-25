/* The admin list and the user page read the same rows through two
   endpoints. This runs both handlers over one in-memory database, so a
   figure can't be right on one page and wrong on the other. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const ADMIN = "00000000-0000-4000-8000-00000000000a";
const UID = "00000000-0000-4000-8000-00000000000b";
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, users: [] as Row[], usage: null as Row }));

/** PostgREST-shaped: filters, one sort, and never more than 1000 rows. */
function query(table: string) {
  let rows = [...(state.tables[table] || [])];
  let head = false;
  let single = false;
  const q: Row = {
    select: (_c: string, o?: Row) => { head = !!o?.head; return q; },
    eq: (c: string, v: Row) => { rows = rows.filter((r) => r[c] === v); return q; },
    gte: (c: string, v: Row) => { rows = rows.filter((r) => r[c] >= v); return q; },
    order: (c: string, o?: Row) => {
      const dir = o?.ascending === false ? -1 : 1;
      rows.sort((a, b) => (a[c] < b[c] ? -dir : a[c] > b[c] ? dir : 0));
      return q;
    },
    range: (a: number, b: number) => { rows = rows.slice(a, b + 1); return q; },
    limit: (n: number) => { rows = rows.slice(0, n); return q; },
    maybeSingle: () => { single = true; return q; },
    then: (ok: Row, no: Row) => Promise.resolve({
      data: head ? null : single ? rows[0] || null : rows.slice(0, 1000), count: rows.length, error: null,
    }).then(ok, no),
  };
  return q;
}

vi.mock("../_sentry.js", () => ({ withSentry: (h: Row) => h }));
vi.mock("../_admin.js", () => ({
  requireAdmin: async () => ({ id: ADMIN }),
  isValidUserId: () => true,
  getServiceClient: () => ({
    from: query,
    rpc: async (_n: string, a: Row) => (state.usage
      ? { data: a.p_uid ? { [a.p_uid]: state.usage[a.p_uid] } : state.usage, error: null }
      : { data: null, error: { code: "PGRST202", message: "not found" } }),
    auth: { admin: {
      listUsers: async () => ({ data: { users: state.users }, error: null }),
      getUserById: async (id: string) => ({ data: { user: state.users.find((u) => u.id === id) }, error: null }),
    } },
  }),
}));

const list = (await import("../admin-user-activity.js")).default as Row;
const detail = (await import("../admin-user-detail.js")).default as Row;

async function call(handler: Row, params: Row = {}) {
  let body: Row; let code = 0;
  const res: Row = { status: (c: number) => { code = c; return res; }, json: (b: Row) => { body = b; return res; }, setHeader: () => res };
  await handler({ method: "GET", query: params, headers: {} }, res);
  expect(code).toBe(200);
  return body;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T18:00:00Z") });
  const base = { user_id: UID, patient_id: "p1", rate: 500, status: "scheduled", time: "10:00" };
  // 1,200 rows: past one page. All but the last twelve are from March.
  const sessions: Row[] = Array.from({ length: 1188 }, (_, i) => ({
    ...base, id: `a${String(i).padStart(5, "0")}`, date: `${(i % 28) + 1}-Mar`, created_at: "2026-03-01T18:00:00Z", is_recurring: true,
  }));
  for (let d = 1; d <= 12; d += 1) {
    sessions.push({ ...base, id: `z${d}`, date: `${d + 10}-Dic`, created_at: "2026-12-02T18:00:00Z", is_recurring: true });
  }
  state.tables = {
    sessions,
    patients: [{ id: "p1", user_id: UID, status: "active", rate: 500, paid: 1000, opening_balance: 0, created_at: "2026-02-20T18:00:00Z" }],
    payments: [{ id: "y1", user_id: UID, date: "20-Dic", amount: 1000, created_at: "2026-12-20T18:00:00Z" }],
    notes: [{ id: "n1", user_id: UID, updated_at: "2026-12-21T18:00:00Z" }],
    note_versions: Array.from({ length: 9 }, (_, i) => ({ id: `v${i}`, note_id: "n1", user_id: UID, created_at: `2026-12-21T18:0${i}:00Z` })),
  };
  state.users = [
    { id: ADMIN, email: "admin@example.com", created_at: "2026-12-10T18:00:00Z", last_sign_in_at: "2026-12-25T15:00:00Z", email_confirmed_at: "x", user_metadata: {} },
    // Typed the password once, in February.
    { id: UID, email: "user@example.com", created_at: "2026-02-19T18:00:00Z", last_sign_in_at: "2026-02-19T18:00:00Z", email_confirmed_at: "x", user_metadata: {} },
  ];
  state.usage = { [UID]: { last: "2026-12-24T23:00:00Z", days: ["2026-12-23", "2026-12-24"], devices: [
    { agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7) Mobile/15E148", last: "2026-12-24T23:00:00Z" },
    { agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6) Mobile/15E148", last: "2026-12-01T23:00:00Z" },
  ] } };
});
afterEach(() => { vi.useRealTimers(); });

describe("admin per-user figures", () => {
  it("reports app use, not the stale sign-in date", async () => {
    const { users, exact } = await call(list);
    expect(exact).toBe(true);
    expect(users[UID].lastActiveAt).toBe("2026-12-24T23:00:00.000Z");
    expect(users[UID].lastSignInAt).toBe("2026-02-19T18:00:00Z");
    // 23 + 24 opened, 2 auto-created rows, 20 payment, 21 note
    expect(users[UID].daysUsed30).toBe(5);
  });

  it("gives the same figures on the list and on the user page, past 1000 rows", async () => {
    const row = (await call(list)).users[UID];
    const page = await call(detail, { uid: UID });
    expect(page.stats.sessions.done).toBe(1200);
    expect(page.stats.sessions.done30).toBe(12);
    expect(row.sessions30).toBe(page.stats.sessions.done30);
    expect(row.daysUsed30).toBe(page.usage.days_used_30);
    expect(row.lastActiveAt).toBe(page.usage.last_active_at);
    expect(row.patientsActive).toBe(page.stats.patients.active);
    expect(page.stats.owed).toBe(1200 * 500 - 1000);
    expect(page.stats.payments).toMatchObject({ count30: 1, amount30: 1000 });
  });

  it("counts a note once a day and merges logins from the same kind of device", async () => {
    const page = await call(detail, { uid: UID });
    expect(page.usage.days.find((d: Row) => d.day === "2026-12-21").saves).toEqual({ notes: 1 });
    expect(page.devices.apps).toEqual([{ label: "iPhone (app)", last: "2026-12-24T23:00:00Z" }]);
  });

  it("keeps the admin out of the daily totals", async () => {
    const { daily } = await call(list);
    expect(daily).toHaveLength(30);
    expect(daily[29]).toMatchObject({ day: "2026-12-25", users: 0 });
    expect(daily.find((d: Row) => d.day === "2026-12-24").users).toBe(1);
    expect(daily.reduce((n: number, d: Row) => n + d.signups, 0)).toBe(0);
    expect(daily.reduce((n: number, d: Row) => n + d.sessions, 0)).toBe(12);
  });

  it("falls back to saved data, and says so, before migration 088", async () => {
    state.usage = null;
    const { users, exact } = await call(list);
    expect(exact).toBe(false);
    expect(users[UID].lastActiveAt).toBe("2026-12-21T18:08:00.000Z");
    expect((await call(detail, { uid: UID })).usage.exact).toBe(false);
  });
});
