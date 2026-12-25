import { useCallback, useEffect, useState } from "react";
import { readDevice, writeDevice } from "../lib/deviceStore";

const EVENT = "cardigan-device-value";

/* A per-user value kept on this device, shared live between the components
   that read it (see lib/deviceStore for what belongs here). */
export function useDeviceValue<T>(userId: string | null | undefined, name: string, fallback: T): [T, (next: T) => void] {
  const id = `${name}:${userId || ""}`;
  const [state, setState] = useState(() => ({ id, value: readDevice(userId, name, fallback) }));
  // Another user signed in on this device: read theirs.
  if (state.id !== id) setState({ id, value: readDevice(userId, name, fallback) });

  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.id === id) setState({ id, value: d.value });
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [id]);

  const set = useCallback((next: T) => {
    writeDevice(userId, name, next);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { id, value: next } }));
  }, [userId, name, id]);

  return [state.value, set];
}
