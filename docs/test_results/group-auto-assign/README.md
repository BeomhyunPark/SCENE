# 조 자동 편성 확인 기록 (DEC-100, #627)

- 날짜: 2026-12-04, 클라우드 세션. 브랜치 `feat/group-auto-assign`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([shots.mjs](shots.mjs), [click-log.txt](click-log.txt)). 200명·16조(`?mockGroups=200&mockGroupCount=16`). mock은 AI를 부르지 않고 서버의 코드 분배와 같은 방식으로 나눈다.
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(키 없음). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-100, 제품 정의 §5.5 메모, 로드맵 7절, DEC-066·DEC-072 Follow-up, api.md "조 자동 편성", home-server.md | `scripts/check_docs.py` 통과 |
| 서버 | `GroupAutoAssignTest` 7, `DistributionTest` 4, `AnthropicAssignModelTest` 1, `ArchitectureTest`, `check -x test`(spotless 등) | 통과. Testcontainers IT는 이 세션에 Docker가 없어 돌리지 않았다(CI에서 확인) |
| 화면 테스트 | `groupAutoAssign.test.ts` 2건 | typecheck·lint 통과, 129파일 991개 통과(새 2건 포함) |
| mock 클릭 | 아래 표 | 통과, 390·1440 가로 넘침 없음 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-leader-missing.png` | 16조 중 15조만 조장. "자동 편성" 비활성 + "조마다 조장을 먼저 정해 주세요." |
| `*-02-ready.png` | 16조 모두 조장. 버튼 활성, 안내 없음 |
| `*-03-assigned.png`, `*-03-assigned-full.png` | 누른 뒤 "184명을 조에 나눴어요. 고친 뒤 공개해 주세요.", 배정 200 · 미배정 0, 조마다 13명·남 6·여 6. 공개는 하지 않음("아직 공개하지 않은 변경") |

시험으로만 확인한 것: AI에 이름·전화·실제 또래 글자·participantId·조 이름이 가지 않음, 없는 번호·중복·누락 결과를 버리고 코드 분배, 한쪽으로 몰린 결과의 인원 보정, 키 없음·하루 상한이면 모델을 부르지 않음, 편성판 버전이 다르면 409, 로그에 이름 없음.
