/* ── Unsubscribe ──────────────────────────────────────────────────────
   One switch per account for everything that isn't an account or billing
   notice. Stored as lifecycle_emails(kind='opt_out'), which already has
   the unique (user_id, kind) key and is cleaned up with the account.

   Links carry the account id and an HMAC of it, so they work without
   signing in and can't be guessed for someone else. */

import { createHmac, timingSafeEqual } from "node:crypto";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export const OPT_OUT_KIND = "opt_out";

function sign(userId: string): string {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET not set");
  return createHmac("sha256", secret).update(`opt-out:${userId}`).digest("hex").slice(0, 40);
}

export function unsubscribeUrl(userId: string): string {
  return `https://cardigan.mx/api/email-baja?u=${userId}&t=${sign(userId)}`;
}

export function verifyUnsubscribe(userId: unknown, token: unknown): userId is string {
  if (typeof userId !== "string" || typeof token !== "string") return false;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return false;
  const a = Buffer.from(sign(userId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function optOut(svc: Row, userId: string): Promise<void> {
  const { error } = await svc.from("lifecycle_emails").insert({ user_id: userId, kind: OPT_OUT_KIND });
  if (error && error.code !== "23505") throw new Error(error.message);
}

export async function hasOptedOut(svc: Row, userId: string): Promise<boolean> {
  const { data, error } = await svc.from("lifecycle_emails")
    .select("user_id").eq("user_id", userId).eq("kind", OPT_OUT_KIND).maybeSingle();
  // If we can't tell, don't write to someone who may have asked us not to.
  return !!error || !!data;
}
