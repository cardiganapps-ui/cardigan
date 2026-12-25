import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

process.env.CRON_SECRET = "test-secret";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const db = vi.hoisted(() => ({ t: {} as Record<string, Row[]>, users: [] as Row[], mails: [] as Row[], live: true, failFor: "" }));

function query(table: string) {
  const tests: ((r: Row) => boolean)[] = [];
  let op = "select"; let row: Row = null; let single = false; let span: [number, number] = [0, 999];
  const q: Row = {
    select: () => q,
    insert: (r: Row) => { op = "insert"; row = r; return q; },
    update: (r: Row) => { op = "update"; row = r; return q; },
    delete: () => { op = "delete"; return q; },
    eq: (c: string, v: Row) => { tests.push((r) => r[c] === v); return q; },
    in: (c: string, v: Row[]) => { tests.push((r) => v.includes(r[c])); return q; },
    gte: (c: string, v: Row) => { tests.push((r) => r[c] >= v); return q; },
    order: () => q,
    range: (a: number, b: number) => { span = [a, b]; return q; },
    maybeSingle: () => { single = true; return q; },
    then: (ok: Row, no: Row) => {
      const all = db.t[table] || (db.t[table] = []);
      const hit = all.filter((r) => tests.every((f) => f(r)));
      let out: Row = { data: single ? hit[0] || null : hit.slice(span[0], span[1] + 1), error: null };
      if (op === "insert") {
        if (all.some((r) => r.user_id === row.user_id && r.kind === row.kind)) out = { data: null, error: { code: "23505" } };
        else all.push(row);
      } else if (op === "delete") db.t[table] = all.filter((r) => !hit.includes(r));
      else if (op === "update") hit.forEach((r) => Object.assign(r, row));
      return Promise.resolve(out).then(ok, no);
    },
  };
  return q;
}

vi.mock("../_sentry.js", () => ({ withSentry: (h: Row) => h }));
vi.mock("../_admin.js", () => ({
  requireAdmin: async () => ({ id: "00000000-0000-4000-8000-000000000000", email: "admin@example.com" }),
  getServiceClient: () => ({
    from: query,
    rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
    auth: { admin: { listUsers: async () => ({ data: { users: db.users }, error: null }) } },
  }),
}));
vi.mock("../_email.js", () => ({
  sendTransactionalEmail: async (m: Row) => {
    if (m.to === db.failFor) return { ok: false, error: "down" };
    db.mails.push(m);
    return { ok: true, id: `r${db.mails.length}` };
  },
}));

const { composeNavidad, firstNameFrom, knitWord } = await import("../_navidadEmail.js");
const { unsubscribeUrl } = await import("../_optout.js");
const admin = (await import("../admin-navidad.js")).default as Row;
const baja = (await import("../email-baja.js")).default as Row;

async function call(handler: Row, req: Row) {
  const out: Row = { code: 0, body: null };
  const res: Row = { status: (c: number) => { out.code = c; return res; }, json: (b: Row) => { out.body = b; return res; }, send: (b: Row) => { out.body = b; return res; }, setHeader: () => res };
  await handler({ query: {}, headers: {}, ...req }, res);
  return out;
}

describe("the name", () => {
  it("skips titles and fixes shouting, but keeps careful spelling", () => {
    expect(firstNameFrom("Dra. MARÍA José López")).toBe("María");
    expect(firstNameFrom("psic. ana")).toBe("Ana");
    expect(firstNameFrom("DeAnna Ruiz")).toBe("DeAnna");
    expect(firstNameFrom("")).toBe("");
    expect(firstNameFrom("<b> Leo")).toBe("Leo");
  });
  it("knits accents and ñ, and gives up on what doesn't fit", () => {
    expect(knitWord("SOFÍA")).toHaveLength(9);
    expect(knitWord("Íñigo")![0]).toContain("1");
    expect(knitWord("Alejandra")![0].length).toBeLessThanOrEqual(59);
    expect(knitWord("Guadalupe-Ana")).toBeNull();
    expect(knitWord("李")).toBeNull();
  });
});

describe("the letter", () => {
  const base = { firstName: "Ana", sessions: 120, patients: 9, notes: 2, unsubscribeUrl: "https://cardigan.mx/x", createdAt: "2026-04-18" };
  it("says it is free in all three versions and stays under Gmail's cut-off", () => {
    for (const segment of ["active", "paused", "fresh"] as const) {
      const m = composeNavidad({ ...base, segment });
      expect(m.html).toContain("Cardigan es completamente gratis");
      expect(m.text).toContain("https://cardigan.mx/x");
      expect(m.html.length).toBeLessThan(100_000);
      expect(m.subject.startsWith("Ana, ")).toBe(true);
    }
  });
  it("uses each profession's words and leaves tiny numbers out", () => {
    const { text } = composeNavidad({ ...base, segment: "active", profession: "tutor" });
    expect(text).toContain("120 clases dadas");
    expect(text).toContain("9 alumnos");
    expect(text).not.toContain("2 notas");
    const fresh = composeNavidad({ ...base, segment: "fresh", profession: "trainer" }).text;
    expect(fresh).toContain("la hora del entrenamiento");
    expect(fresh).not.toMatch(/\b(de|a) el\b/);
  });
  it("mentions the old trial email only to people who got it", () => {
    expect(composeNavidad({ ...base, segment: "paused", toldAboutTrial: true }).text).toContain("ya no aplica");
    expect(composeNavidad({ ...base, segment: "paused" }).text).not.toContain("ya no aplica");
  });
  it("reads well and escapes safely without a usable name", () => {
    const m = composeNavidad({ ...base, firstName: "", segment: "active" });
    expect(m.subject).toBe("Gracias por este año");
    expect(composeNavidad({ ...base, firstName: "<img src=x>", segment: "active" }).html).not.toContain("<img src=x>");
  });
});

describe("sending", () => {
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const user = (n: number, over: Row = {}) => ({ id: id(n), email: `u${n}@example.com`, created_at: ago(200), last_sign_in_at: ago(1), email_confirmed_at: "x", user_metadata: { full_name: `Persona ${n}` }, ...over });
  beforeEach(() => {
    db.mails = []; db.live = true; db.failFor = "";
    vi.stubGlobal("fetch", async () => new Response("", { status: db.live ? 200 : 404, headers: { "content-type": "image/jpeg" } }));
    vi.stubGlobal("setTimeout", (f: () => void) => { f(); return 0; });
    db.users = [
      user(0, { email: "admin@example.com" }), user(1), user(2, { last_sign_in_at: ago(100) }), user(3),
      user(4, { email_confirmed_at: null }), user(5), user(6), user(7),
    ];
    db.t = {
      patients: [1, 2].flatMap((n) => [0, 1, 2].map((k) => ({ id: `p${n}${k}`, user_id: id(n), status: "active", created_at: ago(150) }))),
      sessions: [], notes: [], user_profiles: [{ user_id: id(1), profession: "psychologist" }],
      lifecycle_emails: [{ user_id: id(5), kind: "opt_out" }],
      resend_events: [
        { id: 1, type: "email.bounced", to_addr: "U6@example.com", event_at: ago(9) },
        // Bounced once, fine since.
        { id: 2, type: "email.bounced", to_addr: "u7@example.com", event_at: ago(9) },
        { id: 3, type: "email.delivered", to_addr: "u7@example.com", event_at: ago(2) },
      ],
    };
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it("sorts everyone into a version, with a reason for each exclusion", async () => {
    const { body } = await call(admin, { method: "GET" });
    const by = Object.fromEntries(body.recipients.map((r: Row) => [r.userId.slice(-1), r]));
    expect([by[1].segment, by[2].segment, by[3].segment]).toEqual(["active", "paused", "fresh"]);
    expect(body.recipients.filter((r: Row) => r.status === "pending").map((r: Row) => r.userId.slice(-1))).toEqual(["1", "2", "3", "7"]);
    expect(by[0].reason).toBe("Es tu cuenta");
    expect(by[5].reason).toBe("Pidió no recibir correos");
    expect(by[6].reason).toBe("Su correo rebota");
  });

  it("includes the two people the owner asked for, unless they opted out", async () => {
    const [yes, no] = ["4eb3762c-681e-48f4-9267-92bd1a49208e", "1261b0eb-f742-408f-a233-b4888746b528"];
    db.users = [user(0, { email: "admin@example.com" }), user(6, { id: yes, email_confirmed_at: null }), user(6, { id: no })];
    db.t.lifecycle_emails.push({ user_id: no, kind: "opt_out" });
    const { body } = await call(admin, { method: "GET" });
    expect(body.recipients.map((r: Row) => [r.userId, r.status])).toEqual([[id(0), "excluded"], [yes, "pending"], [no, "excluded"]]);
  });

  it("doesn't thank people for sessions scheduled after they left", async () => {
    // Weekly slots still on the calendar; they last came 100 days ago.
    const day = (d: number) => { const x = new Date(Date.now() - d * 86_400_000); return `${x.getDate()}-${["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"][x.getMonth()]}`; };
    db.t.patients.forEach((p) => { p.created_at = ago(150); });
    db.t.sessions = [140, 133, 126, 119, 112, 105, 90, 60, 30, 10].map((d, i) => ({ id: `s${i}`, user_id: id(2), patient_id: "p20", status: "scheduled", time: "10:00", date: day(d), created_at: ago(145) }));
    const { body } = await call(admin, { method: "GET", query: { preview: id(2) } });
    expect(body.html).toContain(">6</div>");
    expect(body.html).not.toContain(">10</div>");
  });

  it("writes to each person once, however often it is pressed", async () => {
    const first = await call(admin, { method: "POST", body: { action: "send" } });
    expect(first.body).toEqual({ sent: 4, failed: 0, remaining: 0 });
    expect(db.mails.map((m) => m.to)).toEqual(["u1@example.com", "u2@example.com", "u3@example.com", "u7@example.com"]);
    expect(db.mails[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect((await call(admin, { method: "POST", body: { action: "send" } })).body.sent).toBe(0);
    expect(db.mails).toHaveLength(4);
  });

  it("lets a failed send be retried", async () => {
    db.failFor = "u2@example.com";
    expect((await call(admin, { method: "POST", body: { action: "send" } })).body).toEqual({ sent: 3, failed: 1, remaining: 1 });
    db.failFor = "";
    expect((await call(admin, { method: "POST", body: { action: "send" } })).body).toEqual({ sent: 1, failed: 0, remaining: 0 });
  });

  it("sends a test only to the admin and doesn't count it", async () => {
    await call(admin, { method: "POST", body: { action: "test", userId: id(2) } });
    expect(db.mails.map((m) => m.to)).toEqual(["admin@example.com"]);
    expect(db.mails[0].subject.startsWith("[Prueba] Persona, tu lugar")).toBe(true);
    expect(db.t.lifecycle_emails.filter((r) => r.kind === "navidad_2026")).toHaveLength(0);
  });

  it("sends the admin one test of each version, never with someone else's unsubscribe link", async () => {
    expect((await call(admin, { method: "POST", body: { action: "tests" } })).body).toEqual({ sent: 3 });
    expect(db.mails.map((m) => m.to)).toEqual(Array(3).fill("admin@example.com"));
    expect(db.mails.map((m) => m.subject.slice(0, 15))).toEqual(["[Prueba 1 de 3]", "[Prueba 2 de 3]", "[Prueba 3 de 3]"]);
    await call(admin, { method: "POST", body: { action: "test", userId: id(2) } });
    for (const m of db.mails) {
      expect(m.headers["List-Unsubscribe"]).toBe(`<${unsubscribeUrl(id(0))}>`);
      for (const n of [1, 2, 3, 7]) expect(m.html + m.text).not.toContain(id(n));
    }
    expect(db.t.lifecycle_emails.filter((r) => r.kind === "navidad_2026")).toHaveLength(0);
  });

  it("refuses to send while the pictures aren't on the live site", async () => {
    db.live = false;
    expect((await call(admin, { method: "POST", body: { action: "send" } })).code).toBe(409);
    expect(db.mails).toHaveLength(0);
  });

  it("unsubscribes on POST only, and only with a valid link", async () => {
    const q = Object.fromEntries(new URL(unsubscribeUrl(id(1))).searchParams);
    expect((await call(baja, { method: "GET", query: q })).code).toBe(200);
    expect(db.t.lifecycle_emails).toHaveLength(1);
    expect((await call(baja, { method: "POST", query: { ...q, u: id(2) } })).code).toBe(400);
    expect((await call(baja, { method: "POST", query: q })).code).toBe(200);
    await call(admin, { method: "POST", body: { action: "send" } });
    expect(db.mails.map((m) => m.to)).not.toContain("u1@example.com");
  });
});
