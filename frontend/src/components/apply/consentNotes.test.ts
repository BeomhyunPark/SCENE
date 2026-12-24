import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { consentNotes } from "./consentNotes";

function field(fieldId: string, label: string, extra: Partial<FormField> = {}): FormField {
  return {
    fieldId,
    label,
    answerType: "SHORT_TEXT",
    required: true,
    config: {},
    presetKey: null,
    systemKey: null,
    ...extra,
  } as FormField;
}

const consent = (fieldId: string, label: string, extra: Partial<FormField> = {}) =>
  field(fieldId, label, { answerType: "YES_NO", config: { style: "CONSENT" } as FormField["config"], ...extra });

describe("consent notes (#1395, 개인정보 보호법 제15조 2항)", () => {
  it("names the short questions, the period and what refusing means under the general consent", () => {
    const notes = consentNotes(
      [
        field("a", "이름"),
        field("b", "전화번호"),
        field("c", "숙박하는 밤을 모두 골라 주세요"),
        field("d", "알레르기나 복용약이 있나요?"),
        consent("e", "개인정보 수집·이용에 동의해요", { presetKey: "CONSENT" }),
      ],
      12,
      ["생년월일"],
    );
    expect(notes.get("e")).toBe(
      "이름·전화번호·생년월일 등 이 신청서에 적는 답을 수집해요. 행사가 끝나고 1년 뒤 삭제해요. 동의하지 않으면 신청할 수 없어요.",
    );
  });

  it("tells a consent of its own the period and the refusal only, and a shorter period", () => {
    const notes = consentNotes(
      [
        consent("h", "건강 정보 수집·이용에 동의해요"),
        consent("o", "사진 활용에 동의해요", { required: false }),
      ],
      3,
    );
    expect(notes.get("h")).toBe("행사가 끝나고 3개월 뒤 삭제해요. 동의하지 않으면 신청할 수 없어요.");
    expect(notes.get("o")).toBe("행사가 끝나고 3개월 뒤 삭제해요. 동의하지 않아도 신청할 수 있어요.");
  });
});
