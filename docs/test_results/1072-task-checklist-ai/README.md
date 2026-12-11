# AI 체크리스트 추천 확인 기록 (#1072)

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 결정 | A안(제목·설명·이미 있는 항목, 연락처 가림), 업무 상세에만 (사용자 2026-12-10). DEC-100 Follow-up, api.md `checklist-suggest` | 반영 |
| 서버 | `ChecklistSuggestHttpIT` 3건(보내는 것·거르기·권한·막힌 업무는 모델을 부르지 않음·상한·실패), `AnthropicChecklistSuggestModelTest` 2건, `TaskSuggestOffHttpIT`(키 없으면 404), 기존 `TaskSuggestHttpIT`·`AiCreditsHttpIT`·`TaskProgressHttpIT` | 통과 (로컬 PostgreSQL 16, Docker 없음) |
| 프론트 | vitest 전체 193파일 1470건(새 5건) | 통과 |
| 목업 캡처 | `node shots.mjs http://localhost:5179 ../../captures/1072-task-checklist-ai`, 1440·390 | 목업은 고정 목록을 돌려준다 |
| 실제 키 | 한국어 결과 품질, 실제 호출 | 확인 못 함 (키 없음, 사용자 몫) |
