import { Avatar } from "../../components/Avatar";
import { useT } from "../../i18n/index";
import { formatDate } from "../../utils/format";
import { lastSeen } from "../../utils/adminActivity";

/* ── ViewedAccountPanel ───────────────────────────────────────────────
   Ajustes while an admin is viewing someone else. The normal screen
   acts on the SIGNED-IN account (password, sign-out, calendar link,
   export, delete), so showing it here would both misreport the viewed
   user and put the admin's own account one tap from being changed. This
   lists the viewed user's setup instead, with nothing to press. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- api/admin-user-detail payload
type Row = any;

function Item({ title, value }: { title: string; value: React.ReactNode }) {
  return (
    <div className="settings-row" style={{ cursor: "default" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="settings-row-title">{title}</div>
        <div className="settings-row-sub" style={{ overflowWrap: "anywhere" }}>{value}</div>
      </div>
    </div>
  );
}

export function ViewedAccountPanel({ name, email, detail, error }: {
  name: string;
  email?: string;
  detail: Row;
  error?: boolean;
}) {
  const { t } = useT();
  const profile = detail?.profile;
  const devices = detail?.devices;
  const date = (iso?: string | null) => (iso ? formatDate(iso, "long") : "—");
  const pushCount = devices?.push_subscriptions?.length || 0;

  return (
    <div className="page page--reading">
      <div className="section" style={{ paddingTop: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="flex items-center gap-3">
            <Avatar initials={name.charAt(0).toUpperCase()} color="var(--teal)" size="lg" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: "var(--font-d)", fontSize: "var(--text-lg)", fontWeight: 800, color: "var(--charcoal)" }}>{name}</div>
              <div style={{ fontSize: "var(--text-sm)", color: "var(--charcoal-xl)", marginTop: 2, overflowWrap: "anywhere" }}>{email || "—"}</div>
            </div>
          </div>
        </div>
      </div>

      {!detail ? (
        <div className="section">
          <div className="card" role="status" style={{ padding: 16, fontSize: "var(--text-md)", color: "var(--charcoal-md)" }}>
            {error
              ? "No se pudo cargar la cuenta. Sal y vuelve a entrar."
              : <span className="sk-bar" style={{ display: "block", width: "60%" }} aria-label="Cargando cuenta" />}
          </div>
        </div>
      ) : (
        <>
          <div className="settings-label">{t("settings.sectionAccount")}</div>
          <div className="card" style={{ margin: "0 16px" }}>
            <Item title="Profesión" value={profile?.profession ? t(`onboarding.professions.${profile.profession}.label`) : "Sin elegir"} />
            <Item title="Cuenta creada" value={date(profile?.created_at)} />
            <Item title="Última vez en la app" value={lastSeen(detail.usage?.last_active_at)} />
          </div>

          <div className="settings-label">Configuración</div>
          <div className="card" style={{ margin: "0 16px 24px" }}>
            <Item title="Recordatorios" value={pushCount > 0 ? `Activos en ${pushCount} ${pushCount === 1 ? "dispositivo" : "dispositivos"}` : "Sin activar"} />
            <Item title="Calendario" value={devices?.calendar_token ? "Vinculado" : "Sin vincular"} />
            <Item title="Cifrado de notas" value={detail.privacy?.encryption_enabled ? "Activo" : "Sin activar"} />
            <Item title="Aviso de privacidad" value={detail.privacy?.latest_consent_version ? `Aceptado el ${date(detail.privacy.latest_consent_at)}` : "Sin aceptar"} />
          </div>
        </>
      )}
    </div>
  );
}
