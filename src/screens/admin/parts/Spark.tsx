/* ── Spark ── Days used per week, last 8 weeks, as tiny bars (0 to 7).
   A fixed scale, so rows in the list can be compared at a glance. */
export function Spark({ weeks }: { weeks?: number[] }) {
  if (!weeks?.length) return null;
  return (
    <span className="admin-spark" role="img"
      aria-label={`Días de uso por semana, últimas ${weeks.length}: ${weeks.join(", ")}`}
      title={`Días de uso por semana: ${weeks.join(", ")}`}>
      {weeks.map((n, i) => (
        <span key={i} data-empty={n === 0 || undefined} style={{ height: n === 0 ? 2 : `${Math.max(18, (n / 7) * 100)}%` }} />
      ))}
    </span>
  );
}
