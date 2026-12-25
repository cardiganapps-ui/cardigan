import { describe, it, expect, vi, afterEach } from "vitest";
import {
  SHORT_MONTHS, formatShortDate, formatShortDateWithYear, normalizeShortDate,
  shortDateToISO, isoToShortDate, isoToShortDateWithYear,
  toISODate, parseShortDate, parseLocalDate, getInitials, formatCurrency, rowISO, moneyRowISO,
} from "../dates";

describe("formatShortDate", () => {
  it("formats a Date to 'D-Mon'", () => {
    expect(formatShortDate(new Date(2026, 3, 10))).toBe("10-Abr");
    expect(formatShortDate(new Date(2026, 0, 1))).toBe("1-Ene");
    expect(formatShortDate(new Date(2026, 11, 25))).toBe("25-Dic");
  });
});

describe("formatShortDateWithYear", () => {
  it("appends a 2-digit year", () => {
    expect(formatShortDateWithYear(new Date(2026, 3, 10))).toBe("10-Abr-26");
    expect(formatShortDateWithYear(new Date(2025, 11, 31))).toBe("31-Dic-25");
  });
});

describe("normalizeShortDate", () => {
  it("converts legacy 'D MMM' to 'D-MMM'", () => {
    expect(normalizeShortDate("10 Abr")).toBe("10-Abr");
    expect(normalizeShortDate("1 Ene")).toBe("1-Ene");
  });

  it("is idempotent on canonical form", () => {
    expect(normalizeShortDate("10-Abr")).toBe("10-Abr");
  });

  it("leaves unparseable input alone", () => {
    expect(normalizeShortDate("")).toBe("");
    expect(normalizeShortDate(null)).toBe(null);
    expect(normalizeShortDate("garbage")).toBe("garbage");
  });
});

describe("shortDateToISO", () => {
  it("converts 'D-Mon' to ISO using closest year to reference", () => {
    const ref = new Date(2026, 3, 10);
    expect(shortDateToISO("10-Abr", ref)).toBe("2026-04-10");
    expect(shortDateToISO("1-Ene", ref)).toBe("2026-01-01");
    expect(shortDateToISO("25-Dic", ref)).toBe("2025-12-25");
  });

  it("also accepts the legacy space-separated form", () => {
    const ref = new Date(2026, 3, 10);
    expect(shortDateToISO("10 Abr", ref)).toBe("2026-04-10");
  });

  it("handles year boundary: Dec date in January resolves to previous year", () => {
    const jan = new Date(2027, 0, 5);
    expect(shortDateToISO("31-Dic", jan)).toBe("2026-12-31");
  });

  it("handles year boundary: Jan date in December resolves to next year", () => {
    const dec = new Date(2026, 11, 28);
    expect(shortDateToISO("2-Ene", dec)).toBe("2027-01-02");
  });

  it("returns today for null/invalid input", () => {
    expect(shortDateToISO(null)).toBeTruthy();
    expect(shortDateToISO("invalid")).toBeTruthy();
  });
});

describe("isoToShortDate", () => {
  it("converts ISO to 'D-Mon'", () => {
    expect(isoToShortDate("2026-04-10")).toBe("10-Abr");
    expect(isoToShortDate("2026-01-01")).toBe("1-Ene");
    expect(isoToShortDate("2026-12-25")).toBe("25-Dic");
  });

  it("returns today for null input", () => {
    expect(isoToShortDate(null)).toBeTruthy();
  });
});

describe("isoToShortDateWithYear", () => {
  it("converts ISO to 'D-Mon-YY'", () => {
    expect(isoToShortDateWithYear("2026-04-10")).toBe("10-Abr-26");
    expect(isoToShortDateWithYear("2025-12-31")).toBe("31-Dic-25");
  });
});

describe("toISODate", () => {
  it("formats a Date to YYYY-MM-DD", () => {
    expect(toISODate(new Date(2026, 3, 10))).toBe("2026-04-10");
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("parseShortDate", () => {
  it("parses 'D-Mon' to a Date", () => {
    const d = parseShortDate("10-Abr");
    expect(d.getDate()).toBe(10);
    expect(d.getMonth()).toBe(3);
  });

  it("also accepts the legacy 'D MMM' form", () => {
    const d = parseShortDate("10 Abr");
    expect(d.getDate()).toBe(10);
    expect(d.getMonth()).toBe(3);
  });

  it("handles single-digit days", () => {
    const d = parseShortDate("5-Ene");
    expect(d.getDate()).toBe(5);
    expect(d.getMonth()).toBe(0);
  });

  it("infers previous year for Dec date when reference is January", () => {
    const ref = new Date(2027, 0, 10);
    const d = parseShortDate("28-Dic", ref);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(28);
  });

  it("infers next year for Jan date when reference is December", () => {
    const ref = new Date(2026, 11, 30);
    const d = parseShortDate("3-Ene", ref);
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(3);
  });
});

describe("parseLocalDate", () => {
  it("parses ISO string to local Date", () => {
    const d = parseLocalDate("2026-04-10");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(3);
    expect(d.getDate()).toBe(10);
  });
});

describe("getInitials", () => {
  it("returns first and last initials for multi-word names", () => {
    expect(getInitials("Diego Gaxiola")).toBe("DG");
    expect(getInitials("Ana María López")).toBe("AL");
  });

  it("returns first two chars for single-word names", () => {
    expect(getInitials("Diego")).toBe("DI");
  });

  it("handles extra whitespace", () => {
    expect(getInitials("  Juan  Pérez  ")).toBe("JP");
  });
});

describe("formatCurrency", () => {
  it("formats numbers with $ prefix", () => {
    expect(formatCurrency(1000)).toBe("$1,000");
    expect(formatCurrency(0)).toBe("$0");
  });

  it("handles null/undefined", () => {
    expect(formatCurrency(null)).toBe("$0");
    expect(formatCurrency(undefined)).toBe("$0");
  });
});

describe("display-language layer (English UI)", () => {
  // Imported lazily so the module-level flag reset is explicit per test.
  it("passes through unchanged in Spanish (default)", async () => {
    const { displayShortDate, displayDayName, setDateDisplayLang } = await import("../dates");
    setDateDisplayLang("es");
    expect(displayShortDate("8-Abr")).toBe("8-Abr");
    expect(displayDayName("Lunes")).toBe("Lunes");
  });

  it("translates month abbreviations and day names in English", async () => {
    const { displayShortDate, displayDayName, setDateDisplayLang } = await import("../dates");
    setDateDisplayLang("en");
    try {
      expect(displayShortDate("8-Abr")).toBe("8-Apr");
      expect(displayShortDate("14-Abr-26")).toBe("14-Apr-26");
      expect(displayShortDate("14 Abr")).toBe("14-Apr");   // legacy space form
      expect(displayShortDate("1-Ene")).toBe("1-Jan");
      expect(displayShortDate("31-Dic")).toBe("31-Dec");
      expect(displayDayName("Lunes")).toBe("Monday");
      expect(displayDayName("Miércoles")).toBe("Wednesday");
      expect(displayDayName("Sáb")).toBe("Sat");
    } finally {
      setDateDisplayLang("es");
    }
  });

  it("returns garbage/empty input unchanged (idempotent + safe)", async () => {
    const { displayShortDate, displayDayName, setDateDisplayLang } = await import("../dates");
    setDateDisplayLang("en");
    try {
      expect(displayShortDate("8-Apr")).toBe("8-Apr");   // already English → unchanged
      expect(displayShortDate("hola")).toBe("hola");
      expect(displayShortDate(null)).toBe("");
      expect(displayDayName("Monday")).toBe("Monday");
      expect(displayDayName(undefined)).toBe("");
    } finally {
      setDateDisplayLang("es");
    }
  });
});

/* Stored dates have no year. Read from late December, a March row used to
   resolve to NEXT March and leave "Este año" (98 real payments, 2026-12-25). */
describe("rowISO / moneyRowISO", () => {
  afterEach(() => { vi.useRealTimers(); });
  const at = (iso: string) => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };

  it("keeps old rows in the year they were recorded", () => {
    at("2026-12-25T18:00:00Z");
    const row = { date: "10-Mar", created_at: "2026-03-10T15:00:00Z" };
    expect(shortDateToISO(row.date)).toBe("2027-03-10"); // the trap
    expect(rowISO(row)).toBe("2026-03-10");
    expect(moneyRowISO(row)).toBe("2026-03-10");
  });

  it("resolves dates across New Year from either side", () => {
    at("2027-01-05T18:00:00Z");
    expect(moneyRowISO({ date: "30-Dic", created_at: "2027-01-02T15:00:00Z" })).toBe("2026-12-30");
    expect(rowISO({ date: "8-Ene", created_at: "2026-12-20T15:00:00Z" })).toBe("2027-01-08");
  });

  it("reads money typed in long after the fact as past, but sessions as upcoming", () => {
    at("2026-12-25T18:00:00Z");
    const row = { date: "10-Mar", created_at: "2026-12-20T15:00:00Z" };
    expect(moneyRowISO({ ...row })).toBe("2026-03-10");
    expect(rowISO({ ...row })).toBe("2027-03-10");
  });

  it("allows a payment dated a few weeks ahead", () => {
    at("2026-12-25T18:00:00Z");
    expect(moneyRowISO({ date: "5-Ene", created_at: "2026-12-24T15:00:00Z" })).toBe("2027-01-05");
  });

  it("follows an edit made to the same row object", () => {
    at("2026-12-25T18:00:00Z");
    const row = { date: "10-Mar", created_at: "2026-03-10T15:00:00Z" };
    rowISO(row);
    row.date = "11-Mar";
    expect(rowISO(row)).toBe("2026-03-11");
  });

  it("survives rows without created_at or date", () => {
    at("2026-12-25T18:00:00Z");
    expect(rowISO({ date: "20-Dic" })).toBe("2026-12-20");
    expect(moneyRowISO({ date: "20-Dic", created_at: "nonsense" })).toBe("2026-12-20");
    expect(rowISO({ date: null })).toBe(todayFallback());
  });
});

function todayFallback() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
