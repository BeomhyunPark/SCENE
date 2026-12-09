# #844 참가 현황 '수정됨'을 운영자별로 읽음 처리

2026-12-09. 검증 수준을 나눠 적는다.

## 화면 캡처 (MSW 목, 서버 아님)

`VITE_API_MOCK=1` Vite에서 `capture.cjs`로 실제 클릭했다. 데모 명단 8명 중 2명(89 이예린, 92 정유나)이 신청을 고친 상태로 시작한다.

| 단계 | 캡처 | 결과 |
| --- | --- | --- |
| 1. 처음 | `01-table-before.png` | 이름 옆 "수정됨" 2개, 칩 "수정됨 2" |
| 2. 이예린 신청 상세 열기 | `02-detail-opened.png` | 상세가 열린다 |
| 3. 목록으로 돌아옴 | `03-table-after-open.png` | 이예린의 "수정됨"이 사라지고 칩 "수정됨 1" |
| 4. 이예린이 다시 고친 뒤 목록 | `04-table-after-reedit.png` | 이예린 "수정됨"이 다시 보이고 칩 "수정됨 2" |

## 서버 검증 (로컬 PostgreSQL 16, 통합 테스트)

`ApplicationTableHttpIT.eachOperatorSeesEditedUntilTheyOpenTheDetailAndAgainAfterTheNextEdit`:
상세 조회 전 `seenRevision` 0 → 조회 뒤 2, 다른 운영자는 0, 옛 revision을 열어도 2 유지, revision 3이 되면 2로 남아 다시 "수정됨", 보관된 행사에서도 기록됨.

Docker가 없는 환경이라 Testcontainers 대신 로컬 PostgreSQL 16을 임시로 연결해 돌렸다(그 설정은 커밋하지 않음). 홈서버(PostgreSQL 17)에서의 실제 배포 확인은 아직이다.
