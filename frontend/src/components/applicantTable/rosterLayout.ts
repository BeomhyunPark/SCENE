/** How the 명단 tab shows people (#842): the sheet, or one line per person. */
export type RosterLayout = "sheet" | "list";

const LAYOUT_KEY = "scene.roster.layout";

/** The last layout picked in this browser; storage failures fall back to the sheet. */
export function readLayout(): RosterLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "sheet";
  } catch {
    return "sheet";
  }
}

export function writeLayout(layout: RosterLayout): void {
  try {
    if (layout === "list") localStorage.setItem(LAYOUT_KEY, "list");
    else localStorage.removeItem(LAYOUT_KEY);
  } catch {
    // Keep the in-memory choice only.
  }
}
