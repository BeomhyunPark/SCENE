import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_TYPE_OPTIONS } from "../../api/eventTypes";
import { PRESET_WORDINGS, presetWording } from "./presetWording";

describe("preset wording (DEC-128)", () => {
  it("holds the same strings as the server's PresetWording, in the same order", () => {
    const java = readFileSync(
      resolve(import.meta.dirname, "../../../../backend/src/main/java/app/scene/event/form/PresetWording.java"),
      "utf8",
    );
    for (const [name, wording] of Object.entries(PRESET_WORDINGS)) {
      const block = java.match(new RegExp(`static final PresetWording ${name} =\\s*new PresetWording\\(([\\s\\S]*?)\\);`));
      expect(block, name).not.toBeNull();
      const serverStrings = [...block![1].matchAll(/"([^"]*)"/g)].map((match) => match[1]);
      expect(serverStrings, name).toEqual(Object.values(wording));
    }
  });

  it("names 수련회장 and 캠프장 only for those types and keeps the retreat wording without a type", () => {
    expect(presetWording(null)).toBe(PRESET_WORDINGS.RETREAT);
    expect(presetWording("RETREAT")).toBe(PRESET_WORDINGS.RETREAT);
    expect(presetWording("CAMP")).toBe(PRESET_WORDINGS.CAMP);
    for (const { value } of EVENT_TYPE_OPTIONS.filter((option) => option.value !== "RETREAT" && option.value !== "CAMP")) {
      const wording = presetWording(value);
      expect(wording).toBe(PRESET_WORDINGS.NEUTRAL);
      expect(Object.values(wording).join(" ")).not.toMatch(/수련회|캠프/);
    }
  });
});
