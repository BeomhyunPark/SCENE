# 버튼 모양 통일 전후 캡처 (#913)

2026-12-10 사용자가 고른 조합(A-2 청록 포인트를 전체 기본 + 참가 현황 툴바에만 A-3 도구 묶음)을 코드에 넣은 뒤의 전후 캡처다.

## 무엇으로 찍었나 (검증 종류)

- **목업 캡처**: `VITE_API_MOCK=1 corepack pnpm dev` 위에서 Playwright(Chromium)로 찍었다. 개발 로그인, `window.sceneMock.demo.seedDemoRoster(40)`, 행사 `00000000-0000-4000-8000-000000000020`(진행 중, 2027-01-15 ~ 01-17, 일정 2개).
- **실제 서버 클릭 검증이 아니다.** 서버·실데이터에서 누르고 확인한 것은 없다. 화면 모양(높이·테두리·둥글기·줄바꿈)만 확인한 것이다.
- `before/`는 `main`(c5f4688; 참가자 화면·숙소 방 있는 상태·조 단위로 넣기는 9ddacdd), `after/`는 이 브랜치(최신 main 25d611a 위, 조장 정하기 #937 포함). 같은 스크립트, 같은 목업 데이터.

## 파일

`<화면>-<light|dark>-<d|m>.png` · d = 1440×1000, m = 390×844(터치). 긴 화면은 위에서 1300px(d)·1600px(m)까지만 담았다. 다크는 `data-theme="dark"`.

| 화면 | 이름 |
| --- | --- |
| 준비 업무 | `tasks` |
| 참가 현황 | `participants` |
| 신청서 설정 | `setup` |
| 일정표 · 일정 상세 | `schedule` · `schedule-item` |
| 조 편성 · 숙소 | `groups` · `rooms` |
| 현장 운영 | `field` |
| 공지 목록 · 쓰기 | `notices` · `notice-new` |
| 행사 만들기 · 행사 설정 | `event-new` · `event-settings` |
| 조직 플랜 · 멤버 | `org-plan` · `org-members` |
| 기록 | `history` |
| 로그인 | `login` |
| 참가 현황 필터 패널(첫 열 머리 메뉴 → 필터) | `participants-filter` |
| 공개 신청서 `/apply` | `apply` |
| 참가자 입구 `/participate` | `participate` |
| 참가자 추가 | `participant-new` |
| 조직 설정 | `org` |
| 숙소: 방 추가 칸을 연 모습 · 방이 있을 때(자동 배정·방 추가) | `rooms-add` · `rooms-filled` |
| 숙소: 조 단위로 넣기(조 기준/조/방/넣기) | `rooms-batch` (구역만 잘라 찍음, `rooms-batch.mjs`. 전(main)은 데스크톱만) |
| 참가자 일정 · 내 정보 | `p-schedule` · `p-me` |

## 먼저 볼 곳

컨트롤 높이는 모든 화면에서 32(기본)·28(촘촘한 자리) 두 단계다(2026-12-10 사용자 결정, 36으로 했다가 같은 날 32로 낮춤). 실측 표는 [audit.md](audit.md).

사용자가 지적한 다섯 자리:
- 현장 운영 검색 줄 `field-*`: 검색 칸·QR 스캔 52 → 32, 필터 칩 32/40 → 28.
- 조 편성 필터 줄 `groups-*`: 이름 검색·선택 칸 40/44 → 32.
- 숙소 머리줄 `rooms-filled-*`: 배정 초기화·자동 배정·방 추가가 같은 높이(작게 28, 사용자 결정). 조 편성 머리줄(편성 초기화·조장 정하기·조 추가)도 28로 같다.
- 숙소 조 단위로 넣기 `rooms-batch-*`: 선택 칸 40·넣기 43 → 모두 32.
- 공지 목록 `notices-*`: 공지 쓰기 32, 필터 칩 28.

그 밖에:
- `tasks-*`: 달력 머리줄 `‹ 오늘 ›`이 모두 28로 맞는다(전 32/35/32).
- `participants-*`: 도구 묶음·참가자 추가·검색 칸 32, 상태 칩 28, 월/목록·줄 간격 토글 32(안쪽 칸 28), 시트 툴바 28.
- `apply-*`, `participate-*`, `p-*`, `login-*`: 공개·참가자 화면 입력 칸 50/12 → 32/8, Google 버튼 52 → 32.
- `event-new-*`, `event-settings-*`, `org-*`, `participant-new-*`, `notice-new-*`, `schedule-item-*`: 입력 칸·버튼 32.
- 다크(`*-dark-*`): 보조 버튼·묶음 테두리(#3F6168)와 입력 칸 테두리(#4D5D61)가 표면(#182226)과 구분된다.
- 읽기 전용 칸(주소 칸, 운영 서랍 값)은 `bg/subtle` 바탕으로 입력 칸과 구분된다.
- `after/zoom/`: 꺼진 체크박스·라디오·스위치 확대.

## 잰 값

컨트롤 높이: [audit.md](audit.md)(`audit.mjs`, 64개 화면×크기). 전(main) 규칙에서 벗어난 것 384개, 한 줄인데 높이가 다른 쌍 6개 → 후 9개(모두 의도한 예외), 0쌍. 후에는 32·28 두 값만 남는다.

입력 칸·선택 칸·칩의 기본 테두리(같은 스크립트, 포커스 없는 상태): 후에는 모두 `#C9D3D6`(border/field)이고, 꺼진 체크박스·라디오는 `#9FB0B4`(border/field-hover), 선택된 칩·체크박스는 accent다.

`after/zoom/`: 꺼진 체크박스(흰 카드·캔버스 바탕·다크)와 /apply 라디오를 확대한 것, 꺼진 스위치 라이트·다크. `#C9D3D6`으로는 흰 바탕에서 상자가 흐려져 한 단계 진한 `#9FB0B4`를 썼다.

캡처에서 높이가 줄어 글자가 잘리거나, 아이콘이 치우치거나, 두 줄 라벨이 깨진 곳은 보이지 않았다.

## 다시 찍기

```sh
cd frontend && VITE_API_MOCK=1 corepack pnpm dev --port 5173
node docs/captures/913-button-unify/shots.mjs http://localhost:5173 docs/captures/913-button-unify/after
DARK=1 node docs/captures/913-button-unify/shots.mjs http://localhost:5173 docs/captures/913-button-unify/after
node docs/captures/913-button-unify/audit.mjs http://localhost:5173 /tmp/audit.json
node docs/captures/913-button-unify/rooms-batch.mjs docs/captures/913-button-unify/after
```
