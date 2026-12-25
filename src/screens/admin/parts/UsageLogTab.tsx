import { useState } from "react";
import { AdminEmpty } from "./AdminEmpty";
import { dayLabel, describeDay } from "./usageText";
import type { UsagePayload } from "./SummaryTab";

const PAGE = 20;

/* ── UsageLogTab ── What the user did, one line per day they used the
   app, newest first. Counts only: never names, notes or amounts. */
export function UsageLogTab({ usage }: { usage: UsagePayload }) {
  const [shown, setShown] = useState(PAGE);
  const days = usage.days.filter((d) => d.used).reverse();
  if (days.length === 0) {
    return <AdminEmpty title="Sin uso en 12 semanas" body="Aquí aparece qué guardó cada día que abrió Cardigan." />;
  }
  return (
    <>
      <ol className="admin-log">
        {days.slice(0, shown).map((d) => (
          <li key={d.day}>
            <span className="admin-log-day">{dayLabel(d.day)}</span>
            <span className={d.total ? undefined : "admin-log-quiet"}>{describeDay(d)}</span>
          </li>
        ))}
      </ol>
      {days.length > shown && (
        <button type="button" className="admin-filter-bar-v2-pill" onClick={() => setShown((n) => n + PAGE)}>
          Ver días anteriores
        </button>
      )}
      <p className="admin-note">
        Últimas 12 semanas. No incluye las sesiones que Cardigan agenda solo por horario fijo, ni cambios a pacientes o sesiones que ya existían.
      </p>
    </>
  );
}
