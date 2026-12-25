import { createContext, useContext } from "react";

/** Opens the "설정" window (#1461). The shell provides it, so the sidebar, the drawer and a page's header share one window. */
export const OpenSettings = createContext<() => void>(() => undefined);

export function useOpenSettings(): () => void {
  return useContext(OpenSettings);
}
