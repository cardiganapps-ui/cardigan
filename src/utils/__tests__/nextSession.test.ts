import { describe, it, expect } from "vitest";
import { findNextSession, lastReadableNote, notePreview } from "../nextSession";
import { formatShortDate } from "../dates";

const now = new Date(2026, 5, 15, 10, 20);
const S = (day: number, time: string, over = {}) => ({
  id: `${day}-${time}`, patient_id: "p1", date: formatShortDate(new Date(2026, 5, day)), time, duration: 60,
  status: "scheduled", created_at: new Date(2026, 5, 1).toISOString(), ...over,
});

describe("findNextSession", () => {
  it("takes the earliest one still ahead", () => {
    const n = findNextSession([S(16, "09:00"), S(15, "13:00"), S(15, "11:00"), S(15, "08:00", { status: "completed" })], now)!;
    expect(n.session.id).toBe("15-11:00");
    expect(n).toMatchObject({ phase: "soon", minutes: 40 });
  });

  it("names how far away it is", () => {
    expect(findNextSession([S(15, "17:00")], now)?.phase).toBe("today");
    expect(findNextSession([S(16, "09:00")], now)?.phase).toBe("tomorrow");
    expect(findNextSession([S(19, "09:00")], now)?.phase).toBe("later");
  });

  it("keeps the current one on screen until it really ends", () => {
    expect(findNextSession([S(15, "10:00"), S(15, "11:00")], now)).toMatchObject({ phase: "now", minutes: 0, session: { id: "15-10:00" } });
    const long = S(15, "09:00", { duration: 90, status: "completed", _autoCompleted: true });
    expect(findNextSession([long], now)?.phase).toBe("now");
    expect(findNextSession([S(15, "09:00", { duration: 90, status: "completed" })], now)).toBeNull();
  });

  it("skips cancelled, past and far-off sessions", () => {
    expect(findNextSession([S(15, "11:00", { status: "cancelled" }), S(14, "11:00"), S(30, "11:00")], now)).toBeNull();
    expect(findNextSession([], now)).toBeNull();
  });

  it("doesn't bring back last year's session on the same date", () => {
    expect(findNextSession([S(15, "17:00", { created_at: "2025-06-01T12:00:00Z" })], now)).toBeNull();
  });
});

describe("lastReadableNote", () => {
  const n = (id: string, created_at: string, over = {}) => ({ id, patient_id: "p1", content: "texto", created_at, ...over });
  it("returns the newest one with text", () => {
    const list = [n("a", "2026-06-01"), n("b", "2026-06-10"), n("c", "2026-06-12", { content: " ", title: "" }), n("d", "2026-06-13", { patient_id: "p2" })];
    expect(lastReadableNote(list, "p1", true)?.id).toBe("b");
  });
  it("never shows ciphertext", () => {
    const list = [n("a", "2026-06-01"), n("b", "2026-06-10", { encrypted: true })];
    expect(lastReadableNote(list, "p1", false)?.id).toBe("a");
    expect(lastReadableNote(list, "p1", true)?.id).toBe("b");
  });
});

describe("notePreview", () => {
  it("drops formatting and cuts between words", () => {
    expect(notePreview("## Hoy\n- [ ] **Traer** diario\n- Dormir _bien_")).toBe("Hoy Traer diario Dormir _bien_");
    const cut = notePreview("palabra ".repeat(40), 50);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect(cut.endsWith("palabra…")).toBe(true);
    expect(notePreview(null)).toBe("");
  });
});
