import { fireEvent, screen } from "@testing-library/react";

/**
 * Walks 새 행사 만들기's three steps (#1185): the type card, then name·days·place, then 준비 일정.
 * `stopAt: 2` stops after step 2's 다음 (or its 행사 만들기 for a copy) is pressed.
 */
export async function makeNewEvent({
  type = "수련회",
  name,
  start = "2026-10-24",
  end = start,
  place,
  stopAt,
}: {
  type?: string;
  name: string;
  start?: string;
  end?: string;
  place?: string;
  stopAt?: 2;
}): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: type }));
  fireEvent.change(await screen.findByRole("textbox", { name: "행사명" }), { target: { value: name } });
  fireEvent.change(document.getElementById("event-start-picker")!, { target: { value: start } });
  fireEvent.change(document.getElementById("event-end-picker")!, { target: { value: end } });
  if (place !== undefined) fireEvent.change(screen.getByRole("textbox", { name: "장소" }), { target: { value: place } });
  fireEvent.click(screen.getByRole("button", { name: /^(다음|행사 만들기)$/ }));
  if (stopAt === 2) return;
  fireEvent.click(await screen.findByRole("button", { name: "행사 만들기" }));
}
