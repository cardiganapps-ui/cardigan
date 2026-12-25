import { describe, it, expect } from "vitest";
import { parsePatientList, parseVCards, parseImportFile, readTime, tidyName, nameKey } from "../patientImport";

const one = (line: string) => parsePatientList(line)[0];

describe("parsePatientList — one person per line", () => {
  it("reads name, day, time and price", () => {
    expect(one("Ana López, lunes 10:00, $800")).toEqual({
      name: "Ana López", phone: "", email: "", rate: 800, slots: [{ day: "Lunes", time: "10:00" }], frequency: "weekly",
    });
  });

  it("accepts the details in any order and with any separator", () => {
    for (const line of [
      "Ana López lunes 10:00 800",
      "Ana López - lunes - 10:00 - 800",
      "Ana López; 800; lunes; 10:00",
      "Ana López\tlunes\t10:00\t800",
      "lunes 10:00 Ana López $800",
      "10:00 lunes Ana López 800 pesos",
      "1. Ana López, lunes a las 10:00, 800 mxn",
      "• Ana López (lunes 10:00) $800",
    ]) {
      expect(one(line), line).toMatchObject({ name: "Ana López", rate: 800, slots: [{ day: "Lunes", time: "10:00" }] });
    }
  });

  it("keeps a plain name plain", () => {
    expect(one("María de la Cruz")).toEqual({ name: "María de la Cruz", phone: "", email: "", rate: null, slots: [], frequency: "weekly" });
  });

  it("shares one time between several days, and pairs several times", () => {
    expect(one("Luis Pérez martes y jueves 5pm").slots).toEqual([
      { day: "Martes", time: "17:00" }, { day: "Jueves", time: "17:00" }]);
    expect(one("Luis Pérez lunes 10:00, miércoles 12:30").slots).toEqual([
      { day: "Lunes", time: "10:00" }, { day: "Miércoles", time: "12:30" }]);
    expect(one("Luis Pérez lun 10, mié 12").slots).toEqual([
      { day: "Lunes", time: "10:00" }, { day: "Miércoles", time: "12:00" }]);
  });

  it("leaves the time open when only the day is given", () => {
    expect(one("Ana López, viernes").slots).toEqual([{ day: "Viernes", time: "" }]);
  });

  it("reads how often, so a fortnightly patient isn't booked weekly", () => {
    expect(one("Regina Díaz quincenal martes 11")).toMatchObject({ name: "Regina Díaz", frequency: "biweekly", slots: [{ day: "Martes", time: "11:00" }] });
    expect(one("Regina Díaz, martes 11:00, cada 15 días, 800")).toMatchObject({ name: "Regina Díaz", frequency: "biweekly", rate: 800 });
    expect(one("Regina Díaz martes 11:00 mensual").frequency).toBe("monthly");
    expect(one("Regina Díaz martes 11:00").frequency).toBe("weekly");
  });

  it("takes the start of a range", () => {
    expect(one("Carlos Ruiz lunes 9-10 am 800")).toMatchObject({ rate: 800, slots: [{ day: "Lunes", time: "09:00" }] });
    expect(one("Carlos Ruiz lunes 10:00 a 11:00").slots).toEqual([{ day: "Lunes", time: "10:00" }]);
    expect(one("Carlos Ruiz lunes 11-1 pm").slots).toEqual([{ day: "Lunes", time: "11:00" }]);
    expect(one("Carlos Ruiz lunes 4-5pm").slots).toEqual([{ day: "Lunes", time: "16:00" }]);
  });

  it("ignores a time with no day", () => {
    expect(one("Ana López 10:00")).toMatchObject({ name: "Ana López", slots: [], rate: null });
  });

  it("doesn't mistake a surname for a day", () => {
    expect(one("Lucía Mar 800")).toMatchObject({ name: "Lucía Mar", rate: 800, slots: [] });
    expect(one("Domingo Vie")).toMatchObject({ slots: [{ day: "Domingo", time: "" }] }); // shown for review
    expect(one("Marta Juárez, martes 9:00")).toMatchObject({ name: "Marta Juárez", slots: [{ day: "Martes", time: "09:00" }] });
  });

  it("tells phones, prices and times apart", () => {
    for (const tel of ["5512345678", "55 1234 5678", "55-1234-5678", "(55) 1234 5678", "55 12 34 56 78", "555 123 4567"]) {
      const r = one(`Ana López ${tel} lunes 10:00 $1,200`);
      expect(r.name, tel).toBe("Ana López");
      expect(r.phone, tel).toBe(tel.replace(/\D/g, ""));
      expect(r.rate, tel).toBe(1200);
      expect(r.slots, tel).toEqual([{ day: "Lunes", time: "10:00" }]);
    }
    expect(one("Ana López +52 55 1234 5678").phone).toBe("525512345678");
    expect(one("Ana López lunes 10 800 5512345678")).toMatchObject({ phone: "5512345678", rate: 800, slots: [{ day: "Lunes", time: "10:00" }] });
  });

  it("reads an email", () => {
    expect(one("Ana López ana.lopez@correo.com 700")).toMatchObject({ name: "Ana López", email: "ana.lopez@correo.com", rate: 700 });
  });

  it("skips blank lines, a header row and lines with no name", () => {
    const rows = parsePatientList("Nombre,Día,Hora,Honorarios\n\nAna López,lunes,10:00,800\n12345\n   \nLuis Pérez,martes,11:00,700");
    expect(rows.map(r => r.name)).toEqual(["Ana López", "Luis Pérez"]);
    expect(rows[1]).toMatchObject({ rate: 700, slots: [{ day: "Martes", time: "11:00" }] });
  });

  it("reads quoted spreadsheet cells", () => {
    expect(one('"Ana López","lunes","10:00","1,200"')).toMatchObject({ name: "Ana López", rate: 1200, slots: [{ day: "Lunes", time: "10:00" }] });
  });

  it("joins the same person written twice", () => {
    const rows = parsePatientList("Ana Lopez lunes 10:00 800\nana lópez jueves 10:00");
    expect(rows).toHaveLength(1);
    expect(rows[0].slots).toHaveLength(2);
  });

  it("returns nothing for empty input", () => {
    expect(parsePatientList("")).toEqual([]);
    expect(parsePatientList(null)).toEqual([]);
  });
});

describe("readTime", () => {
  it("handles am/pm and bare hours", () => {
    expect(readTime("10")).toBe("10:00");
    expect(readTime("4")).toBe("16:00");
    expect(readTime("7", "30")).toBe("19:30");
    expect(readTime("07", "30")).toBe("07:30");
    expect(readTime("7", "00", "am")).toBe("07:00");
    expect(readTime("12", "00", "p.m.")).toBe("12:00");
    expect(readTime("12", "00", "a.m.")).toBe("00:00");
    expect(readTime("16", "15")).toBe("16:15");
    expect(readTime("25")).toBe("");
    expect(readTime("10", "75")).toBe("");
  });
});

describe("tidyName / nameKey", () => {
  it("fixes shouting and flat names only", () => {
    expect(tidyName("ANA LÓPEZ")).toBe("Ana López");
    expect(tidyName("maría de la cruz")).toBe("María de la Cruz");
    expect(tidyName("Ana McGregor")).toBe("Ana McGregor");
  });
  it("compares without accents or case", () => {
    expect(nameKey("  Ana  LÓPEZ ")).toBe(nameKey("ana lopez"));
  });
});

describe("parseVCards", () => {
  const card = (body: string) => `BEGIN:VCARD\r\nVERSION:3.0\r\n${body}\r\nEND:VCARD\r\n`;

  it("reads name, first phone and email", () => {
    const rows = parseVCards(card("N:López;Ana;;;\r\nFN:Ana López\r\nitem1.TEL;type=CELL:+52 55 1234 5678\r\nTEL:5599999999\r\nEMAIL;type=HOME:ana@correo.com"));
    expect(rows).toEqual([{ name: "Ana López", phone: "525512345678", email: "ana@correo.com", rate: null, slots: [], frequency: "weekly" }]);
  });

  it("falls back to N, unfolds lines and decodes old exports", () => {
    expect(parseVCards(card("N:Pérez;Luis;;;"))[0].name).toBe("Luis Pérez");
    expect(parseVCards(card("FN:María de la\r\n  Cruz"))[0].name).toBe("María de la Cruz");
    expect(parseVCards(card("FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Jos=C3=A9 Ru=C3=ADz"))[0].name).toBe("José Ruíz");
  });

  it("drops cards without a name", () => {
    expect(parseVCards(card("TEL:5512345678"))).toEqual([]);
  });

  it("is picked automatically for a contacts file", () => {
    expect(parseImportFile(card("FN:Ana López")).contacts).toBe(true);
    expect(parseImportFile("Ana López, lunes 10:00").contacts).toBe(false);
  });
});
