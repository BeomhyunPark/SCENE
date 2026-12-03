# A13 신청 기간 (#574, DEC-094)

2026-12-03 (main #576 스위치 병합 뒤 다시 찍음). 운영자가 여는 시각·닫는 시각을 정하면 그 시각에 신청이 열리고 닫힌다. 서버가 요청마다 "스위치 AND 기간"을 계산한다.

## 검증 종류

| 종류 | 결과 |
|---|---|
| 서버 `./gradlew check` (Testcontainers Postgres 17) | 통과. 새 `RegistrationPeriodHttpIT`(열리기 전 `FORM_CLOSED`+`opensAt` → 여는 시각 지난 뒤 제출 201 → 닫는 시각 지난 뒤 `FORM_CLOSED`, 닫힌 뒤 들어오기 204·`acceptingEdits` true, 신청 열기가 지난 닫는 시각을 지움, 스위치가 이김, 둘 다 비우면 지금 상태 유지, 본문 검사), `RegistrationWindowTest` |
| 화면 `pnpm typecheck && pnpm lint && pnpm test` | 통과(main #576 병합 후 115 파일, 891개) |
| 목업 서버 클릭·캡처 (`VITE_API_MOCK=1 pnpm dev`, `shots.mjs`) | 1440·390 모두 `click-check.log` OK 14건. 기간 저장은 화면에서 실제로 눌렀고, "시각이 지난 것"은 목업 저장소의 시각을 옮겨 흉내 냈다 |
| 로컬 실제 서버 클릭 | 하지 않음 |

## 캡처

| 경우 | 운영자 (신청 설정 상단) | 참가자 (신청 주소) |
|---|---|---|
| 정하기 전 / 입력 중 | `op-0-ready-*`, `op-1-edit-*` | — |
| 열리기 전 | `op-2-before-*`: "12월 15일 (화) 오전 9:00에 열려요", 버튼 "예약 취소", 신청 기간 한 줄 | `pt-2-before-*`: "아직 신청 전이에요 / 12월 15일 (화) 오전 9:00에 신청이 열려요." |
| 받는 중 | `op-3-open-*`: "신청 받는 중 / 1월 31일 (일) 밤 12:00에 닫혀요" | `pt-3-open-*`: 신청서 |
| 닫힌 뒤 | `op-4-closed-*`: "신청 닫힘 / … 밤 12:00에 닫혔어요", 신청 수정 받기는 그대로 | `pt-4-closed-*`: "신청을 받지 않아요" |

참고: 캡처의 날짜 입력 칸(`datetime-local`)은 헤드리스 Chromium 기본 형식(MM/DD/YYYY, AM/PM)으로 보인다. 실제 휴대폰·PC는 기기 언어 형식으로 보인다.
