# 화면만 옮기는 버튼을 링크로 (#559)

2026-12-03, `VITE_API_MOCK=1 pnpm dev` 목업 서버에서 `node shots.mjs <app> . <before|after>`로 찍었다. before는 `main`(5c3cbe8), after는 `claude/button-nav-link`.
저장된 화면 캡처이며 실제 서버 검증은 아니다. 조직 나가기 화면은 목업에 미리보기 API가 없어서 그 페이지에서만 "마지막 Owner" 답을 붙였다.

뒤로 가기는 머리 제목 왼쪽의 화살표 하나(`BackLink`)로 합쳤다. 어디로 가는지는 화면 낭독기와 마우스를 올렸을 때 보이는 이름으로 알린다.

| 화면 | 바뀐 것 |
| --- | --- |
| `task-missing-1280`, `task-missing-390` | 전체 폭 "목록으로" 버튼 → 머리 화살표(업무 목록). 안내도 다른 상태 화면과 같은 여백으로 |
| `create-member-1280` | "행사 목록으로" 버튼 → 머리 화살표(행사 목록) |
| `space-leave-1280` | 나가기가 막혔을 때 "돌아가기" 버튼 → 머리 화살표(행사 목록) |
| `invite-unusable-1280`, `invite-unusable-390` | "돌아가기" 버튼 → 머리 SCENE 왼쪽 화살표(처음 화면, 누르면 초대 토큰을 지움) |
| `event-home-1280`, `tasks-list-1280`, `participation-empty-1280` | 기존 머리 화살표가 공용 `BackLink`가 됨(화살표 선이 몇 픽셀 다름). "행사 설정"·업무 행·안내 카드는 모양 그대로 실제 링크 |
| `event-list-1280` | 행사 행이 실제 링크가 됨. 전·후 픽셀이 같다 |
