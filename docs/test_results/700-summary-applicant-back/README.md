# #700 신청 집계에서 연 신청 내용의 뒤로 화살표가 신청 집계로 돌아온다 — 확인 기록

- 날짜: 2026-12-07, 클라우드 세션
- 브랜치: `fix/700-summary-applicant-back`
- 원인: `EventApplicationSummary`의 이름 링크(`PersonLink`)가 `<Link>`를 직접 써서 "어느 화면에서 왔는지"(`state.from`)를 넘기지 않았다. 신청 상세는 `from`이 없으면 참가 현황 목록으로 돌아간다.
- 고침: `PersonLink`가 다른 화면과 같은 `ApplicantLink`를 쓴다. 쓰지 않게 된 `eventId` 전달만 걷어 냈다. 글자 모양(`app-summary__person`)은 그대로다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | 이 기록 | 작성 |
| 화면 검증(테스트) | 새 테스트 1개(`EventApplicationSummary.test.tsx`, 이름을 눌러 연 뒤 화살표). 수정 전 실패, 수정 뒤 통과. `pnpm typecheck`·`lint`·전체 `vitest`(138 파일 1059개) | 통과 |
| 서버 검증 | backend는 바꾸지 않았다(spotlessApply 대상 없음) | 해당 없음 |
| 실제 클릭 | Vite `VITE_API_MOCK=1`(브라우저 목업 서버) + Playwright. 카풀 제공의 "95 나래" → 신청 내용 → 왼쪽 위 화살표 | 데스크톱 1440·휴대폰 390 모두 신청 집계로 돌아옴 |
| 실제 서버 클릭 | 하지 않았다 | 사용자 확인 필요 |

캡처: `1440-1-summary`, `1440-2-detail`, `1440-3-back-to-summary`, `390-…` 같은 순서, `1440-1b-rides-card`(이름 링크 모양, 수정 전과 같음: 글자색·굵기 동일).
