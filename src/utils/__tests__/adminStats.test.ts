import { describe, it, expect } from "vitest";
import {
  buildUsageDays, countUsed, dayKey, deviceLabel, practiceStats, shiftDay, usedPerWeek, weekStart,
} from "../adminStats";
import type { StatSession } from "../adminStats";
import { computeConsumedByPatient, applyConsumedToPatients } from "../accounting";
import { isoToShortDate } from "../dates";

// Friday 25 Dec 2026, 12:00 in Mexico City.
const NOW = new Date("2026-12-25T18:00:00Z");
const TODAY = "2026-12-25";
const on = (offset: number) => isoToShortDate(shiftDay(TODAY, offset));
const ses = (offset: number, status = "scheduled", extra: Partial<StatSession> = {}): StatSession => ({
  patient_id: "p", status, date: on(offset), time: "10:00", rate: 500,
  created_at: `${shiftDay(TODAY, Math.min(offset, 0) - 5)}T18:00:00Z`, ...extra,
});
const patient = { id: "p", status: "active", rate: 500, paid: 0, opening_balance: 0, created_at: "2026-01-10T18:00:00Z" };
const stats = (sessions: StatSession[], over = {}) => practiceStats({ patients: [patient], sessions, payments: [], ...over }, NOW);

describe("day helpers", () => {
  it("places an instant on the Mexico City calendar", () => {
    expect(dayKey("2026-12-25T05:59:00Z")).toBe("2026-12-24");
    expect(dayKey("2026-12-25T06:01:00Z")).toBe("2026-12-25");
    expect(dayKey(null)).toBeNull();
    expect(dayKey("nope")).toBeNull();
  });
  it("finds the Monday, across months and on the day itself", () => {
    expect(weekStart("2026-12-25")).toBe("2026-12-21");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(weekStart("2026-11-01")).toBe("2026-10-26");
  });
});

describe("usage", () => {
  const days = buildUsageDays(
    ["2026-12-25", "2026-12-01"],
    [
      { day: "2026-12-24", kind: "payments" }, { day: "2026-12-24", kind: "payments" },
      { day: "2026-12-23" },                        // auto-created rows
      { day: "2026-01-01", kind: "notes" },         // outside the range
      { day: null, kind: "notes" },
    ], TODAY, 56,
  );
  it("counts a day once however much was saved", () => {
    expect(days).toHaveLength(56);
    expect(days[55].day).toBe(TODAY);
    expect(countUsed(days, 30)).toBe(4);
    expect(days.find((d) => d.day === "2026-12-24")).toMatchObject({ total: 2, saves: { payments: 2 } });
  });
  it("treats auto-created rows as use, not as something the user did", () => {
    expect(days.find((d) => d.day === "2026-12-23")).toMatchObject({ used: true, total: 0 });
  });
  it("splits into weeks and previous periods", () => {
    expect(usedPerWeek(days, 8)).toEqual([0, 0, 0, 0, 1, 0, 0, 3]);
    expect(countUsed(days, 7, 7)).toBe(0);
  });
});

describe("practiceStats", () => {
  it("counts sessions whose slot passed, not only the ones marked completed", () => {
    const r = stats([ses(-1), ses(-2, "completed"), ses(-40), ses(3), ses(20)]).sessions;
    expect(r).toMatchObject({ done: 3, done30: 2, donePrev30: 1, next7: 1, upcoming: 2, lastDay: "2026-12-24" });
  });
  it("waits for today's session to finish, on the practice's clock", () => {
    expect(stats([ses(0, "scheduled", { time: "10:00" })]).sessions.done).toBe(1); // ended 11:00
    expect(stats([ses(0, "scheduled", { time: "11:30" })]).sessions.done).toBe(0); // ends 12:30
  });
  it("keeps cancellations out of sessions given, charged or not", () => {
    const r = stats([ses(-1, "cancelled"), ses(-1, "charged")]);
    expect(r.sessions).toMatchObject({ done: 0, cancelled30: 1, charged30: 1 });
    expect(r.owed).toBe(500); // the charged one is still owed
  });
  it("uses the session date, not when the rows were created", () => {
    // 15 weeks of a recurring schedule created today.
    const rows = Array.from({ length: 15 }, (_, i) => ses((i + 1) * 7, "scheduled", { created_at: NOW.toISOString() }));
    expect(stats(rows).sessions).toMatchObject({ done30: 0, next7: 1, upcoming: 15 });
  });
  it("matches the app's own balance and leaves prospects out", () => {
    const sessions = [ses(-1), ses(-8), ses(-9, "scheduled", { patient_id: "x" }), ses(4)];
    const patients = [{ ...patient, paid: 300, opening_balance: 50 }, { ...patient, id: "x", status: "potential" }];
    const due = applyConsumedToPatients([patients[0]], computeConsumedByPatient(sessions, new Map(), NOW))[0].amountDue;
    const r = stats(sessions, { patients });
    expect(r.owed).toBe(due);
    expect(r.owed).toBe(750);
    expect(r.patients).toMatchObject({ total: 1, active: 1 });
  });
  it("dates payments by the day they were made", () => {
    const payments = [
      { date: on(-2), amount: 700, created_at: NOW.toISOString() },
      { date: on(-45), amount: 100, created_at: NOW.toISOString() }, // entered late
    ];
    expect(stats([], { payments }).payments).toEqual({ count: 2, count30: 1, amount30: 700, amountPrev30: 100 });
  });
  it("lays sessions out over twelve Monday weeks", () => {
    const { weeks } = stats([ses(-1), ses(-4), ses(-5)]);
    expect(weeks).toHaveLength(12);
    expect(weeks[11]).toEqual({ start: "2026-12-21", sessions: 2 });
    expect(weeks[10]).toEqual({ start: "2026-12-14", sessions: 1 });
  });
});

describe("deviceLabel", () => {
  it("tells devices and app from browser", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148")).toBe("iPhone (app)");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1")).toBe("iPhone (navegador)");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 13; ZTE Build/TP1A; wv) AppleWebKit/537.36 Chrome/149 Mobile Safari/537.36")).toBe("Android (app)");
    expect(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26 Safari/605.1.15")).toBe("Mac (navegador)");
    expect(deviceLabel(null)).toBe("Otro dispositivo");
  });
});
