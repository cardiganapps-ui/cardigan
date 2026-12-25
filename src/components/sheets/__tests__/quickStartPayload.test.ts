import { describe, it, expect } from "vitest";
import { draftIssues, draftOverlaps, draftPayload, firstDay, type DraftRow } from "../quickStartPayload";

const row = (id: string, over: Partial<DraftRow> = {}): DraftRow =>
  ({ id, name: `Persona ${id}`, phone: "", email: "", rate: "", slots: [], frequency: "weekly", ...over });
const defaults = { rate: "800", duration: "60", modality: "presencial" };
const monday = (h: number) => new Date(2026, 5, 15, h, 0); // Monday 15 June 2026

describe("draftIssues", () => {
  it("passes complete rows", () => {
    expect(draftIssues([row("a"), row("b", { slots: [{ day: "Lunes", time: "10:00" }] })], defaults, []).size).toBe(0);
  });
  it("catches people already in the account, whatever the accents", () => {
    expect(draftIssues([row("a", { name: "ana lopez" })], defaults, ["Ana López"]).get("a")).toBe("exists");
  });
  it("catches repeats, empty names and missing hours", () => {
    const m = draftIssues([row("a", { name: "Ana" }), row("b", { name: "Ána" }), row("c", { name: " " }), row("d", { slots: [{ day: "Lunes", time: "" }] })], defaults, []);
    expect([...m]).toEqual([["b", "repeated"], ["c", "name"], ["d", "time"]]);
  });
  it("wants a price from somewhere, and accepts zero", () => {
    expect(draftIssues([row("a")], { ...defaults, rate: "" }, []).get("a")).toBe("rate");
    expect(draftIssues([row("a", { rate: "0" })], { ...defaults, rate: "" }, []).size).toBe(0);
    expect(draftIssues([row("a")], { ...defaults, rate: "0" }, []).size).toBe(0);
  });
});

describe("draftOverlaps", () => {
  it("points at whoever has the hour", () => {
    const slot = [{ day: "Lunes", time: "10:00" }];
    const m = draftOverlaps([row("a", { name: "Ana", slots: slot }), row("b", { slots: slot })], []);
    expect([...m]).toEqual([["b", "Ana"]]);
    expect(draftOverlaps([row("a", { slots: slot })], [{ status: "scheduled", day: "Lunes", time: "10:00", patient: "Luis" }]).get("a")).toBe("Luis");
    expect(draftOverlaps([row("a", { slots: slot })], [{ status: "cancelled", day: "Lunes", time: "10:00" }]).size).toBe(0);
  });
});

describe("firstDay", () => {
  it("never books an hour that already went by", () => {
    const slot = [{ day: "Lunes", time: "10:00" }];
    expect(firstDay(slot, monday(9))).toBe("2026-06-15");
    expect(firstDay(slot, monday(10))).toBe("2026-06-16");
    expect(firstDay(slot, monday(18))).toBe("2026-06-16");
    expect(firstDay([{ day: "Martes", time: "10:00" }], monday(18))).toBe("2026-06-15");
  });
});

describe("draftPayload", () => {
  it("books a weekly hour at the person's own price", () => {
    const p = draftPayload(row("a", { name: " Ana López ", rate: "650", phone: "55 1234 5678", slots: [{ day: "Martes", time: "10:00" }], frequency: "biweekly" }), defaults, monday(9));
    expect(p).toMatchObject({ name: "Ana López", rate: 650, phone: "5512345678", recurring: true, schedulingMode: "recurring", startDate: "2026-06-15" });
    expect(p.schedules).toEqual([{ day: "Martes", time: "10:00", duration: 60, modality: "presencial", frequency: "biweekly" }]);
  });
  it("creates no sessions for someone without an hour", () => {
    expect(draftPayload(row("a"), defaults, monday(9))).toMatchObject({ rate: 800, recurring: false, schedulingMode: "episodic", schedules: [], startDate: undefined });
  });
  it("keeps a free session free", () => {
    expect(draftPayload(row("a", { rate: "0" }), defaults, monday(9)).rate).toBe(0);
  });
});
