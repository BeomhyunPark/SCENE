# #661 신청이 닫힌 뒤 /e/코드는 들어오기 화면으로

검증을 구분해 적는다.

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 문서 확인 | DEC-095 §1(열림 = 스위치 AND 기간), 제품 결정 §공개 조회 문구 갱신 | 반영 |
| 서버 테스트 | `EntryHttpIT.theCodeFollowsThePeriodAndTheEventStatusNotOnlyTheSwitch` — 받는 중 / 스위치로 닫음 / 닫는 시각 지남 / 여는 시각 전 / 기간 안 / 종료된 행사. 수정 전에는 실패, 수정 후 통과. 기존 `EntryHttpIT`·`EntryCodeTest` 통과 | 통과 (로컬 Postgres 16, Docker 없이 임시 설정으로 실행) |
| 실제 클릭 | local 프로필 서버 + `pnpm dev`, 390×844 휴대폰 크기, 들어와 있지 않은 새 브라우저로 `/e/코드`를 열어 도착 주소와 화면을 확인(`shots.mjs`) | 6경우 모두 기대대로 |
| 확인 못 한 것 | 이미 들어와 있는 휴대폰이 참가자 홈으로 가는 동작: 이 PR은 그 코드를 건드리지 않았고 실제로 눌러 보지 않았다 | 미확인 |

캡처: `1-open`(받는 중→신청서) · `1b-inside-period`(기간 안→신청서) · `2-before-open`(여는 시각 전→"아직 신청 전이에요") · `3-closes-passed`(닫는 시각 지남→내 신청 보기) · `4-switch-off`(스위치로 닫음→내 신청 보기) · `5-ended`(종료된 행사→내 신청 보기)
