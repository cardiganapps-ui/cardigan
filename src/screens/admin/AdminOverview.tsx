import { useCallback } from "react";
import { fetchAuditLog, fetchRevenueOverview } from "../../hooks/useCardiganData";
import { StatCard } from "./parts/StatCard";
import { DailyBars } from "./parts/DailyBars";
import { useAdminQuery } from "./useAdminQuery";
import { useT } from "../../i18n/index";
import { useAuditLabel } from "./parts/auditLabels";
import { AdminPage } from "./parts/AdminPage";
import { AdminKPIGrid } from "./parts/AdminKPIGrid";
import { AdminEmpty } from "./parts/AdminEmpty";
import { AdminTable } from "./parts/AdminTable";
import { StatusBadge } from "./parts/AccountBadge";
import { fetchAllAccounts, fetchUserActivity } from "../../lib/adminApi";
import type { AdminAccount, AdminActivity } from "../../lib/adminApi";
import { shortDay } from "./parts/usageText";
import { buildCohorts, countByStatus, pickContactList, relativeDays } from "../../utils/adminActivity";
import type { CohortRow } from "../../utils/adminActivity";
import { MONETIZATION_ENABLED } from "../../config/monetization";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed analytics/audit rows
type Row = any;

function fmtMoney(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString("es-MX", { maximumFractionDigits: 0 })}`;
}

function fmtRelative(iso: string | null | undefined) {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "ahora";
  if (mins < 60) return `hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "ayer";
  if (days < 30) return `hace ${days}d`;
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

function fmtMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("es-MX", { month: "short", year: "numeric" });
}
function fmtShare(n: number, total: number) {
  return total > 0 ? `${n} (${Math.round((n / total) * 100)}%)` : "0";
}

const COHORT_COLUMNS = [
  { key: "month", label: "Alta", render: (r: CohortRow) => <span style={{ fontWeight: 600 }}>{fmtMonth(r.month)}</span> },
  { key: "signups", label: "Cuentas", align: "right" },
  { key: "activated", label: "Con pacientes", align: "right", render: (r: CohortRow) => fmtShare(r.activated, r.signups) },
  { key: "active", label: "Activas hoy", align: "right", render: (r: CohortRow) => fmtShare(r.active, r.signups) },
];

/* ── AdminOverview ──────────────────────────────────────────────────────
   Landing page: status tiles, who to contact, retention by signup
   month, 30-day daily charts + a recent activity feed. Composed via AdminPage + AdminKPIGrid; activity feed
   gets a skeleton state instead of a "Cargando…" string. */
export function AdminOverview({ onJump, onOpenUser, currentAdminId }: {
  onJump?: (page: string, filter?: string) => void;
  onOpenUser?: (uid: string) => void;
  currentAdminId?: string | null;
}) {
  const { t } = useT();
  const auditLabel = useAuditLabel();

  const fetcher = useCallback(() => Promise.all([
    MONETIZATION_ENABLED ? fetchRevenueOverview().catch(() => null) : null,
    fetchAuditLog({ limit: 20 }),
  ]).then(([revenue, recent]) => ({ revenue, recent })), []);
  const { data, loading, error } = useAdminQuery("overview", fetcher);

  // Same cache key as Usuarios, so opening either warms the other.
  const usersQuery = useAdminQuery("users:all", fetchAllAccounts);
  // The admin's own use isn't traction, so it stays out of every figure.
  const accounts: AdminAccount[] = (usersQuery.data || []).filter((a: AdminAccount) => a.userId !== currentAdminId);
  const activityQuery = useAdminQuery("activity", fetchUserActivity);
  const activity: AdminActivity | undefined = activityQuery.data;
  const daily = activity?.daily || [];
  const points = (field: "users" | "sessions" | "signups") => daily.map((d) => ({ key: d.day, label: shortDay(d.day), value: d[field] }));
  const sum = (field: "patientsActive" | "sessions30") => accounts.reduce((n, a) => n + (a[field] || 0), 0);
  const signups30 = daily.reduce((n, d) => n + d.signups, 0);
  const avgUsers = daily.length ? daily.reduce((n, d) => n + d.users, 0) / daily.length : 0;
  const usersLoading = usersQuery.loading && !usersQuery.data;
  // Statuses are absent (not zero) when the activity read failed.
  const hasStatus = accounts.some((a) => a.status);
  const byStatus = countByStatus(accounts);
  const stat = (n: number) => (hasStatus ? n : "—");
  const contacts = pickContactList(accounts, { excludeId: currentAdminId });
  const cohorts = buildCohorts(accounts);

  const initialLoading = loading && !data;
  const hasError = !!error && !data;

  const mrrCents = data?.revenue?.mrr_estimate_cents || 0;
  const activeSubs = data?.revenue?.active_subs || 0;
  const recent = data?.recent || [];

  return (
    <AdminPage
      title={t("admin.overview.title")}
      subtitle={t("admin.overview.subtitle")}
    >
      <AdminKPIGrid loading={usersLoading} loadingCount={6}>
        <StatCard
          label="Usuarios"
          value={accounts.length}
          sub={daily.length ? `${signups30} ${signups30 === 1 ? "alta" : "altas"} en 30 días` : "sin contar tu cuenta"}
          onClick={() => onJump?.("users")}
        />
        <StatCard
          label="Activos"
          value={stat(byStatus.active)}
          sub="entraron en los últimos 14 días"
          accent="teal-dark"
          onClick={() => onJump?.("users", "active")}
        />
        <StatCard
          label="En riesgo"
          value={stat(byStatus.at_risk)}
          sub="15 a 30 días sin entrar"
          onClick={() => onJump?.("users", "at_risk")}
        />
        <StatCard
          label="Sin activar"
          value={stat(byStatus.not_activated)}
          sub="sin su primer paciente"
          onClick={() => onJump?.("users", "not_activated")}
        />
        {MONETIZATION_ENABLED && <StatCard
          label="Suscripciones Pro"
          value={activeSubs}
          sub={`${fmtMoney(mrrCents / 100)} MRR`}
          accent="teal-dark"
          onClick={() => onJump?.("revenue")}
        />}
        <StatCard
          label="Sesiones dadas"
          value={hasStatus ? sum("sessions30").toLocaleString("es-MX") : "—"}
          sub="en 30 días"
        />
        <StatCard
          label="Pacientes activos"
          value={hasStatus ? sum("patientsActive").toLocaleString("es-MX") : "—"}
          sub="entre todos los usuarios"
        />
      </AdminKPIGrid>

      <AdminPage.Section title={t("admin.overview.sectionDaily")} padded>
        {activityQuery.loading && !activity ? (
          <div className="admin-charts" role="status" aria-busy="true">
            {[0, 1, 2].map((i) => <span key={i} className="sk-bar" style={{ display: "block", height: 110 }} />)}
          </div>
        ) : !activity ? (
          <AdminEmpty title="No se pudo leer la actividad" body="Recarga la página para intentarlo de nuevo." />
        ) : (
          <>
            <div className="admin-charts">
              <DailyBars points={points("users")} label="Personas que entraron" unit={["persona", "personas"]}
                total={`${avgUsers.toLocaleString("es-MX", { maximumFractionDigits: 1 })} al día en promedio`} />
              <DailyBars points={points("sessions")} label="Sesiones dadas" unit={["sesión", "sesiones"]} />
              <DailyBars points={points("signups")} label="Altas" unit={["alta", "altas"]} color="var(--admin-success)" />
            </div>
            <p className="admin-note">
              Sin contar tu cuenta.{activity.exact ? "" : " Fechas aproximadas: por ahora solo cuentan los días en que alguien guardó algo o escribió su contraseña."}
            </p>
          </>
        )}
      </AdminPage.Section>

      <AdminPage.Section title="A quién escribirle">
        {usersLoading ? (
          <div role="status" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="admin-activity-row" aria-hidden="true">
                <span className="sk-bar sk-bar-sm" style={{ flex: 1, maxWidth: "55%" }} />
                <span className="sk-bar sk-bar-xs" style={{ width: 56 }} />
              </div>
            ))}
          </div>
        ) : !hasStatus ? (
          <AdminEmpty title="No se pudo leer la actividad" body="Recarga la página para intentarlo de nuevo." />
        ) : contacts.length === 0 ? (
          <AdminEmpty title="Nadie pendiente" body="Aquí aparecen quienes dejaron de usar Cardigan hace poco y las altas recientes sin pacientes." />
        ) : (
          contacts.map((a) => (
            <button key={a.userId} type="button" className="admin-activity-row admin-contact-row"
              onClick={() => onOpenUser?.(a.userId)}>
              <span className="admin-activity-row-body">
                <span className="admin-activity-row-actor">{a.fullName || a.email || "Sin nombre"}</span>
                <span className="admin-contact-row-sub">
                  {a.status === "not_activated"
                    ? `Alta ${relativeDays(a.firstSeen)}, sin pacientes`
                    : `${a.patientsActive ?? a.patientCount} ${(a.patientsActive ?? a.patientCount) === 1 ? "paciente activo" : "pacientes activos"}, última vez ${relativeDays(a.lastActiveAt)}`}
                </span>
              </span>
              <StatusBadge status={a.status} />
            </button>
          ))
        )}
      </AdminPage.Section>

      <AdminPage.Section title="Retención por mes de alta">
        <AdminTable
          columns={COHORT_COLUMNS}
          rows={cohorts}
          rowKey={(r: CohortRow) => r.month}
          loading={usersLoading}
          skeletonRows={5}
          empty={<AdminEmpty title="Aún no hay altas" />}
          ariaLabel="Retención por mes de alta"
          mobileLayout={(r: CohortRow) => ({
            primary: fmtMonth(r.month),
            meta: [
              <span key="s">{r.signups} {r.signups === 1 ? "cuenta" : "cuentas"}</span>,
              <span key="a">{fmtShare(r.activated, r.signups)} con pacientes</span>,
              <span key="r">{hasStatus ? fmtShare(r.active, r.signups) : "—"} activas hoy</span>,
            ],
          })}
        />
      </AdminPage.Section>

      <AdminPage.Section
        title={t("admin.overview.sectionActivity")}
        headerExtra={(
          <button
            type="button"
            onClick={() => onJump?.("audit")}
            style={{
              background: "none", border: "none",
              color: "var(--admin-accent)", fontSize: 12, fontWeight: 700,
              cursor: "pointer", padding: 0,
            }}
          >
            {t("admin.overview.activityViewAll")} →
          </button>
        )}
      >
        {hasError ? (
          <AdminEmpty title={t("admin.ui.error")} body={String(error)} />
        ) : initialLoading ? (
          <div role="status" aria-busy="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="admin-activity-row" aria-hidden="true">
                <span className="sk-circle" style={{ width: 24, height: 24, flexShrink: 0 }} />
                <span className="sk-bar sk-bar-sm" style={{ flex: 1, maxWidth: "55%" }} />
                <span className="sk-bar sk-bar-xs" style={{ width: 56 }} />
              </div>
            ))}
          </div>
        ) : recent.length === 0 ? (
          <AdminEmpty
            title="Aún no hay actividad"
            body="Las acciones administrativas (bloqueos, mensajes, cambios de profesión) aparecerán aquí cuando ocurran."
          />
        ) : (
          <div>
            {recent.slice(0, 12).map((r: Row) => (
              <div key={r.id} className="admin-activity-row">
                <span className="admin-activity-row-body">
                  <span className="admin-activity-row-actor">{auditLabel(r.action)}</span>
                  {r.target_user_id && (
                    <>
                      {" "}
                      <span className="admin-activity-row-target">{r.target_user_id.slice(0, 8)}…</span>
                    </>
                  )}
                </span>
                <span className="admin-activity-row-time">{fmtRelative(r.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </AdminPage.Section>
    </AdminPage>
  );
}
