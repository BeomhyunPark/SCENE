import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PARTICIPANT_SCREENS, participantBundles, type BuiltFile } from "./participantPrecache";

function chunk(facade: string | null, parts: { entry?: boolean; imports?: string[]; later?: string[]; css?: string[] } = {}): BuiltFile {
  return {
    type: "chunk",
    isEntry: parts.entry ?? false,
    facadeModuleId: facade,
    imports: parts.imports ?? [],
    dynamicImports: parts.later ?? [],
    viteMetadata: { importedCss: new Set(parts.css ?? []) },
  };
}

const SCREENS = ["src/components/ParticipantEnter.tsx"];

describe("participant service worker file list (#1170)", () => {
  const bundle: Record<string, BuiltFile> = {
    "assets/index.js": chunk("/app/src/main.tsx", {
      entry: true,
      imports: ["assets/react.js"],
      later: ["assets/ParticipantEnter.js", "assets/EventList.js"],
      css: ["assets/index.css"],
    }),
    "assets/react.js": chunk(null),
    "assets/ParticipantEnter.js": chunk("/app/src/components/ParticipantEnter.tsx", {
      imports: ["assets/index.js", "assets/shared.js"],
      later: ["assets/qr.js"],
      css: ["assets/ParticipantEnter.css"],
    }),
    "assets/shared.js": chunk(null, { css: ["assets/shared.css"] }),
    "assets/qr.js": chunk(null),
    "assets/EventList.js": chunk("/app/src/components/EventList.tsx", { imports: ["assets/index.js", "assets/shared.js", "assets/table.js"] }),
    "assets/table.js": chunk(null),
    "assets/logo.svg": { type: "asset" },
  };

  it("keeps the shell, the participant screens and what they load, but no operator screen", () => {
    expect(participantBundles(bundle, SCREENS)).toEqual([
      "/assets/ParticipantEnter.css",
      "/assets/ParticipantEnter.js",
      "/assets/index.css",
      "/assets/index.js",
      "/assets/qr.js",
      "/assets/react.js",
      "/assets/shared.css",
      "/assets/shared.js",
    ]);
  });

  it("keeps the one stylesheet the page links when CSS is not split per chunk", () => {
    const single: Record<string, BuiltFile> = {
      "assets/index.js": chunk("/app/src/main.tsx", { entry: true, later: ["assets/ParticipantEnter.js"] }),
      "assets/ParticipantEnter.js": chunk("/app/src/components/ParticipantEnter.tsx", { imports: ["assets/index.js"] }),
      "assets/style.css": { type: "asset" },
    };
    expect(participantBundles(single, SCREENS)).toEqual(["/assets/ParticipantEnter.js", "/assets/index.js", "/assets/style.css"]);
  });

  it("fails the build when a participant screen has no chunk of its own", () => {
    expect(() => participantBundles(bundle, ["src/components/PublicApply.tsx"])).toThrow(/PublicApply/);
  });

  it("names the screens App.tsx serves under the participant loading screen", () => {
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    const imports = new Map([...app.matchAll(/const (\w+) = lazyScreen\(\(\) => import\("\.\/([^"]+)"\)/g)].map((m) => [m[1], `src/${m[2]}.tsx`]));
    const groups = [...app.matchAll(/<Route element=\{participantScreens\([^)]*\)\}>([\s\S]*?)\n {6}<\/Route>/g)].map((m) => m[1]);
    expect(groups.length).toBeGreaterThan(0);
    const served = groups.flatMap((group) => [...group.matchAll(/element=\{<(\w+) \/>\}/g)].map((m) => imports.get(m[1])));
    expect([...served].sort()).toEqual([...PARTICIPANT_SCREENS].sort());
  });
});
