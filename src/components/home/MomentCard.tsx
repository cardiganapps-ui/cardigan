import type { ReactNode } from "react";
import { IconX } from "../Icons";
import { useT } from "../../i18n/index";

/* A timely invitation on Inicio: one thing worth doing now, and a way to
   say "not now" that sticks. */
export function MomentCard({ icon, title, body, cta, onOpen, onDismiss, tone = "teal" }: {
  icon: ReactNode;
  title: string;
  body: string;
  cta: string;
  onOpen: () => void;
  onDismiss: () => void;
  tone?: "teal" | "night";
}) {
  const { t } = useT();
  return (
    <section className={`moment-card moment-card--${tone}`} aria-label={title}>
      <span className="moment-card-icon" aria-hidden>{icon}</span>
      <div className="moment-card-text">
        <div className="moment-card-title">{title}</div>
        <div className="moment-card-body">{body}</div>
        <button type="button" className="moment-card-cta" onClick={onOpen}>{cta}</button>
      </div>
      <button type="button" className="moment-card-x btn-tap" aria-label={t("home.notNow")} onClick={onDismiss}><IconX size={14} /></button>
    </section>
  );
}
