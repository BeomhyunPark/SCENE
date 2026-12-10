# 버튼 모양 통일 전후 캡처 (#913)

2026-12-10 사용자가 고른 조합(A-2 청록 포인트를 전체 기본 + 참가 현황 툴바에만 A-3 도구 묶음)을 코드에 넣은 뒤의 전후 캡처다.

## 무엇으로 찍었나 (검증 종류)

- **목업 캡처**: `VITE_API_MOCK=1 corepack pnpm dev` 위에서 Playwright(Chromium)로 찍었다. 개발 로그인, `window.sceneMock.demo.seedDemoRoster(40)`, 행사 `00000000-0000-4000-8000-000000000020`(진행 중, 2027-01-15 ~ 01-17, 일정 2개).
- **실제 서버 클릭 검증이 아니다.** 서버·실데이터에서 누르고 확인한 것은 없다. 화면 모양(높이·테두리·둥글기·줄바꿈)만 확인한 것이다.
- `before/`는 `main`(c5f4688), `after/`는 이 브랜치. 같은 스크립트, 같은 목업 데이터.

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

## 먼저 볼 곳

- `tasks-*-d`: 달력 머리줄 `‹ 오늘 ›`의 높이가 맞는다(전 35/32px → 후 32/32px). 월/목록 전환이 옆 `업무 추가`(40)와 같은 높이.
- `participants-*`: 신청서 설정·주소·QR·엑셀로 내려받기가 한 묶음, 참가자 추가는 옅은 청록 채움. 390px에서는 검색 / 묶음 / 참가자 추가가 한 줄씩.
- `event-settings-*`: Danger Outline(행사 종료)의 옅은 붉은 테두리.
- 다크(`*-dark-*`): 보조 버튼·묶음 테두리(#3F6168)와 입력 칸 테두리(#4D5D61)가 표면(#182226)과 구분된다.
- `field-*`: 검색 칸·필터 칩도 옅은 테두리(`border/field`)로 QR 스캔 버튼과 같은 무게.
- `apply-*`, `participate-*`, `login-*`: 입력 칸 테두리만 옅어지고 버튼 모양은 그대로.
- `groups-*`, `rooms-*`, `apply-*`: 꺼진 체크박스·라디오도 옅은 테두리.
- `participants-filter-*`: 필터 패널의 "질문 고르기" 선택 칸이 40px·둥글기 8, 390px에서도 패널 안에 들어간다.
- 컨트롤 크기 통일(데스크톱 40·손가락 화면 48·둥글기 8): `event-new-*`, `event-settings-*`, `org-*`(입력 칸 43/4 → 40/8, 390에서 48), `participant-new-*`(50/12 → 데스크톱 40·390 48), `apply-*`(50/12 → 48/8), `field-*`(검색 칸·QR 52 → 48, 필터 칩 390에서 40 → 32), `notice-new-*`·`schedule-item-*`(데스크톱 48 버튼·칸 → 40, 390에서 48), `participants-*`(상태 칩 36 → 32, 390 검색 칸 48). 전후 실측 표는 [audit.md](audit.md).
- 시트 툴바(`participants-*-m`): 30px로 되돌려 main과 같다. main에서도 390px에서 3줄(103px)이다.

## 잰 값 (measure.mjs, 목업, 19개 화면 × 1440·390)

공용 `Button`·`IconButton`·`Select`의 높이·둥글기 조합:

| | 전 | 후 |
| --- | --- | --- |
| `Button` 높이 | 35 · 40 · 43 · 48 | 32 · 40 · 48 |
| `Select` (화면 덮어쓰기 포함) 둥글기 | 6 · 8 · 12 | 8 · 12(행사 만들기 바깥 상자 안) |

입력 칸·선택 칸·칩의 기본 테두리(같은 스크립트, 포커스 없는 상태): 후에는 모두 `#C9D3D6`(border/field)이고, 꺼진 체크박스·라디오는 `#9FB0B4`(border/field-hover), 선택된 칩·체크박스는 accent다.

`after/zoom/`: 꺼진 체크박스(흰 카드·캔버스 바탕·다크)와 /apply 라디오를 확대한 것, 꺼진 스위치 라이트·다크. `#C9D3D6`으로는 흰 바탕에서 상자가 흐려져 한 단계 진한 `#9FB0B4`를 썼다.

후 측정에서 글자가 넘치거나 두 줄로 꺾인 버튼, 가로로 밀리는 화면은 없었다(아이콘 버튼의 터치 영역 `::after`가 잡힌 것은 제외).

## 다시 찍기

```sh
cd frontend && VITE_API_MOCK=1 corepack pnpm dev --port 5173
node docs/captures/913-button-unify/shots.mjs http://localhost:5173 docs/captures/913-button-unify/after
DARK=1 node docs/captures/913-button-unify/shots.mjs http://localhost:5173 docs/captures/913-button-unify/after
node docs/captures/913-button-unify/measure.mjs http://localhost:5173
```
