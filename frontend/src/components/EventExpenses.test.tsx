import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { setFeature } from "../api/eventFeatures";
import { login } from "../api/session";
import { addExpense } from "../mocks/expenseStore";
import { localUsers } from "../mocks/fixtures/seed";
import { RETREAT, seedRetreat } from "../test/summarySeed";
import { dequeue, enqueue } from "./receiptQueue";

const JPEG = { mediaType: "image/jpeg", data: "/9j/2Q==" } as const;

describe("지출 영수증 사진 (DEC-159)", () => {
  afterEach(() => dequeue("waiting"));

  it("marks receipt thumbnails as photos, so the dark theme does not invert them like icons", async () => {
    seedRetreat(null);
    await login({ userId: localUsers[0].userId });
    await setFeature(RETREAT, "expenses", true);
    addExpense(RETREAT, "saved", {}, JPEG);
    await enqueue({ ...JPEG, clientId: "waiting", eventId: RETREAT, takenAt: Date.now() });
    render(
      <MemoryRouter initialEntries={[`/events/${RETREAT}/expenses`]}>
        <App />
      </MemoryRouter>,
    );
    // 올리기 전 한 장과 올라간 한 장.
    await waitFor(() => expect(document.querySelectorAll("img.expenses__thumb")).toHaveLength(2));
    for (const thumb of document.querySelectorAll("img.expenses__thumb")) expect(thumb).toHaveAttribute("data-photo");
  });
});
