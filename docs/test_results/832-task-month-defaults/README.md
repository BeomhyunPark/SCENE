# 준비 업무: 월 보기 기본, 기간 업무 완료 표시, 삭제 후 복귀 (#832)

| 구분 | 결과 |
| --- | --- |
| 문서 | 이 파일 |
| 자동 테스트 | `EventTasks.test.tsx` "opens on the month…", "keeps the month and the month being viewed after deleting an undated task", "strikes a finished task on every day of its period" |
| 실제 클릭 | 로컬 Vite + `VITE_API_MOCK=1`, Playwright, 1440. 고치기 전(`before-*`)과 후(`after-*`) |
| 서버 검증 | 해당 없음(프런트엔드만 바뀜) |

- `01-first-visit`: 처음 들어오면 월이 보이고 탭 순서는 월 / 목록. 목록은 `?view=list`.
- `02-done-period`: 기간 업무를 완료하면 모든 날짜 칸에 취소선이 이어진다.
- `03-next-month` → `04-after-delete`: 다음 달에서 날짜 없는 업무를 삭제해도 월 보기와 보던 달이 남는다(전: 목록 탭으로 돌아감).
