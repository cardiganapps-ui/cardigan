import { IconChevronRight } from "../../../components/Icons";

/* ── StatCard ──
   Compact KPI tile used across the admin dashboard's KPI grids
   (Overview, Revenue, User Detail). Renders into the
   `.admin-kpi-grid` container, which is auto-fit so any number of
   cards wraps gracefully on narrower viewports.

   Uses both `.admin-card` (surface) and `.admin-stat` (hover lift +
   spring) so the stat tiles feel like the home-screen .kpi-card
   primitive — same cadence on hover, same ambient shadow on lift.

   Props:
     label:   short eyebrow text (uppercase rendering applied via CSS)
     value:   the headline number / amount / count
     sub:     optional 2nd-line caption ("hace 30 días", "+5 desde ayer")
     accent:  optional color token name applied to the value text
     onClick: when provided, renders the tile as a button that
              navigates to the relevant detail surface. The chevron
              affordance signals "this drills down" so the admin
              doesn't have to hunt for the link version of the KPI.
*/
export function StatCard({ label, value, sub, accent, onClick }: {
  label?: React.ReactNode;
  value?: React.ReactNode;
  sub?: React.ReactNode;
  accent?: string;
  onClick?: () => void;
}) {
  const clickable = typeof onClick === "function";
  const Tag: React.ElementType = clickable ? "button" : "div";
  const props: React.HTMLAttributes<HTMLElement> & { type?: "button" } = clickable
    ? { type: "button", onClick, "aria-label": `${label}: ver detalle` }
    : {};
  const style: React.CSSProperties = {
    padding: "16px 18px",
    // A <button> centres its content; stretch tiles in one row line up at the top.
    display: "flex", flexDirection: "column", justifyContent: "flex-start",
    // Reset button defaults when rendered as <button> so the
    // primitive looks identical to the <div> variant.
    ...(clickable ? {
      appearance: "none",
      border: "1px solid var(--admin-border)",
      textAlign: "left",
      cursor: "pointer",
      width: "100%",
      fontFamily: "inherit",
      color: "inherit",
      position: "relative",
      WebkitTapHighlightColor: "transparent",
    } : {}),
  };
  return (
    <Tag
      {...props}
      className="admin-card admin-stat"
      style={style}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.6px", color: "var(--admin-text-meta)" }}>
          {label}
        </div>
        {clickable && (
          <span aria-hidden style={{ color: "var(--admin-text-meta)", display: "inline-flex" }}>
            <IconChevronRight size={14} />
          </span>
        )}
      </div>
      <div style={{
        fontFamily: "var(--font-d)",
        fontSize: 26,
        fontWeight: 800,
        color: accent ? `var(--${accent})` : "var(--admin-text)",
        letterSpacing: "-0.4px",
        lineHeight: 1.05,
        fontVariantNumeric: "tabular-nums",
      }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 11, color: "var(--admin-text-meta)", marginTop: 4 }}>{sub}</div>
      )}
    </Tag>
  );
}
