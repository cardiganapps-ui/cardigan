import { useEffect, useMemo, useState } from "react";
import { fetchNavidad, fetchNavidadPreview, postNavidad } from "../../../lib/adminApi";
import type { NavidadRecipient } from "../../../lib/adminApi";
import { useAdminQuery } from "../useAdminQuery";
import { AdminPage } from "./AdminPage";
import { AdminEmpty } from "./AdminEmpty";

const SEGMENTS: Record<NavidadRecipient["segment"], string> = {
  active: "Usan Cardigan",
  paused: "Dejaron de usarlo",
  fresh: "Nunca empezaron",
};
const people = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/* ── NavidadSection ───────────────────────────────────────────────────
   The Christmas 2026 email: see exactly what each person gets, send one
   to yourself, then send to everyone. The last step takes two taps and
   the server never writes to the same person twice. */
export function NavidadSection() {
  const { data, loading, error, refetch } = useAdminQuery("navidad", fetchNavidad);
  const list: NavidadRecipient[] = useMemo(() => data || [], [data]);
  const pending = list.filter((r) => r.status === "pending");
  const sent = list.filter((r) => r.status === "sent");
  const excluded = list.filter((r) => r.status === "excluded");

  const [picked, setPicked] = useState("");
  const current = picked || pending[0]?.userId || list[0]?.userId || "";
  const [preview, setPreview] = useState<{ id: string; subject: string; html: string } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [busy, setBusy] = useState<"test" | "tests" | "send" | null>(null);
  const [armed, setArmed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    fetchNavidadPreview(current)
      .then((p) => { if (!cancelled) { setPreview({ id: current, ...p }); setPreviewError(""); } })
      .catch((e: Error) => { if (!cancelled) setPreviewError(e.message); });
    return () => { cancelled = true; };
  }, [current]);
  const shown = preview?.id === current ? preview : null;

  const sendTest = async () => {
    setBusy("test"); setMessage(null);
    try {
      await postNavidad({ action: "test", userId: current });
      setMessage({ ok: true, text: "Te enviamos la prueba. Revisa tu correo." });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  const sendTests = async () => {
    setBusy("tests"); setMessage(null);
    try {
      const r = await postNavidad({ action: "tests" });
      setMessage({ ok: true, text: `Te enviamos ${r.sent} pruebas, una de cada versión. Revisa tu correo.` });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  const sendAll = async () => {
    if (!armed) { setArmed(true); setMessage(null); return; }
    setArmed(false); setBusy("send");
    let done = 0;
    try {
      for (;;) {
        const r = await postNavidad({ action: "send" });
        done += r.sent;
        if (r.remaining > 0 && r.sent > 0) { setMessage({ ok: true, text: `Enviando: ${done} listos, faltan ${r.remaining}.` }); continue; }
        setMessage(r.remaining > 0
          ? { ok: false, text: `Enviado a ${people(done)}. Con ${r.remaining} no se pudo; vuelve a intentarlo en unos minutos.` }
          : { ok: true, text: `Listo. Enviado a ${people(done)}.` });
        break;
      }
    } catch (e) {
      setMessage({ ok: false, text: `${done ? `Enviado a ${people(done)} antes de detenerse. ` : ""}${(e as Error).message}` });
    } finally { setBusy(null); refetch(); }
  };

  return (
    <AdminPage.Section title="Correo de Navidad" padded>
      {loading && !data ? (
        <span className="sk-bar" role="status" aria-label="Cargando" style={{ display: "block", height: 160 }} />
      ) : error && !data ? (
        <AdminEmpty title="No se pudo cargar" body={String(error)} />
      ) : (
        <div className="admin-campaign">
          <div className="admin-campaign-side">
            <dl className="admin-figures">
              {(Object.keys(SEGMENTS) as NavidadRecipient["segment"][]).map((s) => (
                <div key={s}><dt>{SEGMENTS[s]}</dt><dd>{list.filter((r) => r.segment === s && r.status !== "excluded").length}</dd></div>
              ))}
            </dl>
            <label className="input-label" htmlFor="navidad-person" style={{ marginTop: 20 }}>Ver como lo recibe</label>
            <select id="navidad-person" className="input" value={current} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPicked(e.target.value)}>
              {(Object.keys(SEGMENTS) as NavidadRecipient["segment"][]).map((s) => (
                <optgroup key={s} label={SEGMENTS[s]}>
                  {list.filter((r) => r.segment === s).map((r) => (
                    <option key={r.userId} value={r.userId}>{r.name}{r.status === "sent" ? " (enviado)" : r.status === "excluded" ? " (no lo recibe)" : ""}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            {shown && <p className="admin-note">Asunto: <strong>{shown.subject}</strong></p>}
            <div className="admin-campaign-actions">
              <button type="button" className="btn btn-secondary" disabled={!!busy || !current} onClick={sendTests}>
                {busy === "tests" ? "Enviando…" : "Enviarme las 3 versiones"}
              </button>
              <button type="button" className="btn btn-secondary" disabled={!!busy || !current} onClick={sendTest}>
                {busy === "test" ? "Enviando…" : "Enviarme solo esta"}
              </button>
              <button type="button" className={`btn ${armed ? "btn-danger" : "btn-primary"}`} disabled={!!busy || pending.length === 0} onClick={sendAll}>
                {busy === "send" ? "Enviando…"
                  : pending.length === 0 ? "Ya se envió a todos"
                  : armed ? `Confirmar: enviar a ${people(pending.length)}`
                  : `Enviar a ${people(pending.length)}`}
              </button>
              {armed && <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>Cancelar</button>}
            </div>
            {message && <p role={message.ok ? "status" : "alert"} className={`admin-note${message.ok ? "" : " admin-note--warn"}`}>{message.text}</p>}
            {sent.length > 0 && <p className="admin-note">Ya lo recibieron {people(sent.length)}.</p>}
            {excluded.length > 0 && (
              <details className="admin-note">
                <summary>{people(excluded.length)} no lo {excluded.length === 1 ? "recibirá" : "recibirán"}</summary>
                <ul>{excluded.map((r) => <li key={r.userId}>{r.name}: {r.reason}</li>)}</ul>
              </details>
            )}
          </div>
          <div className="admin-campaign-preview">
            {previewError ? <AdminEmpty title="No se pudo ver el correo" body={previewError} />
              : shown ? <iframe title="Vista previa del correo" srcDoc={shown.html} sandbox="allow-popups allow-popups-to-escape-sandbox" />
              : <span className="sk-bar" style={{ display: "block", height: "100%" }} />}
          </div>
        </div>
      )}
    </AdminPage.Section>
  );
}
