import { describe, it, expect } from "vitest";
import { dayToClose, closeRows, needsClosing, usualMethod } from "../closeDay";
import { formatShortDate } from "../dates";

const at = (h: number, m = 0, day = 15) => new Date(2026, 5, day, h, m); // June 2026
const S = (over = {}, day = 15) => ({
  id: `s${Math.random()}`, patient_id: "p1", patient: "Ana", date: formatShortDate(at(9, 0, day)), time: "10:00",
  duration: 60, status: "scheduled", rate: 800, created_at: at(9, 0, 1).toISOString(), ...over,
});
const none: ReadonlySet<string> = new Set();

describe("dayToClose", () => {
  it("waits for the last session of the day to end", () => {
    const list = [S({ time: "10:00" }), S({ time: "17:00", duration: 90 })];
    expect(dayToClose(list, at(18, 0), none)).toBeNull();
    expect(dayToClose(list, at(18, 30), none)).toMatchObject({ iso: "2026-06-15", isToday: true });
  });

  it("ignores a cancelled last session", () => {
    const list = [S({ time: "10:00" }), S({ time: "19:00", status: "cancelled" })];
    expect(dayToClose(list, at(12, 0), none)?.sessions).toHaveLength(2);
  });

  it("never appears on a day without sessions, or with all of them cancelled", () => {
    expect(dayToClose([], at(20), none)).toBeNull();
    expect(dayToClose([S({ status: "cancelled" }), S({ status: "charged" })], at(20), none)).toBeNull();
  });

  it("offers yesterday until early afternoon, once", () => {
    const list = [S({}, 14)];
    expect(dayToClose(list, at(9), none)).toMatchObject({ iso: "2026-06-14", isToday: false });
    expect(dayToClose(list, at(14), none)).toBeNull();
    expect(dayToClose(list, at(9), new Set(["2026-06-14"]))).toBeNull();
  });

  it("stays away once closed", () => {
    expect(dayToClose([S()], at(20), new Set(["2026-06-15"]))).toBeNull();
  });

  it("doesn't confuse the same date of another year", () => {
    expect(dayToClose([S({ created_at: "2025-06-01T15:00:00Z" })], at(20), none)).toBeNull();
  });
});

describe("closeRows", () => {
  const day = (sessions: unknown[]) => ({ iso: "2026-06-15", isToday: true, sessions: sessions as never[] });
  const pat = (over = {}) => ({ id: "p1", name: "Ana", rate: 800, amountDue: 800, ...over });
  const run = (sessions: unknown[], patients: unknown[], payments: unknown[] = [], notes: unknown[] = []) =>
    closeRows({ day: day(sessions), patients: patients as never[], payments: payments as never[], notes: notes as never[] });

  it("suggests the session's own price, never more than what is owed", () => {
    expect(run([S({ rate: 650 })], [pat({ amountDue: 3000 })])[0]).toMatchObject({ payment: "ask", amount: 650 });
    expect(run([S()], [pat({ amountDue: 300 })])[0]).toMatchObject({ payment: "ask", amount: 300 });
  });

  it("doesn't ask someone who is up to date", () => {
    expect(run([S()], [pat({ amountDue: 0 })])[0]).toMatchObject({ payment: "covered", amount: 0 });
  });

  it("doesn't ask twice when that day's payment is already in", () => {
    const paid = { patient_id: "p1", amount: 800, date: "15-Jun", created_at: at(11).toISOString() };
    expect(run([S()], [pat({ amountDue: 1600 })], [paid])[0]).toMatchObject({ payment: "recorded", recorded: 800, amount: 0 });
    const older = { ...paid, date: "14-Jun" };
    expect(run([S()], [pat()], [older])[0].payment).toBe("ask");
  });

  it("splits the balance between two sessions of the same person", () => {
    const rows = run([S(), S({ time: "12:00" })], [pat({ amountDue: 1000 })]);
    expect(rows.map(r => r.amount)).toEqual([800, 200]);
    expect(run([S(), S({ time: "12:00" })], [pat({ amountDue: 800 })]).map(r => r.payment)).toEqual(["ask", "covered"]);
  });

  it("leaves out what was already cancelled", () => {
    expect(run([S(), S({ status: "cancelled" }), S({ status: "charged" })], [pat()])).toHaveLength(1);
  });

  it("knows which sessions already have a note", () => {
    const s = S();
    expect(run([s], [pat()], [], [{ session_id: s.id }])[0].hasNote).toBe(true);
  });

  it("asks for nothing when every session is settled", () => {
    expect(needsClosing(run([S({ status: "completed" })], [pat({ amountDue: 0 })]))).toBe(false);
    expect(needsClosing(run([S({ status: "completed", _autoCompleted: true })], [pat({ amountDue: 0 })]))).toBe(true);
    expect(needsClosing(run([S({ status: "completed" })], [pat()]))).toBe(true);
  });
});

describe("usualMethod", () => {
  it("is the one used last", () => {
    const list = [
      { patient_id: "p1", method: "Efectivo", date: "1-Jun", created_at: at(9, 0, 1).toISOString() },
      { patient_id: "p1", method: "Transferencia", date: "8-Jun", created_at: at(9, 0, 8).toISOString() },
      { patient_id: "p2", method: "Tarjeta", date: "9-Jun", created_at: at(9, 0, 9).toISOString() },
    ];
    expect(usualMethod(list, "p1")).toBe("Transferencia");
    expect(usualMethod(list, "p3")).toBeNull();
  });
});
