import { fireEvent, within } from "@testing-library/react";

/** DateTimeField의 날짜와 시각 칸을 채운다. value는 "2027-01-20T18:00" 또는 빈 값. */
export function fillDateTime(container: HTMLElement, name: string, value: string) {
  const [date = "", time = ""] = value.split("T");
  const boxes = within(within(container).getByRole("group", { name: `${name} 시각` }));
  fireEvent.change(boxes.getByLabelText(`${name} 날짜`), { target: { value: date } });
  const box = boxes.getByRole("combobox");
  fireEvent.change(box, { target: { value: time } });
  fireEvent.blur(box);
}
