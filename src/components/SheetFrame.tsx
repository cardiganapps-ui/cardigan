import type { ReactNode } from "react";
import { IconX } from "./Icons";
import { SheetOverlay } from "./SheetOverlay";
import { useEscape } from "../hooks/useEscape";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { useSheetDrag } from "../hooks/useSheetDrag";
import { useSheetExit } from "../hooks/useSheetExit";
import { useT } from "../i18n/index";

type Slot = ReactNode | ((close: () => void) => ReactNode);

/* ── SheetFrame ───────────────────────────────────────────────────────
   The canonical bottom sheet with its wiring in one place: animated exit,
   Escape, focus trap, drag to dismiss, a body that scrolls and a footer
   that stays put. `busy` blocks every way out while something is saving. */
export function SheetFrame({ title, subtitle, onClose, busy = false, children, footer, className = "" }: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  children: Slot;
  footer?: Slot;
  className?: string;
}) {
  const { t } = useT();
  const { exiting, animatedClose } = useSheetExit(true, onClose);
  const close = () => { if (!busy) animatedClose(); };
  useEscape(busy ? null : animatedClose);
  const panelRef = useFocusTrap(true);
  const { scrollRef, setPanelEl, panelHandlers } = useSheetDrag(busy ? () => {} : onClose, { isOpen: true });
  const slot = (s: Slot | undefined) => (typeof s === "function" ? s(close) : s);
  const foot = slot(footer);
  return (
    <SheetOverlay exiting={exiting} onClose={busy ? undefined : animatedClose}>
      <div
        ref={(el) => { panelRef.current = el; setPanelEl(el); }}
        className={`sheet-panel sheet-frame ${exiting ? "sheet-panel--exit" : ""} ${className}`}
        role="dialog" aria-modal="true" aria-label={title}
        {...(busy ? {} : panelHandlers)}>
        <div className="sheet-handle" aria-hidden />
        <div className="sheet-header">
          <div style={{ minWidth: 0 }}>
            <span className="sheet-title">{title}</span>
            {subtitle && <div className="sheet-frame-sub">{subtitle}</div>}
          </div>
          <button type="button" className="sheet-close" aria-label={t("close")} onClick={close} disabled={busy}><IconX size={14} /></button>
        </div>
        <div className="sheet-frame-body scroll-bounce" ref={(el) => { scrollRef.current = el; }}>
          {slot(children)}
        </div>
        {foot && <div className="sheet-frame-foot">{foot}</div>}
      </div>
    </SheetOverlay>
  );
}
