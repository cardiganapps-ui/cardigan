import { AdminBadge } from "./AdminBadge";
import { TierBadge } from "./TierBadge";
import { MONETIZATION_ENABLED } from "../../../config/monetization";
import type { UserStatus } from "../../../utils/adminActivity";

export const STATUS_LABEL: Record<UserStatus, string> = {
  active: "Activo",
  at_risk: "En riesgo",
  inactive: "Inactivo",
  not_activated: "Sin activar",
};

const STATUS_TONE: Record<UserStatus, "success" | "warn" | "neutral" | "info"> = {
  active: "success",
  at_risk: "warn",
  inactive: "neutral",
  not_activated: "info",
};

const STATUS_HINT: Record<UserStatus, string> = {
  active: "Con actividad en los últimos 14 días",
  at_risk: "Entre 15 y 30 días sin actividad",
  inactive: "Más de 30 días sin actividad",
  not_activated: "Aún no agrega su primer paciente",
};

export function StatusBadge({ status }: { status?: UserStatus | null }) {
  if (!status) return null;
  return <AdminBadge tone={STATUS_TONE[status]} title={STATUS_HINT[status]}>{STATUS_LABEL[status]}</AdminBadge>;
}

/* ── AccountBadge ─────────────────────────────────────────────────────
   The pill(s) that summarise an account. While Cardigan is free there
   are no plans, so a "Vencida" or "Prueba" pill would be false: only the
   activity status shows. The plan pill returns with monetization. */
export function AccountBadge({ account }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed account row
  account?: any;
}) {
  if (!account) return null;
  if (account.accountType === "patient") return <AdminBadge tone="info">Paciente</AdminBadge>;
  return (
    <>
      <StatusBadge status={account.status} />
      {MONETIZATION_ENABLED && <TierBadge account={account} />}
    </>
  );
}
