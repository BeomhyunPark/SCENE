# 행사 목록을 묶인 목록으로 (#788)

- 날짜: 2026-12-08, 클라우드 세션. 브랜치 `claude/event-list-as-list`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2 ([list-shots.mjs](list-shots.mjs), [after-log.txt](after-log.txt)). 실제 클릭·서버 확인은 하지 않았다.
- 테스트 1101건, lint, typecheck, build 통과.

| 캡처 (390 / 1440) | 내용 |
|---|---|
| `*-1-before.png` | 전: 카드가 따로 떠 있고 한 줄/두 줄 행이 섞여 키가 들쭉날쭉(390: 68·52px), 종료 행사는 별도 회색 카드 |
| `*-2-candidate-A-placeholder.png` | 후보 A: 날짜·장소가 없으면 흐린 "날짜·장소 미정"을 넣음 |
| `*-3-candidate-B-centered.png` | 후보 B: 아무것도 넣지 않고 이름만 세로 가운데 정렬 (**선택**) |
| `*-4-after.png` | 후: 후보 B 적용 결과 |

**고른 안: B.** 높이가 같고 정렬이 깨끗한 점은 둘 다 같다. A는 행마다 같은 말이 반복되어 화면이 시끄럽고, 비어 있음은 B만으로도 충분히 읽힌다. (AGENTS.md "화면에 말은 최소로")

확인한 것: 모든 행 높이 같음(390: 64px, 1440: 52px), 상태 뱃지·화살표 같은 자리, 종료된 행사는 "종료된 행사" 작은 제목 아래 두 번째 묶인 목록, 가로 넘침 없음. 새 색·토큰 없이 기존 `--color-border-default`·`--color-bg-surface`를 썼다.
