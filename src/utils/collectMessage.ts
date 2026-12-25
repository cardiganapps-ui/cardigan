/* ── Asking for a payment by WhatsApp ─────────────────────────────────
   Builds the text and the link. Nothing is ever sent from here: WhatsApp
   opens with the message written and the practitioner sends it.

   The wording never says what the sessions are for. A lock-screen
   preview is read by whoever is holding the phone. */

import { phoneDigits } from "./contact";
import { formatMXN } from "./format";

export const COLLECT_TONES = ["warm", "direct", "formal"] as const;
export type CollectTone = typeof COLLECT_TONES[number];

/** First name, keeping compound openings such as "Ma. José". */
export function firstName(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  // Skip titles: "Dr. José Luis" → "José".
  const start = /^(dra?|lic|ing|sra?|srta|mtr[oa]|prof[a]?)\.$/i.test(parts[0]) && parts[1] ? 1 : 0;
  const first = parts[start];
  return first.length <= 3 && first.endsWith(".") && parts[start + 1] ? `${first} ${parts[start + 1]}` : first;
}

/** Digits WhatsApp expects: country code, no "+", no old Mexican "1". */
export function whatsappNumber(phone: string | null | undefined): string {
  const d = phoneDigits(phone).replace(/^00/, "");
  if (d.length === 10) return `52${d}`;
  if (d.length === 13 && d.startsWith("521")) return `52${d.slice(3)}`;
  if (d.length === 12 && d.startsWith("52")) return d;
  return d.length >= 11 && d.length <= 15 ? d : "";
}

/** Opens the chat, or WhatsApp's own contact picker when there is no number. */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
}

export function collectMessage({ patient, amount, tone, paymentDetails }: {
  patient: { name?: string | null; parent?: string | null };
  amount: number;
  tone: CollectTone;
  paymentDetails?: string;
}): string {
  const forMinor = !!patient.parent?.trim();
  const to = firstName(forMinor ? patient.parent : patient.name);
  const who = forMinor ? ` de ${firstName(patient.name)}` : "";
  const money = formatMXN(amount);
  const hi = to ? `Hola, ${to}` : "Hola";
  const body = {
    warm: `${hi}. Espero que estés muy bien. Te comparto que el saldo pendiente${who} es de ${money}. Cuando hagas el pago, avísame por aquí, por favor. ¡Muchas gracias!`,
    direct: `${hi}. Te recuerdo que el saldo pendiente${who} es de ${money}. ¿Me ayudas con el pago esta semana? Gracias.`,
    formal: `${hi}. Buen día. Le comparto que el saldo pendiente${who} es de ${money}. Quedo al pendiente de su pago. Muchas gracias.`,
  }[tone];
  const details = paymentDetails?.trim();
  return details ? `${body}\n\nDatos para el pago:\n${details}` : body;
}
