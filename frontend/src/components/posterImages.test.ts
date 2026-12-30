import { describe, expect, it } from "vitest";
import { cardPlace } from "./posterImages";

describe("cardPlace", () => {
  it("keeps a whole portrait poster on the 2:1 card, centred with a margin", () => {
    const place = cardPlace(1131, 1600);
    expect(place.height).toBeCloseTo(552);
    expect(place.y).toBeCloseTo(24);
    expect(place.x + place.width / 2).toBeCloseTo(600);
  });

  it("fills the card with a picture close to 2:1", () => {
    const place = cardPlace(1200, 630);
    expect(place.width).toBeCloseTo(1200);
    expect(place.height).toBeCloseTo(630);
    expect(place.y).toBeCloseTo(-15);
  });

  it("never cuts a very wide banner", () => {
    const place = cardPlace(3000, 600);
    expect(place.x).toBeCloseTo(0);
    expect(place.width).toBeCloseTo(1200);
    expect(place.height).toBeCloseTo(240);
  });
});
