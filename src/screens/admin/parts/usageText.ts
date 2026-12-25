import type { SaveKind, UsageDay } from "../../../utils/adminStats";

const NOUN: Record<SaveKind, [one: string, many: string]> = {
  patients: ["paciente nuevo", "pacientes nuevos"],
  sessions: ["sesión agendada", "sesiones agendadas"],
  payments: ["pago registrado", "pagos registrados"],
  notes: ["nota editada", "notas editadas"],
  expenses: ["gasto registrado", "gastos registrados"],
  documents: ["documento subido", "documentos subidos"],
};

/** "3 pagos registrados, 1 nota editada" */
export function describeDay(d: UsageDay): string {
  if (!d.used) return "sin uso";
  const parts = (Object.keys(NOUN) as SaveKind[])
    .filter((k) => d.saves[k])
    .map((k) => `${d.saves[k]} ${NOUN[k][d.saves[k] === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(", ") : "abrió la app";
}

/** "mié 23 dic" from YYYY-MM-DD, read as a plain date. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d)
    .toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })
    .replace(/[.,]| de(?= )/g, "");
}
export function shortDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(/\.| de(?= )/g, "");
}
