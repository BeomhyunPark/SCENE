# 일정표 붙여넣기 확인 기록 (DEC-104, #621)

- 날짜: 2026-12-04, 클라우드 세션. 브랜치 `feat/schedule-paste`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([paste-shots.mjs](paste-shots.mjs), [click-log.txt](click-log.txt)). mock은 AI를 부르지 않고 "N일차" 머리줄과 "HH:mm~HH:mm 제목 (장소)" 줄을 규칙으로 읽는다. 행사 기간 2027-02-26 ~ 02-28, 식사·집회 자동 항목 7개(DEC-090)가 미리 있다.
- **실제 Claude API 호출·실제 서버 클릭·운영 서버 확인은 하지 않았다**(이 세션에는 키가 없다). 서버는 가짜 모델로 시험했다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 | DEC-104, DEC-066 Follow-up 한 줄, 로드맵 C9, api.md "일정표 붙여넣기"·batch, home-server.md §5 | `scripts/check_docs.py` 통과 |
| 서버 단위 | `PasteRowsTest` 7(한글 문서·카톡·엑셀 표기 섞임, 기간 밖, 끝≤시작, 형식 오류), `AnthropicPasteModelTest` 1 | 로컬 통과 |
| 서버 HTTP | `SchedulePasteHttpIT` 5(보내는 것·연락처 가림·권한·상한·실패·로그에 글 없음·batch 전부 아니면 없음) | Docker가 없어 로컬에서 못 돌림 → CI에서 확인 |
| 화면 테스트 | `SchedulePaste.test.tsx` 5건 | typecheck·lint 통과, 전체 129파일 994개 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-01-board.png` | 일정표 머리의 "+ 일정 추가 · 붙여넣기 · 공개" |
| `*-02-pasted.png` | 한글 문서에서 복사한 듯한 일정표(시각 표기 섞임, 4일차·밤 넘김 오류, 연락처 줄 포함)를 붙여 넣은 모습 |
| `*-03-table.png` | 표 16줄. 식사·집회 8줄은 "이미 있음 · 18:00 저녁"으로 빠져 있고, "22:30~21:00 조별 나눔"은 "끝 시각이 시작보다 늦어야 해요", "4일차 해산"은 "행사 기간 밖이에요"로 넣을 수 없다. "작업본에 추가 7건", 가로 넘침 없음 |
| `*-04-fixed.png` | 해산을 3일차로 고치면 저절로 체크되고 "작업본에 추가 8건" |
| `*-05-added.png` | 일정표로 돌아와 "일정 8건을 작업본에 더했어요. 공개해야 참가자에게 보여요.", 작업본 7 → 15, 공개 없음 |
| `*-06-failed.png` | 실패: 글 그대로, "표로 만들지 못했어요. 붙여 넣은 글은 그대로예요." 한 줄 |

화면 테스트로만 확인한 것: 키가 없으면(`available: false`) "붙여넣기"가 없다.
알아 둘 것: 일정표는 돌아오면 시간표 쪽으로 스스로 스크롤한다(항목 저장 뒤와 같은 기존 동작). `05-added`는 위로 올려 찍었다.

## 사진 올리기 (#884, DEC-104 Follow-up 2026-12-09)

- 날짜: 2026-12-09, 클라우드 세션. 브랜치 `feat/884-schedule-paste-photos`
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([photo-shots.mjs](photo-shots.mjs), [photo-click-log.txt](photo-click-log.txt)). 사진은 인쇄된 일차별 일정표를 2,400×1,800 PNG로 찍은 듯 만든 것([sample-photo-1~3](sample-photo-1.png)). mock은 사진을 읽지 않고 "N번째 사진 = N일차" 고정 일정표로 답한다. 줄이기(캔버스 → JPEG)는 실제 Chromium에서 돌았다.
- **실제 Claude API로 사진을 읽는 확인·실제 휴대폰(카메라·HEIC) 확인·nginx 설정 확인은 하지 않았다.** 홈서버 키로 남는다.

| 구분 | 무엇 | 결과 |
|---|---|---|
| 서버 단위 | `AnthropicPasteModelTest` +1(사진이 글보다 먼저 base64 image 블록, 요청을 찍어도 사진 데이터 없음) | 로컬 통과 |
| 서버 HTTP | `SchedulePasteHttpIT` +2(사진만·글+사진, 글만 가림, 로그에 장수·바이트만 / 형식·첫 바이트·base64·빈 값·6장·3MB 초과는 `400 images`, 모델·상한 안 씀) | 로컬 PostgreSQL 16으로 7건 모두 통과(Testcontainers 대신 이번 실행에만 바꿔 끼움, 커밋 안 함) |
| 화면 테스트 | `SchedulePaste.test.tsx` +3(사진 고르기·빼기·보낸 본문, 5장 상한·못 읽는 파일, 긴 변 계산) | typecheck·lint 통과, 전체 159파일 1,229개 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-07-photo-empty.png` | 글 칸 아래 "사진 고르기" 하나. 설명 문단 없음 |
| `*-08-photos.png` | 사진 3장 썸네일(64px)과 빼기(×), 가로 넘침 없음 |
| `*-09-photo-table.png` | 셋째 사진을 빼고 2장으로 "표로 만들기": 보낸 것은 `image/jpeg 1568x1176` 약 90KB 두 장(원본 2,400×1,800 PNG), 표 6줄, 기존 "19:30 집회"와 겹친 줄은 "이미 있음"으로 빠짐, "작업본에 추가 5건" |

"글 고치기"로 돌아가면 고른 사진 2장이 그대로다(click log).
