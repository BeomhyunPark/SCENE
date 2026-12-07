# #710 일정표 "하루 보기" 기억

- 실행: `VITE_API_MOCK=1 pnpm exec vite --port 5199` 뒤 `node click.mjs . after` (수정 전 비교는 `before`)
- 실제 클릭(로컬 목업, PC 1440): 하루 보기 → 3일차 → 일정 추가 → 뒤로
  - 수정 전: 주소 `?day=3`은 남지만 "행사 전체"로 돌아감 (`before-4-back.png`)
  - 수정 후: "하루 보기"와 3일차 유지 (`after-4-back.png`)
- 서버 검증: 해당 없음(화면 상태만 바뀜, 백엔드 변경 없음)
