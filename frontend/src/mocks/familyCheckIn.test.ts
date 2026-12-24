import { describe, expect, it } from "vitest";
import { seedDemoRoster } from "./fixtures/demoRoster";
import { localEvent, localUsers } from "./fixtures/seed";
import { checkInBatch, departBatch, familyCodeFor } from "./checkInStore";
import { DAY_REACHED, setLifecycle, setStartDate } from "./operatorStore";
import { readFamilyCheckIn } from "./participantCheckInStore";
import { seedKakaoFamily } from "./participantStore";

const EVENT = localEvent.eventId;
const STAFF = localUsers[2].userId;

function family() {
  const { formId } = seedDemoRoster(4);
  setLifecycle(EVENT, "ACTIVE", 2);
  setStartDate(EVENT, DAY_REACHED);
  return seedKakaoFamily(EVENT, formId, ["김첫째", "김둘째"], "010-5400-0001");
}

describe("mock family QR (DEC-135)", () => {
  it("checks the family in once and records one 데려간 사람 for both, like the server", async () => {
    const [first, second] = family();
    const shown = await readFamilyCheckIn(EVENT, first);
    if ("failure" in shown) throw new Error("no family value");
    expect(shown.code).toMatch(/^SCENE-CF1\./);
    expect(shown.members.map((member) => member.participantId)).toEqual([first, second]);

    const arrived = checkInBatch(EVENT, STAFF, "k-1", { mode: "QR", code: shown.code }) as { items: { result: string }[] };
    expect(arrived.items.map((item) => item.result)).toEqual(["CHECKED_IN", "CHECKED_IN"]);
    const again = checkInBatch(EVENT, STAFF, "k-2", { mode: "QR", code: shown.code }) as { items: { result: string }[] };
    expect(again.items.map((item) => item.result)).toEqual(["ALREADY_CHECKED_IN", "ALREADY_CHECKED_IN"]);
    const left = departBatch(EVENT, STAFF, "k-3", { mode: "QR", code: shown.code, pickedUpBy: " 엄마 " }) as {
      items: { result: string; departure: { pickedUpBy: string; method: string } }[];
    };
    expect(left.items.map((item) => item.departure.pickedUpBy)).toEqual(["엄마", "엄마"]);
    expect(left.items[0].departure.method).toBe("QR");
  });

  it("refuses a value for another account, another event or a changed tag", () => {
    const [first] = family();
    const forged = [
      familyCodeFor(EVENT, first, "mock-kakao-someone-else"),
      familyCodeFor("00000000-0000-4000-8000-000000000999", first, "mock-kakao-01054000001"),
      changedTag(familyCodeFor(EVENT, first, "mock-kakao-01054000001")),
    ];
    for (const code of forged) {
      expect(checkInBatch(EVENT, STAFF, `x-${code}`, { mode: "QR", code })).toMatchObject({ status: 404 });
    }
  });
});

/** The last two characters swapped for two others: "AA" alone matched a tag that already ended so. */
function changedTag(code: string): string {
  const tail = code.slice(-2) === "AA" ? "BB" : "AA";
  return `${code.slice(0, -2)}${tail}`;
}
