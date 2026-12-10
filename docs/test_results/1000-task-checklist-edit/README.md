# 체크리스트 편집 확인 기록 (#998, #999, #1000)

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 문서 | DEC-062 Follow-up(2026-12-10), api.md 업무 "체크 항목 추가·이름 변경·삭제" | 반영 |
| 서버 IT | `TaskProgressHttpIT` 18건(새 5건: 담당자 편집·version, 마지막 항목 삭제 뒤 자동 완료 없음, 권한, 완료·취소·보관 잠금, 라벨·20개 검사), `TaskCommandHttpIT`, `TaskAssigneesHttpIT`, `EventCopyHttpIT` | 통과. Docker가 없는 세션이라 로컬 PostgreSQL 16에 연결해 돌렸다(테스트 지원 파일은 되돌림). `TaskAssigneesMigrationIT`는 자체 컨테이너가 필요해 이 세션에서 못 돌렸다 |
| 프론트 vitest | 전체 183파일 1389건(새: `TaskCreateDrawer.test.tsx` 3건, `TaskDetail.test.tsx` 6건) | 통과 |
| 목업 캡처 | `node shots.mjs http://localhost:5179 ../../captures/1000-task-checklist-edit` (VITE_API_MOCK=1), 1440·390 | [docs/captures/1000-task-checklist-edit](../../captures/1000-task-checklist-edit) |
| 실제 서버 | 운영 서버에서 항목 추가·이름·삭제 | 사용자 확인 남음 (Review) |

Figma: P07-D02 264:26418 "체크리스트" 줄과 "+ 체크리스트 추가", P07-D01 264:26306 항목별 ⋮와 "+ 항목 추가". ⋮는 기존 `RowMenu`를 쓴다. 업무 추가 창의 빈 네모는 Figma대로 둔 모양이고 누를 수 없다(새 항목은 체크 안 된 채로 만들어진다).
