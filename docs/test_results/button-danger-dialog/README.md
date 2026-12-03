# #564 위험 동작과 확인 창 버튼

목업 서버(`VITE_API_MOCK=1 pnpm dev`)에서 `shots.cjs`로 자동으로 열고 눌러 찍은 기록이다. 전은 main(5c3cbe8), 후는 `claude/button-danger-dialog`. 실서버 검증은 하지 않았다.

- `node shots.cjs . before 5174`, `node shots.cjs . after 5173` → `before-*.png`, `after-*.png` (1440 운영, 390 현장·가입 대기, deviceScaleFactor 2)
- 목업 행사에 신청 3명, 체크인 1명, Staff 운영자 1명, 업무·공지 초안·일정 하나씩을 심고 Owner로 들어간다.

| 캡처 | 전 | 후 |
| --- | --- | --- |
| `task-entry` / `task-dialog` | 업무 취소·삭제가 파란 글자, 창 닫기가 파란 글자 | 빨간 글자, 창 닫기가 테두리 버튼 |
| `withdraw-entry` / `withdraw-dialog` | 서랍의 신청 취소가 파란 글자 | 빨간 글자 |
| `pin-entry` / `pin-confirm` | 6자리 초기화가 파란 글자, 초기화 확정이 primary | 빨간 글자, 초기화 확정이 빨간 채움 |
| `drawer-unsaved-dialog` | 저장하지 않고 닫기가 primary | 빨간 채움 |
| `address-dialog` | 닫기 하나가 primary | 테두리 버튼 |
| `event-settings-entry` / `space-settings-entry` | 행사 종료·조직에서 나가기가 빨간 채움 | 빨간 테두리(최종 확인 화면은 빨간 채움 그대로) |
| `notice-delete-dialog` / `operator-remove-dialog` / `operator-add-dialog` | 하단 48 | 하단 40 |
| `schedule-entry` / `schedule-delete-dialog` | 창 닫기 파란 글자, 지우기만 테두리, 지우고 바로 공개 primary | 창 닫기 테두리, 지우기만 테두리, 지우고 바로 공개 빨간 채움(빨간 버튼 하나) |
| `390-field-entry` / `390-field-dialog` | 체크인 취소가 파란 글자 | 빨간 글자, 창 하단은 48 그대로 |
| `390-join-pending-entry` / `390-join-pending-confirm` | 요청 취소가 파란 글자, 확정이 primary | 빨간 글자, 확정이 빨간 채움 |

검증: `pnpm typecheck && pnpm lint && pnpm test` 통과 (110 파일, 857 테스트).
