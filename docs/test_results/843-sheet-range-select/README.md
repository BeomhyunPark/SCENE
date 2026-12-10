# 참가현황 표 셀 범위 선택 (#843)

- 대상: 운영자 참가현황 표(`SheetGrid`), 목업 서버(`VITE_API_MOCK=1 pnpm dev`) 위 Playwright 실제 마우스·키보드, 1440×900, deviceScaleFactor 2.
- 실행: `node shots.mjs .` → 결과는 `result.txt`.

| 캡처 | 확인한 것 |
| --- | --- |
| `1-drag-range.png` | B2에서 D5까지 드래그 → 4행×3열 배경 + 바깥 테두리, 글자 하이라이트 없음 |
| `2-copied.tsv` | 그 범위에서 Ctrl+C → 탭 구분 4줄×3칸 (엑셀·구글시트에 그대로 붙음) |
| `3-shift-arrow.png` | B2 클릭 뒤 Shift+↓↓→ → B2:C4 |
| `4-editor-text-select.png` | 편집 중인 칸 안에서 드래그하면 글자가 선택됨 |

Shift+클릭(4행×3열), 단일 클릭으로 범위 해제는 `result.txt`에 기록했다. 실제 엑셀·구글시트에 붙여 넣는 것은 사용자가 확인한다.
