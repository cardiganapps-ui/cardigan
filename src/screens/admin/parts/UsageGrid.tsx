import { useState } from "react";
import type { UsageDay } from "../../../utils/adminStats";
import { dayLabel, describeDay } from "./usageText";

/* ── UsageGrid ──
   Twelve weeks of use, one square per day (rows Monday to Sunday).
   Shade: did not open it, opened it, saved something, saved a lot.
   Tapping a day says what was saved. */
function level(d: UsageDay): number {
  if (!d.used) return 0;
  if (d.total === 0) return 1;
  return d.total <= 5 ? 2 : 3;
}

export function UsageGrid({ days }: { days: UsageDay[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const day = days.find((d) => d.day === picked);
  const used = days.filter((d) => d.used).length;
  const weeks = Math.ceil(days.length / 7);
  return (
    <div className="admin-usage">
      <div className="admin-usage-body">
        <div className="admin-usage-dows" aria-hidden="true">{["L", "M", "M", "J", "V", "S", "D"].map((l, i) => <span key={i}>{l}</span>)}</div>
        <div className="admin-usage-grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {days.map((d) => (
            <button key={d.day} type="button" data-level={level(d)} data-active={d.day === picked || undefined}
              aria-label={`${dayLabel(d.day)}: ${describeDay(d)}`}
              onClick={() => setPicked(d.day)} onMouseEnter={() => setPicked(d.day)} onFocus={() => setPicked(d.day)} />
          ))}
        </div>
      </div>
      <div className="admin-usage-foot">
        <span aria-live="polite">
          {day ? `${dayLabel(day.day)}: ${describeDay(day)}` : `${used} ${used === 1 ? "día" : "días"} de uso en 12 semanas`}
        </span>
        <span className="admin-usage-key" aria-hidden="true">
          menos {[0, 1, 2, 3].map((l) => <i key={l} data-level={l} />)} más
        </span>
      </div>
    </div>
  );
}
