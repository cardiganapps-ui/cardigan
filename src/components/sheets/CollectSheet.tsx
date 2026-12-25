import { useState } from "react";
import { SheetFrame } from "../SheetFrame";
import { SegmentedControl } from "../SegmentedControl";
import { WhatsAppGlyph } from "../ReferralShareBlock";
import { useCardiganMain } from "../../context/CardiganContext";
import { useDeviceValue } from "../../hooks/useDeviceValue";
import { useT } from "../../i18n/index";
import { launchUrl } from "../../lib/nativeBrowser";
import { track } from "../../lib/analytics";
import { formatPhoneMX, phoneDigits } from "../../utils/contact";
import { collectMessage, COLLECT_TONES, firstName, whatsappLink, whatsappNumber, type CollectTone } from "../../utils/collectMessage";
import { todayISO } from "../../utils/dates";
import { formatMXN } from "../../utils/format";
import { haptic } from "../../utils/haptics";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed patient row
type Row = any;

/* ── CollectSheet ─────────────────────────────────────────────────────
   Asks for a pending balance on WhatsApp. Shows the message exactly as it
   will arrive, open to edit; the practitioner presses send in WhatsApp.
   Tone and payment details stay on this device. */
export function CollectSheet({ patient: initial, onClose }: { patient: Row; onClose: () => void }) {
  const { t } = useT();
  const { patients, user, updatePatient, showToast } = useCardiganMain();
  const patient = (patients || []).find((p: Row) => p.id === initial.id) || initial;
  const [tone, setTone] = useDeviceValue<CollectTone>(user?.id, "collectTone", "warm");
  const [details, setDetails] = useDeviceValue<string>(user?.id, "collectDetails", "");
  const [asked, setAsked] = useDeviceValue<Record<string, string>>(user?.id, "collectAsked", {});
  const [editingDetails, setEditingDetails] = useState(false);
  const [detailsDraft, setDetailsDraft] = useState(details);
  const [phone, setPhone] = useState("");
  // The amount is read once: the message must not change under the user's
  // eyes if a sync lands while they are reading it.
  const [amount] = useState<number>(patient.amountDue || 0);
  const write = (tn: CollectTone, d: string) => collectMessage({ patient, amount, tone: tn, paymentDetails: d });
  const [text, setText] = useState(() => write(tone, details));

  const hasPhone = !!whatsappNumber(patient.phone);
  const typedOk = !!whatsappNumber(phone);
  const who = firstName(patient.parent || patient.name);

  const pickTone = (k: string) => { haptic.tap(); setTone(k as CollectTone); setText(write(k as CollectTone, details)); };
  const saveDetails = () => {
    const d = detailsDraft.trim();
    setDetails(d);
    setText(write(tone, d));
    setEditingDetails(false);
  };

  const send = (close: () => void) => {
    haptic.success();
    // First, in the same tap: browsers block a window opened any later.
    launchUrl(whatsappLink(hasPhone ? patient.phone : phone, text)).then(ok => { if (!ok) showToast?.(t("collect.openFailed"), "error"); });
    if (!hasPhone && typedOk) updatePatient?.(patient.id, { phone: phoneDigits(phone) });
    setAsked({ ...asked, [patient.id]: todayISO() });
    track("collect_opened", { tone, has_phone: hasPhone });
    close();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); haptic.tap(); showToast?.(t("collect.copied"), "success"); }
    catch { showToast?.(t("collect.copyFailed"), "error"); }
  };

  return (
    <SheetFrame title={t("collect.title", { name: who })} subtitle={t("collect.subtitle", { amount: formatMXN(amount), name: patient.name })} onClose={onClose}
      footer={close => (
        <div className="sheet-frame-pair">
          <button type="button" className="btn btn-secondary" onClick={copy}>{t("collect.copy")}</button>
          <button type="button" className="btn btn-primary" disabled={!text.trim() || editingDetails} onClick={() => send(close)}>
            <WhatsAppGlyph size={18} /> {t("collect.open")}
          </button>
        </div>
      )}>
      <SegmentedControl value={tone} onChange={pickTone} ariaLabel={t("collect.toneLabel")}
        items={COLLECT_TONES.map(k => ({ k, l: t(`collect.tone_${k}`) }))} />
      <div className="wa-chat">
        <textarea className="wa-bubble" value={text} onChange={e => setText(e.target.value)} aria-label={t("collect.message")}
          rows={Math.min(14, Math.max(5, Math.ceil(text.length / 34) + (text.match(/\n/g)?.length || 0)))} />
      </div>
      {!hasPhone && (
        <div className="input-group">
          <label className="input-label" htmlFor="collect-phone">{t("collect.phoneLabel", { name: who })}</label>
          <input id="collect-phone" className="input" type="tel" inputMode="tel" autoComplete="off" value={formatPhoneMX(phone)} placeholder="55 1234 5678" onChange={e => setPhone(e.target.value)} />
          <div className="input-help">{t("collect.phoneHint")}</div>
        </div>
      )}
      {editingDetails ? (
        <div className="input-group">
          <label className="input-label" htmlFor="collect-details">{t("collect.detailsLabel")}</label>
          <textarea id="collect-details" className="input" rows={3} value={detailsDraft} placeholder={t("collect.detailsPlaceholder")} onChange={e => setDetailsDraft(e.target.value)} />
          <div className="input-help">{t("collect.detailsHint")}</div>
          <div className="sheet-frame-pair" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-secondary" style={{ height: 40 }} onClick={() => { setDetailsDraft(details); setEditingDetails(false); }}>{t("cancel")}</button>
            <button type="button" className="btn btn-teal-soft" style={{ height: 40 }} onClick={saveDetails}>{t("collect.detailsSave")}</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost" onClick={() => setEditingDetails(true)}>
          {details ? t("collect.detailsEdit") : t("collect.detailsAdd")}
        </button>
      )}
    </SheetFrame>
  );
}
