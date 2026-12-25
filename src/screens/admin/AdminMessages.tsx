import { useMemo, useState } from "react";
import { AdminPage } from "./parts/AdminPage";
import { StatusBadge } from "./parts/AccountBadge";
import { STATUS_LABEL } from "../../utils/adminActivity";
import { copyEmails } from "./parts/copyEmails";
import { adminNotify, fetchAllAccounts } from "../../lib/adminApi";
import type { AdminAccount } from "../../lib/adminApi";
import { countByStatus } from "../../utils/adminActivity";
import type { UserStatus } from "../../utils/adminActivity";
import { useCardiganMain } from "../../context/CardiganContext";
import { useAdminQuery, invalidateAdminCache } from "./useAdminQuery";
import { IconBell } from "../../components/Icons";
import { NavidadSection } from "./parts/NavidadSection";

type Mode = "user" | "group" | "broadcast";

const MODES: { key: Mode; label: string }[] = [
  { key: "user", label: "Una persona" },
  { key: "group", label: "Un grupo" },
  { key: "broadcast", label: "Todos" },
];

function displayName(a: AdminAccount) {
  return a.fullName || a.email || `${a.userId.slice(0, 8)}…`;
}

/* ── AdminMessages ──────────────────────────────────────────────────────
   Compose UI for the in-app notification inbox (migration 077), via
   POST /api/admin-notify (admin-only, service role). Pick one person by
   name, a status group ("Sin activar"), or everyone. Anything that
   reaches more than one person needs a second, deliberate tap.

   The inbox is only seen by people who open Cardigan, so groups also
   offer "Copiar correos". */
export function AdminMessages({ initialUserId = null }: { initialUserId?: string | null }) {
  const { showToast } = useCardiganMain();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [mode, setMode] = useState<Mode>("user");
  const [userId, setUserId] = useState(initialUserId || "");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<UserStatus>("not_activated");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok?: boolean; inserted?: number; error?: string } | null>(null);
  const [confirm, setConfirm] = useState(false);

  const { data, loading, error } = useAdminQuery("users:all", fetchAllAccounts);
  const accounts: AdminAccount[] = useMemo(() => data || [], [data]);
  const counts = useMemo(() => countByStatus(accounts), [accounts]);
  const members = useMemo(() => accounts.filter((a) => a.status === group && !a.blocked), [accounts, group]);
  const selected = accounts.find((a) => a.userId === userId) || null;
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return accounts
      .filter((a) => `${a.fullName} ${a.email}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [accounts, search]);

  // Any edit disarms the confirm button and retires the last result.
  const clearConfirm = () => { setConfirm(false); setResult(null); };
  const recipients = mode === "user" ? (selected ? 1 : 0) : mode === "group" ? members.length : accounts.length;
  const canSend = title.trim().length > 0 && recipients > 0 && !sending;

  const doSend = async () => {
    setSending(true);
    setResult(null);
    try {
      const r = await adminNotify({
        title: title.trim(),
        body: body.trim(),
        url: url.trim() || "/",
        ...(mode === "broadcast"
          ? { broadcast: true }
          : mode === "group"
            ? { userIds: members.map((a) => a.userId) }
            : { userId }),
      });
      invalidateAdminCache("audit");
      invalidateAdminCache("overview");
      setResult({ ok: true, inserted: r.inserted });
      setTitle(""); setBody(""); setUrl("/"); setUserId(""); setSearch("");
    } catch (e) {
      setResult({ error: (e as Error).message || "Error" });
    } finally {
      setConfirm(false);
      setSending(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    if (mode !== "user" && !confirm) { setResult(null); setConfirm(true); return; }
    doSend();
  };

  const sendLabel = sending
    ? "Enviando…"
    : mode === "user"
      ? (selected ? `Enviar a ${displayName(selected)}` : "Elige a una persona")
      : confirm
        ? `Confirmar: enviar a ${recipients} usuarios`
        : `Enviar a ${recipients} usuarios`;

  return (
    <AdminPage title="Mensajes" subtitle="El correo de Navidad, y avisos para la campana de notificaciones de Cardigan.">
      <NavidadSection />
      <AdminPage.Section title="Aviso dentro de la app" padded>
        <form onSubmit={onSubmit} style={{ maxWidth: 560 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            {MODES.map((m) => (
              <button key={m.key} type="button" aria-pressed={mode === m.key}
                className={`btn ${mode === m.key ? "btn-primary" : "btn-secondary"}`}
                onClick={() => { setMode(m.key); clearConfirm(); }}
                style={{ flex: 1, padding: "0 8px" }}>
                {m.label}
              </button>
            ))}
          </div>

          {error && !data && (
            <div className="input-error-msg" style={{ marginBottom: 14 }}>No se pudo cargar la lista de usuarios. Recarga la página.</div>
          )}

          {mode === "user" && (selected ? (
            <div className="admin-recipient">
              <span className="admin-activity-row-body">
                <span className="admin-activity-row-actor">{displayName(selected)}</span>
                <span className="admin-contact-row-sub">{selected.email}</span>
              </span>
              <StatusBadge status={selected.status} />
              <button type="button" className="btn btn-ghost" style={{ width: "auto", height: 36, padding: "0 12px" }}
                onClick={() => { setUserId(""); clearConfirm(); }}>
                Cambiar
              </button>
            </div>
          ) : (
            <div className="input-group">
              <label className="input-label" htmlFor="adminmsg-search">Para</label>
              <input id="adminmsg-search" className="input" type="search" autoComplete="off" value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={loading && !data ? "Cargando usuarios…" : "Nombre o correo"} />
              {matches.length > 0 && (
                <div className="admin-recipient-results">
                  {matches.map((a) => (
                    <button key={a.userId} type="button" className="admin-activity-row admin-contact-row"
                      onClick={() => { setUserId(a.userId); setSearch(""); setResult(null); }}>
                      <span className="admin-activity-row-body">
                        <span className="admin-activity-row-actor">{displayName(a)}</span>
                        <span className="admin-contact-row-sub">{a.email}</span>
                      </span>
                      <StatusBadge status={a.status} />
                    </button>
                  ))}
                </div>
              )}
              {search.trim() && matches.length === 0 && !loading && (
                <div className="input-help">Nadie coincide con esa búsqueda.</div>
              )}
            </div>
          ))}

          {mode === "group" && (
            <div className="input-group">
              <label className="input-label" htmlFor="adminmsg-group">Grupo</label>
              <select id="adminmsg-group" className="input" value={group}
                onChange={(e) => { setGroup(e.target.value as UserStatus); clearConfirm(); }}>
                {(Object.keys(STATUS_LABEL) as UserStatus[]).map((k) => (
                  <option key={k} value={k}>{STATUS_LABEL[k]} ({counts[k]})</option>
                ))}
              </select>
              <div className="input-help">Solo lo verán quienes abran Cardigan. Para los demás, escríbeles por correo.</div>
              <button type="button" className="btn btn-secondary" disabled={members.length === 0}
                style={{ width: "auto", height: 40, padding: "0 16px", marginTop: 8 }}
                onClick={() => copyEmails(members, showToast)}>
                Copiar {members.length} correos
              </button>
            </div>
          )}

          <div className="input-group">
            <label className="input-label" htmlFor="adminmsg-title">Título</label>
            <input id="adminmsg-title" className="input" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); clearConfirm(); }} placeholder="Título del aviso" />
          </div>

          <div className="input-group">
            <label className="input-label" htmlFor="adminmsg-body">Mensaje</label>
            <textarea id="adminmsg-body" className="input" rows={4} value={body} maxLength={1000} onChange={(e) => { setBody(e.target.value); clearConfirm(); }} placeholder="Cuerpo (opcional)" style={{ resize: "vertical" }} />
          </div>

          <div className="input-group">
            <label className="input-label" htmlFor="adminmsg-url">URL al tocar</label>
            <input id="adminmsg-url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/" />
            <div className="input-help">A dónde lleva al tocar la notificación (ej. /#agenda).</div>
          </div>

          {/* Live preview of the inbox row */}
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: 12, border: "1px solid var(--border-lt)", borderRadius: "var(--radius)", marginBottom: 14, background: "var(--white)" }}>
            <span style={{ flexShrink: 0, width: 34, height: 34, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--teal-pale)", color: "var(--teal-dark)" }}>
              <IconBell size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: "var(--font-d)", fontWeight: 800, fontSize: 14, color: "var(--charcoal)" }}>{title.trim() || "Título del aviso"}</div>
              {body.trim() && <div style={{ fontSize: 13, color: "var(--charcoal-md)", marginTop: 2, lineHeight: 1.4 }}>{body.trim()}</div>}
            </div>
          </div>

          <button type="submit" className={`btn ${confirm ? "btn-danger" : "btn-primary"}`} disabled={!canSend}
            style={{ width: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {sendLabel}
          </button>

          {result?.ok && (
            <div role="status" style={{ marginTop: 10, color: "var(--green)", fontSize: 13 }}>
              ✓ Enviado a {result.inserted} usuario{result.inserted === 1 ? "" : "s"}.
            </div>
          )}
          {result?.error && (
            <div role="alert" style={{ marginTop: 10, color: "var(--red)", fontSize: 13 }}>✗ {result.error}</div>
          )}
        </form>
      </AdminPage.Section>
    </AdminPage>
  );
}
