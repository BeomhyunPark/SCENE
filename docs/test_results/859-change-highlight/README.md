# #859 신청 상세: 처음 볼 때 바뀐 질문 강조

2026-12-09. 검증 수준을 나눠 적는다.

## 화면 캡처 (MSW 목, 서버 아님)

`VITE_API_MOCK=1` Vite에서 `capture.cjs`로 실제 클릭했다(1440×900, deviceScaleFactor 2). 데모 명단 8명 중 이예린이 신청을 두 번 고친다(나이 21→41→42, 알레르기·건강 없음→"견과류 알레르기가 있어요"). 운영자는 알림 목록에서 그 알림을 눌러 들어간다.

| 단계 | 캡처 | 결과 |
| --- | --- | --- |
| (a) 처음 열람 | `a-first-view.png`, `a-first-change-row.png` | "나이"·"알레르기·건강" 옆 "변경됨", 답 자리에 변경 전/변경 후 상자. 처음 판(21 세) → 지금 판(42 세) 누적 차이. 첫 바뀐 질문까지 스크롤됨. 맨 아래 변경 이력은 그대로 |
| (b) 다시 열람 | `b-second-view.png` | 강조 없이 평소 화면 |

`compare.cjs`로 Figma와 나란히 놓은 이미지: `compare-figma-266-36168.png` (위: 화면 전체, 아래: 상자를 같은 배율로).

## Figma 대조 (266:36168 → 266:36344 상자, 267:40590 pill)

구현 값은 (a) 화면에서 `getComputedStyle`로 읽었다. 새 hex 없이 토큰만 쓴다.

| 항목 | Figma | 구현 | 결과 |
| --- | --- | --- | --- |
| 상자 배경 | `--color-bg-subtle` #edf2f3 | `var(--color-bg-subtle)` rgb(237,242,243) | 같음 |
| 상자 안쪽 여백 / 모서리 | 14px 16px / 8px | 14px 16px / 8px | 같음 |
| 변경 전 줄 | 위 5 아래 8, 간격 12 | 5px 0 8px, gap 12px | 같음 |
| 변경 전 라벨 | Label/S 12/17 500, text-tertiary #59696d | 12px/17px 500, rgb(89,105,109) | 같음 |
| 변경 전 값 | Label/M 14/21 500, text-primary #132125, 취소선 없음 | 14px/21px 500, rgb(19,33,37), none | 같음 |
| 구분선 | 1px, border-default #dae2e4 | 1px, rgb(218,226,228) | 같음 |
| 변경 후 줄 | 위 9 아래 4, 간격 12 | 9px 0 4px, gap 12px | 같음 |
| 변경 후 라벨 | Label/S 12/17 500, text-brand #0b5866 | 12px/17px 500, rgb(11,88,102) | 같음 |
| 변경 후 값 | Body/M-Strong 14/21 700, text-brand #0b5866 | 14px/21px 700, rgb(11,88,102) | 같음 |
| "변경됨" pill (267:40590) | warning-bg #fdf1de / warning-fg #995700, 4px 9px, 999px, Body/S-Strong 13/20 700 | 같은 토큰·값 | 같음 |
| pill 위치 | 제목 옆, 간격 8 | 질문 제목 옆, gap 8px | 같음 |
| 문구 | "변경 전", "변경 후", "변경됨" | 같음, 새 문구 없음 | 같음 |
| 상자 높이 | 132px 고정(아래에 빈 공간) | 내용 높이(값이 길면 늘어남) | **다름 — 확인 필요** |
| 상자 너비 | 504px (서랍 안 본문 너비) | 답 칸 너비를 채움 | **다름 — 확인 필요** |
| 상자 위치 | 서랍에서 질문 제목 **아래** | 신청 상세 표의 답 칸(제목은 왼쪽 칸) | 요청대로 답 자리. 표 구조가 달라 생기는 차이 |

남은 두 가지(높이·너비)는 Figma 프레임의 고정 크기를 그대로 옮기면 질문마다 빈 공간이 생기거나 긴 답이 잘려서 내용 크기를 따르게 두었다. Figma 고정 크기를 원하면 바로 맞출 수 있다.

DS Activity Item 70:95: 강조는 지금 값을 바꾸지 않고 바뀐 질문의 답 자리에만 둔다. 바뀌지 않은 답은 그대로, 맨 아래 변경 이력도 그대로다.

## 자동 테스트

- 프런트(vitest, MSW): `ApplicationChangeHighlight.test.tsx` — 첫 열람만 강조(StrictMode 재마운트 포함), 재열람 평소, 추가 수정 시 새로 바뀐 것만(71 세 → 72 세), 알림에서 오면 첫 바뀐 질문으로 스크롤, 볼 수 없는 연락처는 강조·값 모두 없음. `changeHighlight.test.ts` — 1판·이미 본 판·이전 판·옛 서버는 강조 없음, 누적 질문 모음. 전체 153 파일 1162 테스트 통과, lint·typecheck 통과.
- 백엔드(통합): `ApplicationTableHttpIT.detailSendsTheRevisionSeenBeforeThisReadSoOnlyTheFirstReadHighlights`(처음 0, 두 번 고친 뒤 1, 새로고침 3, 다른 운영자 0, 옛 판을 열어도 3, 다음 수정 3→4), `twoReadsAtOnceGiveTheOlderRevisionToOnlyOne`(동시 두 조회 중 하나만 이전 값). `app.scene.event.application.*` + ArchUnit 117개 통과.

Docker가 없는 환경이라 Testcontainers 대신 로컬 PostgreSQL 16을 임시로 연결해 돌렸다(그 설정은 커밋하지 않음). 홈서버(PostgreSQL 17)에서의 실제 배포 확인은 아직이다.

마이그레이션 없음(V40 `application_seen_revisions`를 그대로 쓴다).
