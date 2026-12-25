/* ── Patient list import ──────────────────────────────────────────────
   Turns what a practitioner already has — a pasted list, a spreadsheet
   saved as CSV, or exported phone contacts — into rows to review before
   anything is created. Pure text in, plain rows out: nothing here writes.

   The reader is deliberately forgiving. One line per person, details in
   any order:
     Ana López, lunes 10:00, $800
     Luis Pérez - martes y jueves 5pm - 55 1234 5678
     María de la Cruz
   Whatever isn't recognised is left out of the name's way and shown on
   the review screen, where every field can be corrected. */

import { phoneDigits } from "./contact";
import { RECURRENCE_FREQUENCY, DEFAULT_RECURRENCE_FREQUENCY } from "../data/constants";

export interface ImportSlot {
  /** Weekday as stored in sessions.day ("Lunes"). */
  day: string;
  /** "HH:MM", or "" when the line named a day but no time. */
  time: string;
}

export interface ImportedPatient {
  name: string;
  phone: string;
  email: string;
  rate: number | null;
  slots: ImportSlot[];
  /** How often the slots repeat. Weekly unless the line says otherwise. */
  frequency: string;
}

/** More than this in one go is a mistake (a whole address book), not a practice. */
export const MAX_IMPORT = 100;

const DAYS: [RegExp, string][] = [
  [/^lun/, "Lunes"], [/^mar/, "Martes"], [/^mi[eé]/, "Miércoles"], [/^jue/, "Jueves"],
  [/^vie/, "Viernes"], [/^s[aá]b/, "Sábado"], [/^dom/, "Domingo"],
];
const DAY_FULL = "lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?";
const DAY_SHORT = "lun|mar|mi[eé]|jue|vie|s[aá]b|dom";
const EMAIL = /[^\s,;<>|]+@[^\s,;<>|]+\.[^\s,;<>|]+/;
/* Mexican numbers as people write them: 5512345678, 55 1234 5678,
   (555) 123-4567, 55 12 34 56 78, with or without +52 / 521. */
const PHONE = /(^|[^\d+])((?:\+?52[ .-]*1?[ .-]*|\+\d{1,3}[ .-]*)?(?:\(?\d{2}\)?[ .-]?\d{4}[ .-]?\d{4}|\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}|\d{2}(?:[ .-]\d{2}){4}))(?!\d)/;
/* Words that glue the details together and never belong to a name. */
const GLUE = /^(?:(?:a las?|los?|las?|el|y|e|de|cada|por|con|tel[eé]fono|tel|cel|celular|whatsapp|correo|email|mail|pesos|mxn|hrs?|horas?|sesi[oó]n(?:es)?|consultas?|clases?|semanal(?:es)?|semanas?|pacientes?)(?=$|[\s.:,;-])[\s.:,;-]*)+/i;
const GLUE_END = /(?:[\s.:,;-]+(?:a las?|los|las|el|y|e|de|cada|por|con|tel[eé]fono|tel|cel|celular|whatsapp|correo|email|mail|pesos|mxn|hrs?|horas?|sesi[oó]n|consulta|clase|semanal))+[\s.:,;-]*$/i;
const PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "von", "van"]);

function dayName(token: string): string {
  const k = token.toLowerCase();
  return DAYS.find(([re]) => re.test(k))?.[1] || "";
}

/** Hour as written → "HH:MM", or "" when it isn't a time of day. A bare
    1–7 is read as the afternoon: nobody books a 4 a.m. session. Written
    with a leading zero ("07:00") it is taken literally. */
export function readTime(hour: string, minute = "00", meridiem = ""): string {
  let h = Number(hour);
  const m = Number(minute);
  if (!Number.isInteger(h) || h > 23 || m > 59) return "";
  const half = meridiem.toLowerCase()[0];
  if (half === "p" && h < 12) h += 12;
  else if (half === "a" && h === 12) h = 0;
  else if (half !== "a" && half !== "p" && h >= 1 && h <= 7 && !hour.startsWith("0")) h += 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "ANA LÓPEZ" / "ana lópez" → "Ana López". Mixed case is left as typed. */
export function tidyName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  const shouting = s === s.toUpperCase();
  const flat = s === s.toLowerCase();
  if (!shouting && !flat) return s;
  return s.toLowerCase().split(" ").map((w, i) =>
    i > 0 && PARTICLES.has(w) ? w : w.replace(/^\p{L}/u, c => c.toUpperCase()).replace(/-(\p{L})/gu, (_m, c: string) => "-" + c.toUpperCase())
  ).join(" ");
}

function cleanName(segment: string): string {
  const s = segment.replace(/["“”*_()[\]]/g, " ").replace(/\s+/g, " ").trim()
    .replace(GLUE, "").replace(GLUE_END, "")
    .replace(/^[\s.:,;–—-]+|[\s.:,;–—-]+$/g, "");
  return (s.match(/\p{L}/gu) || []).length >= 2 ? tidyName(s) : "";
}

const CUT = " | ";

function parseLine(line: string): ImportedPatient | null {
  // A leading bullet or "3." isn't part of the name.
  let s = ` ${line.replace(/["“”]/g, " ").replace(/^\s*(?:[-–—•*·▪◦]+|\d{1,3}[.)](?=\s))\s*/, "")} `;

  let email = "";
  s = s.replace(EMAIL, m => { email = m.replace(/[.,]+$/, ""); return CUT; });

  let phone = "";
  s = s.replace(PHONE, (_m, before: string, num: string) => { phone = phoneDigits(num); return before + CUT; });

  let rate: number | null = null;
  const takeRate = (_m: string, n: string) => {
    if (rate == null) rate = Math.round(Number(n.replace(/,/g, "")));
    return CUT;
  };
  s = s.replace(/\$\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:pesos|mxn)\b)?/i, takeRate);
  s = s.replace(/(\d[\d,]*(?:\.\d+)?)\s*(?:pesos|mxn)\b/i, takeRate);

  // "quincenal" matters: read as weekly it would book twice the sessions.
  let frequency: string = DEFAULT_RECURRENCE_FREQUENCY;
  s = s.replace(/(^|[\s,;(])(?:(quincenal(?:es|mente)?|cada (?:15 d[ií]as|quince d[ií]as|quincena|(?:2|dos) semanas))|mensual(?:es|mente)?|cada mes|una vez al mes)(?=$|[\s,;.)])/i, (_m, before: string, fortnight?: string) => {
    frequency = fortnight ? RECURRENCE_FREQUENCY.BIWEEKLY : RECURRENCE_FREQUENCY.MONTHLY;
    return before + CUT;
  });

  // "9-10 am", "10:00 a 11:00": a range is its start.
  s = s.replace(/(\d{1,2})([:.]\d{2})?\s*(?:[-–]|\ba\b)\s*(\d{1,2})(?:[:.]\d{2})?(?!\d)\s*([ap]\.?\s?m\b\.?|hrs?\b)?/gi,
    (_m, h1: string, min: string | undefined, h2: string, half = "") => {
      const morning = /^p/i.test(half) && Number(h1) < 12 && Number(h1) > Number(h2) % 12;
      return `${h1}${min || ""} ${morning ? "am" : half}`;
    });

  // Days and times, in the order written: "martes y jueves 5pm" shares
  // the time; "lunes 10, miércoles 12" pairs them up.
  const slots: ImportSlot[] = [];
  const MERIDIEM = "[ap]\\.?\\s?m\\b\\.?";
  const TIME = `(?:a las? )?(\\d{1,2})(?:[:.](\\d{2})(?!\\d)\\s*(${MERIDIEM}|h(?:rs?)?\\b)?|\\s*(${MERIDIEM}|h(?:rs?)?\\b))`;
  const token = new RegExp(
    `(?:^|[\\s,;|/(-])(?:(${DAY_FULL})(?=$|[\\s,;|/.):-])|(${DAY_SHORT})\\.?(?=[\\s,;/-]+(?:a las? )?\\d{1,2}(?:$|[\\s:.,;|aph])|[\\s,;/-]+(?:y )?(?:${DAY_SHORT})\\b)|${TIME})`, "gi");
  let pending: string[] = [];
  let lastTime = "";
  let out = "";
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = token.exec(s))) {
    const day = m[1] || m[2];
    // Give back a trailing space: the next token needs its separator.
    let end = token.lastIndex - (/\s$/.test(m[0]) ? 1 : 0);
    let time = "";
    if (day) {
      // "lunes 10" / "lunes a las 5": a bare hour right after the day.
      const bare = /^\s*(?:,\s*)?(?:a las? )?(\d{1,2})(?=$|[\s,;|/)])(?!\s*(?:pesos|mxn|[ap]\.?\s?m))/i.exec(s.slice(end));
      pending.push(dayName(day));
      if (bare) { time = readTime(bare[1]); if (time) end += bare[0].length; }
    } else {
      time = readTime(m[3], m[4], m[5] || m[6] || "");
      if (!time) continue;
    }
    if (time) {
      lastTime = time;
      for (const d of pending) slots.push({ day: d, time });
      pending = [];
    }
    out += s.slice(at, m.index) + CUT;
    at = end;
    token.lastIndex = end;
  }
  // A day after the last time ("10:00 lunes") borrows it.
  for (const d of pending) slots.push({ day: d, time: lastTime });
  s = out + s.slice(at);

  // What is left with 2–5 digits is the price: "Ana López 800".
  s = s.replace(/(?:^|[\s,;|])(\d{1,3}(?:,\d{3})+|\d{2,5})(?=$|[\s,;|])/, takeRate);

  const name = s.split(/[,;\t|/]+|\s[-–—]+\s/).map(cleanName).find(Boolean) || "";
  if (!name) return null;
  return { name, phone, email, rate, slots: uniqueSlots(slots), frequency };
}

function uniqueSlots(slots: ImportSlot[]): ImportSlot[] {
  const seen = new Set<string>();
  return slots.filter(s => {
    const k = `${s.day}|${s.time}`;
    if (!s.day || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Lowercase, accent-free key for comparing names. */
export function nameKey(name: string | null | undefined): string {
  return (name || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function merge(rows: ImportedPatient[]): ImportedPatient[] {
  const byName = new Map<string, ImportedPatient>();
  for (const r of rows) {
    const k = nameKey(r.name);
    const prev = byName.get(k);
    if (!prev) { byName.set(k, r); continue; }
    // The same person on two lines usually means two weekly slots.
    byName.set(k, {
      ...prev,
      phone: prev.phone || r.phone, email: prev.email || r.email, rate: prev.rate ?? r.rate,
      slots: uniqueSlots([...prev.slots, ...r.slots]),
    });
  }
  return [...byName.values()];
}

/** One person per line, details in any order. */
export function parsePatientList(text: string | null | undefined): ImportedPatient[] {
  const lines = (text || "").split(/\r?\n/).filter(l => l.trim());
  // A spreadsheet's header row.
  if (lines.length > 1 && /^["\s]*(nombre|pacientes?|clientes?|alumnos?|name)\b/i.test(lines[0]) && !/\d/.test(lines[0])
    && /[,;\t]|^["\s]*\p{L}+["\s]*$/u.test(lines[0])) lines.shift();
  return merge(lines.map(parseLine).filter((r): r is ImportedPatient => !!r));
}

function decodeQuotedPrintable(v: string): string {
  try {
    return decodeURIComponent(v.replace(/%/g, "%25").replace(/=([0-9A-F]{2})/gi, "%$1"));
  } catch { return v; }
}

/** Contacts exported from a phone (.vcf), versions 2.1 to 4.0. */
export function parseVCards(text: string | null | undefined): ImportedPatient[] {
  // Long lines are folded: a leading space (or a trailing "=") continues them.
  const flat = (text || "").replace(/=\r?\n/g, "").replace(/\r?\n[ \t]/g, "");
  const rows: ImportedPatient[] = [];
  for (const card of flat.split(/BEGIN:VCARD/i).slice(1)) {
    let fn = "", n = "", phone = "", email = "";
    for (const line of card.split(/\r?\n/)) {
      const colon = line.indexOf(":");
      if (colon < 0) continue;
      const head = line.slice(0, colon).toUpperCase();
      let value = line.slice(colon + 1).trim();
      if (/QUOTED-PRINTABLE/.test(head)) value = decodeQuotedPrintable(value);
      const field = head.split(";")[0].replace(/^ITEM\d+\./, "");
      const plain = value.replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " ");
      if (field === "FN") fn = plain;
      else if (field === "N") {
        const [last = "", first = "", middle = ""] = value.replace(/\\;/g, "\u0000").split(";").map(x => x.replace(/\u0000/g, ";").replace(/\\([,;\\])/g, "$1"));
        n = [first, middle, last].filter(Boolean).join(" ");
      }
      else if (field === "TEL" && !phone) phone = phoneDigits(plain.replace(/^tel:/i, ""));
      else if (field === "EMAIL" && !email) email = plain;
      if (/^END/.test(field)) break;
    }
    const name = cleanName(fn || n);
    if (name) rows.push({ name, phone, email, rate: null, slots: [], frequency: DEFAULT_RECURRENCE_FREQUENCY });
  }
  return merge(rows);
}

export function parseImportFile(text: string): { rows: ImportedPatient[]; contacts: boolean } {
  const contacts = /BEGIN:VCARD/i.test(text);
  return { rows: contacts ? parseVCards(text) : parsePatientList(text), contacts };
}
