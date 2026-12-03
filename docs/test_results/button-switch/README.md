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
| 질문 줄: 또래 "사용" | `question-toggle-on` | — | `question-toggle-off` | — |
| 질문 줄: 직접 만든 질문 숨기기 | `question-shown` | `question-saving` | `question-hidden` | — |

## 고른 형태
- 설정 한 줄(수정 받기, 명단 공개): 스위치. 제목이 이름이고(`aria-labelledby`), 저장이 끝나야 움직인다. 저장 중에는 손잡이가 돌고 누름을 무시한다. 시작 전 행사는 꺼진 채 흐리게, 안내 문구는 그대로.
- 자동 질문·또래 켜기/끄기: 같은 스위치의 작은 크기 + "사용" 글자. "질문을 쓸지"라는 설정이라 스위치가 맞다.
- 직접 만든 질문의 숨기기(신청이 들어온 뒤 삭제 대신): 눈 아이콘 토글(`aria-pressed`). 줄 안의 작은 동작이고, 답은 지우지 않고 참가자 화면에서만 감추는 것이라 "사용 끄기"와 구별했다. 숨긴 동안 눌린 모양 + 줄 위 "숨김" 칩.

## 검증
- `pnpm lint`, `pnpm typecheck`, `pnpm test` 통과
- 캡처: 저장된 목 화면에서 실제 클릭 (서버 검증 아님)
