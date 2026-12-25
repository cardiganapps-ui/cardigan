import { IconCheck } from "../../../components/Icons";
import { formatMXN } from "../../../utils/format";
import { lastSeen, relativeDays, vsPrevious } from "../../../utils/adminActivity";
import type { PracticeStats, UsageDay } from "../../../utils/adminStats";
import { DailyBars } from "./DailyBars";
import { UsageGrid } from "./UsageGrid";
import { shortDay } from "./usageText";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- api/admin-user-detail payload
type Row = any;

export interface UsagePayload {
  exact: boolean;
  last_active_at: string | null;
  days_used_30: number;
  days_used_prev_30: number;
  days: UsageDay[];
}

function size(bytes: number) {
  if (!bytes) return "0 MB";
  const mb = bytes / 1_048_576;
  return mb < 0.1 ? "menos de 0.1 MB" : `${mb.toLocaleString("es-MX", { maximumFractionDigits: 1 })} MB`;
}
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-MX")} ${n === 1 ? one : many}`;

/* ── SummaryTab ──
   The first thing an admin sees about a user, in order: do they use it,
   how big is their practice, what have they set up. */
export function SummaryTab({ stats, usage, content, devices, privacy, profile }: {
  stats: PracticeStats;
  usage: UsagePayload;
  content: Row;
  devices: Row;
  privacy: Row;
  profile: Row;
}) {
  const { patients, sessions, payments } = stats;
  const setup: [done: boolean, label: string, detail: string][] = [
    [profile.email_confirmed, "Correo confirmado", profile.email_confirmed ? "" : "No puede entrar hasta confirmarlo"],
    [patients.total > 0, "Primer paciente", patients.total > 0 ? "" : "Aún no agrega ninguno"],
    [sessions.done + sessions.upcoming > 0, "Sesiones en la agenda", sessions.upcoming > 0 ? plural(sessions.upcoming, "por venir", "por venir") : ""],
    [payments.count > 0, "Primer pago registrado", payments.count > 0 ? plural(payments.count, "pago en total", "pagos en total") : ""],
    [devices.push_subscriptions.length > 0, "Recordatorios activados", devices.push_subscriptions.length ? plural(devices.push_subscriptions.length, "dispositivo", "dispositivos") : ""],
    [!!devices.calendar_token, "Calendario vinculado", devices.calendar_token?.last_accessed_at ? `leído ${relativeDays(devices.calendar_token.last_accessed_at)}` : ""],
    [!!privacy.encryption_enabled, "Notas cifradas", "Opcional"],
  ];

  const figures: [label: string, value: string, sub: string][] = [
    ["Días de uso, 30 días", String(usage.days_used_30), vsPrevious(usage.days_used_30, usage.days_used_prev_30)],
    ["Sesiones dadas, 30 días", String(sessions.done30), vsPrevious(sessions.done30, sessions.donePrev30)],
    ["Pacientes activos", String(patients.active),
      patients.new30 ? `${plural(patients.new30, "nuevo", "nuevos")} en 30 días` : `${patients.total} en total`],
    ["Cobrado, 30 días", formatMXN(payments.amount30), plural(payments.count30, "pago", "pagos")],
    ["Por cobrar", formatMXN(stats.owed), "saldo de sus pacientes hoy"],
    ["Próximos 7 días", String(sessions.next7), sessions.next7 === 1 ? "sesión agendada" : "sesiones agendadas"],
  ];

  return (
    <div className="admin-summary">
      {!usage.exact && (
        <p className="admin-note admin-note--warn">
          Fechas aproximadas: por ahora solo cuentan los días en que guardó algo o escribió su contraseña.
        </p>
      )}

      <dl className="admin-figures">
        {figures.map(([label, value, sub]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd><dd className="admin-figures-sub">{sub}</dd></div>
        ))}
      </dl>

      <div className="admin-charts">
      <section>
        <h3 className="admin-subhead">Uso de la app</h3>
        <UsageGrid days={usage.days} />
      </section>

      <section>
        <DailyBars
          label="Sesiones dadas por semana"
          unit={["sesión", "sesiones"]}
          total={`${plural(sessions.done, "sesión", "sesiones")} en total`}
          points={stats.weeks.map((w) => ({ key: w.start, label: `sem. del ${shortDay(w.start)}`, value: w.sessions }))}
        />
        <p className="admin-note">
          {sessions.lastDay ? `Última sesión: ${shortDay(sessions.lastDay)}. ` : ""}
          {plural(sessions.cancelled30, "cancelada", "canceladas")} y {plural(sessions.charged30, "cancelada con cobro", "canceladas con cobro")} en 30 días.
        </p>
      </section>
      </div>

      <section>
        <h3 className="admin-subhead">Qué ha configurado</h3>
        <ul className="admin-checks">
          {setup.map(([done, label, detail]) => (
            <li key={label} data-done={done || undefined}>
              <span className="admin-checks-mark" aria-hidden="true">{done && <IconCheck size={12} />}</span>
              <span className="admin-checks-label">{label}<span className="sr-only">{done ? ": sí" : ": no"}</span></span>
              {detail && <span className="admin-checks-detail">{detail}</span>}
            </li>
          ))}
        </ul>
        <p className="admin-note">
          Guarda {plural(content.notes, "nota", "notas")}, {plural(content.documents, "documento", "documentos")} ({size(content.documents_bytes)}), {plural(content.expenses, "gasto", "gastos")} y {plural(content.measurements, "medición", "mediciones")}.
          {devices.apps[0] ? ` Lo usa desde ${devices.apps.map((d: Row) => d.label).slice(0, 3).join(", ")}; la última vez, ${lastSeen(devices.apps[0].last)}.` : ""}
        </p>
      </section>
    </div>
  );
}
