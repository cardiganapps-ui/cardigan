import { useCallback, useEffect, useState } from "react";
import { useT } from "../i18n/index";
import { haptic } from "../utils/haptics";
import { useIdle } from "../hooks/useIdle";
import { UPDATE_EVENT, applyUpdate, mayAutoReload, pendingUpdate, safeToReload } from "../lib/appUpdate";

/* ── Update prompt ────────────────────────────────────────────────────
   Loading the page already brings the newest version. This is for a page
   that was open during a release: lib/appUpdate.ts reloads it by itself
   when nothing can be interrupted, and otherwise announces the version
   here. We then show "Actualizar" and, if the person stops for 30
   seconds with nothing half-done on screen, reload without asking. */

const APPLIED_FLAG_KEY = "cardigan.updateAppliedAt";

function markUpdateApplied() {
  try { localStorage.setItem(APPLIED_FLAG_KEY, String(Date.now())); } catch { /* fall through */ }
}

export function UpdatePrompt() {
  const { t } = useT();
  const [version, setVersion] = useState<string | null>(pendingUpdate);
  const [applying, setApplying] = useState(false);
  const isIdle = useIdle(30_000);

  useEffect(() => {
    const onReady = () => setVersion(pendingUpdate());
    window.addEventListener(UPDATE_EVENT, onReady);
    return () => window.removeEventListener(UPDATE_EVENT, onReady);
  }, []);

  const apply = useCallback((v: string) => {
    markUpdateApplied();
    applyUpdate(v);
  }, []);

  useEffect(() => {
    // useIdle also reports a hidden page as idle. Never reload then: a
    // save may have just been sent. Coming back is handled in appUpdate.
    if (version && isIdle && !document.hidden && safeToReload() && mayAutoReload(version)) apply(version);
  }, [version, isIdle, apply]);

  if (!version) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        // Top-center placement, clears the iOS dynamic-island / notch.
        position: "fixed",
        top: "calc(var(--sat) + 12px)",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: "var(--z-install)",
        animation: "updatePromptIn 0.4s var(--ease-spring)",
      }}>
      <button
        type="button"
        className={`update-prompt-pill${applying ? " is-applying" : ""}`}
        onClick={() => { haptic.tap(); setApplying(true); apply(version); }}
        disabled={applying}>
        {applying && (
          <span className="update-prompt-spinner update-prompt-spinner--inline" aria-hidden="true" />
        )}
        <span>{t("updateNow")}</span>
      </button>
      <style>{`
        @keyframes updatePromptIn {
          from { opacity: 0; transform: translate(-50%, -8px) scale(0.96); }
          to   { opacity: 1; transform: translate(-50%, 0) scale(1); }
        }
      `}</style>
    </div>
  );
}

/* Detect "we just reloaded after applying an update" and surface a
   confirmation toast. Called once at app boot from App.jsx — see
   the showSuccess wiring there. Returns the message to surface, or
   null if no recent apply. Co-located with the component because
   they share the localStorage flag conventions; the fast-refresh
   rule complains about mixed exports but the indirection of a
   separate file isn't worth the maintenance overhead. */
// eslint-disable-next-line react-refresh/only-export-components
export function consumePostUpdateToast() {
  if (typeof window === "undefined") return null;
  let stamp = 0;
  try { stamp = parseInt(localStorage.getItem(APPLIED_FLAG_KEY) || "0", 10); }
  catch { return null; }
  if (!stamp || !Number.isFinite(stamp)) return null;
  // 30s window — wide enough to cover a slow SW activation but
  // narrow enough that a stale flag from a crashed apply doesn't
  // pop a confusing toast hours later.
  if (Date.now() - stamp > 30_000) {
    try { localStorage.removeItem(APPLIED_FLAG_KEY); } catch { /* fall through */ }
    return null;
  }
  try { localStorage.removeItem(APPLIED_FLAG_KEY); } catch { /* fall through */ }
  return "Actualizado correctamente";
}
