/** What a 셀장 gets in 카톡: who, until when, where. It asks to pass the word on and does not press anyone. */
export function shareText({
  eventName,
  unit,
  names,
  until,
  address,
}: {
  eventName: string;
  unit: string;
  names: readonly string[];
  /** "1월 10일 (일) 밤 12:00", or null without a closing time. */
  until: string | null;
  address: string | null;
}): string {
  return [
    `[${eventName}]`,
    `아직 신청하지 않은 ${unit ? `${unit} ` : ""}분들이에요. 편할 때 한번 알려 주세요.`,
    "",
    names.join(", "),
    ...(until || address ? [""] : []),
    ...(until ? [`신청 마감 ${until}`] : []),
    ...(address ? [address] : []),
  ].join("\n");
}
