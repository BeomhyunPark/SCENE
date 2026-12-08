# #834 업무 담당자 여러 명 + 지정 알림

2026-12-08. 목업(`VITE_API_MOCK=1`)에서 실제 클릭으로 찍었다. `shots.mjs`(Playwright, 1440·390, 시계 2027-01-05 서울).

| 캡처 | 확인한 것 |
|---|---|
| `list-*.png` | 목록 행에 담당자 이름이 쉼표로 이어진다. 없으면 "담당 없음" |
| `create-drawer-*.png` | 업무 만들기 서랍의 담당자: 운영자 칩을 눌러 여러 명 고른다(다시 누르면 빠짐). 만든 행에 "Local manager, Local staff" |
| `detail-*.png` | 업무 상세의 담당자 칩. 누를 때마다 바로 저장된다 |
| `event-home-*.png` | 행사 홈 업무 줄 "담당 A, B" |
| `notifications-*.png` | Local manager로 들어가 본 알림: "Local owner님이 나를 담당자로 지정했어요" · 업무 제목 · 시각. 누르면 업무 상세로 간다 |

월 달력은 막대 위에 마우스를 올리면 보이는 설명에 담당자를 더했다(캡처에는 보이지 않음).

## 검증

- 백엔드 `./gradlew check` 통과(새 `TaskAssigneesHttpIT` 7개, `TaskAssigneesMigrationIT` 1개 포함)
- 프런트엔드 `vitest run` 1140개, `eslint`, `tsc` 통과
