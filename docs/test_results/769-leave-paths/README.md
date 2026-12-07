# #769 조직에서 나가기 화면의 취소·조직 찾기 길

- 확인 방법: 로컬 `VITE_API_MOCK=1` 개발 서버에서 Playwright로 실제 클릭(1280·390). 나가기 미리보기·나가기 목 응답은 확인용으로만 임시로 붙였고 저장소에는 없다.
- 수정 전(`before-*`) → 수정 후(`after-*`)
  1. 일반 확인 화면 "취소": `/events` → `/organization`(조직 › 정보). 캡처 `*-confirm-*`, `*-cancel-*`
  2. "이 조직의 멤버가 아니에요": "조직 찾기"(`/find-organization`) 버튼 → "행사 목록"(`/events`) 버튼. 캡처 `*-nonmember-*`
  3. 행사를 하나도 남기지 않고 나가기: `/find-organization`으로 이동 → "나갔어요" + "행사 목록". 캡처 `*-leave-all-*`
- 단위 테스트: `SpaceLeave.test.tsx` 15개(고치기 전 5건 실패 → 고친 뒤 통과)
- 서버 검증: 없음(프런트 이동만 바뀜)
