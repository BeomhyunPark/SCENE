# #703 현장 운영 "선택한 참가자"에 방 줄

2026-12-07. 브랜치 `claude/issue-703-field-selected-room`.

## 검증 구분

| 구분 | 상태 |
|---|---|
| 문서 작성 | 이 문서 |
| 자동 테스트 | `RoomDesk.test.tsx`에 넓은 화면 패널 테스트 2건 추가(수정 전 실패 확인), `pnpm typecheck`, eslint |
| 목업 서버 화면 확인(Playwright 실제 클릭) | `VITE_API_MOCK=1 vite` 위에서 `node shots.mjs .` — 1440px, 행을 클릭해 패널 확인 |
| 실기기 클릭·실서버 검증 | 하지 않음 |

## 결과

| 캡처 | 패널 내용 |
|---|---|
| `after-room-1440.png` | 94 김하늘: 방 / 301호 · 본관 3층 (왼쪽 줄과 같은 값) |
| `after-no-lodging-1440.png` | 96 박서준: 방 / 숙박 안 함 |
| `after-no-room-1440.png` | 97 이수아(방 없음): 방 줄 없음 |

방 공개 전에는 방 줄이 없다(테스트로 확인).
