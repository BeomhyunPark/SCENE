# #695 취소한 업무 상세 읽기 전용

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 문서 | 이슈 본문·AGENTS.md 기준 확인 | 완료 |
| 단위 테스트 | `TaskDetail.test.tsx` 15건 (신규 1건: 취소 뒤 읽기 전용) | 통과 |
| 서버 검증 | `TaskCommandHttpIT` 17건(신규 1건), `TaskProgressHttpIT` 13건, spotlessApply | 통과 |
| 실제 클릭 | 로컬 목업(VITE_API_MOCK=1)에서 취소 확인 창 → "업무 취소" 클릭 | 취소 뒤 "업무 취소" 버튼·제목·담당자·날짜 칸이 사라지고 "업무 삭제"만 남음 |

캡처: `1-before-cancel.png`(취소 전), `2-cancelled-readonly.png`(취소 후)
