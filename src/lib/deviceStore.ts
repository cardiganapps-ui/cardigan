/* Small per-user conveniences kept on this device only (a preferred tone, a
   dismissed card). Reads and writes never throw: storage can be full, blocked
   or cleared, and nothing here may matter to the user's records. */

const key = (userId: string | null | undefined, name: string) => `cardigan.${name}.${userId || "anon"}`;

export function readDevice<T>(userId: string | null | undefined, name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key(userId, name));
    return raw == null ? fallback : JSON.parse(raw) as T;
  } catch { return fallback; }
}

export function writeDevice(userId: string | null | undefined, name: string, value: unknown): void {
  try { localStorage.setItem(key(userId, name), JSON.stringify(value)); } catch { /* private mode or full */ }
}
