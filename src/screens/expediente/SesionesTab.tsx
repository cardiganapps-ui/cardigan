import { useState } from "react";
import { IconChevronRight, IconClipboard } from "../../components/Icons";
import { isTutorSession, isInterviewSession, statusClass, statusLabel } from "../../utils/sessions";
import { supabase } from "../../supabaseClient";
import { SESSION_WINDOWING_ACTIVE, sessionWindowCutoffIso } from "../../hooks/useCardiganData";
import { SegmentedControl } from "../../components/SegmentedControl";
import { todayISO, displayShortDate } from "../../utils/dates";
import { useT } from "../../i18n/index";
import { clickableProps } from "../../utils/a11y";
import { useCardiganMain } from "../../context/CardiganContext";
import { usesVisitTypes, VISIT_TYPES } from "../../data/constants";
import { EmptyState } from "../../components/EmptyState";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed session/note rows
type Row = any;

const SESSIONS_COLLAPSED_COUNT = 5;

// Map a period key ("1m"/"3m"/"6m"/"1y") to a from-ISO date N months before
// today. Null is returned for "all". Mirrors the Pagos tab behavior.
function periodFromKey(key: string | null) {
  if (key === "all" || !key) return null;
  const months: Record<string, number> = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 };
  const m = months[key];
  if (!m) return null;
  const d = new Date(); d.setMonth(d.getMonth() - m);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

// Derive the active period chip from the current sessDateFrom/sessDateTo.
// Returns "" when the range was set to something other than a canonical
// period (e.g. navigated in from a Resumen tile with a custom earliest date).
function sessPeriodKey(from: string | null, to: string | null) {
  if (!from && !to) return "all";
  const today = todayISO();
  if (to !== today) return "";
  for (const k of ["1m", "3m", "6m", "1y"]) {
    if (from === periodFromKey(k)) return k;
  }
  return "";
}

function applySessPeriod(key: string, setFrom: (v: string | null) => void, setTo: (v: string | null) => void) {
  if (key === "all") { setFrom(null); setTo(null); return; }
  setFrom(periodFromKey(key));
  setTo(todayISO());
}

const FILTER_LABEL_STYLE: React.CSSProperties = {
  fontSize: "10px",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  color: "var(--charcoal-xl)",
  marginBottom: 6,
};

export function SesionesTab({
  pSessions, pNotes,
  sessStatusFilter, setSessStatusFilter,
  sessDateFrom, setSessDateFrom, sessDateTo, setSessDateTo,
  sessTutorOnly, setSessTutorOnly,
  filteredPSessions, upcomingPSessions, pastPSessions,
  onSelectSession, onOpenNote, patientId,
}: {
  pSessions: Row[];
  pNotes: Row[];
  sessStatusFilter: string;
  setSessStatusFilter: (v: string) => void;
  sessDateFrom: string | null;
  setSessDateFrom: (v: string | null) => void;
  sessDateTo: string | null;
  setSessDateTo: (v: string | null) => void;
  sessTutorOnly: boolean;
  setSessTutorOnly: (v: boolean) => void;
  filteredPSessions: Row[];
  upcomingPSessions: Row[];
  pastPSessions: Row[];
  onSelectSession: (s: Row) => void;
  onOpenNote?: (s: Row) => void;
  patientId?: string;
}) {
  const { t } = useT();
  const { profession, updateSessionVisitType, readOnly, showSuccess } = useCardiganMain();
  /* Older-history backfill (session windowing, migration 086). When the
     hydrated rows are windowed, pre-cutoff history is fetchable on
     demand into TAB-LOCAL state — deliberately NEVER merged into
     upcomingSessions: accounting already counts those rows via the
     server aggregate, so feeding them into the shared state would
     double-count. The rows render READ-ONLY (no status/select actions)
     because editing them server-side would go stale against the
     aggregate until the next refresh. */
  const [olderRows, setOlderRows] = useState<Row[] | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  const loadOlder = async () => {
    const cutoff = sessionWindowCutoffIso();
    if (!cutoff || !patientId || olderLoading) return;
    setOlderLoading(true);
    try {
      const { data } = await supabase.from("sessions").select("*")
        .eq("patient_id", patientId)
        .lt("created_at", cutoff)
        .order("created_at", { ascending: false })
        .limit(1000);
      // Dedupe vs the hydrated set — a row created between the load's
      // cutoff and this click can appear on both sides of the boundary.
      const seen = new Set((pSessions || []).map((s: Row) => s.id));
      setOlderRows((data || []).filter((r: Row) => !seen.has(r.id)));
    } catch {
      setOlderRows([]);
    } finally {
      setOlderLoading(false);
    }
  };
  const showVisitTypes = usesVisitTypes(profession);
  /* Cycle through visit types on tap: null → intake → followup →
     maintenance → null. Practitioner override; the auto-tag at create
     time is just a starting point. The cycle includes the "no tag"
     state so a row that's irrelevant (e.g. an unscheduled placeholder)
     can be cleared. */
  const cycleVisitType = (s: Row) => async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly || !updateSessionVisitType) return;
    const seq = [null, ...VISIT_TYPES];
    const idx = seq.indexOf(s.visit_type ?? null);
    const next = seq[(idx + 1) % seq.length];
    const ok = await updateSessionVisitType(s.id, next);
    if (ok) showSuccess?.(t("visitType.updated"));
  };

  // Shared between the main list and the zero-hydrated-rows branch (a
  // long-inactive patient can have ALL history pre-cutoff).
  const olderSection = SESSION_WINDOWING_ACTIVE && !readOnly && patientId ? (
    <div style={{ marginTop: 14 }}>
      {olderRows === null ? (
        <button type="button" className="btn btn-ghost btn-tap" onClick={loadOlder} disabled={olderLoading}
          style={{ width:"100%", height:"auto", minHeight:0, padding:"10px 0", fontSize:"var(--text-sm)" }}>
          {olderLoading ? t("loading") : t("expediente.loadOlderHistory")}
        </button>
      ) : olderRows.length === 0 ? (
        <div style={{ textAlign:"center", fontSize:"var(--text-sm)", color:"var(--charcoal-xl)", padding:"8px 0" }}>
          {t("expediente.noOlderHistory")}
        </div>
      ) : (
        <>
          <div style={FILTER_LABEL_STYLE}>{t("expediente.olderHistory")}</div>
          <div className="card">
            {olderRows.map((s: Row) => (
              <div key={s.id} className="row-item" style={{ cursor:"default" }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:"var(--text-sm)", fontWeight:600, color:"var(--charcoal)" }}>
                    {displayShortDate(s.date)} · {s.time}
                  </div>
                  <div style={{ fontSize:"var(--text-xs)", color:"var(--charcoal-xl)" }}>
                    {statusLabel(s.status)}{s.rate != null ? ` · $${Number(s.rate).toLocaleString()}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize:"var(--text-xs)", color:"var(--charcoal-xl)", marginTop:6, textAlign:"center" }}>
            {t("expediente.olderHistoryReadOnly")}
          </div>
        </>
      )}
    </div>
  ) : null;

  if (pSessions.length === 0) {
    return (
      <div style={{ padding:"16px" }}>
        <EmptyState
          kind="agenda"
          compact
          title={t("expediente.noSessions")}
          body={t("expediente.noSessionsBody") || null}
        />
        {olderSection}
      </div>
    );
  }

  return (
    <div style={{ padding:"16px" }}>
      {/* Filters — Período (date range) + Estado (status). Each group
          is labeled and uses a single slider-style control per row. */}
      <div style={{ marginBottom:12, display:"flex", flexDirection:"column", gap:12 }}>
        <div>
          <div style={FILTER_LABEL_STYLE}>{t("expediente.period")}</div>
          <SegmentedControl
            value={sessPeriodKey(sessDateFrom, sessDateTo)}
            onChange={(k) => applySessPeriod(k, setSessDateFrom, setSessDateTo)}
            ariaLabel={t("expediente.period")}
            items={[
              { k: "all", l: t("periods.all") },
              { k: "1m",  l: t("periods.1m") },
              { k: "3m",  l: t("periods.3m") },
              { k: "6m",  l: t("periods.6m") },
              { k: "1y",  l: t("periods.1y") },
            ]}
          />
        </div>
        <div>
          <div style={FILTER_LABEL_STYLE}>{t("expediente.filterStatus")}</div>
          <SegmentedControl
            value={sessStatusFilter}
            onChange={setSessStatusFilter}
            ariaLabel={t("expediente.filterStatus")}
            items={[
              { k: "all",            l: t("expediente.allStatuses") },
              { k: "scheduled",      l: t("sessions.scheduled") },
              { k: "completed",      l: t("expediente.attended") },
              { k: "cancelled_any",  l: t("expediente.cancelled") },
            ]}
          />
        </div>
      </div>

      {/* Active tutor-only indicator. Surfaced because the Sesiones tab
          has no UI control for this filter — it's only triggered from
          the Resumen tutor tile, so the user needs a visible signal
          that the list is scoped. Reuses the purple accent so it reads
          as "tutor-flavoured" at a glance, matching the tile's color. */}
      {sessTutorOnly && (
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, marginBottom:12, padding:"6px 12px", background:"var(--purple-bg)", borderRadius:"var(--radius-pill)", fontSize:"var(--text-xs)", fontWeight:600, color:"var(--purple)" }}>
          <span>{t("expediente.tutorFilterActive")}</span>
          <button type="button"
            onClick={() => setSessTutorOnly(false)}
            style={{ background:"none", border:"none", color:"var(--purple)", fontWeight:700, cursor:"pointer", fontFamily:"var(--font)", fontSize:"var(--text-xs)", padding:0 }}>
            {t("expediente.clearDateRange")}
          </button>
        </div>
      )}

      {/* Session lists */}
      {filteredPSessions.length === 0 ? (
        <div className="card empty-hint">{t("sessions.noSessions")}</div>
      ) : (
        <>
          {upcomingPSessions.length > 0 && (
            <SessionsSection
              title={t("expediente.upcomingSessions")}
              emptyLabel={t("expediente.noUpcomingSessions")}
              sessions={upcomingPSessions}
              pNotes={pNotes}
              onSelect={onSelectSession}
              onOpenNote={onOpenNote}
              showVisitTypes={showVisitTypes}
              readOnly={readOnly}
              cycleVisitType={cycleVisitType}
              moreLabelKey="expediente.showMoreSessions"
              t={t}
            />
          )}
          {pastPSessions.length > 0 && (
            <div style={{ marginTop: upcomingPSessions.length > 0 ? 16 : 0 }}>
              <SessionsSection
                title={t("expediente.pastSessions")}
                emptyLabel={t("expediente.noPastSessions")}
                sessions={pastPSessions}
                pNotes={pNotes}
                onSelect={onSelectSession}
                onOpenNote={onOpenNote}
                showVisitTypes={showVisitTypes}
                readOnly={readOnly}
                cycleVisitType={cycleVisitType}
                moreLabelKey="expediente.showMorePastSessions"
                  t={t}
              />
            </div>
          )}
        </>
      )}
      {olderSection}
    </div>
  );
}

const SECTION_LABEL_STYLE: React.CSSProperties = {
  fontSize: "var(--text-xs)",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.07em",
  color: "var(--charcoal-xl)",
  marginBottom: 6,
};

function SessionsSection({ title, emptyLabel, sessions, pNotes, onSelect, onOpenNote, moreLabelKey, t, showVisitTypes, readOnly, cycleVisitType }: {
  title: string;
  emptyLabel: string;
  sessions: Row[];
  pNotes: Row[];
  onSelect: (s: Row) => void;
  onOpenNote?: (s: Row) => void;
  moreLabelKey: string;
  t: (key: string, vars?: Record<string, unknown>) => string;
  showVisitTypes?: boolean;
  readOnly?: boolean;
  cycleVisitType: (s: Row) => (e: React.MouseEvent) => void;
}) {
  const [visibleCount, setVisibleCount] = useState(SESSIONS_COLLAPSED_COUNT);
  // Reset to the initial window whenever the filtered list changes so
  // switching filters doesn't leave a stale expanded view visible.
  // Adjust-state-during-render pattern.
  const [prevSessions, setPrevSessions] = useState(sessions);
  if (sessions !== prevSessions) {
    setPrevSessions(sessions);
    setVisibleCount(SESSIONS_COLLAPSED_COUNT);
  }

  if (sessions.length === 0) {
    return (
      <>
        <div style={SECTION_LABEL_STYLE}>{title}</div>
        <div className="card empty-hint">{emptyLabel}</div>
      </>
    );
  }
  const hasMore = sessions.length > visibleCount;
  const canCollapse = visibleCount > SESSIONS_COLLAPSED_COUNT;
  const visible = hasMore ? sessions.slice(0, visibleCount) : sessions;
  const remaining = sessions.length - visibleCount;
  return (
    <>
      <div style={SECTION_LABEL_STYLE}>{title}</div>
      <div className="card">
        {visible.map((s: Row, i: number) => {
          const tutor = isTutorSession(s);
          const interview = isInterviewSession(s);
          const hasNote = pNotes.some((n: Row) => n.session_id === s.id);
          // Manual one-off — `is_recurring=false` is the explicit
          // signal. Migrations 027 + 028 cleaned up legacy rows so
          // this flag is now reliable across the entire dataset.
          // Tutor + interview sessions are excluded from the "Única"
          // chip — they get their own eyebrow regardless. (Interview
          // is always one-off by design.)
          const oneOff = !tutor && !interview && s.is_recurring === false;
          const showVisitChip = showVisitTypes && !tutor && !interview;
          const hasSecondLine = tutor || interview || oneOff || hasNote || showVisitChip;
          return (
            <div className="row-item list-entry-stagger" key={s.id} style={{ "--stagger-i": Math.min(i, 12) } as React.CSSProperties} {...clickableProps(() => onSelect(s))}>
              <div className="row-content">
                {/* Title row: time on the left, status pill pinned to the
                    right of the same line. Keeps the row a single line when
                    there's no tutor/note badge, so the list feels denser. */}
                <div style={{ display:"flex", alignItems:"center", gap:8, minHeight:22 }}>
                  <div className="row-title" style={{ fontFamily:"var(--font-d)", fontWeight:700, flex:1, minWidth:0 }}>
                    {displayShortDate(s.date)} · {s.time}
                  </div>
                  <span className={`session-status ${statusClass(s.status)}`} style={{ flexShrink:0 }}>
                    {t(`sessions.${s.status}`)}
                  </span>
                </div>
                {hasSecondLine && (
                  <div style={{ marginTop:3, display:"flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
                    {tutor && (
                      <span style={{ fontSize:"var(--text-eyebrow)", fontWeight:700, color:"var(--purple)", textTransform:"uppercase" }}>
                        {t("sessions.tutor")}
                      </span>
                    )}
                    {interview && (
                      <span style={{ fontSize:"var(--text-eyebrow)", fontWeight:700, color:"var(--rose)", textTransform:"uppercase" }}>
                        {t("sessions.interview")}
                      </span>
                    )}
                    {oneOff && (
                      <span style={{ fontSize:"var(--text-eyebrow)", fontWeight:700, color:"var(--charcoal-xl)", textTransform:"uppercase", letterSpacing:"0.06em" }}>
                        {t("sessions.oneOffBadge")}
                      </span>
                    )}
                    {showVisitChip && (() => {
                      // Validate against the canonical enum so a corrupt
                      // or future-unknown value falls back to the
                      // "Sin clasificar" affordance instead of leaking
                      // the literal i18n key into the UI.
                      const known = VISIT_TYPES.includes(s.visit_type) ? s.visit_type : null;
                      const label = known ? t(`visitType.${known}`) : t("visitType.none");
                      const tagged = !!known;
                      if (readOnly) {
                        return (
                          <span style={{
                            fontSize:"var(--text-eyebrow)", fontWeight:700,
                            color: tagged ? "var(--teal-dark)" : "var(--charcoal-xl)",
                            textTransform:"uppercase", letterSpacing:"0.06em",
                          }}>{label}</span>
                        );
                      }
                      return (
                        <button type="button"
                          className="chip-pill"
                          onClick={cycleVisitType(s)}
                          aria-label={t("visitType.aria")}
                          style={{
                            fontSize:"var(--text-eyebrow)", fontWeight:700,
                            color: tagged ? "var(--teal-dark)" : "var(--charcoal-xl)",
                            textTransform:"uppercase", letterSpacing:"0.06em",
                            background: tagged ? "var(--teal-pale)" : "transparent",
                            border: tagged ? "none" : "1px dashed var(--border)",
                            padding:"2px 8px", borderRadius:"999px",
                            cursor:"pointer", fontFamily:"inherit",
                            minHeight:"unset",
                          }}>{label}</button>
                      );
                    })()}
                    {hasNote && (
                      onOpenNote ? (
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); onOpenNote(s); }}
                          aria-label={t("notes.noteAttached")}
                          style={{ fontSize:"var(--text-eyebrow)", color:"var(--teal-dark)", fontWeight:600, display:"inline-flex", alignItems:"center", gap:3, background:"none", border:"none", padding:0, margin:0, minHeight:"unset", cursor:"pointer", fontFamily:"var(--font)", WebkitTapHighlightColor:"transparent" }}>
                          <IconClipboard size={11} />
                          {t("notes.noteAttached")}
                        </button>
                      ) : (
                        <span style={{ fontSize:"var(--text-eyebrow)", color:"var(--teal-dark)", fontWeight:600, display:"inline-flex", alignItems:"center", gap:3 }}>
                          <IconClipboard size={11} />
                          {t("notes.noteAttached")}
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
              <span className="row-chevron"><IconChevronRight size={16} /></span>
            </div>
          );
        })}
        {hasMore && (
          <button type="button"
            onClick={() => setVisibleCount(n => n + SESSIONS_COLLAPSED_COUNT)}
            className="row-item"
            style={{ width:"100%", background:"none", border:"none", cursor:"pointer", fontFamily:"var(--font)", color:"var(--teal-dark)", fontWeight:700, fontSize:"var(--text-sm)", justifyContent:"center", textAlign:"center" }}>
            {t(moreLabelKey, { count: remaining })}
          </button>
        )}
        {!hasMore && canCollapse && (
          <button type="button"
            onClick={() => setVisibleCount(SESSIONS_COLLAPSED_COUNT)}
            className="row-item"
            style={{ width:"100%", background:"none", border:"none", cursor:"pointer", fontFamily:"var(--font)", color:"var(--teal-dark)", fontWeight:700, fontSize:"var(--text-sm)", justifyContent:"center", textAlign:"center" }}>
            {t("expediente.showLessSessions")}
          </button>
        )}
      </div>
    </>
  );
}
