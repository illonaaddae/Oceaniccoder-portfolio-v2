import { createContext, useContext } from "react";

export interface DashActions {
  toast: { success: (m: string) => void; error: (m: string) => void };
  /** Re-reads what's waiting (the bell and the counts beside each tab). */
  refreshWaiting: () => void;
}

const noop = () => {};
const OUTSIDE: DashActions = { toast: { success: noop, error: noop }, refreshWaiting: noop };

export const DashContext = createContext<DashActions>(OUTSIDE);

/** The dashboard's toast and refresh; harmless no-ops outside it (tests, embeds). */
export const useDash = () => useContext(DashContext);
