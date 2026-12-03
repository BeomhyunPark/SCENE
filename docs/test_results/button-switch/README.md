# 켜짐/꺼짐 설정 스위치 (#563)

목 서버(`VITE_API_MOCK=1`) 위 실제 화면 캡처. 1440·390 두 폭, `before-*`는 main(5c3cbe8), `after-*`는 이 브랜치.

```
cd frontend && VITE_API_MOCK=1 pnpm exec vite --port 5199
node docs/test_results/button-switch/switch-shots.mjs http://localhost:5199 docs/test_results/button-switch/shots after
```

저장 중 화면은 스크립트가 PATCH/PUT 응답을 잠시 붙잡아 찍었다(서버 동작은 그대로).

| 화면 | 켜짐 | 저장 중 | 꺼짐 | 켤 수 없음 |
| --- | --- | --- | --- | --- |
| 신청 수정 받기 | `edits-on` | `edits-saving` | `edits-off` | `edits-cannot-open` (시작 전 행사) |
| 조원 명단 공개 | `roster-on` | `roster-saving` | `roster-off` | 권한 없음·보관 행사는 스위치 없음(그대로) |
| 질문 줄: 또래 "사용" | — | `question-toggle-on` (켜는 중 저장 상태, 파일 이름과 다름) | `question-toggle-off` | — |
| 질문 줄: 직접 만든 질문 "사용"(신청 뒤 숨기기) | `question-shown` | `question-saving` | `question-hidden` | — |

전·후를 나란히 놓은 비교 이미지는 `compare/` (edits·roster·questions × 390·1440).

## 고른 형태
- 설정 한 줄(수정 받기, 명단 공개): 스위치. 제목이 이름이고(`aria-labelledby`), 저장이 끝나야 움직인다. 저장 중에는 손잡이가 돌고 누름을 무시한다. 시작 전 행사는 꺼진 채 흐리게, 안내 문구는 그대로.
- 질문 줄(자동 질문·또래 켜기/끄기, 신청이 들어온 뒤 직접 만든 질문의 숨기기): 같은 스위치의 작은 크기 + "사용" 글자로 통일(사용자 결정, 2026-12-03). 켜짐 = 참가자 신청서에 나옴. 꺼진 줄에는 지금처럼 "꺼짐"/"숨김" 칩이 함께 보인다. 처음에는 숨기기를 눈 아이콘 토글로 나눴다가 통일했다.

- 스위치 옆 굵은 상태 글자("받는 중"/"받지 않음", "보여 줌"/"보여 주지 않음")는 뺐다(사용자 결정, 2026-12-03). 상태는 스위치가, 뜻은 그 아래 한 줄 설명이 말한다. 권한이 없어 스위치가 없는 운영자도 설명 줄로 상태를 안다.

- 질문 줄 정렬(사용자 결정, 2026-12-03): 모든 줄에 위로·아래로·수정·사용을 같은 자리에 둔다. 그 줄에서 안 되는 것은 숨기지 않고 비활성으로 둔다 — 첫 줄 위로, 마지막 줄 아래로, 이름·전화의 사용(늘 받음, 켜진 채 비활성), 신청 전 직접 만든 질문의 사용(이때는 숨기기 대신 삭제). #498의 "못 쓰는 버튼은 숨긴다"를 이 줄에서는 바꿨다. 전체 목록 비교: `question-list`, `compare/list-*`.

## 검증
- `pnpm lint`, `pnpm typecheck`, `pnpm test` 통과
- 캡처: 저장된 목 화면에서 실제 클릭 (서버 검증 아님)
