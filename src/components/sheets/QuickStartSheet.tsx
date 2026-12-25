import { useMemo, useRef, useState } from "react";
import { SheetFrame } from "../SheetFrame";
import { MoneyInput } from "../MoneyInput";
import { Avatar } from "../Avatar";
import { IconCheck, IconChevronRight, IconPlus, IconSearch, IconTrash, IconUpload, IconUsers, IconX } from "../Icons";
import { useCardiganMain } from "../../context/CardiganContext";
import { useT } from "../../i18n/index";
import { DAY_ORDER, getClientColor } from "../../data/seedData";
import { getModalitiesForProfession, MODALITY_I18N_KEY, RECURRENCE_FREQUENCIES, RECURRENCE_FREQUENCY } from "../../data/constants";
import { displayDayName, getInitials } from "../../utils/dates";
import { formatPhoneMX } from "../../utils/contact";
import { formatMXN } from "../../utils/format";
import { haptic } from "../../utils/haptics";
import { track } from "../../lib/analytics";
import { MAX_IMPORT, nameKey, parseImportFile, parsePatientList, type ImportedPatient } from "../../utils/patientImport";
import { draftIssues, draftOverlaps, draftPayload, toDraft, type DraftRow } from "./quickStartPayload";

/* ── QuickStartSheet ──────────────────────────────────────────────────
   A whole practice in a couple of minutes: write or paste the list (or
   bring contacts), look it over, done. Steps:
     write  → free text, read live
     pick   → only for a contacts file: choose who is a patient
     review → every person editable, problems named
     saving → one by one, through the same creation as a single patient
     done   → the week it just filled */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session rows + the Contact Picker API
type Row = any;
type Step = "write" | "pick" | "review" | "saving" | "done";

const FREQ_KEY: Record<string, string> = {
  [RECURRENCE_FREQUENCY.WEEKLY]: "patients.frequencyWeekly",
  [RECURRENCE_FREQUENCY.BIWEEKLY]: "patients.frequencyBiweekly",
  [RECURRENCE_FREQUENCY.MONTHLY]: "patients.frequencyMonthly",
};

let seq = 0;
const drafts = (list: ImportedPatient[]) => list.map(p => toDraft(p, `q${++seq}`));

/* Chrome on Android can hand over chosen contacts; nothing else can yet. */
const contactPicker: Row = typeof navigator !== "undefined" && (navigator as Row).contacts?.select ? (navigator as Row).contacts : null;

async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  // Excel on Windows still saves CSV in its own encoding.
  return utf8.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
}

export function QuickStartSheet({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const { patients, upcomingSessions, createPatients, profession, setAgendaView, setScreen } = useCardiganMain();
  const modalities = getModalitiesForProfession(profession);
  const fileRef = useRef<HTMLInputElement>(null);
  const lockRef = useRef(false);

  const [step, setStep] = useState<Step>("write");
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState("");
  const [contacts, setContacts] = useState<ImportedPatient[]>([]);
  const [chosen, setChosen] = useState<Set<number>>(() => new Set());
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [defaults, setDefaults] = useState({ rate: "", duration: "60", modality: modalities[0] || "presencial" });
  const [nudge, setNudge] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [created, setCreated] = useState<DraftRow[]>([]);

  const parsed = useMemo(() => parsePatientList(text).slice(0, MAX_IMPORT), [text]);
  const scheduled = parsed.filter(p => p.slots.length > 0).length;
  const existing = useMemo(() => (patients || []).map((p: Row) => p.name), [patients]);
  const issues = useMemo(() => draftIssues(rows, defaults, existing), [rows, defaults, existing]);
  const overlaps = useMemo(() => draftOverlaps(rows, upcomingSessions || []), [rows, upcomingSessions]);
  const ready = rows.filter(r => !issues.has(r.id));
  const needsRate = rows.some(r => r.rate === "" && issues.get(r.id) !== "exists");

  const toReview = (list: ImportedPatient[]) => {
    haptic.tap();
    setRows(prev => {
      const have = new Set(prev.map(r => nameKey(r.name)));
      return [...prev, ...drafts(list.filter(p => !have.has(nameKey(p.name))))].slice(0, MAX_IMPORT);
    });
    setNudge(false);
    setStep("review");
  };

  const pickContacts = async () => {
    try {
      const got: Row[] = await contactPicker.select(["name", "tel", "email"], { multiple: true });
      const list = got.map(c => ({
        ...(parsePatientList((c.name?.[0] || "").replace(/\d/g, ""))[0] || { name: "", slots: [], rate: null, frequency: "weekly" }),
        phone: (c.tel?.[0] || "").replace(/\D+/g, ""), email: c.email?.[0] || "",
      })).filter(c => c.name) as ImportedPatient[];
      if (list.length > 0) toReview(list);
    } catch { /* closed the picker */ }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError("");
    try {
      if (file.size > 5_000_000) throw new Error("size");
      const { rows: list, contacts: isContacts } = parseImportFile(await readText(file));
      if (list.length === 0) { setFileError(t("quickStart.fileEmpty")); return; }
      if (isContacts && list.length > 1) {
        setContacts([...list].sort((a, b) => a.name.localeCompare(b.name)));
        setChosen(new Set());
        setStep("pick");
      } else toReview(list);
    } catch { setFileError(t("quickStart.fileError")); }
  };

  const patch = (id: string, p: Partial<DraftRow>) => setRows(prev => prev.map(r => r.id === id ? { ...r, ...p } : r));
  const patchSlot = (r: DraftRow, i: number, p: Partial<DraftRow["slots"][number]>) =>
    patch(r.id, { slots: r.slots.map((s, j) => j === i ? { ...s, ...p } : s) });

  const save = async () => {
    if (lockRef.current) return;
    if (issues.size > 0 && [...issues.values()].some(v => v !== "exists")) {
      haptic.warn();
      setNudge(true);
      setOpenRow([...issues].find(([, v]) => v !== "exists" && v !== "rate")?.[0] || null);
      return;
    }
    if (ready.length === 0) return;
    lockRef.current = true;
    const batch = ready;
    setProgress({ done: 0, total: batch.length });
    setStep("saving");
    let results: boolean[] = [];
    try {
      results = await createPatients(batch.map(r => draftPayload(r, defaults, new Date())), (done: number) => setProgress({ done, total: batch.length }));
    } catch { /* counted below: anything without a true stays in the list */ }
    lockRef.current = false;
    const ok = batch.filter((_, i) => results[i]);
    setCreated(prev => [...prev, ...ok]);
    setRows(batch.filter((_, i) => !results[i]));
    if (ok.length > 0) {
      haptic.success();
      track("quick_start_completed", { count: ok.length, scheduled: ok.filter(r => r.slots.length > 0).length });
    } else haptic.warn();
    setStep("done");
  };

  const seeWeek = () => { onClose(); setAgendaView?.("week"); setScreen?.("agenda"); };

  const summary = (r: DraftRow) => [
    r.slots.length > 0 ? r.slots.map(s => `${displayDayName(s.day)} ${s.time || "—"}`).join(", ") : t("quickStart.noSlot"),
    r.rate !== "" ? formatMXN(Number(r.rate)) : defaults.rate !== "" ? formatMXN(Number(defaults.rate)) : null,
  ].filter(Boolean).join(" · ");

  /* ── write ── */
  if (step === "write") {
    return (
      <SheetFrame title={t("quickStart.title")} subtitle={t("quickStart.subtitle")} onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" disabled={parsed.length === 0} onClick={() => toReview(parsed)}>
            {parsed.length === 0 ? t("quickStart.reviewEmpty") : t("quickStart.review", { count: parsed.length })}
          </button>
        }>
        <textarea className="input qs-text" rows={7} value={text} spellCheck={false}
          aria-label={t("quickStart.listLabel")} placeholder={t("quickStart.placeholder")}
          onChange={e => setText(e.target.value)} />
        <div className="qs-live" aria-live="polite">
          {parsed.length > 0
            ? <><span className="qs-live-dot"><IconCheck size={11} /></span>{t("quickStart.found", { count: parsed.length })}{scheduled > 0 && ` · ${t("quickStart.foundScheduled", { n: scheduled })}`}</>
            : t("quickStart.hint")}
        </div>
        <div className="qs-sources">
          {contactPicker && (
            <button type="button" className="btn btn-secondary" onClick={pickContacts}><IconUsers size={16} /> {t("quickStart.fromContacts")}</button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}><IconUpload size={16} /> {t("quickStart.fromFile")}</button>
          <input ref={fileRef} type="file" hidden accept=".csv,.txt,.vcf,text/csv,text/plain,text/vcard,text/x-vcard"
            onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {fileError ? <div className="form-error" role="alert">{fileError}</div> : <p className="qs-note">{t("quickStart.fileHint")}</p>}
      </SheetFrame>
    );
  }

  /* ── pick ── */
  if (step === "pick") {
    const q = nameKey(query);
    return (
      <SheetFrame title={t("quickStart.pickTitle")} subtitle={t("quickStart.pickSubtitle")} onClose={onClose}
        footer={
          <div className="sheet-frame-pair">
            <button type="button" className="btn btn-secondary" onClick={() => setStep("write")}>{t("back")}</button>
            <button type="button" className="btn btn-primary" disabled={chosen.size === 0}
              onClick={() => toReview(contacts.filter((_, i) => chosen.has(i)))}>
              {t("quickStart.pickCta", { n: chosen.size })}
            </button>
          </div>
        }>
        <div className="search-bar" style={{ marginBottom: 12 }}>
          <span style={{ color: "var(--charcoal-xl)" }}><IconSearch size={16} /></span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t("quickStart.pickSearch")} aria-label={t("quickStart.pickSearch")} />
        </div>
        <div className="card">
          {contacts.map((c, i) => (!q || nameKey(c.name).includes(q)) && (
            <label key={i} className="row-item qs-pick">
              <input type="checkbox" checked={chosen.has(i)}
                onChange={() => { haptic.tap(); setChosen(prev => { const n = new Set(prev); if (!n.delete(i) && n.size < MAX_IMPORT) n.add(i); return n; }); }} />
              <span className="qs-box" aria-hidden><IconCheck size={13} /></span>
              <span className="row-content"><span className="row-title">{c.name}</span>{c.phone && <span className="row-sub">{formatPhoneMX(c.phone)}</span>}</span>
            </label>
          ))}
        </div>
      </SheetFrame>
    );
  }

  /* ── review ── */
  if (step === "review") {
    const blocked = [...issues.values()].filter(v => v !== "exists").length;
    return (
      <SheetFrame title={t("quickStart.reviewTitle")} subtitle={t("quickStart.reviewSubtitle")} onClose={onClose}
        footer={<>
          {nudge && blocked > 0 && <div className="qs-nudge" role="alert">{needsRate && defaults.rate === "" ? t("quickStart.nudgeRate") : t("quickStart.nudgeRows")}</div>}
          <div className="sheet-frame-pair">
            <button type="button" className="btn btn-secondary" onClick={() => { setText(""); setStep("write"); }}><IconPlus size={14} /> {t("quickStart.more")}</button>
            <button type="button" className="btn btn-primary" disabled={rows.length === 0 || (ready.length === 0 && blocked === 0)} onClick={save}>
              {t("quickStart.save", { count: ready.length + blocked })}
            </button>
          </div>
        </>}>
        <div className="qs-defaults">
          <div className="input-group">
            <label className="input-label" htmlFor="qs-rate">{t("quickStart.rateLabel")}</label>
            <MoneyInput id="qs-rate" value={defaults.rate} placeholder={t("patients.ratePlaceholder")}
              aria-invalid={nudge && needsRate && defaults.rate === ""}
              className={nudge && needsRate && defaults.rate === "" ? "input-error" : undefined}
              onChange={e => setDefaults(d => ({ ...d, rate: e.target.value }))} />
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="qs-duration">{t("sessions.duration")}</label>
            <select id="qs-duration" className="input" value={defaults.duration} onChange={e => setDefaults(d => ({ ...d, duration: e.target.value }))}>
              <option value="30">30 min</option><option value="45">45 min</option><option value="60">1 h</option><option value="90">1½ h</option><option value="120">2 h</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="qs-modality">{t("sessions.modality")}</label>
            <select id="qs-modality" className="input" value={defaults.modality} onChange={e => setDefaults(d => ({ ...d, modality: e.target.value }))}>
              {modalities.map((m: string) => <option key={m} value={m}>{t(`sessions.${MODALITY_I18N_KEY[m as keyof typeof MODALITY_I18N_KEY]}`)}</option>)}
            </select>
          </div>
        </div>
        <div className="card">
          {rows.map((r, i) => {
            const issue = issues.get(r.id);
            const overlap = overlaps.get(r.id);
            const open = openRow === r.id;
            return (
              <div key={r.id} className={`qs-row ${open ? "is-open" : ""}`}>
                <div className="qs-head">
                  <button type="button" className="qs-main" aria-expanded={open} onClick={() => { haptic.tap(); setOpenRow(open ? null : r.id); }}>
                    <Avatar initials={getInitials(r.name) || "?"} color={issue === "exists" ? "var(--charcoal-xl)" : getClientColor(i)} size="sm" />
                    <span className="row-content">
                      <span className="row-title">{r.name || t("quickStart.noName")}</span>
                      {issue && (issue !== "rate" || nudge)
                        ? <span className={`qs-flag ${issue === "exists" ? "is-muted" : ""}`}>{t(`quickStart.issue_${issue}`)}</span>
                        : <span className="row-sub row-sub--clip">{summary(r)}{overlap ? ` · ${t("quickStart.overlap", { name: overlap })}` : ""}</span>}
                    </span>
                    <span className="row-chevron qs-chevron"><IconChevronRight size={16} /></span>
                  </button>
                  <button type="button" className="qs-remove btn-tap" aria-label={t("quickStart.remove", { name: r.name })}
                    onClick={() => setRows(prev => prev.filter(x => x.id !== r.id))}><IconX size={14} /></button>
                </div>
                {open && (
                  <div className="qs-edit">
                    <div className="qs-edit-pair">
                      <input className="input" value={r.name} aria-label={t("settings.fullName")} placeholder={t("settings.fullName")} autoCapitalize="words"
                        onChange={e => patch(r.id, { name: e.target.value })} />
                      <MoneyInput value={r.rate} aria-label={t("patients.ratePerSession")} placeholder={defaults.rate !== "" ? Number(defaults.rate).toLocaleString() : "0"}
                        onChange={e => patch(r.id, { rate: e.target.value })} />
                    </div>
                    <input className="input" type="tel" inputMode="tel" value={formatPhoneMX(r.phone)} aria-label={t("patients.phone")} placeholder={t("patients.phone")}
                      onChange={e => patch(r.id, { phone: e.target.value })} />
                    {r.slots.map((s, si) => (
                      <div key={si} className="qs-slot">
                        <select className="input" value={s.day} aria-label={t("patients.day")} onChange={e => patchSlot(r, si, { day: e.target.value })}>
                          {DAY_ORDER.map(d => <option key={d} value={d}>{displayDayName(d)}</option>)}
                        </select>
                        <input className={`input ${s.time ? "" : "input-error"}`} type="time" value={s.time} aria-label={t("patients.time")} onChange={e => patchSlot(r, si, { time: e.target.value })} />
                        <button type="button" className="qs-remove btn-tap" aria-label={t("delete")} onClick={() => patch(r.id, { slots: r.slots.filter((_, j) => j !== si) })}><IconTrash size={14} /></button>
                      </div>
                    ))}
                    <div className="qs-edit-foot">
                      <button type="button" className="filter-pill" onClick={() => patch(r.id, { slots: [...r.slots, { day: r.slots.at(-1)?.day || "Lunes", time: "" }] })}><IconPlus size={12} /> {t("quickStart.addSlot")}</button>
                      {r.slots.length > 0 && (
                        <select className="filter-select" value={r.frequency} aria-label={t("patients.frequency")} onChange={e => patch(r.id, { frequency: e.target.value })}>
                          {RECURRENCE_FREQUENCIES.map(f => <option key={f} value={f}>{t(FREQ_KEY[f])}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {rows.length === 0 && <div className="empty-hint">{t("quickStart.none")}</div>}
        </div>
      </SheetFrame>
    );
  }

  /* ── saving ── */
  if (step === "saving") {
    const pct = progress.total ? progress.done / progress.total : 0;
    return (
      <SheetFrame title={t("quickStart.savingTitle")} onClose={onClose} busy>
        <div className="moment" role="status" aria-live="polite">
          <div className="moment-ring" style={{ "--p": pct } as React.CSSProperties}><span>{progress.done}/{progress.total}</span></div>
          <div className="moment-body">{t("quickStart.savingBody")}</div>
        </div>
      </SheetFrame>
    );
  }

  /* ── done ── */
  const failed = rows.length;
  const booked = created.flatMap(r => r.slots.map(s => ({ ...s, name: r.name })));
  return (
    <SheetFrame title={created.length > 0 ? t("quickStart.doneTitle") : t("quickStart.failedTitle")} onClose={onClose}
      footer={close => failed > 0
        ? <div className="sheet-frame-pair">
            <button type="button" className="btn btn-secondary" onClick={close}>{t("close")}</button>
            <button type="button" className="btn btn-primary" onClick={() => setStep("review")}>{t("quickStart.retry", { n: failed })}</button>
          </div>
        : <div className="sheet-frame-pair">
            <button type="button" className="btn btn-secondary" onClick={close}>{t("close")}</button>
            {booked.length > 0
              ? <button type="button" className="btn btn-primary" onClick={seeWeek}>{t("quickStart.seeWeek")}</button>
              : <button type="button" className="btn btn-primary" onClick={() => { onClose(); setScreen?.("patients"); }}>{t("quickStart.seePeople")}</button>}
          </div>}>
      <div className="moment">
        {created.length > 0 && <>
          <div className="moment-check"><IconCheck size={26} /></div>
          <div className="moment-title">{t("quickStart.doneCount", { count: created.length })}</div>
          <div className="moment-body">{booked.length > 0 ? t("quickStart.doneBody") : t("quickStart.doneBodyNoSlots")}</div>
          {booked.length > 0 && <MiniWeek slots={booked} />}
        </>}
        {failed > 0 && <div className="form-error" role="alert" style={{ marginTop: 14, textAlign: "left" }}>{t("quickStart.failedBody", { count: failed })}</div>}
      </div>
    </SheetFrame>
  );
}

/* The week that was just filled: one block per booked hour, dropping into
   its day in order. */
function MiniWeek({ slots }: { slots: { day: string; time: string; name: string }[] }) {
  const { strings } = useT();
  const days = DAY_ORDER.slice(0, slots.some(s => s.day === "Domingo") ? 7 : slots.some(s => s.day === "Sábado") ? 6 : 5);
  let n = 0;
  return (
    <div className="mini-week" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
      {days.map((d, di) => (
        <div key={d} className="mini-week-day">
          <span className="mini-week-name">{strings.daysShort[di]}</span>
          {slots.filter(s => s.day === d).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 8).map((s, i) => (
            <span key={i} className="mini-week-slot" style={{ "--i": n++ } as React.CSSProperties} title={`${s.time} ${s.name}`}>
              <b>{s.time}</b>{getInitials(s.name)}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
