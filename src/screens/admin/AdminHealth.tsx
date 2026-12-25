import { useT } from "../../i18n/index";
import { fetchAdminHealth } from "../../lib/adminApi";
import { AdminPage } from "./parts/AdminPage";
import { AdminKPIGrid } from "./parts/AdminKPIGrid";
import { AdminBadge } from "./parts/AdminBadge";
import { AdminEmpty } from "./parts/AdminEmpty";
import { StatCard } from "./parts/StatCard";
import { useAdminQuery } from "./useAdminQuery";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed health payload
type Row = any;

/* ── AdminHealth ────────────────────────────────────────────────────────
   Live status from /api/admin-health (reminders, daily jobs, email
   delivery, Edge Config switches), then links to the outside dashboards. */
const DASHBOARDS = [
  {
    nameKey: "admin.health.dashboardVercel",
    subKey: "admin.health.dashboardVercelSub",
    href: "https://vercel.com/cardiganapps-4938s-projects/cardigan/deployments",
  },
  {
    nameKey: "admin.health.dashboardSupabase",
    subKey: "admin.health.dashboardSupabaseSub",
    href: "https://supabase.com/dashboard",
  },
  {
    nameKey: "admin.health.dashboardSentry",
    subKey: "admin.health.dashboardSentrySub",
    href: "https://sentry.io/",
  },
  {
    nameKey: "admin.health.dashboardStripe",
    subKey: "admin.health.dashboardStripeSub",
    href: "https://dashboard.stripe.com/",
  },
  {
    nameKey: "admin.health.dashboardResend",
    subKey: "admin.health.dashboardResendSub",
    href: "https://resend.com/",
  },
  {
    nameKey: "admin.health.dashboardCloudflare",
    subKey: "admin.health.dashboardCloudflareSub",
    href: "https://dash.cloudflare.com/",
  },
];

const FLAGS: { code: string; desc: string; onIsNormal?: boolean }[] = [
  { code: "cron_paused", desc: "Pausa los recordatorios de sesión y las tareas diarias." },
  { code: "lifecycle_extra_paused", desc: "Pausa los correos de calificación." },
  { code: "whatsapp_paused", desc: "Pausa WhatsApp; las notificaciones siguen." },
  { code: "cardi_paused", desc: "Pausa el chat de Cardi." },
  { code: "ocr_paused", desc: "Pausa la lectura automática de recibos." },
  { code: "encryption_setup_enabled", desc: "Permite activar el cifrado de notas.", onIsNormal: true },
];

const JOB_LABEL: Record<string, string> = {
  lifecycle_emails: "Correos automáticos",
  purge_rate_limits: "Limpieza de límites de uso",
  purge_stripe_webhook_events: "Limpieza de eventos de Stripe",
};

// Jobs run every 23-24 h, so past 26 h one has been missed.
const JOB_LATE_MS = 26 * 3_600_000;

function fmtAgo(iso: string | null | undefined) {
  const at = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(at)) return "nunca";
  const mins = Math.max(0, Math.floor((Date.now() - at) / 60_000));
  if (mins < 60) return `hace ${mins} min`;
  if (mins < 48 * 60) return `hace ${Math.floor(mins / 60)} h`;
  return `hace ${Math.floor(mins / 1440)} d`;
}
function isLate(iso: string | null | undefined) {
  return !iso || Date.now() - new Date(iso).getTime() > JOB_LATE_MS;
}

export function AdminHealth() {
  const { t } = useT();
  const { data, loading, error } = useAdminQuery("health", fetchAdminHealth);
  const h: Row = data || {};
  const email = h.email30d || {};
  const show = (n: number | null | undefined) => (n == null ? "—" : n);

  return (
    <AdminPage
      title={t("admin.health.title")}
      subtitle={t("admin.health.subtitle")}
    >
      {error && !data ? (
        <AdminPage.Section><AdminEmpty title={t("admin.ui.error")} body={String(error)} /></AdminPage.Section>
      ) : (
        <>
          <AdminKPIGrid loading={loading && !data} loadingCount={4}>
            <StatCard label="Recordatorios 24 h" value={show(h.reminders?.last24h)} sub={`último ${fmtAgo(h.reminders?.lastSentAt)}`} />
            <StatCard label="Correos 30 días" value={show(email.sent)} sub={`${show(email.delivered)} entregados`} />
            <StatCard label="Rebotados 30 días" value={show(email.bounced)} sub="dirección inválida o llena" />
            <StatCard label="Spam 30 días" value={show(email.complained)} sub="marcados como spam" />
          </AdminKPIGrid>

          <AdminPage.Section title="Tareas diarias">
            {data && !h.jobs ? (
              <AdminEmpty title="No se pudieron leer las tareas" />
            ) : (h.jobs || []).map((j: Row) => (
              <div key={j.job} className="admin-activity-row">
                <span className="admin-activity-row-body">{JOB_LABEL[j.job] || j.job}</span>
                <span className="admin-activity-row-time">{fmtAgo(j.lastRunAt)}</span>
                {isLate(j.lastRunAt)
                  ? <AdminBadge tone="danger">Atrasada</AdminBadge>
                  : <AdminBadge tone="success">Al día</AdminBadge>}
              </div>
            ))}
          </AdminPage.Section>

          <AdminPage.Section title={t("admin.health.sectionFlags")}>
            {data && FLAGS.map((f) => {
              const on = !!h.flags?.[f.code];
              const normal = on === !!f.onIsNormal;
              return (
                <div key={f.code} className="admin-activity-row">
                  <span className="admin-activity-row-body" style={{ whiteSpace: "normal" }}>
                    {f.desc}
                    <span className="admin-contact-row-sub" style={{ fontFamily: "var(--admin-mono)" }}>{f.code}</span>
                  </span>
                  <AdminBadge tone={normal ? "neutral" : "warn"}>{on ? "Encendido" : "Apagado"}</AdminBadge>
                </div>
              );
            })}
            <p style={{ margin: 0, padding: "10px 14px", fontSize: 12, color: "var(--admin-text-meta)", lineHeight: 1.5 }}>
              {t("admin.health.flagsDocsBody")}
            </p>
          </AdminPage.Section>
        </>
      )}

      <AdminPage.Section title={t("admin.health.sectionDashboards")} padded={false}>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            padding: 14,
          }}
        >
          {DASHBOARDS.map((d) => (
            <a key={d.nameKey} href={d.href} target="_blank" rel="noopener noreferrer"
              className="admin-link-tile">
              <div className="admin-link-tile-title">{t(d.nameKey)} →</div>
              <div className="admin-link-tile-sub">{t(d.subKey)}</div>
            </a>
          ))}
        </div>
      </AdminPage.Section>
    </AdminPage>
  );
}
