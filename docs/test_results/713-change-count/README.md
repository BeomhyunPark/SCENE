# #713 행사 홈 "변경 요청"을 알림 줄 수와 같게 센다

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 문서 확인 | 이슈 본문, `EventHome.tsx`의 합산(`item.count` 합)과 `EventNotifications.tsx`의 줄·" · N번" 표시 비교 | 원인 확인 |
| 단위 테스트 | `EventHome.test.tsx` "counts 변경 요청 in 알림 lines…" — 한 신청을 두 번 고치면 홈이 "1건 · 미확인 1". 수정 전 실패, 수정 후 통과. `EventHome`·`EventNotifications` 테스트 통과 | 통과 |
| 실제 클릭 | 로컬 에뮬(`VITE_API_MOCK=1` + `vite`), 1280×800. 로그인 → 행사 목록 → 행사 홈 → "변경 요청" 칸 → 알림 화면을 눌러 이동(`shots.mjs`) | 수정 전 홈 "2건 미확인 2" / 알림 1줄, 수정 후 홈 "1건 미확인 1" / 알림 1줄 |
| 서버 검증 | 하지 않음. 백엔드는 바꾸지 않았고 목록 응답(`count`, `readAt`)을 그대로 쓴다 | 해당 없음 |

캡처: `before-1-home`·`before-2-notifications`(수정 전), `after-1-home`·`after-2-notifications`(수정 후)
