# 행사 종료·종료일 경과 뒤 신청 닫힘 (#803, DEC-109)

2026-12-08. END가 신청 받기·신청 수정 받기를 끄고 REOPEN은 다시 켜지 않는다. ACTIVE여도 행사 종료일 다음 날 0시(KST)부터 신청·재신청은 `FORM_CLOSED`, 수정은 `EDITS_CLOSED`다.

## 검증 종류

| 종류 | 결과 |
|---|---|
| 서버 `./gradlew check` (Testcontainers Postgres 17) | 통과, 789개. 새 `EventEndRegistrationHttpIT`(END가 두 스위치를 끄고 `EVENT_END` audit에 `registrationClosed`, 끝난 행사는 스위치가 켜져 있어도 `registration` `CLOSED`, REOPEN 뒤 공개 신청서·제출 `FORM_CLOSED`·참가자 수정 `EDITS_CLOSED`, 운영자가 다시 켜면 열림, 이미 꺼져 있으면 audit에 키 없음, 종료일 당일은 열림·다음 날부터 신청·재신청 `FORM_CLOSED`·수정 `EDITS_CLOSED`·운영자 상세·목록 `CLOSED`), `RegistrationWindowTest`(KST 자정 경계). 기존 `MealCountHttpIT` 한 건은 지난 행사에 신청을 넣던 준비 단계를 종료일 전으로 옮겼다 |
| 화면 `pnpm typecheck && pnpm lint && pnpm test` | 통과(147 파일). 새 `RegistrationPeriod.test.tsx`, `pastEndDate` 경계 |
| 목업 서버 클릭·캡처 (`VITE_API_MOCK=1 pnpm dev`, `shots.mjs`) | 1440·390 `click-check.log` OK 14건. 목업은 서버의 종료일 거절을 흉내 내지 않는다(화면 표시만 확인) |
| 로컬·실서버 클릭 | 하지 않음 |

## 캡처 (운영자 신청 설정 상단)

| 경우 | 파일 |
|---|---|
| 마감 시각 없이 받는 중: "마감 시각이 없으면 행사 종료일까지 받아요" 한 줄 | `op-1-no-close-*` |
| 닫는 시각을 입력하면 그 줄이 사라짐 | `op-2-edit-close-*` |
| ACTIVE인데 종료일이 지남: "행사 종료일이 지나 신청을 받지 않아요.", 신청 열기·기간 줄 없음, 수정 받기 "행사 종료일이 지나 신청을 고칠 수 없어요." | `op-3-past-end-*` |

참가자 화면 문구는 그대로다(`FORM_CLOSED` → "지금은 신청을 받지 않아요.", `EDITS_CLOSED` → 기존 수정 닫힘 문구).
