# 참가현황 자유 시트 탭 (#855)

- main의 #858(목록/스프레드시트 아이콘 탭·Status)·#849를 병합한 뒤 다시 찍었다.
- 대상: 운영자 참가현황 스프레드시트 하단 탭 줄(`SheetTabs`)과 자유 탭(`SheetGrid` free 모드), 목업 서버(`VITE_API_MOCK=1 pnpm dev`) 위 Playwright 실제 마우스·키보드, 1440×900, deviceScaleFactor 2.
- 실행: frontend 폴더에서 `node ../docs/test_results/855-sheet-tabs/shots.mjs ../docs/test_results/855-sheet-tabs` → `result.txt`. 비교 이미지는 `compare.mjs`.
- 디자인: SCENE Design System에 시트 하단 탭 패턴은 없다(32 DATA WORKBENCH·31 STRUCTURE 확인). 30 NAVIGATION의 `Tabs`(52:21)·`Tab / Item`(52:20)을 따랐다 — 40px, 14px Medium, 항목 간격 20px, 선택 탭 2px 밑줄. `figma-tabs-52-21.png`는 Figma 렌더.

| 캡처 | 확인한 것 |
| --- | --- |
| `1-roster-with-tab-bar.png` | 참가자 탭(기존 명단 시트) 아래 탭 줄: `+`, `참가자`(선택) |
| `2-free-tab-formulas.png` | `+`로 만든 탭을 `차량 배정`으로 바꾸고 입력. `=COUNTA(참가자!A:A)` → 30, `=SUM(B2:B3)-B4` → -9, 없는 탭 → `#REF!`. 머리글은 글자만, 합계 줄 없음 |
| `2b-free-tab-range.png` | 자유 탭에서도 A2→B4 드래그로 3행×2열 선택(글자 하이라이트 없음), Ctrl+C → 탭 구분 3줄 (#843·#849) |
| `3-tab-bar-free-active.png` | 자유 탭이 열린 탭 줄(선택 탭에 ▾ 메뉴) |
| `4-tab-menu.png` | 탭 메뉴: 이름 바꾸기·왼쪽/오른쪽으로 옮기기·삭제 (첫 자유 탭이라 왼쪽은 비활성) |
| `5-delete-confirm.png` | 삭제 확인 대화상자 |
| `6-ref-after-delete.png` | 참가자 탭 운영 행의 `='차량 배정'!B2+'차량 배정'!B3`(21)이 탭 삭제 뒤 `#REF!` |
| `7-figma-compare.png` | Figma Tabs(52:21)와 구현 탭 줄 나란히 |

남은 확인: 실제 서버(홈 서버)에서의 클릭, 탭 끌어 옮기기(메뉴로는 검증), 휴대폰 폭.
