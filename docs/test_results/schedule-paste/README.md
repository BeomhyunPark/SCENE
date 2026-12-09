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
- 방법: **저장된 프로토타입(mock) 연결 검증.** `VITE_API_MOCK=1 pnpm dev` + Playwright Chromium, deviceScaleFactor 2([photo-shots.mjs](photo-shots.mjs), [photo-click-log.txt](photo-click-log.txt)). 사진은 인쇄된 일차별 일정표를 2,400×1,800 PNG로 찍은 듯 만든 것([sample-photo-1~3](sample-photo-1.png), 맨 아래 "문의: 총무 010-1234-5678"). mock은 사진을 읽지 않고 "N번째 사진 = N일차" 고정 일정표로 답한다. **줄이기·글자 읽기(Tesseract, Vite가 `/ocr/`로 직접 줌)·칠하기는 실제 Chromium에서 돌았다.**
- **보낸 사진 그대로:** [sent-photo-1.jpg](sent-photo-1.jpg)(1,568×1,176 JPEG). 번호 자리가 검은 상자다(읽기 도구가 "총무"를 번호와 붙여 읽어 함께 가렸다: 더 가리는 쪽으로 틀림).
- **실제 Claude API로 사진을 읽는 확인·실제 휴대폰(카메라·HEIC·읽기 시간·손가락으로 칠하기)·실제 카톡 캡처에서 번호를 찾는 비율·nginx 설정 확인은 하지 않았다.**

| 구분 | 무엇 | 결과 |
|---|---|---|
| 서버 단위 | `AnthropicPasteModelTest` +1(사진이 글보다 먼저 image 블록, 요청을 찍어도 사진 데이터 없음), `ContactMaskTest` +1(`strip`) | 로컬 통과 |
| 서버 HTTP | `SchedulePasteHttpIT` +2(사진만·글+사진, 사진에서 읽힌 번호·이메일은 제목·장소에서 지움·글의 번호는 되돌림, 로그에 장수·바이트만 / 형식·첫 바이트·base64·6장·3MB 초과는 `400 images`, 모델·상한 안 씀) | 로컬 PostgreSQL 16으로 7건 통과(Testcontainers 대신 이번 실행에만 바꿔 끼움, 커밋 안 함) |
| 화면 테스트 | `SchedulePaste.test.tsx` +5(고르기·빼기·칠한 사본만 보냄, 5장 상한·못 읽는 사진, 크게 보기·취소·완료, 연락처 칸 찾기 규칙, 긴 변 계산), `nginxConf.test.ts`(새 `/ocr/`에 보안 헤더) | typecheck·lint 통과, 전체 159파일 통과 |
| 빌드 | `pnpm build`가 `dist/ocr/tesseract-6.0.1/`에 일꾼 112KB·코어 3.8MB×2(SIMD 있음/없음)·영어 2.9MB를 복사 | 통과 |
| mock 클릭 | 아래 표 | 통과 |

| 캡처 (390 / 1440) | 확인 |
|---|---|
| `*-07-photo-empty.png` | 글 칸 아래 "사진 고르기" 하나. 설명 문단 없음 |
| `*-08-photos.png` | 사진 3장 썸네일(가린 사본)과 빼기(×). 3장 줄이기+읽기+칠하기 2.4초(처음 불러오기 포함, 로컬망) |
| `*-10-mask-auto.png` | 사진을 누르면 크게: 읽기 도구가 칠한 번호 상자 1군데, "끌어서 가리고, 상자를 누르면 지워요." |
| `*-11-mask-drawn.png` | 제목 줄을 끌어 상자 하나 더(2군데). 그 상자를 누르면 다시 지워진다(1군데) |
| `*-09-photo-table.png` | 셋째 사진을 빼고 2장으로 "표로 만들기": 보낸 것은 칠한 `image/jpeg 1568x1176` 약 90KB 두 장, 표 6줄, 기존 "19:30 집회"와 겹친 줄은 "이미 있음"으로 빠짐 |

"글 고치기"로 돌아가면 고른 사진 2장이 그대로다(click log).

### 읽기 도구 크기·시간 (구현 전 측정, 2026-12-09)

Chromium 390 모바일 에뮬레이션, 4G 약 9Mbps·85ms 에뮬레이션, 1,568px 사진, tesseract.js 6.0.1 + tessdata `4.0.0_best_int`.

| 언어 | 처음 불러오기 | 사진 한 장 읽기 | 처음 전송 |
|---|---|---|---|
| eng(채택) | 약 7.0초 | 1.1초 | 약 4.4MB |
| kor+eng | 약 8.4초 | 1.5초 | 약 5.9MB |

CPU 감속 에뮬레이션은 Web Worker에 걸리지 않아 휴대폰 읽기 시간은 재지 못했다(추정 장당 3~6초). eng만으로 `010-1234-5678`을 정확히 찾았다.
