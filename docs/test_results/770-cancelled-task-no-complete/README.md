# #770 취소한 업무 상세에서 "업무 완료" 버튼 숨김

2026-12-07. 로컬 MSW 에뮬(`VITE_API_MOCK=1`)에서 실제로 "업무 취소"를 눌러 취소한 뒤 상세를 캡처했다. `shots.mjs`가 재현 스크립트다.

| | PC 1440 | 휴대폰 390 |
|---|---|---|
| 전 | `before-2-cancelled-1440.png` | `before-2-cancelled-390.png` |
| 후 | `after-2-cancelled-1440.png` | `after-2-cancelled-390.png` |

`*-1-active-*`는 취소 전(진행 중) 상세로, 후에도 "업무 완료"가 그대로 보인다.

취소한 업무를 다시 진행하는 기능은 없다(백엔드는 취소 업무의 변경을 모두 `TASK_CANCELLED`로 거절). 그래서 버튼이 필요한 경우가 아니다.
