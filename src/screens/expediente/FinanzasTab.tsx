import { useState, useMemo } from "react";
import { moneyRowISO, todayISO, displayShortDate } from "../../utils/dates";
import { exportPayments } from "../../utils/export";
import { SegmentedControl } from "../../components/SegmentedControl";
import { SwipeableRow } from "../../components/SwipeableRow";
import { useT } from "../../i18n/index";
import { formatMXN } from "../../utils/format";
import { clickableProps } from "../../utils/a11y";
import { EmptyState } from "../../components/EmptyState";
import { WhatsAppGlyph } from "../../components/ReferralShareBlock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed patient/payment rows
type Row = any;

export function FinanzasTab({ patient, pPayments, onRecordPayment, onCollect, deletePayment, mutating }: {
  patient: Row;
  pPayments: Row[];
  onRecordPayment: (patient: Row) => void;
  /** Absent in read-only views. */
  onCollect?: (patient: Row) => void;
  deletePayment: (id: string) => Promise<unknown> | unknown;
  mutating?: boolean;
}) {
  const { t } = useT();
  const [payPeriod, setPayPeriod] = useState("all");
  const [confirmDeletePayId, setConfirmDeletePayId] = useState<string | null>(null);

  const { payFiltered, payTotal } = useMemo(() => {
    const getPayDateFrom = (p: string) => {
      if (p === "all") return null;
      const months: Record<string, number> = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 };
      const d = new Date(); d.setMonth(d.getMonth() - (months[p] || 0));
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    };
    const payDateFrom = getPayDateFrom(payPeriod);
    const payToday = todayISO();
    let filtered = [...pPayments];
    if (payDateFrom) filtered = filtered.filter((p: Row) => {
      const iso = moneyRowISO(p);
      return iso >= payDateFrom && iso <= payToday;
    });
    filtered.sort((a: Row, b: Row) => moneyRowISO(b).localeCompare(moneyRowISO(a)));
    const total = filtered.reduce((s: number, p: Row) => s + p.amount, 0);
    return { payFiltered: filtered, payTotal: total };
  }, [pPayments, payPeriod]);

  const inlineBtnStyle: React.CSSProperties = { height:36, padding:"0 14px", fontSize:"var(--text-sm)", width:"auto", minHeight:0 };

  return (
    <div style={{ padding:"16px" }}>
      {/* Record payment + export */}
      <div style={{ display:"flex", gap:10, marginBottom:14 }}>
        <button className="btn btn-primary" style={{ flex:1 }} onClick={() => onRecordPayment(patient)} disabled={mutating}>
          {mutating ? t("saving") : t("finances.registerPayment")}
        </button>
        {payFiltered.length > 0 && (
          <button className="btn btn-secondary" onClick={() => exportPayments(payFiltered)}
            style={{ height:48, padding:"0 16px", fontSize:"var(--text-sm)", width:"auto" }}>
            {t("finances.export")}
          </button>
        )}
      </div>

      {onCollect && patient.amountDue > 0 && (
        <button type="button" className="btn btn-teal-soft w-full" style={{ marginBottom:14 }} onClick={() => onCollect(patient)}>
          <WhatsAppGlyph size={17} /> {t("collect.ctaAmount", { amount: formatMXN(patient.amountDue) })}
        </button>
      )}

      {/* Period filter */}
      <div style={{ marginBottom:10 }}>
        <SegmentedControl
          value={payPeriod}
          onChange={setPayPeriod}
          ariaLabel={t("finances.period")}
          items={[
            { k: "all", l: t("periods.all") },
            { k: "1m",  l: t("periods.1m") },
            { k: "3m",  l: t("periods.3m") },
            { k: "6m",  l: t("periods.6m") },
            { k: "1y",  l: t("periods.1y") },
          ]}
        />
      </div>

      {/* Count + total */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
        <span style={{ fontSize:"var(--text-sm)", color:"var(--charcoal-xl)", fontWeight:600 }}>{t("finances.paymentCount", { count: payFiltered.length })}</span>
        <span style={{ fontFamily:"var(--font-d)", fontSize:"var(--text-md)", fontWeight:800, color:"var(--green)" }}>+{formatMXN(payTotal)}</span>
      </div>

      {/* Payment list */}
      {payFiltered.length === 0
        ? <EmptyState kind="finances" compact title={t("finances.noPaymentsInPeriod")} />
        : <div className="card">
            {payFiltered.map((p: Row, i: number) => {
              const isDeleting = confirmDeletePayId === p.id;
              const row = (
                <div className="bal-row" {...clickableProps(() => setConfirmDeletePayId(isDeleting ? null : p.id))} style={{ cursor:"pointer", background:"var(--white)" }}>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div className="bal-sub" style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <span>{displayShortDate(p.date)}</span>
                      <span style={{ width:3, height:3, borderRadius:"50%", background:"var(--charcoal-xl)", display:"inline-block" }} />
                      <span>{p.method}</span>
                    </div>
                  </div>
                  <div className="bal-amt amount-paid">+{formatMXN(p.amount)}</div>
                </div>
              );
              return (
                <div key={p.id} className="list-entry-stagger" style={{ "--stagger-i": Math.min(i, 12) } as React.CSSProperties}>
                  <SwipeableRow
                    onAction={async () => { if (!mutating) await deletePayment(p.id); }}
                    actionLabel={t("delete")}
                    actionTone="danger">
                    {row}
                  </SwipeableRow>
                  {isDeleting && (
                    <div style={{ display:"flex", justifyContent:"flex-end", gap:8, padding:"8px 12px 12px", borderBottom:"1px solid var(--border-lt)" }}>
                      <button className="btn btn-secondary" style={inlineBtnStyle}
                        onClick={(e) => { e.stopPropagation(); setConfirmDeletePayId(null); }}>
                        {t("cancel")}
                      </button>
                      <button className="btn btn-danger" style={inlineBtnStyle}
                        disabled={mutating} onClick={async (e) => { e.stopPropagation(); await deletePayment(p.id); setConfirmDeletePayId(null); }}>
                        {mutating ? t("patients.deleting") : t("finances.deletePayment")}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
      }
    </div>
  );
}
