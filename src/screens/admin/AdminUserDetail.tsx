import { useState, useCallback, useMemo } from "react";
import { fetchUserDetail, fetchAuditLog, fetchUserRatings, logAdminViewAs } from "../../hooks/useCardiganData";
import { useT } from "../../i18n/index";
import { UserActionsMenu } from "./parts/UserActionsMenu";
import { AccountBadge } from "./parts/AccountBadge";
import { MONETIZATION_ENABLED } from "../../config/monetization";
import { lastSeen, relativeDays, userStatus } from "../../utils/adminActivity";
import { SummaryTab } from "./parts/SummaryTab";
import { UsageLogTab } from "./parts/UsageLogTab";
import { useAdminQuery, invalidateAdminCache } from "./useAdminQuery";
import { AdminTable } from "./parts/AdminTable";
import { AdminBadge } from "./parts/AdminBadge";
import { AdminEmpty } from "./parts/AdminEmpty";
import { UserActivityTab } from "./parts/UserActivityTab";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed user-detail bundle rows
type Row = any;

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}
function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
}
function fmtMoneyCents(cents: number | null | undefined, currency = "MXN") {
  const amount = (Number(cents) || 0) / 100;
  return amount.toLocaleString("es-MX", { style: "currency", currency, maximumFractionDigits: 0 });
}
function initialsFor(name: string | null | undefined, email: string | null | undefined) {
  const src = name || email || "?";
  const parts = src.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/* ── AdminUserDetail ────────────────────────────────────────────────────
   Flagship page. One server round-trip via /api/admin-user-detail
   composes the entire snapshot. Tabs: Resumen (use + practice figures) /
   Actividad (what they saved, by day) / Cuenta (identity, devices,
   privacy) / Historial (account events, admin actions, ratings).
   NO patient PII — counts, totals and metadata only.

   v2 changes:
     • `embedded` prop suppresses the outer wrapper chrome so the page
       can live inside the master-detail split view on AdminUsers
       at ≥1024px. When standalone, behavior is unchanged.
     • Tabs use `.admin-tabs-v2` instead of inline-styled buttons.
     • Inline tables replaced with <AdminTable>.
     • Badges use <AdminBadge>; tier/profession chips reuse the existing
       <TierBadge> (which itself routes through AdminBadge now).
     • Empty states use <AdminEmpty>.
     • Hardcoded Spanish strings routed through useT(). */
export function AdminUserDetail({ uid, onViewAs, onMessage, onBack, currentAdminId, embedded = false }: {
  uid: string;
  onViewAs?: (uid: string) => void;
  onMessage?: (uid: string) => void;
  onBack?: () => void;
  currentAdminId?: string | null;
  embedded?: boolean;
}) {
  const { t } = useT();
  const [tab, setTab] = useState("summary");

  const fetcher = useCallback(() => Promise.all([
    fetchUserDetail(uid),
    fetchAuditLog({ targetUserId: uid, limit: 100 }).catch(() => []),
    fetchUserRatings(uid, { limit: 20 }).catch(() => []),
  ]).then(([detail, log, ratings]) => ({ detail, log, ratings })), [uid]);
  const { data: bundle, loading, error, refetch } = useAdminQuery(`user:${uid}`, fetcher);
  const load = refetch;
  const profile = bundle?.detail?.profile || null;
  const subscription = bundle?.detail?.subscription || null;

  const account = useMemo(() => {
    if (!profile) return null;
    const TRIAL_DAYS = 30;
    const PAID = new Set(["active", "past_due"]);
    const compGranted = !!subscription?.comp_granted;
    const status = subscription?.status;
    const paid = status && (
      PAID.has(status)
      || (status === "trialing" && !!subscription?.default_payment_method)
    );
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    const isPatient = !!profile.is_patient;
    let tier: string | null = "expired";
    let daysLeftInTrial: number | null = null;
    if (isPatient) {
      tier = null;
    } else if (compGranted) {
      tier = "comp";
    } else if (paid) {
      tier = "pro";
    } else {
      const created = profile.created_at ? new Date(profile.created_at).getTime() : null;
      if (created && !Number.isNaN(created)) {
        const totalDays = TRIAL_DAYS + (subscription?.trial_extension_days || 0);
        const trialEndMs = created + totalDays * 86_400_000;
        const left = Math.max(0, Math.ceil((trialEndMs - now) / 86_400_000));
        if (now < trialEndMs) { tier = "trial"; daysLeftInTrial = left; }
        else { tier = "expired"; daysLeftInTrial = 0; }
      }
    }
    const accountType = profile.profession ? "therapist" : (isPatient ? "patient" : "orphan");
    return {
      userId: profile.user_id,
      fullName: profile.full_name || "",
      email: profile.email || "",
      profession: profile.profession || null,
      isPatient,
      accountType,
      blocked: !!profile.banned_until && new Date(profile.banned_until).getTime() > now,
      compGranted,
      tier,
      daysLeftInTrial,
      subscriptionCancelAt: subscription?.cancel_at,
      subscriptionPeriodEnd: subscription?.current_period_end,
      subscriptionCancelAtPeriodEnd: !!subscription?.cancel_at_period_end,
    };
  }, [profile, subscription]);

  if (loading && !bundle) {
    return (
      <DetailContainer embedded={embedded}>
        <DetailSkeleton />
      </DetailContainer>
    );
  }
  if (error && !bundle) {
    return (
      <DetailContainer embedded={embedded}>
        <AdminEmpty title={t("admin.ui.error")} body={String(error)} />
      </DetailContainer>
    );
  }
  if (!bundle) return null;
  if (!account) return null;

  const { invoices, stats, usage, content, devices, privacy } = bundle.detail;
  // From this page's own read, so the badge and the figures below agree.
  const status = userStatus({
    patientCount: stats.patients.total, lastActiveAt: usage.last_active_at, accountType: account.accountType,
  });
  const audit = bundle.log;
  const ratings = bundle.ratings || [];

  const handleViewAs = async (id: string) => {
    await logAdminViewAs(id);
    onViewAs?.(id);
  };

  const TABS = [
    { k: "summary",      l: "Resumen" },
    { k: "activity",     l: t("admin.userDetail.tabActivity") },
    { k: "account",      l: "Cuenta" },
    ...(MONETIZATION_ENABLED ? [{ k: "subscription", l: t("admin.userDetail.tabSubscription") }] : []),
    { k: "history",      l: "Historial" },
  ];

  return (
    <DetailContainer embedded={embedded}>
      <div className="admin-card">
        <div className="admin-user-header">
          <div className="admin-user-avatar">{initialsFor(profile.full_name, profile.email)}</div>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="admin-user-name">
              <span>{profile.full_name || <span style={{ color: "var(--admin-text-faint)", fontStyle: "italic", fontWeight: 600 }}>{t("admin.noName")}</span>}</span>
              <AccountBadge account={{ ...account, status }} />
              {account.blocked && <AdminBadge tone="danger">Bloqueado</AdminBadge>}
            </div>
            {profile.email && (
              <div style={{ fontSize: 12.5, color: "var(--admin-text-meta)", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.4 }}>
                {profile.email}
              </div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
              {profile.profession && (
                <AdminBadge tone="brand">
                  {t(`onboarding.professions.${profile.profession}.label`)}
                </AdminBadge>
              )}
              {!profile.email_confirmed && <AdminBadge tone="warn">Correo sin confirmar</AdminBadge>}
            </div>
            <div className="admin-user-seen">
              <strong>En la app {lastSeen(usage.last_active_at)}</strong>
              <span>Alta {relativeDays(profile.created_at)}</span>
            </div>
          </div>
        </div>

        <UserActionsMenu
          account={account}
          currentAdminId={currentAdminId}
          onViewAs={handleViewAs}
          onMessage={onMessage}
          onAction={(meta: Row) => {
            invalidateAdminCache("users:all");
            invalidateAdminCache("audit");
            invalidateAdminCache("overview");
            if (meta?.deleted) onBack?.();
            else load();
          }}
        />
      </div>

      <div className="admin-card" style={{ padding: 0 }}>
        <div className="admin-tabs-v2" role="tablist">
          {TABS.map((tb) => {
            const active = tab === tb.k;
            return (
              <button
                key={tb.k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tb.k)}
                className={`admin-tabs-v2-tab${active ? " admin-tabs-v2-tab--active" : ""}`}
              >
                {tb.l}
              </button>
            );
          })}
        </div>
        <div style={{ padding: "14px 18px" }}>
          {tab === "summary" && (
            <SummaryTab stats={stats} usage={usage} content={content} devices={devices} privacy={privacy} profile={profile} />
          )}

          {tab === "activity" && <UsageLogTab usage={usage} />}

          {tab === "account" && (
            <>
              <DefList rows={[
                [t("admin.userDetail.labelEmail"), profile.email],
                ["Tipo", account.accountType === "patient"
                  ? t("admin.users.tier.patient")
                  : account.accountType === "therapist"
                    ? t("admin.users.tier.therapist")
                    : "Sin perfil"],
                [t("admin.userDetail.labelProfession"), profile.profession ? t(`onboarding.professions.${profile.profession}.label`) : "—"],
                ["Cuenta creada", fmtDateTime(profile.created_at)],
                ["Último ingreso con contraseña o enlace", fmtDateTime(profile.last_sign_in_at)],
                ["Origen de alta", profile.signup_source === "other"
                  ? (profile.signup_source_detail || "Otro")
                  : (profile.signup_source || "—")],
                profile.banned_until ? ["Bloqueado hasta", fmtDateTime(profile.banned_until)] : null,
                ["Cifrado de notas", privacy.encryption_enabled ? `Activo (clave ${privacy.encryption_recovery_kid || "—"})` : "Sin activar"],
                ["Aviso de privacidad", privacy.latest_consent_version
                  ? `${privacy.latest_consent_version}, ${fmtDateTime(privacy.latest_consent_at)}`
                  : "Sin aceptar"],
                ["Calendario", devices.calendar_token
                  ? `Vinculado. Última lectura: ${fmtDateTime(devices.calendar_token.last_accessed_at)}`
                  : "Sin vincular"],
                [t("admin.userDetail.labelUserId"), profile.user_id],
              ].filter(Boolean)} />
              <p className="admin-note">
                La gente deja la sesión abierta durante meses, así que el último ingreso no dice cuándo usó la app. Para eso está la fecha de arriba.
              </p>

              <h3 className="admin-subhead">Dispositivos</h3>
              {devices.apps.length === 0 ? (
                <p className="admin-note">{usage.exact ? "No tiene ninguna sesión abierta." : "Disponible cuando se active la medición de uso."}</p>
              ) : (
                <DefList rows={devices.apps.map((d: Row) => [d.label, lastSeen(d.last)])} />
              )}

              <h3 className="admin-subhead">Notificaciones</h3>
              {devices.push_subscriptions.length === 0 ? (
                <p className="admin-note">No las ha activado, así que no recibe recordatorios de sus sesiones.</p>
              ) : (
                <DefList rows={devices.push_subscriptions.map((p: Row) => [p.endpoint_host || "Dispositivo", `Activas desde ${fmtDate(p.created_at)}`])} />
              )}
            </>
          )}

          {tab === "history" && (
            <>
              <UserActivityTab
                profile={profile}
                subscription={MONETIZATION_ENABLED ? subscription : null}
                privacy={privacy}
                audit={audit}
              />
              {ratings.length > 0 && <RatingsBlock ratings={ratings} t={t} />}
            </>
          )}

          {tab === "subscription" && (
            <>
              {!subscription && account.isPatient && (
                <AdminEmpty
                  title="Cuenta de paciente"
                  body="Los pacientes no se suscriben a Cardigan — el terapeuta paga el plan. Aquí no habrá facturas ni renovaciones."
                />
              )}
              {!subscription && !account.isPatient && (
                <AdminEmpty
                  title="Aún en periodo de prueba"
                  body="Este usuario no ha iniciado un checkout. Cuando se suscriba aparecerán aquí los detalles del plan, las facturas y la fecha de renovación."
                />
              )}
              {subscription && (
                <>
                  <DefList rows={[
                    [t("admin.userDetail.labelStatus"), subscription.status || "—"],
                    ["Plan (price)", subscription.stripe_price_id || "—"],
                    ["Comp otorgada", subscription.comp_granted ? `sí · ${fmtDateTime(subscription.comp_granted_at)}` : "no"],
                    subscription.comp_reason ? ["Comp motivo", subscription.comp_reason] : null,
                    ["Período actual termina", fmtDateTime(subscription.current_period_end)],
                    ["Cancelar al final del período", subscription.cancel_at_period_end ? "sí" : "no"],
                    ["Cancela en", fmtDateTime(subscription.cancel_at)],
                    [t("admin.userDetail.labelTrialEnds"), fmtDateTime(subscription.trial_end)],
                    ["Días extra de prueba", subscription.trial_extension_days || 0],
                    ["Customer (Stripe)", subscription.stripe_customer_id || "—"],
                    ["Subscription (Stripe)", subscription.stripe_subscription_id || "—"],
                    ["Método de pago", subscription.default_payment_method || "—"],
                    ["Código de referido propio", subscription.referral_code || "—"],
                    ["Vino por código", subscription.referred_by || "—"],
                    ["Recompensas referidos", subscription.referral_rewards_count || 0],
                  ].filter(Boolean)} />
                  {invoices && invoices.length > 0 && (
                    <>
                      <h3 style={{ fontFamily: "var(--font-d)", fontSize: 12.5, fontWeight: 800, marginTop: 18, marginBottom: 8, color: "var(--admin-text)" }}>
                        {t("admin.userDetail.sectionInvoices")}
                      </h3>
                      <AdminTable
                        columns={[
                          { key: "created_at", label: t("admin.revenue.colDate"), render: (inv: Row) => fmtDate(inv.created_at), width: 130 },
                          { key: "amount_cents", label: t("admin.revenue.colAmount"), align: "right", width: 110,
                            render: (inv: Row) => fmtMoneyCents(inv.amount_cents, inv.currency || "MXN") },
                          { key: "paid_at", label: t("admin.revenue.colStatus"), width: 100,
                            render: (inv: Row) => inv.paid_at
                              ? <AdminBadge tone="success">{t("admin.revenue.statusPaid")}</AdminBadge>
                              : <AdminBadge tone="neutral">—</AdminBadge> },
                          { key: "hosted_invoice_url", label: "Stripe", width: 90,
                            render: (inv: Row) => inv.hosted_invoice_url
                              ? <a href={inv.hosted_invoice_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--admin-accent)", fontWeight: 600 }}>Abrir →</a>
                              : "—" },
                        ]}
                        rows={invoices}
                        rowKey={(inv: Row) => inv.id}
                        mobileLayout={(inv: Row) => ({
                          primary: fmtMoneyCents(inv.amount_cents, inv.currency || "MXN"),
                          meta: [<span key="d">{fmtDate(inv.created_at)}</span>],
                          badges: inv.paid_at
                            ? <AdminBadge tone="success">{t("admin.revenue.statusPaid")}</AdminBadge>
                            : <AdminBadge tone="neutral">—</AdminBadge>,
                        })}
                      />
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </DetailContainer>
  );
}

/* Outer container. When embedded inside the master-detail split view,
   skip the page-fade wrapper — the split host already provides padding
   and a `key` for the screen-level transition. */
function DetailContainer({ embedded, children }: { embedded?: boolean; children: React.ReactNode }) {
  if (embedded) {
    return <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>{children}</div>;
  }
  return <>{children}</>;
}

function DetailSkeleton() {
  return (
    <>
      <div className="admin-card" aria-busy="true">
        <div className="admin-user-header">
          <span className="sk-circle" style={{ width: 64, height: 64 }} />
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="sk-bar sk-bar-lg" style={{ width: "45%" }} />
            <span className="sk-bar sk-bar-sm" style={{ width: "65%" }} />
            <span className="sk-bar sk-bar-xs" style={{ width: "30%" }} />
          </div>
        </div>
      </div>
      <div className="admin-card" style={{ padding: 18 }} aria-busy="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: "flex", gap: 14, padding: "8px 0" }}>
            <span className="sk-bar sk-bar-sm" style={{ width: 140 }} />
            <span className="sk-bar sk-bar-sm" style={{ flex: 1 }} />
          </div>
        ))}
      </div>
    </>
  );
}

function DefList({ rows }: { rows: Row[] }) {
  return (
    <dl className="admin-deflist">
      {rows.map(([label, value]: [React.ReactNode, unknown], i: number) => (
        <div key={i} className="admin-deflist-row">
          <dt>{label}</dt>
          <dd>{value === null || value === undefined || value === "" ? "—" : String(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/* User-rating history block. Rendered inline at the bottom of the
   Profile tab when at least one row exists. Each row: prompt kind,
   N stars (rendered as ★ characters for compactness — admin tool,
   no need for the full SVG icon), optional comment, timestamp. */
function RatingsBlock({ ratings, t }: {
  ratings: Row[];
  t: (key: string, vars?: Record<string, unknown>) => string;
}) {
  return (
    <div>
      <h3 className="admin-subhead">{t("admin.userDetail.sectionRatings")}</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {ratings.map((r: Row) => (
          <div
            key={`${r.prompt_kind}-${r.created_at}`}
            style={{
              padding: "10px 12px",
              border: "1px solid var(--admin-border)",
              borderRadius: 8,
              background: "var(--admin-surface)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5 }}>
              <span style={{ color: "var(--amber, #E8B86C)", letterSpacing: 1 }}>
                {"★".repeat(r.stars)}
                <span style={{ color: "var(--admin-text-faint)" }}>{"★".repeat(5 - r.stars)}</span>
              </span>
              <span style={{ fontFamily: "var(--admin-mono)", color: "var(--admin-text-meta)" }}>
                {r.prompt_kind}
              </span>
              <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--admin-text-faint)" }}>
                {fmtDateTime(r.created_at)}
              </span>
            </div>
            {r.comment && (
              <div style={{ marginTop: 6, fontSize: 12.5, color: "var(--admin-text)", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                {r.comment}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
