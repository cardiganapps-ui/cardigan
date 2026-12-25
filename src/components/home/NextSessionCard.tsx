import { Avatar } from "../Avatar";
import { IconClipboard, IconUser } from "../Icons";
import { useT } from "../../i18n/index";
import { getClientColor } from "../../data/seedData";
import { isInterviewSession, isTutorSession, tutorDisplayInitials } from "../../utils/sessions";
import { formatDate, formatMXN } from "../../utils/format";
import { notePreview, type NextSession } from "../../utils/nextSession";
import { clickableProps } from "../../utils/a11y";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed patient/note/group rows
type Row = any;

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ── NextSessionCard ──────────────────────────────────────────────────
   What someone needs in the minute before a session: who, when, what was
   written last time and whether something is owed. */
export function NextSessionCard({ next, now, patient, note, group, readOnly, onOpen, onNote, onPatient }: {
  next: NextSession;
  now: Date;
  patient: Row | null;
  note: Row | null;
  /** The occurrence tile, when it's a group session. */
  group: Row | null;
  readOnly?: boolean;
  onOpen: () => void;
  onNote: () => void;
  onPatient: () => void;
}) {
  const { t } = useT();
  const s = next.session;
  const tutor = isTutorSession(s);
  const interview = isInterviewSession(s);
  const when =
    next.phase === "now" ? t("nextUp.now")
    : next.phase === "soon" ? (next.minutes < 60 ? t("nextUp.inMinutes", { n: next.minutes }) : t("nextUp.inHour"))
    : next.phase === "today" ? t("nextUp.today")
    : next.phase === "tomorrow" ? t("nextUp.tomorrow")
    : cap(formatDate(next.start, "dayLong").replace(",", ""));
  const span = next.end.getTime() - next.start.getTime();
  const progress = next.phase === "now" ? Math.min(1, Math.max(0, (now.getTime() - next.start.getTime()) / span)) : 0;
  const name = group ? group.group?.name || t("nextUp.group") : s.patient;
  const modality = s.modality === "virtual" ? "virtual" : s.modality === "telefonica" ? "telefonica" : s.modality === "a-domicilio" ? "aDomicilio" : "presencial";
  const preview = note ? notePreview(note.content) || note.title : "";
  const owes = !group && !interview && patient?.amountDue > 0;

  return (
    <section className={`next-up ${next.phase === "now" ? "is-now" : ""}`} aria-label={t("nextUp.label")}>
      <div className="next-up-main" {...clickableProps(onOpen)}>
        <div className="next-up-when">
          <span className="next-up-eyebrow">{next.phase === "now" && <span className="next-up-pulse" aria-hidden />}{when}</span>
          <span className="next-up-time">{hhmm(next.start)}<small> – {hhmm(next.end)}</small></span>
        </div>
        <div className="next-up-who">
          <Avatar initials={group ? String(name).slice(0, 2).toUpperCase() : tutor ? tutorDisplayInitials(s) : s.initials}
            color={interview ? "var(--rose)" : tutor ? "var(--purple)" : getClientColor(s.colorIdx)} size="lg" />
          <div style={{ minWidth: 0 }}>
            <div className="next-up-name">{name}</div>
            <div className="next-up-meta">
              {group ? t("nextUp.people", { n: group.count })
                : <>{interview ? `${t("sessions.interview")} · ` : tutor ? `${t("sessions.tutor")} · ` : ""}{t(`sessions.${modality}`)}</>}
              {owes && <span className="next-up-owes">{t("nextUp.owes", { amount: formatMXN(patient.amountDue) })}</span>}
            </div>
          </div>
        </div>
        {preview && (
          <div className="next-up-note">
            <span className="next-up-note-date">{t("nextUp.lastNote", { date: formatDate(note.created_at, "short") })}</span>
            <p>{preview}</p>
          </div>
        )}
      </div>
      {next.phase === "now" && <div className="next-up-bar" aria-hidden><span style={{ transform: `scaleX(${progress})` }} /></div>}
      {!group && (
        <div className="next-up-actions">
          {!readOnly && <button type="button" className="btn btn-teal-soft" onClick={onNote}><IconClipboard size={16} /> {t("nextUp.note")}</button>}
          {patient && <button type="button" className="btn btn-teal-soft" onClick={onPatient}><IconUser size={16} /> {t("nextUp.record")}</button>}
        </div>
      )}
    </section>
  );
}
