/**
 * Which built JS/CSS files the participant service worker keeps (#1170). Since screens are split into
 * chunks, a phone that installs the worker fetches only what the participant screens can load (the app
 * shell and its stylesheet, these screens and whatever they import, at once or later), not the operator
 * screens' code.
 * Used by `vite.config.ts` at build time; the routes these screens serve are in `App.tsx`.
 */
export const PARTICIPANT_SCREENS = [
  "src/components/EntryRedirect.tsx",
  "src/components/participant/ParticipantResume.tsx",
  "src/components/ParticipantEnter.tsx",
  "src/components/PublicApply.tsx",
] as const;

/** The parts of a Rollup/Rolldown output chunk this needs (Vite adds `viteMetadata`). */
export type BuiltFile =
  | {
      type: "chunk";
      isEntry: boolean;
      facadeModuleId: string | null;
      imports: string[];
      dynamicImports: string[];
      viteMetadata?: { importedCss: Set<string> };
    }
  | { type: "asset" };

/** `/assets/...` paths, sorted. Throws when a screen is missing so a rename cannot silently empty the list. */
export function participantBundles(bundle: Record<string, BuiltFile>, screens: readonly string[] = PARTICIPANT_SCREENS): string[] {
  const chunks = Object.entries(bundle).flatMap(([file, built]) => (built.type === "chunk" ? [{ file, ...built }] : []));
  const files = new Set<string>();
  // Each walk keeps its own visited set, so a chunk the shell already holds is still walked for a screen.
  const walk = (start: string, later: boolean) => {
    const seen = new Set<string>();
    const queue = [start];
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      const built = bundle[file];
      if (seen.has(file) || built?.type !== "chunk") continue;
      seen.add(file);
      files.add(file);
      for (const css of built.viteMetadata?.importedCss ?? []) files.add(css);
      // The shell's later imports are every screen, the operators' included; screens import the shell back.
      queue.push(...built.imports, ...(later && !built.isEntry ? built.dynamicImports : []));
    }
  };
  for (const chunk of chunks.filter((candidate) => candidate.isEntry)) walk(chunk.file, false);
  for (const screen of screens) {
    const chunk = chunks.find((candidate) => candidate.facadeModuleId?.replaceAll("\\", "/").endsWith(`/${screen}`));
    if (!chunk) throw new Error(`participant screen ${screen} has no chunk of its own`);
    walk(chunk.file, true);
  }
  // A stylesheet no chunk claims is the page's own (`cssCodeSplit: false` writes one for every screen).
  const claimed = new Set(chunks.flatMap((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])]));
  for (const [file, built] of Object.entries(bundle)) {
    if (built.type === "asset" && file.endsWith(".css") && !claimed.has(file)) files.add(file);
  }
  return [...files]
    .filter((file) => file.startsWith("assets/") && /\.(js|css)$/.test(file))
    .map((file) => `/${file}`)
    .sort();
}
