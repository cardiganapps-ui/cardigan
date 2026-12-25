import { useEffect, useRef, useState } from "react";
import { SheetFrame } from "../SheetFrame";
import { SegmentedControl } from "../SegmentedControl";
import { MoneyInput } from "../MoneyInput";
import { Avatar } from "../Avatar";
import { Toggle } from "../Toggle";
import { WhatsAppGlyph } from "../ReferralShareBlock";
import { IconCheck, IconClipboard } from "../Icons";
import { useCardiganMain } from "../../context/CardiganContext";
import { useT } from "../../i18n/index";
import { getClientColor } from "../../data/seedData";
import { PAYMENT_METHOD, PAYMENT_METHODS, SESSION_STATUS } from "../../data/constants";
import { closeRows, usualMethod, type CloseDay, type CloseRow } from "../../utils/closeDay";
import { isoToShortDate, moneyRowISO, parseLocalDate } from "../../utils/dates";
import { formatDate, formatMXN } from "../../utils/format";
import { haptic } from "../../utils/haptics";
import { track } from "../../lib/analytics";

/* ── CloseDaySheet ────────────────────────────────────────────────────
   One pass over the day: who came, who paid, what to remember. Everyone
   starts as "came", because that is what the balance already assumes;
   nobody starts as "paid". Nothing is written until "Cerrar el día". */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session/patient rows
type Row = any;

interface Answer { came: boolean; charge: boolean; paid: boolean; amount: string; method: string; note: string; noteOpen: boolean }

export function CloseDaySheet({ day, onClosed, onCollect, onClose }: {
  day: CloseDay;
  onClosed: () => void;
  onCollect: (patient: Row) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const ctx = useCardiganMain();
  const { patients, payments, notes, noteCrypto } = ctx;
  // Each write builds on the state the previous one left behind.
  const live = useRef(ctx);
  useEffect(() => { live.current = ctx; });
  const lockRef = useRef(false);

  // Taken once: saving changes balances, and the questions must not move.
  const [rows] = useState<CloseRow[]>(() => closeRows({ day, patients, payments, notes }));
  const [answers, setAnswers] = useState<Answer[]>(() => rows.map(r => ({
    came: true, charge: false, paid: false,
    amount: String(r.amount || ""),
    method: usualMethod(payments, r.patient?.id) || PAYMENT_METHOD.TRANSFER,
    note: "", noteOpen: false,
  })));
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const saved = useRef(rows.map(() => ({ status: false, payment: false, note: false })));

  const set = (i: number, p: Partial<Answer>) => { setError(""); setAnswers(prev => prev.map((a, j) => j === i ? { ...a, ...p } : a)); };
  const asksPayment = (i: number) => rows[i].payment === "ask" && (answers[i].came || answers[i].charge);
  const askable = rows.map((_, i) => i).filter(asksPayment);
  const allPaid = askable.length > 0 && askable.every(i => answers[i].paid);
  const canNote = noteCrypto?.status !== "locked";

  const save = async () => {
    if (lockRef.current) return;
    if (askable.some(i => answers[i].paid && !(Number(answers[i].amount) > 0))) {
      haptic.warn();
      setError(t("closeDay.amountError"));
      return;
    }
    lockRef.current = true;
    setSaving(true);
    let failed = false;
    // Let React hand us the state after each write before the next one.
    const settle = () => new Promise(r => setTimeout(r, 0));
    for (const [i, r] of rows.entries()) {
      const a = answers[i];
      const mark = saved.current[i];
      try {
        if (!mark.status) {
          const ok = a.came
            ? r.session.status === SESSION_STATUS.COMPLETED && !r.session._autoCompleted || await live.current.onMarkCompleted(r.session)
            : await live.current.onCancelSession(r.session, a.charge, t("closeDay.absentReason"));
          mark.status = !!ok;
          if (!ok) failed = true;
          await settle();
        }
        if (mark.status && !mark.payment && asksPayment(i) && a.paid) {
          mark.payment = !!await live.current.createPayment({
            patientName: r.patient.name, amount: Number(a.amount), method: a.method, date: isoToShortDate(day.iso), note: "",
          });
          if (!mark.payment) failed = true;
          await settle();
        }
        if (!mark.note && a.note.trim()) {
          mark.note = !!await live.current.createNote({ patientId: r.patient?.id || null, sessionId: r.session.id, title: "", content: a.note.trim() });
          if (!mark.note) failed = true;
          await settle();
        }
      } catch { failed = true; }
    }
    lockRef.current = false;
    setSaving(false);
    if (failed) { haptic.warn(); setError(t("closeDay.saveError")); return; }
    haptic.success();
    track("day_closed", { sessions: rows.length, payments: askable.filter(i => answers[i].paid).length });
    onClosed();
    setDone(true);
  };

  const title = day.isToday ? t("closeDay.title") : t("closeDay.titleYesterday");
  const dateLabel = formatDate(parseLocalDate(day.iso), "dayLong").replace(",", "");

  if (done) {
    const came = rows.filter((_, i) => answers[i].came).length;
    const collected = (payments || []).filter((p: Row) => moneyRowISO(p) === day.iso).reduce((s: number, p: Row) => s + p.amount, 0);
    const seen = new Set<string>();
    const owing = rows.map(r => (patients || []).find((p: Row) => p.id === r.patient?.id))
      .filter((p: Row) => p && p.amountDue > 0 && !seen.has(p.id) && seen.add(p.id));
    return (
      <SheetFrame title={title} onClose={onClose} footer={close => <button type="button" className="btn btn-primary" onClick={close}>{t("closeDay.finish")}</button>}>
        <div className="moment">
          <div className="moment-check"><IconCheck size={26} /></div>
          <div className="moment-title">{day.isToday ? t("closeDay.doneTitle") : t("closeDay.doneTitleYesterday")}</div>
          <div className="moment-stats">
            <div><b>{came}</b><span>{t("closeDay.held", { count: came })}</span></div>
            <div><b>{formatMXN(collected)}</b><span>{t("closeDay.collected")}</span></div>
          </div>
        </div>
        {owing.length > 0 && <>
          <div className="section-title" style={{ margin: "4px 0 10px" }}>{t("closeDay.owing")}</div>
          <div className="card">
            {owing.map((p: Row) => (
              <div key={p.id} className="bal-row">
                <Avatar initials={p.initials} color={getClientColor(p.colorIdx)} size="sm" />
                <div style={{ flex: 1, minWidth: 0 }}><div className="bal-name">{p.name}</div><div className="bal-sub">{t("closeDay.owes", { amount: formatMXN(p.amountDue) })}</div></div>
                <button type="button" className="filter-pill" onClick={() => onCollect(p)}><WhatsAppGlyph size={14} /> {t("closeDay.ask")}</button>
              </div>
            ))}
          </div>
        </>}
      </SheetFrame>
    );
  }

  return (
    <SheetFrame title={title} subtitle={dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)} onClose={onClose} busy={saving}
      footer={<>
        {error && <div className="qs-nudge" role="alert">{error}</div>}
        <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? t("saving") : t("closeDay.cta")}</button>
      </>}>
      {askable.length > 1 && (
        <div className="close-all">
          <span>{t("closeDay.allPaid")}</span>
          <Toggle on={allPaid} ariaLabel={t("closeDay.allPaid")} onToggle={() => { haptic.tap(); const on = !allPaid; setError(""); setAnswers(prev => prev.map((a, i) => askable.includes(i) ? { ...a, paid: on } : a)); }} />
        </div>
      )}
      <div className="close-list">
        {rows.map((r, i) => {
          const a = answers[i];
          return (
            <div key={r.session.id} className={`close-item ${a.came ? "" : "is-absent"}`}>
              <div className="close-head">
                <Avatar initials={r.patient?.initials || r.session.initials} color={getClientColor(r.session.colorIdx)} size="sm" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row-title" style={{ marginBottom: 0 }}>{r.session.patient}</div>
                  <div className="row-sub">{r.session.time}</div>
                </div>
                <div className="close-seg">
                  <SegmentedControl value={a.came ? "yes" : "no"} ariaLabel={t("closeDay.attendance", { name: r.session.patient })}
                    onChange={k => { haptic.tap(); set(i, { came: k === "yes", paid: false }); }}
                    items={[{ k: "yes", l: t("closeDay.came") }, { k: "no", l: t("closeDay.absent") }]} />
                </div>
              </div>
              {!a.came && (
                <div className="close-line">
                  <span>{t("closeDay.charge")}</span>
                  <Toggle on={a.charge} ariaLabel={t("closeDay.charge")} onToggle={() => { haptic.tap(); set(i, { charge: !a.charge, paid: false }); }} />
                </div>
              )}
              {asksPayment(i) && (
                <div className="close-line">
                  <span>{a.paid ? t("closeDay.paid") : t("closeDay.paidAsk", { amount: formatMXN(r.amount) })}</span>
                  <Toggle on={a.paid} ariaLabel={t("closeDay.paid")} onToggle={() => { haptic.tap(); set(i, { paid: !a.paid }); }} />
                </div>
              )}
              {asksPayment(i) && a.paid && (
                <div className="close-pay">
                  <MoneyInput value={a.amount} aria-label={t("finances.amount")} onChange={e => set(i, { amount: e.target.value })} />
                  <select className="input" value={a.method} aria-label={t("finances.methodLabel")} onChange={e => set(i, { method: e.target.value })}>
                    {[...new Set([a.method, ...PAYMENT_METHODS])].map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              )}
              {a.came && r.payment === "recorded" && <div className="close-ok"><IconCheck size={13} /> {t("closeDay.recorded", { amount: formatMXN(r.recorded) })}</div>}
              {a.came && r.payment === "covered" && r.patient && <div className="close-ok"><IconCheck size={13} /> {t("closeDay.covered")}</div>}
              {canNote && !r.hasNote && (a.noteOpen
                ? <textarea className="input close-note" rows={3} value={a.note} placeholder={t("closeDay.notePlaceholder")} aria-label={t("closeDay.note")}
                    // eslint-disable-next-line jsx-a11y/no-autofocus -- opened by the user's own tap on "Agregar nota"
                    autoFocus onChange={e => set(i, { note: e.target.value })} />
                : <button type="button" className="close-add" onClick={() => set(i, { noteOpen: true })}><IconClipboard size={14} /> {t("closeDay.note")}</button>)}
            </div>
          );
        })}
      </div>
    </SheetFrame>
  );
}
