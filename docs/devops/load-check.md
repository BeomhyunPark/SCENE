# 부하 확인 (J6)

- 상태: **개발 컨테이너에서 측정 (2026-12-03), 수련회 당일 연습으로 다시 측정 (2026-12-24, 6절).** 홈서버(Surface)에서 한 번 돌리는 것이 남았다(5절). 이슈 [#594](https://github.com/BeomhyunPark/SCENE/issues/594), 상위 [#386](https://github.com/BeomhyunPark/SCENE/issues/386).
- 스크립트: [`scripts/loadtest/`](../../scripts/loadtest/README.md). 원본 결과: [`docs/test_results/594-load-check/`](../test_results/594-load-check/)

## 1. 결론

| 항목 | 권장·한계 |
|---|---|
| 참가자 화면 갱신 주기 | **기본 25초(±20%) 그대로.** 200명이면 `updates` 초당 약 8건, p95 4–6ms. 바꿀 이유가 없다 |
| 현장 운영 갱신 주기 | **10초 그대로.** 접수대 2대 명단 p95 179ms, 4대 273ms |
| 열어 둔 참가자 화면 한계 | 이 컨테이너에서 **2,000개까지 오류 0**(목표 200의 10배). 4,000개에서 화면 여는 몰림 때 nginx 포트가 바닥나 502가 났다(3절, [#600](https://github.com/BeomhyunPark/SCENE/issues/600)). Surface가 이 컨테이너의 절반이라고 보고 **1,000개 안팎**을 한계로 적는다 |
| 신청 오픈 직후 동시 신청 | 200명이 한꺼번에 내도 **4.9초 안에 모두 저장**, 오류 0. 처리량 초당 40–45건(6자리 bcrypt가 CPU를 다 쓴다). nginx 30초 안에 끝나는 양은 이 컨테이너 약 1,300건, Surface 추정 **600건 안팎** |
| 참가자 다시 들어오기(이름·전화·6자리) | 200명 동시 3.4초, 오류 0 |
| DB 연결 | 백엔드 풀 10개가 늘 열려 있고, 동시에 일하는 연결은 최대 8개. 병목이 아니다 |
| 메모리 | 백엔드 520–820 MiB, postgres 약 130 MiB |

200명 수련회에는 지금 설정으로 여유가 있다. 고칠 것 두 가지는 별도 이슈로 남겼다(4절). 1월 범위에서 급하지 않다.

## 2. 무엇을 쟀나

화면 코드의 실제 경로와 주기를 따랐다.

| 장면 | 요청 | 주기 | 근거 |
|---|---|---|---|
| 참가자 홈 열기 | `home` + 카드 `schedule`·`notices`·`check-in`·`group`·`rooms` | 처음 한 번 | `HomeTab.tsx` (RETREAT은 카드 전부) |
| 참가자 홈을 열어 둠 | `GET /participant/updates`, 바뀐 값의 카드만 다시 읽기 | 서버 `pollAfterSeconds`(25초) ±20%, 화면이 보일 때만 | `useParticipantUpdates.ts`, `updateTargets.ts` |
| 신청 오픈 | 공개 신청서 `GET` → `POST …/applications`(6자리 포함) | 한꺼번에 | 공개 신청 화면 |
| 현장 운영 | `check-ins/summary` + `check-in-roster` 2쪽(50명씩) | 10초 | `fieldRefresh.ts` |
| 운영자 알림 배지 | `GET /operator/events/{id}/updates` | 15초 ±20% | `useOperatorUpdates.ts` |
| 접수대 체크인 | `POST …/check-ins`(QR) 뒤 현황·명단 다시 읽기 | 접수대마다 3–9초에 1명 | 현장 운영 화면 |

- 구성: 운영과 같은 nginx 설정(`frontend/nginx.conf`) → 백엔드(같은 이미지, `local` 프로필) → postgres 17. 운영 DB와 따로 띄웠다.
- 데이터: 3일 수련회, DEC-070 신청서 설정(성별·중그룹·셀·부분 참석 RANGE·식사·이동), 신청 200명(답은 화면처럼 보이는 질문만 무작위로), 일정 12개 공개, 공지 3개.
- 요청 제한은 운영 기본값 그대로다. 동시 신청은 요청마다 `CF-Connecting-IP`를 달리해 같은 IP 제한(10분 1,000번)을 피했다.
- 클라이언트는 연결 64개를 재사용한다. 운영에서도 휴대폰이 아니라 cloudflared가 nginx에 연결 풀로 붙는다.

## 3. 결과 (개발 컨테이너)

**측정 기기:** Intel Xeon 2.3 GHz 4 vCPU, 메모리 15 GB, Docker 29. Surface(WSL2, 메모리 7.7 GB, 같은 기기에서 `ongi` 스택도 돈다)와 다르다. 숫자는 이 기기 기준이고, Surface에서 다시 잰다(5절). `docker stats` CPU는 코어 하나가 100%다.

### 수련회 당일: 참가자 200명 + 접수대 2대 + 중간에 공지 1건 (5분)

| 요청 | 초당 | p50 | p95 | 오류 |
|---|---|---|---|---|
| `GET /participant/updates` | 7.3 | 4ms | 6ms | 0 |
| 참가자 카드 읽기(home·일정·공지·체크인·조·숙소) | 각 0.7–1.3 | 4–8ms | 10–18ms | 0 |
| `GET check-in-roster` | 1.1 | 117ms | 179ms | 0 |
| `GET check-ins/summary` | 0.5 | 13ms | 36ms | 0 |
| `POST check-ins` (QR) | 0.3 | 11ms | 18ms | 0 |

전체 4,324건, 오류 0. 공지 발행 뒤 200명이 모두 다음 확인에서 공지를 다시 읽었다(공지 읽기 400건 = 처음 200 + 공지 뒤 200). CPU 평균: 백엔드 8%, postgres 15%(최대 90%, 명단 읽기 때). 접수대 4대로 늘리면 명단 p95 273ms, postgres 최대 130%, 나머지는 같다.

### 신청 오픈: 200명이 한꺼번에

| 요청 | p50 | p95 | 최대 | 오류 |
|---|---|---|---|---|
| 공개 신청서 `GET` | 583ms | 4.1s | 4.7s | 0 |
| 신청 `POST` | 1.2s | 3.1s | 4.0s | 0 |

200명 모두 4.9초 안에 저장됐다. 그동안 백엔드 CPU가 4코어를 다 썼다(최대 374%). 6자리 bcrypt(강도 10) 때문이고, 그동안 다른 요청도 같이 느려진다. 300명을 한꺼번에 더 넣었을 때는 6.6초, 오류 0. 같은 신청 화면에서 사람들이 몇 초 차이로 누르므로 실제 몰림은 이보다 덜하다.

### 한계 찾기: 열어 둔 참가자 화면 수 늘리기 (단계마다 1분)

| 화면 | `updates` 초당 | p95 | 오류 |
|---|---|---|---|
| 200 | 7.9 | 4ms | 0 |
| 1,000 | 39 | 3ms | 0 |
| 2,000 | 78 | 3ms | 0 |
| 4,000 | 156 | 5ms | **17% (502)** |
| 8,000 | 282 | 6.3s | 72% |

4,000에서 처음 1분 동안 화면을 여는 요청(화면마다 6건, 초당 약 960건)이 몰리자 nginx가 `connect() … failed (99: Address not available)`로 502를 돌려줬다. nginx가 백엔드에 요청마다 새 연결을 열고, 닫힌 연결이 60초 동안 포트를 잡고 있어서(TIME_WAIT 28,255개) **1분 넘게 초당 약 470건**을 넘으면 포트가 바닥난다. 백엔드·DB는 여유가 있었다(CPU 최대 165%·89%). 같은 단계를 upstream keepalive를 켠 nginx로 다시 재면 12,000 화면까지 오류가 0이었다([#600](https://github.com/BeomhyunPark/SCENE/issues/600)).

## 4. 남긴 이슈 (고치지 않음)

| 이슈 | 내용 | 지금 영향 |
|---|---|---|
| [#600](https://github.com/BeomhyunPark/SCENE/issues/600) | nginx `/api/` 프록시에 upstream keepalive가 없어 초당 수백 건 몰림에서 포트가 바닥난다 | 200명에서는 없다(10배 여유). 운영과 같은 설정이다 |
| [#601](https://github.com/BeomhyunPark/SCENE/issues/601) | 현장 운영 명단 한 쪽마다 행사 전체의 숙소 정보를 계산한다(`roomDesk.all`). 200명 103ms, 500명 580ms | 200명은 괜찮다. 인원이 늘면 사람 수보다 빠르게 느려진다 |

bcrypt(신청·다시 들어오기)가 CPU를 다 쓰는 것은 6자리를 지키는 비용이라 그대로 둔다. 몰림은 몇 초 안에 끝난다.

## 5. 홈서버에서 한 번 돌리기 (사용자 확인)

운영 스택은 그대로 두고 같은 기기에 **시험용 스택(`scene-loadtest`, 자기 DB)** 을 띄워 잰다. 운영 DB·운영 주소·Cloudflare에는 요청이 가지 않는다. 신청이 없는 시간에 15분 남짓.

```bash
cd ~/scene && git pull && cd scripts/loadtest && docker compose up -d --wait
```

```bash
node scene-load.mjs seed
```

```bash
./monitor.sh results/signup.csv & node scene-load.mjs signup --count 200 --json results/signup.json; kill %1; node scene-load.mjs publish
```

```bash
./monitor.sh results/day.csv & node scene-load.mjs day --users 200 --desks 2 --duration 300 --json results/day.json; kill %1; node summarize.mjs results/day.csv
```

```bash
node scene-load.mjs ramp --steps 200,1000,2000 --step-seconds 60
```

```bash
docker compose down -v
```

- Surface에 Node 22가 없으면 `docker run --rm --network host -v "$PWD":/w -w /w node:22-alpine node scene-load.mjs …`로 같은 명령을 돌린다(`monitor.sh`는 호스트에서).
- `ramp`는 2,000까지만 돌린다. 그 위는 3절의 nginx 포트 한계라 운영 nginx에는 닿지 않지만 같은 기기의 CPU를 오래 쓴다.
- 확인할 것: 당일 시나리오 오류 0, `updates` p95, 명단 p95, 신청 200명이 끝난 초, CPU 최대. 결과를 #594에 붙이고 이 절에 한 줄로 적는다. 숫자가 1절의 한계보다 크게 나쁘면(예: `updates` p95가 1초를 넘음) `.env`의 `SCENE_PARTICIPANT_POLLAFTERSECONDS`를 40–60으로 올리는 것을 검토한다(home-server.md 5절).

## 6. 수련회 당일 연습 (2026-12-24)

2027-02-25~27 수련회를 앞두고 지금 코드(`cd6b5e4`)로 다시 쟀다. 인원은 지난 여름 수련회 실제 인원 **200명**을 기본으로, 여유를 보려고 **300명**까지 넣었다. 원본 결과: [`docs/test_results/1224-retreat-day/`](../test_results/1224-retreat-day/).

- 기기: 3절과 같은 개발 컨테이너(4 vCPU). Surface가 더 느리다고 보고, 300명 시험은 백엔드·postgres를 **2코어로 묶어**(`docker update --cpus 2`) 돌렸다. 실제 Surface 숫자는 5절로 한 번 재야 한다.
- 운영 서버·운영 DB에는 요청을 보내지 않았다.

### 결과

| 장면 | 200명 (4코어) | 300명 (2코어) |
|---|---|---|
| 신청 오픈 직후 한꺼번에 제출 | 5.9–7.6초 안에 모두 저장, 오류 0 | 13.2초 안에 모두 저장(가장 늦은 사람 12.7초), 오류 0 |
| 이름·전화·생년월일로 한꺼번에 다시 들어오기 | 4.9초, 오류 0 | 12.6초, 오류 0 |
| 당일 5분: 화면 열어 둔 참가자 + 접수대 3대 QR 체크인 + 중간에 공지 1건 | 4,538건 오류 0. `updates` p95 7ms, 명단 p95 91ms, 체크인 p95 23ms | 6,356건 오류 0. `updates` p95 6ms, 명단 p95 147ms, 체크인 p95 19ms |
| CPU·메모리 최대 | 백엔드 213%, postgres 29%, 백엔드 메모리 약 590 MiB | 백엔드 67%, postgres 45%, 백엔드 메모리 약 1 GiB |

- 몰림에서 느린 것은 한꺼번에 신청·다시 들어오기뿐이다. 생년월일 bcrypt가 CPU를 다 써서 그동안 다른 요청도 같이 느려진다. 300명이 같은 1초에 누르는 최악에서도 nginx 30초 안에 끝난다. 2코어 기준 30초에 끝나는 양은 약 650명이다.
- 화면을 열어 둔 채 25초마다 확인하는 것, 접수대 체크인, 공지 뒤 다시 읽기는 300명에서도 한가하다.

### 같은 와이파이 (`node scene-load.mjs wifi`)

수련회장 와이파이에서는 모든 휴대폰이 서버에 IP 하나로 보인다. 그 상태에서 사람들이 흔히 하는 실수를 섞어 보냈다. 요청 제한 여유가 모자란 곳이 있어 [#1428](https://github.com/BeomhyunPark/SCENE/issues/1428)에서 늘렸다. 짧은 주소 한도는 `.env` `SCENE_ENTRY_MISSLIMIT`로 배포 없이 바꿀 수 있다.

### 그 밖에

- 이 날 `scene-load.mjs`를 지금 규칙에 맞췄다: 6자리 대신 생년월일, 행사 기간을 오늘부터 사흘(운영 시작·체크인이 오늘이 기간 안이어야 한다, DEC-111), 시험용 nginx에 `csp.conf`를 붙임, `wifi` 명령 추가.
