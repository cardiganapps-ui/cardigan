import { useEffect, useMemo, useState } from "react";
import { fetchUserDetail } from "../lib/adminApi";

/* ── useViewedAccount ─────────────────────────────────────────────────
   Admin "view as": who are we looking at? Loads the account behind
   `userId` and exposes it in the same shape as a signed-in user, so the
   greeting, side menu and Ajustes show the viewed person and not the
   admin. Everything resets the moment `userId` changes. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- api/admin-user-detail payload
type Row = any;

export interface ViewedUser {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata: { full_name?: string };
}

export function useViewedAccount(userId: string | null) {
  const [state, setState] = useState<{ id: string | null; detail: Row; error: boolean }>({ id: null, detail: null, error: false });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchUserDetail(userId)
      .then((detail) => { if (!cancelled) setState({ id: userId, detail, error: false }); })
      .catch(() => { if (!cancelled) setState({ id: userId, detail: null, error: true }); });
    return () => { cancelled = true; };
  }, [userId]);

  // Ignore a result that belongs to a previously viewed user.
  const detail = userId && state.id === userId ? state.detail : null;
  const error = !!userId && state.id === userId && state.error;

  const user = useMemo<ViewedUser | null>(() => {
    if (!userId) return null;
    const p = detail?.profile;
    return {
      id: userId,
      email: p?.email || undefined,
      created_at: p?.created_at || undefined,
      user_metadata: { full_name: p?.full_name || undefined },
    };
  }, [userId, detail]);

  return { user, detail, error };
}
