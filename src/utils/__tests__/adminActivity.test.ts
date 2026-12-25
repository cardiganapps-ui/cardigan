import { describe, it, expect } from "vitest";
import {
  userStatus, buildCohorts, countByStatus, pickContactList, relativeDays, daysSince,
} from "../adminActivity";
import type { ActivityAccount } from "../adminActivity";

const NOW = new Date("2026-12-25T12:00:00Z").getTime();
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

describe("userStatus", () => {
  it("is not_activated until the first patient, however recently they signed in", () => {
    expect(userStatus({ patientCount: 0, lastActiveAt: ago(0) }, NOW)).toBe("not_activated");
  });
  it("switches at 14 and 30 days", () => {
    expect(userStatus({ patientCount: 3, lastActiveAt: ago(14) }, NOW)).toBe("active");
    expect(userStatus({ patientCount: 3, lastActiveAt: ago(15) }, NOW)).toBe("at_risk");
    expect(userStatus({ patientCount: 3, lastActiveAt: ago(30) }, NOW)).toBe("at_risk");
    expect(userStatus({ patientCount: 3, lastActiveAt: ago(31) }, NOW)).toBe("inactive");
  });
  it("treats a missing date as inactive and skips patient logins", () => {
    expect(userStatus({ patientCount: 3, lastActiveAt: null }, NOW)).toBe("inactive");
    expect(userStatus({ patientCount: 0, accountType: "patient" }, NOW)).toBeNull();
  });
});

describe("buildCohorts", () => {
  it("counts signups, activations and current activity per month, newest first", () => {
    const rows = buildCohorts([
      { userId: "a", firstSeen: "2026-10-10T12:00:00Z", patientCount: 2, status: "active" },
      { userId: "b", firstSeen: "2026-10-12T12:00:00Z", patientCount: 1, status: "inactive" },
      { userId: "c", firstSeen: "2026-10-15T12:00:00Z", patientCount: 0, status: "not_activated" },
      { userId: "d", firstSeen: "2026-11-15T12:00:00Z", patientCount: 0, status: "not_activated" },
      { userId: "e", firstSeen: "2026-11-15T12:00:00Z", accountType: "patient" },
    ]);
    expect(rows).toEqual([
      { month: "2026-11", signups: 1, activated: 0, active: 0 },
      { month: "2026-10", signups: 3, activated: 2, active: 1 },
    ]);
  });
});

describe("pickContactList", () => {
  const accounts: ActivityAccount[] = [
    { userId: "small", status: "at_risk", patientCount: 2 },
    { userId: "big", status: "at_risk", patientCount: 40 },
    { userId: "me", status: "at_risk", patientCount: 99 },
    { userId: "blocked", status: "at_risk", patientCount: 50, blocked: true },
    { userId: "new", status: "not_activated", firstSeen: ago(5) },
    { userId: "ancient", status: "not_activated", firstSeen: ago(200) },
    { userId: "fine", status: "active", patientCount: 10 },
  ];
  it("puts the largest quiet practices first, then recent signups", () => {
    expect(pickContactList(accounts, { excludeId: "me", now: NOW }).map((a) => a.userId))
      .toEqual(["big", "small", "new"]);
  });
  it("respects the limit", () => {
    expect(pickContactList(accounts, { limit: 1, now: NOW })).toHaveLength(1);
  });
});

describe("countByStatus / relativeDays / daysSince", () => {
  it("counts every status and ignores accounts without one", () => {
    expect(countByStatus([{ userId: "a", status: "active" }, { userId: "b", status: null }]))
      .toEqual({ active: 1, at_risk: 0, inactive: 0, not_activated: 0 });
  });
  it("formats and survives bad input", () => {
    expect(relativeDays(ago(0), NOW)).toBe("hoy");
    expect(relativeDays(ago(1), NOW)).toBe("ayer");
    expect(relativeDays(ago(20), NOW)).toBe("hace 20 d");
    expect(relativeDays(ago(95), NOW)).toBe("hace 3 meses");
    expect(relativeDays(null, NOW)).toBe("—");
    expect(daysSince("garbage", NOW)).toBeNull();
  });
});
