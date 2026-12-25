import { describe, it, expect } from "vitest";
import { monthRecap, recapToOffer, shiftMonth } from "../monthRecap";
import { formatShortDate } from "../dates";

const S = (y: number, m: number, d: number, over = {}) => {
  const date = new Date(y, m, d, 10);
  return { patient_id: "p1", patient: "Ana", date: formatShortDate(date), time: "10:00", duration: 60, status: "completed", created_at: date.toISOString(), ...over };
};
const P = (y: number, m: number, d: number, amount: number) => {
  const date = new Date(y, m, d, 10);
  return { patient_id: "p1", amount, date: formatShortDate(date), created_at: date.toISOString() };
};

describe("monthRecap", () => {
  it("adds up sessions, hours, people and income", () => {
    const r = monthRecap({
      year: 2026, month: 5,
      sessions: [S(2026, 5, 1), S(2026, 5, 8, { duration: 90 }), S(2026, 5, 9, { patient_id: "p2" }), S(2026, 4, 30), S(2026, 5, 10, { status: "scheduled" })],
      payments: [P(2026, 5, 2, 800), P(2026, 5, 9, 700), P(2026, 4, 30, 1000)],
      notes: [{ created_at: new Date(2026, 5, 3).toISOString() }, { created_at: new Date(2026, 4, 3).toISOString() }],
    });
    expect(r).toMatchObject({ sessions: 3, hours: 3.5, people: 2, income: 1500, notes: 1, sessionsDelta: 2, incomeDelta: 500, empty: false });
  });

  it("counts a person as new only in their first month", () => {
    const sessions = [S(2026, 4, 30), S(2026, 5, 1), S(2026, 5, 9, { patient_id: "p2" })];
    expect(monthRecap({ year: 2026, month: 5, sessions, payments: [] }).newPeople).toBe(1);
  });

  it("measures attendance only with enough sessions", () => {
    const held = [1, 2, 3].map(d => S(2026, 5, d));
    expect(monthRecap({ year: 2026, month: 5, sessions: held, payments: [] }).attendance).toBeNull();
    const all = [...held, S(2026, 5, 4, { status: "cancelled" })];
    expect(monthRecap({ year: 2026, month: 5, sessions: all, payments: [] }).attendance).toBe(75);
    // Paid for but missed isn't attendance.
    expect(monthRecap({ year: 2026, month: 5, sessions: [...held, S(2026, 5, 4, { status: "charged" })], payments: [] })).toMatchObject({ attendance: 75, sessions: 3 });
  });

  it("counts a group hour once, with everyone in it", () => {
    const g = { group_id: "g1", time: "18:00" };
    const r = monthRecap({ year: 2026, month: 5, payments: [], sessions: ["a", "b", "c"].map(id => S(2026, 5, 3, { ...g, patient_id: id })) });
    expect(r).toMatchObject({ sessions: 1, hours: 1, people: 3 });
  });

  it("finds the busiest weekday", () => {
    // 1, 8 and 15 June 2026 are Mondays.
    const r = monthRecap({ year: 2026, month: 5, payments: [], sessions: [S(2026, 5, 1), S(2026, 5, 8), S(2026, 5, 15), S(2026, 5, 10)] });
    expect(r.busiest).toBe(0);
    expect(r.byWeekday).toEqual([3, 0, 1, 0, 0, 0, 0]);
  });

  it("keeps other years out", () => {
    expect(monthRecap({ year: 2026, month: 5, sessions: [S(2025, 5, 3)], payments: [P(2025, 5, 3, 900)] })).toMatchObject({ sessions: 0, income: 0, empty: true });
  });

  it("has no comparison when the month before was empty", () => {
    expect(monthRecap({ year: 2026, month: 5, sessions: [S(2026, 5, 3)], payments: [] })).toMatchObject({ sessionsDelta: null, incomeDelta: null });
  });
});

describe("recapToOffer", () => {
  it("looks back during the first ten days", () => {
    expect(recapToOffer(new Date(2027, 0, 3))).toEqual({ year: 2026, month: 11 });
    expect(recapToOffer(new Date(2027, 0, 11))).toBeNull();
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  });
});
