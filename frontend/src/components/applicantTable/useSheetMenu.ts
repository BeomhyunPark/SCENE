import { useEffect, useState } from "react";
import type { Menu } from "./sheetGridTypes";

/** The open column, row or cell menu; a press anywhere outside it closes it. */
export function useSheetMenu() {
  const [menu, setMenu] = useState<Menu>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".sheet-menu")) setMenu(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);
  return [menu, setMenu] as const;
}
