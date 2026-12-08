# 좁은 폭 운영자 머리글 한 줄 · 행사 설정 톱니 · 행사 홈 뱃지 줄 (#786, DEC-107)

사용자 실기기 피드백(2026-12-08): 휴대폰 행사 홈 머리글이 "일단행사 / 홈" 두 줄이라 뚱뚱하고, "행사 설정"은 톱니 아이콘이면 더 설정 같다. 같은 날 사용자 결정: "PC에서도 톱니 아이콘으로 통일해." 추가 피드백: "진행 중 뱃지 있는 부분이 왜 이렇게 넓게 자리를 차지하고 있지?"

`before-*`는 `main`, `after-*`는 이 브랜치. Vite + `VITE_API_MOCK=1`, Playwright Chromium, 390(휴대폰 흉내)·1440 폭, `deviceScaleFactor` 1, 행사 이름 "일단행사".
다시 찍기: `node shots.mjs . after` · 후보: `node shots.mjs . candidate-b candidate-b.css` · 긴 이름: `EVENT_NAME="..." node shots.mjs . long-name` · 날짜·장소 없음: `NO_DATES=1 node shots.mjs . after-nodates`.

후보 A·B·C 캡처는 "행사 설정"을 모든 폭 톱니로 바꾸기 전, 머리글 줄만 비교한 것이다.

## 후보 비교 (390, 행사 홈 머리글)

| 후보 | 파일 | 판단 |
|---|---|---|
| 전 | `before-home-header-390.png` | 두 줄 72px |
| **A "홈 · 일단행사"** (고름) | `candidate-a-home-header-390.png` | 화면 이름이 먼저, 행사 이름은 작게 따라옴. 가장 조용하다 |
| B "일단행사 › 홈" | `candidate-b-home-header-390.png` | 행사 이름이 앞이라 화면 이름이 밀리고, 눌러 가는 경로처럼 보인다 |
| C 제목 옆 칩 | `candidate-c-home-header-390.png` | 본문의 "진행 중" 상태 칩과 헷갈린다 |

긴 행사 이름: `long-name-home-header-390.png`, `long-name-setup-header-390.png`(뒤로 화살표가 있는 화면) — 행사 이름만 말줄임.

## 전/후

| 화면 | 390 | 1440 |
|---|---|---|
| 행사 홈 | `before/after-home-390.png`, `*-home-header-390.png` | `before/after-home-1440.png` |
| 참가 현황 | `before/after-participants-390.png` | `before/after-participants-1440.png` |
| 신청서 설정 | `before/after-setup-390.png` | `before/after-setup-1440.png` |
| 행사 설정(버튼 없음, 머리글만) | `before/after-settings-390.png` | `before/after-settings-1440.png` |

1440: 머리글 높이·배치는 그대로, "행사 설정" 글자 버튼만 톱니 아이콘(44px)으로 바뀐다.

## 행사 홈 "진행 중" 뱃지 줄 (날짜 있음/없음 × 390/1440)

| | 390 | 1440 |
|---|---|---|
| 날짜·장소 없음 | `before-nodates-home-390.png` → `after-nodates-home-390.png` | `before-nodates-home-1440.png` → `after-nodates-home-1440.png` |
| 날짜 있음 | `before-home-390.png` → `after-home-390.png` | `before-home-1440.png` → `after-home-1440.png` |

최소 높이 68px를 빼서 줄이 내용만큼만 높다. 날짜·장소가 없으면 뱃지만 오른쪽 작은 줄로 첫 카드 바로 위(12px)에 붙는다.

확인 방법: 위 캡처(목업 서버), vitest·eslint·build. 실제 휴대폰 터치·홈서버 확인은 하지 않았다.
