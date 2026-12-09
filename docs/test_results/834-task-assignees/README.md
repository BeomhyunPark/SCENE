# #834 업무 주 담당자 + 부담당자, 지정 알림

2026-12-09. 목업(`VITE_API_MOCK=1`)에서 실제 클릭으로 찍었다. `shots.mjs`(Playwright, 1440·390, 시계 2027-01-05 서울).

| 캡처 | 확인한 것 |
|---|---|
| `list-*.png` | 목록 행: "주 담당자 외 n명". 없으면 "담당 없음" |
| `create-drawer-*.png` | 업무 만들기 서랍: 주 담당자 선택 칸, 주 담당자를 고르면 부담당자 칩이 열린다(주 담당자는 칩에서 빠짐) |
| `detail-*.png` | 업무 상세: 주 담당자 선택 칸과 부담당자 칩. 바꿀 때마다 바로 저장 |
| `event-home-*.png` | 행사 홈 업무 줄 "담당 Local manager 외 2명" |
| `notifications-*.png` | Local manager의 알림: "Local owner님이 나를 주 담당자로 지정했어요" · 업무 제목 · 시각. 누르면 업무 상세 |
| `notifications-staff-*.png` | Local staff의 알림: 주 담당자 / 부담당자 문구가 갈린다 |

월 달력은 막대에 마우스를 올리면 보이는 설명에 "주 담당자 외 n명"을 더했다(캡처에는 보이지 않음).
`notifications-staff-390.png` 아래 탭의 배지(2)는 캡처 스크립트가 새로 고침 없이 사용자를 바꿔 생긴 이전 값이다. 실제 로그인에서는 목록과 같다.

## 검증

- 백엔드 `./gradlew check` 통과(`TaskAssigneesHttpIT` 7개, `TaskAssigneesMigrationIT` 1개 포함)
- 프런트엔드 `vitest run` 1141개, `eslint`, `tsc` 통과
