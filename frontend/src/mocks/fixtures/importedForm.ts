import type { ImportedForm, ImportedQuestion } from "../../components/formBuilder/importedForm";

const q = (number: number, label: string, rest: Partial<ImportedQuestion>): ImportedQuestion => ({
  number, label, type: "SHORT_TEXT", required: true, options: [], allowOther: false, use: null, transport: [], when: null, ...rest,
});

/** A church's Google form as the AI would read it. */
export const IMPORTED_FORM: ImportedForm = {
  notice: "회비는 5만 원이에요. 신청은 2월 14일까지 받아요.",
  questions: [
    q(1, "이름", { use: "NAME" }),
    q(2, "연락처", { type: "PHONE", use: "PHONE" }),
    q(3, "또래 (예: 95)", { use: "COHORT" }),
    q(4, "성별", { type: "SINGLE_CHOICE", options: ["형제", "자매"], use: "GENDER" }),
    q(5, "소속 셀", { type: "DROPDOWN", options: ["1셀", "2셀", "3셀", "4셀"], use: "UNIT" }),
    q(6, "참석 일정", { type: "SINGLE_CHOICE", options: ["전체 참석", "부분 참석"], use: "ATTENDANCE" }),
    q(7, "부분 참석이면 언제 오고 언제 가시나요?", { type: "LONG_TEXT", use: "ATTENDANCE" }),
    q(8, "수련회장까지 어떻게 오시나요?", { type: "SINGLE_CHOICE", options: ["교회 버스", "자차", "대중교통"], use: "TRANSPORT", transport: ["GROUP_BUS", "CAR", "PUBLIC_TRANSIT"] }),
    q(9, "티셔츠 사이즈", { type: "DROPDOWN", options: ["S", "M", "L", "XL", "2XL"] }),
    q(10, "우리 교회 수련회는 처음이신가요?", { type: "YES_NO" }),
    q(11, "누구 소개로 오셨나요?", { required: false, when: { question: 10, answer: "예" } }),
    q(12, "듣고 싶은 선택 특강", { type: "MULTI_CHOICE", options: ["말씀 묵상", "기도", "관계", "진로"] }),
    q(13, "준비팀에 하고 싶은 말", { type: "LONG_TEXT", required: false }),
    q(14, "개인정보 수집에 동의합니다", { type: "YES_NO", use: "CONSENT" }),
  ],
};
