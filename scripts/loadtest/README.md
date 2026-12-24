# 부하 확인 스크립트 (J6, [#594](https://github.com/BeomhyunPark/SCENE/issues/594))

결과와 권장 숫자는 [부하 확인](../../docs/devops/load-check.md)에 있다. 여기는 돌리는 방법만 적는다.

- **운영 DB에 걸지 않는다.** 이 폴더의 `compose.yaml`은 운영과 같은 경로(nginx `frontend/nginx.conf` → backend → postgres)를 **따로 띄운 시험용 스택**이다. 자기 DB를 쓰고 `127.0.0.1:8088`에서만 받는다.
- 백엔드는 `local` 프로필이다. 운영과 같은 이미지·코드에 개발용 로그인(`POST /operator/auth/login`, local·test 전용)이 더해져 스크립트가 운영자로 행동할 수 있다. 요청 제한(`scene.participant.*`)은 운영 기본값 그대로다. 동시 신청 시험은 IP 제한에 걸리지 않게 요청마다 `CF-Connecting-IP`를 다르게 보낸다(nginx가 이것을 `X-Forwarded-For`로 넘긴다). 운영 설정은 바꾸지 않는다.
- Node 22 이상만 있으면 된다. 설치할 패키지는 없다.

## 순서

```bash
cd scripts/loadtest
docker compose up -d --wait                  # 백엔드 이미지: LOADTEST_BACKEND_IMAGE (기본 scene-backend)
node scene-load.mjs seed                     # 수련회 행사·신청서(DEC-070 설정)·신청 받기
./monitor.sh results/signup.csv &            # CPU·메모리·DB 연결을 2초마다 기록
node scene-load.mjs signup --count 200       # 시나리오 2: 신청 오픈 직후 200명이 한꺼번에
kill %1
node scene-load.mjs publish                  # 일정 12개 공개, 공지 3개 발행
./monitor.sh results/day.csv &
node scene-load.mjs day --users 200 --desks 2 --duration 300   # 시나리오 1+3: 참가자 200명 + 접수대 2대 + 중간에 공지 1건
kill %1
node summarize.mjs results/day.csv           # CPU·DB 연결 평균과 최대
node scene-load.mjs ramp --steps 200,1000,2000,4000 --step-seconds 60   # 한계 찾기: 열어 둔 화면 수를 늘린다
docker compose down -v                       # 끝나면 지운다
```

| 명령 | 하는 일 | 화면 근거 |
|---|---|---|
| `signup --count N [--spread S] [--same-ip]` | N명이 공개 신청서를 열고 제출한다. 기본은 동시에, `--spread`는 S초에 걸쳐 | 공개 신청 화면 |
| `login --count N` | N명이 이름·전화·생년월일로 한꺼번에 다시 들어온다 | 참가자 들어오기 |
| `wifi [--ip A]` | 한 IP(수련회장 와이파이)에서 흔한 실수를 섞어 보낸 뒤 다음 사람이 들어가는지 본다 | 짧은 주소, 들어오기, 공개 신청 |
| `participants --users N --duration S` | 참가자 홈을 연다(`home`과 카드 5개) → `updates`를 `pollAfterSeconds` ±20%마다 → 바뀐 값의 카드만 다시 읽는다 | `useParticipantUpdates.ts`, `HomeTab.tsx`, `updateTargets.ts` |
| `desks --desks N --duration S` | 접수대마다 10초마다 현황+명단 2쪽(50명씩), 15초 안팎마다 운영자 `updates`, 몇 초마다 QR 체크인 1건과 다시 읽기 | `fieldRefresh.ts`, `useOperatorUpdates.ts` |
| `day` | 위 둘을 함께, 중간에 운영자가 공지 1건 발행(모든 화면이 공지를 다시 읽는다) | |
| `ramp --steps a,b,c` | 화면 수를 단계별로 늘리며 `updates`의 지연·오류를 잰다 | |

공통 옵션: `--base`(기본 `http://127.0.0.1:8088`), `--poll 초`(서버 주기 대신), `--connections N`(클라이언트 연결 풀, 기본 64. cloudflared가 원본에 연결 풀을 쓰는 것과 맞춘다), `--json 파일`(결과 저장), `--verbose`.

## 홈서버(Surface)에서 돌릴 때

명령과 확인할 것은 [부하 확인](../../docs/devops/load-check.md) 5절에 있다. 운영 스택은 그대로 두고 같은 기기에 이 시험용 스택을 다른 이름(`scene-loadtest`)·다른 DB로 띄운다. 운영 스택이 이미 빌드한 `scene-backend` 이미지를 쓴다(`docker images | grep scene-backend`).

- `monitor.sh`의 `docker stats` CPU는 코어 하나가 100%다(4코어면 최대 400%).
- 이미지가 없는 기기(개발 컨테이너 등)는 `cd backend && ./gradlew bootJar -x test`로 jar를 만든 뒤, `eclipse-temurin:25-jre`에 jar만 넣은 이미지를 `scene-backend`로 만든다(`backend/Dockerfile`의 실행 단계와 같다).
