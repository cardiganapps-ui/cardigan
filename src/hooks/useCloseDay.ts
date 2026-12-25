import { useMemo } from "react";
import { useCardiganMain } from "../context/CardiganContext";
import { closeRows, dayToClose, needsClosing } from "../utils/closeDay";
import { useDeviceValue } from "./useDeviceValue";

const NONE: string[] = [];

/** The day waiting to be closed (or null) and the way to put it away. */
export function useCloseDay(now: Date) {
  const { patients, upcomingSessions, payments, notes, user, readOnly } = useCardiganMain();
  const [closed, setClosed] = useDeviceValue<string[]>(user?.id, "closedDays", NONE);
  const day = useMemo(() => {
    if (readOnly) return null;
    const d = dayToClose(upcomingSessions, now, new Set(closed));
    if (!d) return null;
    return needsClosing(closeRows({ day: d, patients, payments, notes })) ? d : null;
  }, [readOnly, upcomingSessions, now, closed, patients, payments, notes]);
  const markClosed = (iso: string) => setClosed([...closed.filter(x => x !== iso), iso].slice(-14));
  return { day, markClosed };
}
