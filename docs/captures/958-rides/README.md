# 차량 탑승 명단 (DEC-113, #958) 캡처

2026-12-10. 로컬 실제 서버(백엔드 `local` 프로파일, PostgreSQL 17 Docker) + 프런트 `pnpm dev`(mock 끔), Playwright Chromium. 작업 브랜치 `claude/ride-roster`.

준비(`setup.py`): API로 행사(ACTIVE, 2027-01-22–24), SQL로 이름·또래·"수련회장에 어떻게 가세요?"(`TRANSPORT_IN`) 질문과 가상 참가자 40명(단체 이동 차량 30, 자차 5, 대중교통 5), API로 조 3개 공개, 차량 2대(정원 15)와 26명 배정, 참가자 한 명의 세션. 클릭(`click.cjs`)은 OWNER, 기록은 [click-log.txt](click-log.txt).

| 파일 | 화면 | 확인한 것 |
|---|---|---|
| 01-operator-board.png | 운영자 1440 · 차량 | 차량 카드(출발·탑승 장소·운행 메모), 미배정 4명(이동 수단 "차량 필요"로 거름) |
| 02-operator-pick-and-send.png | 〃 | 전체 선택 → 아래 막대에서 2호차 고르기 |
| 03-operator-sent-over-capacity.png | 〃 | 4명 보냄. 1호차 16/15 정원 초과는 경고만(막지 않음) |
| 04-operator-publish-dialog.png | 〃 | 공개 확인 창(처음 공개, 정원 초과 1대, 알림 보내기) |
| 05-operator-published.png | 〃 | "차량이 바뀐 사람 30명 · 알림 30명" |
| 06-operator-table-ride-column.png | 참가 현황 표 | 공개본 기준 `차량` 열(조 배정·방 다음). 차량 없는 사람은 빈칸 |
| 07-participant-home-ride-card.png | 참가자 390 · 홈 | 체크인 전에 "내 차량" 카드(1호차, 교회 앞 주차장, 1월 22일 (금) 07:30). 운행 메모 없음. 가로 넘침 없음(scrollWidth 390) |
| 08-participant-inbox.png | 참가자 390 · 알림함 | "차량이 정해졌어요" |

## 차량을 쓰지 않는 행사 (DEC-113 §15)

`python3 -I setup.py --no-rides`로 차량을 하나도 만들지 않은 행사를 시드하고 `click-none.cjs`로 찍었다. 기록은 [click-none-log.txt](click-none-log.txt).

| 파일 | 화면 | 확인한 것 |
|---|---|---|
| 09-none-participant-home.png | 참가자 390 · 홈 | "내 차량" 카드·빈 상태 문구 없음(`features.rides` 키도 없음) |
| 10-none-participant-me.png | 참가자 390 · 내 정보 | 차량 관련 카드 없음. 보이는 "단체 이동 차량"은 본인 신청서 답(기존 화면) |
| 11-none-participant-inbox.png | 참가자 390 · 알림함 | 차량 알림 없음 |
| 12-none-operator-table.png | 참가 현황 1440 | `차량` 열 없음(CSV도 열 없음은 `RideHttpIT`) |

운영자 행사 홈 본문에도 "차량" 글자가 없다(메뉴 한 줄만).

## 콘솔

참가 현황 표에서 React "same key" 경고 2줄이 나온다. 차량 열을 빼고 다시 열어도 같은 경고가 나와 이 변경과 상관없는 기존 경고다.

## 하지 못한 것

- 운영 서버 확인, 실제 휴대폰·손가락 끌기, 사람 손 클릭. 끌어 놓기는 숙소와 같은 부품(`useBoardDrag`)이고 자동 클릭으로 돌리지 않았다.
- 웹 푸시(대상 아님), 올 때(`RETURN`, 범위 밖).

## 다시 돌리기

```bash
docker run -d --name scene-pg -e POSTGRES_DB=scene -e POSTGRES_USER=scene -e POSTGRES_PASSWORD=scene -p 5432:5432 postgres:17
(cd backend && ./gradlew bootRun --args='--spring.profiles.active=local') &
(cd frontend && pnpm dev --port 5173) &
cd docs/captures/958-rides && python3 -I setup.py && node click.cjs
```
