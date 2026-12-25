import { useMemo, useState } from "react";
import { SheetFrame } from "../SheetFrame";
import { Toggle } from "../Toggle";
import { IconChevronRight } from "../Icons";
import { ShareGlyph } from "../ReferralShareBlock";
import { useCardiganMain } from "../../context/CardiganContext";
import { useT } from "../../i18n/index";
import { monthRecap, shiftMonth } from "../../utils/monthRecap";
import { formatMXN } from "../../utils/format";
import { displayDayName } from "../../utils/dates";
import { DAY_ORDER } from "../../data/seedData";
import { haptic } from "../../utils/haptics";
import { track } from "../../lib/analytics";
import { isNative } from "../../lib/platform";
import { canShareImage, drawRecap, shareImage } from "../../lib/recapImage";

/* ── MonthRecapSheet ──────────────────────────────────────────────────
   A month looked at from the good side. The picture to share carries
   totals only, with income left out unless asked for. */
export function MonthRecapSheet({ year, month, onClose }: { year: number; month: number; onClose: () => void }) {
  const { t, strings } = useT();
  const { upcomingSessions, payments, notes, showToast } = useCardiganMain();
  const [at, setAt] = useState({ year, month });
  const [withIncome, setWithIncome] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = useMemo(() => monthRecap({ sessions: upcomingSessions, payments, notes, ...at }), [upcomingSessions, payments, notes, at]);
  const before = shiftMonth(at.year, at.month, -1);
  const now = new Date();
  const atNow = at.year === now.getFullYear() && at.month === now.getMonth();
  const label = `${strings.months[at.month]} ${at.year}`;
  const canShare = useMemo(() => canShareImage(isNative()), []);
  const move = (by: number) => { haptic.tap(); setAt(shiftMonth(at.year, at.month, by)); };
  const hours = r.hours.toLocaleString("es-MX", { maximumFractionDigits: 1 });
  const change = (n: number | null, fmt: (v: number) => string) =>
    n == null || n === 0 ? null : t(n > 0 ? "recap.more" : "recap.less", { n: fmt(Math.abs(n)), month: strings.months[before.month].toLowerCase() });

  const share = async () => {
    if (busy) return;
    setBusy(true);
    const blob = await drawRecap({
      month: label,
      headline: { value: String(r.sessions), label: t("recap.sessions", { count: r.sessions }) },
      stats: [
        { value: hours, label: t("recap.hours") },
        { value: String(r.people), label: t("recap.people", { count: r.people }) },
        ...(withIncome ? [{ value: formatMXN(r.income), label: t("recap.income") }] : []),
      ],
      bars: r.byWeekday.map((value, i) => ({ value, label: strings.daysShort[i] })),
      barsTitle: t("recap.byDay"),
    }).catch(() => null);
    const res = blob ? await shareImage(blob, `cardigan-${at.year}-${String(at.month + 1).padStart(2, "0")}.png`) : "failed";
    setBusy(false);
    if (res === "failed") showToast?.(t("recap.shareFailed"), "error");
    else if (res !== "cancelled") {
      haptic.success();
      if (res === "saved") showToast?.(t("recap.saved"), "success");
      track("recap_shared", { with_income: withIncome });
    }
  };

  const peak = Math.max(1, ...r.byWeekday);
  return (
    <SheetFrame title={t("recap.title")} onClose={onClose}
      footer={!r.empty && canShare && <>
        <div className="close-line" style={{ padding: "0 2px 10px" }}>
          <span>{t("recap.withIncome")}</span>
          <Toggle on={withIncome} ariaLabel={t("recap.withIncome")} onToggle={() => { haptic.tap(); setWithIncome(v => !v); }} />
        </div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={share}><ShareGlyph size={16} /> {busy ? t("recap.preparing") : t("recap.share")}</button>
      </>}>
      <div className="recap-nav">
        <button type="button" className="month-nav-btn" aria-label={t("previous")} onClick={() => move(-1)}><IconChevronRight size={18} style={{ transform: "rotate(180deg)" }} /></button>
        <span className="month-title" aria-live="polite">{label}</span>
        <button type="button" className="month-nav-btn" aria-label={t("next")} disabled={atNow} onClick={() => move(1)}><IconChevronRight size={18} /></button>
      </div>
      {r.empty ? <div className="empty-hint" style={{ padding: "36px 16px" }}>{t("recap.empty")}</div> : (
        <div key={label} className="recap-body">
          <div className="recap-hero">
            <div className="recap-big">{r.sessions}</div>
            <div className="recap-big-label">{t("recap.sessions", { count: r.sessions })}</div>
            {change(r.sessionsDelta, String) && <div className="recap-change">{change(r.sessionsDelta, String)}</div>}
            <div className="recap-bars" role="img" aria-label={r.busiest != null ? t("recap.busiest", { day: displayDayName(DAY_ORDER[r.busiest]).toLowerCase() }) : undefined}>
              {r.byWeekday.map((v, i) => (
                <div key={i} className={i === r.busiest ? "is-peak" : ""} style={{ "--h": v / peak, "--i": i } as React.CSSProperties}>
                  <span className="recap-bar" /><small>{strings.daysShort[i]}</small>
                </div>
              ))}
            </div>
            {r.busiest != null && r.sessions >= 4 && <div className="recap-foot">{t("recap.busiest", { day: displayDayName(DAY_ORDER[r.busiest]).toLowerCase() })}</div>}
          </div>
          <div className="recap-grid">
            <div className="stat-tile"><div className="stat-tile-label">{t("recap.hoursTile")}</div><div className="stat-tile-val">{hours}</div></div>
            <div className="stat-tile"><div className="stat-tile-label">{t("recap.peopleTile")}</div><div className="stat-tile-val">{r.people}</div>{r.newPeople > 0 && <div className="stat-tile-sub">{t("recap.newPeople", { count: r.newPeople, n: r.newPeople })}</div>}</div>
            <div className="stat-tile" style={{ gridColumn: "1 / -1" }}><div className="stat-tile-label">{t("recap.incomeTile")}</div><div className="stat-tile-val" style={{ color: "var(--green)" }}>{formatMXN(r.income)}</div>{change(r.incomeDelta, formatMXN) && <div className="stat-tile-sub">{change(r.incomeDelta, formatMXN)}</div>}</div>
            {r.attendance != null && <div className="stat-tile"><div className="stat-tile-label">{t("recap.attendance")}</div><div className="stat-tile-val">{r.attendance}%</div></div>}
            {r.notes > 0 && <div className="stat-tile"><div className="stat-tile-label">{t("recap.notes")}</div><div className="stat-tile-val">{r.notes}</div></div>}
          </div>
        </div>
      )}
    </SheetFrame>
  );
}
