import { describe, it, expect } from "vitest";
import { collectMessage, firstName, whatsappLink, whatsappNumber, COLLECT_TONES } from "../collectMessage";

describe("whatsappNumber", () => {
  it("adds Mexico's code and drops the old mobile 1", () => {
    expect(whatsappNumber("55 1234 5678")).toBe("525512345678");
    expect(whatsappNumber("+52 55 1234 5678")).toBe("525512345678");
    expect(whatsappNumber("+52 1 55 1234 5678")).toBe("525512345678");
    expect(whatsappNumber("+1 415 555 2671")).toBe("14155552671");
  });
  it("refuses what can't be a number", () => {
    expect(whatsappNumber("12345")).toBe("");
    expect(whatsappNumber(null)).toBe("");
  });
});

describe("whatsappLink", () => {
  it("keeps accents, breaks and symbols intact", () => {
    const text = "Hola, Íñigo & Ana\n$1,200";
    const url = new URL(whatsappLink("5512345678", text));
    expect(url.pathname).toBe("/525512345678");
    expect(url.searchParams.get("text")).toBe(text);
  });
  it("lets WhatsApp ask who when there is no phone", () => {
    expect(whatsappLink("", "Hola")).toBe("https://wa.me/?text=Hola");
  });
});

describe("collectMessage", () => {
  it("greets by first name and states the amount", () => {
    for (const tone of COLLECT_TONES) {
      const m = collectMessage({ patient: { name: "Ana López" }, amount: 1200, tone });
      expect(m).toContain("Hola, Ana.");
      expect(m).toContain("$1,200");
      // Never says what it is about.
      expect(m).not.toMatch(/terapia|sesi[oó]n|consulta|psic/i);
    }
  });
  it("writes to the parent of a minor, about the minor", () => {
    const m = collectMessage({ patient: { name: "Leo Cruz", parent: "Carmen Ortega" }, amount: 800, tone: "warm" });
    expect(m).toContain("Hola, Carmen.");
    expect(m).toContain("saldo pendiente de Leo es de $800");
  });
  it("adds the payment details only when there are any", () => {
    const base = { patient: { name: "Ana" }, amount: 1, tone: "direct" as const };
    expect(collectMessage({ ...base, paymentDetails: "  " })).not.toContain("Datos");
    expect(collectMessage({ ...base, paymentDetails: "BBVA 0123" }).endsWith("Datos para el pago:\nBBVA 0123")).toBe(true);
  });
});

describe("firstName", () => {
  it("handles titles and short openings", () => {
    expect(firstName("Dr. José Luis Díaz")).toBe("José");
    expect(firstName("Ma. José Vargas")).toBe("Ma. José");
    expect(firstName("Ana")).toBe("Ana");
    expect(firstName("")).toBe("");
  });
});
