# #732 뒤늦은 저장 덮어쓰기 — 두 운영자 실제 클릭

- 로컬: backend `local` 프로필(PostgreSQL 16) + `vite preview`(main 빌드 / 이 브랜치 빌드), Playwright 브라우저 두 개(A=Local owner, B=Local manager).
- 순서(화면마다): B가 고치기를 열고 입력 → A가 같은 것을 고쳐 저장 → B는 30초 기다린 뒤 탭을 떠났다 돌아옴 → B 저장. 스크립트: [two-operators.cjs](two-operators.cjs)
- 탭 전환: 헤드리스 Chromium(및 창 관리자 없는 Xvfb)은 탭을 실제로 숨기지 않는다. 그래서 브라우저가 탭 전환 때 하는 것(visibilityState hidden → visible, `visibilitychange`)을 페이지에 그대로 일으켰다. 이것이 TanStack Query의 창 포커스 다시 읽기를 부른다.
- 대조: 탭 전환 없이 30초만 기다리면 main에서도 재현되지 않는다(네 화면 모두 주기 다시 읽기가 없음) — [control-main-no-tab-return-log.txt](control-main-no-tab-return-log.txt)

| 화면 | main (`before-*`) | 이 브랜치 (`after-*`) |
|---|---|---|
| 회고 | "저장했어요.", 서버 v2 = B의 글 (A의 회고 사라짐) | "다른 운영자가 먼저 저장했어요…", 서버 v1 = A의 글 |
| 운영 메모 | 안내 없음, 서버 v2 = B의 메모 | "다른 운영자가 이 메모를 먼저 고쳤어요…" + 최신 메모, 서버 v1 |
| 방 고치기 | "301호 (큰방)을 고쳤어요.", 정원 4 → 6으로 되돌아감 | "먼저 고쳐서 저장하지 않았어요…", 입력이 최신(정원 4)으로 다시 채워짐 |
| 조 이름 | "이름을 …새벽조로 바꿨어요.", A의 "아침조" 사라짐 | "먼저 바꿔서 저장하지 않았어요…", 서버 "아침조" 유지 |

로그: [before-log.txt](before-log.txt), [after-log.txt](after-log.txt)
