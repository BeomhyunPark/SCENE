import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addOperatorManifest, OPERATOR_MANIFEST_URL } from "./operatorPwa";

const readManifest = (name: string) => JSON.parse(readFileSync(resolve(process.cwd(), "public", name), "utf8"));

describe("operator PWA manifest (#986)", () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="manifest"]').forEach((node) => node.remove());
  });

  it("links the operator manifest and removes it again", () => {
    const undo = addOperatorManifest();
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe(OPERATOR_MANIFEST_URL);
    undo();
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
  });

  it("adds the link once and leaves an existing manifest alone", () => {
    addOperatorManifest();
    addOperatorManifest()();
    expect(document.head.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
  });

  it("describes an installable window app that starts at /events, apart from the participant one", () => {
    const operator = readManifest("operator.webmanifest");
    const participant = readManifest("manifest.webmanifest");
    expect(operator).toMatchObject({ start_url: "/events", display: "standalone", scope: "/" });
    expect(operator.id).toBeTruthy();
    expect(operator.id).not.toBe(participant.id);
    expect(operator.start_url.startsWith(operator.scope)).toBe(true);
    expect(operator.icons).toEqual(participant.icons);
    for (const manifest of [operator, participant]) {
      expect(manifest).toMatchObject({ name: "추억이 될 한 장면을 위해, SCENE", short_name: "SCENE" });
    }
  });
});
