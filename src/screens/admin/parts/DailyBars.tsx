import { useState } from "react";

/* ── DailyBars ──
   Bar chart for a short series (30 days, 12 weeks). Tap or hover a bar
   to read it: the figure at the top right follows the selection and
   falls back to the total. Empty slots keep a baseline so gaps show. */
export interface BarPoint { key: string; label: string; value: number }

export function DailyBars({ points, label, total, unit, color = "var(--admin-accent)" }: {
  points: BarPoint[];
  label: string;
  /** Figure shown when nothing is selected. Defaults to the sum. */
  total?: string;
  /** Singular and plural, for the read-out. */
  unit: [one: string, many: string];
  color?: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const sum = points.reduce((n, p) => n + p.value, 0);
  const active = points.find((p) => p.key === picked);
  const say = (n: number) => `${n.toLocaleString("es-MX")} ${n === 1 ? unit[0] : unit[1]}`;
  return (
    <figure className="admin-bars">
      <figcaption className="admin-bars-head">
        <span className="admin-bars-label">{label}</span>
        <span className="admin-bars-value" aria-live="polite">
          {active ? `${active.label}: ${say(active.value)}` : (total ?? say(sum))}
        </span>
      </figcaption>
      <div className="admin-bars-plot">
        {points.map((p) => (
          <button
            key={p.key}
            type="button"
            className="admin-bars-slot"
            aria-label={`${p.label}: ${say(p.value)}`}
            data-active={p.key === picked || undefined}
            onMouseEnter={() => setPicked(p.key)}
            onMouseLeave={() => setPicked(null)}
            onFocus={() => setPicked(p.key)}
            onClick={() => setPicked(p.key)}
          >
            <span style={{ height: p.value > 0 ? `${Math.max(6, (p.value / max) * 100)}%` : 2, background: p.value > 0 ? color : "var(--admin-border)" }} />
          </button>
        ))}
      </div>
      <div className="admin-bars-axis"><span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span></div>
    </figure>
  );
}
