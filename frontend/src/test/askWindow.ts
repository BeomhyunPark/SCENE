import { fireEvent, screen, within } from "@testing-library/react";

const WAIT = { timeout: 4000 };

/** Opens AI에게 묻기 (DEC-193) by its icon. jsdom draws the computer's and the phone's; the first is in the bottom bar. */
export async function openAsk(): Promise<HTMLElement> {
  const [icon] = await screen.findAllByRole("button", { name: "AI에게 묻기" }, WAIT);
  fireEvent.click(icon);
  return screen.findByRole("complementary", { name: "AI에게 묻기" }, WAIT);
}

export function askFor(panel: HTMLElement, text: string): void {
  fireEvent.change(within(panel).getByRole("textbox", { name: "물어볼 내용" }), { target: { value: text } });
  fireEvent.click(within(panel).getByRole("button", { name: "보내기" }));
}
