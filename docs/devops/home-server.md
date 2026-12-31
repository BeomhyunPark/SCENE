# SCENE 홈서버 운영

- 상태: **결정 (2026-11-16)**. 1월 수련회([#230](https://github.com/BeomhyunPark/SCENE/issues/230))는 집의 Surface Pro 홈서버에서 운영한다. 클라우드 비교는 [호스팅 결정](hosting-decision.md)에 기록으로 남긴다.
- 주소: `https://scene.greengroove.app` (Cloudflare DNS + Cloudflare Tunnel)
- 파일: [`deploy/home/`](../../deploy/home/) — `compose.yaml`, `.env.example`, `auto-deploy.sh`, `backup.sh`, `notify.sh`(알림), `boot-check.sh`(재부팅 확인)

## 1. 구성

```
브라우저 ──HTTPS──▶ Cloudflare ──Tunnel(밖으로 나가는 연결)──▶ cloudflared ─▶ web(nginx) ─┬─▶ 정적 화면
                                                                                       └─▶ /api ─▶ backend(Spring) ─▶ postgres
```

- 공유기 포트를 열지 않는다. 집 IP가 드러나지 않고, IP가 바뀌어도 접속이 유지된다.
- 화면과 API를 한 주소(같은 출처)에서 제공한다. `SCENE_SESSION`·`SCENE_PSESSION` 쿠키가 그대로 동작한다.
- HTTPS는 Cloudflare가 처리한다. nginx는 백엔드에 `X-Forwarded-Proto: https`를 넘긴다. 이 값은 Google 로그인(#232)의 리디렉션 주소에 쓰인다.
- 이 서버 하나가 운영 환경이다. **스테이징은 따로 두지 않는다** (2026-11-16 사용자 결정). 11/30까지 이 서버에서 리허설하고, 리허설 데이터는 신청을 열기 전에 지운다(5절).

## 2. Surface Pro 준비 (한 번)

| 항목 | 이유 | 방법 |
|---|---|---|
| 유선 LAN | Wi-Fi 끊김 방지 | USB-C 이더넷 어댑터 |
| 덮개를 닫아도 켜짐, 절전 끔 | 노트북 기본값은 잠든다 | `/etc/systemd/logind.conf`에 `HandleLidSwitch=ignore`, `HandleLidSwitchExternalPower=ignore`를 넣고 `sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target` |
| 배터리 충전 제한 | 늘 꽂아 두면 배터리가 부푼다 | Surface UEFI(전원 + 볼륨 업) → Boot configuration → **Enable Battery Limit mode** (50%에서 멈춤). 정전 때는 이 배터리가 UPS 역할을 한다 |
| 공유기·모뎀 UPS | 서버가 살아 있어도 공유기가 꺼지면 접속이 끊긴다 | 소형 UPS(공유기·ONT용) |
| 자동 보안 업데이트 | 인터넷에 연결된 서버 | `sudo apt install unattended-upgrades` 후 `sudo dpkg-reconfigure unattended-upgrades` |
| 디스크 암호화 | 기기 분실·도난 대비 | 설치할 때 LUKS를 켜지 않았다면, 최소한 백업은 암호화한다(4절) |
| Docker | 실행 환경 | Docker Engine + Compose plugin (공식 apt 저장소) |

**실제 기기 (2026-11-17 확인):** 이 Surface는 Ubuntu를 직접 설치한 기기가 아니라 **Windows + WSL2(Ubuntu, systemd 켜짐)** 이다. WSL에 보이는 메모리는 7.7 GB다. 위 표에서 덮개·절전·디스크 암호화는 Windows 설정(전원 옵션의 절전 끔, BitLocker)으로 맞춘다. 부팅 때 WSL을 켜는 것은 Windows 작업 스케줄러의 **Start WSL Server** 작업(`wsl.exe -d Ubuntu --exec /bin/true`)이고, Docker는 WSL 안의 systemd가 올린다. 같은 기기에서 `ongi` 스택(백엔드·postgres·cloudflared)이 함께 돈다.

## 3. 처음 배포

1. Cloudflare Zero Trust → Networks → Tunnels → **Create a tunnel** (Cloudflared). 토큰을 복사한다.
2. 그 터널의 **Public Hostname**: `scene.greengroove.app` → Service `HTTP` · `web:80`.
3. 서버에서 다음을 실행한다.

```bash
git clone https://github.com/BeomhyunPark/SCENE.git ~/scene
```

```bash
cd ~/scene/deploy/home && cp .env.example .env && chmod 600 .env
```

운영 사본은 개발 작업 폴더(`~/code/SCENE`)와 따로 둔다. 작업 브랜치를 바꿔도 운영 중인 코드가 바뀌지 않게 하기 위해서다.

4. `.env`에 `SCENE_DB_PASSWORD`(`openssl rand -base64 32`로 만든 값)와 `CLOUDFLARE_TUNNEL_TOKEN`을 채운다.
   - **Google 로그인(#232):** Google Cloud 콘솔 → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션)를 만든다.
     - 승인된 리디렉션 URI: `https://scene.greengroove.app/login/oauth2/code/google`
     - OAuth 동의 화면: 외부, 게시됨(In production), 범위 `openid email profile`
     - 받은 값을 `SCENE_GOOGLE_CLIENT_ID`·`SCENE_GOOGLE_CLIENT_SECRET`에 넣는다.
   - **첫 관리자(DEC-069):** `SCENE_BOOTSTRAP_OWNER_EMAIL`에 첫 관리자의 Google 이메일을, `SCENE_BOOTSTRAP_SPACE_NAME`에 조직 이름을 넣는다.
     - 그 계정이 처음 로그인할 때 조직이 아직 없으면 조직을 만들고 OWNER로 넣는다. 한 번만 일어난다.
   - **체크인 QR(DEC-071):** `SCENE_CHECKIN_CODE_SECRET`에 `openssl rand -base64 32`로 만든 값을 넣는다. 필수 값이라 비어 있으면 compose가 서버를 띄우지 않는다(#519. 예전에는 조용히 QR 체크인만 꺼져 참가자 QR이 `404`였다). 행사 기간에 바꾸면 이미 보여 준 QR이 모두 무효가 된다.
   - **초대 메일(#470):** 비워 두면 초대 링크를 화면에서 한 번 보여 주고 운영자가 직접 전달한다. 메일로 바로 보내려면:
     - 보낼 Gmail 계정에서 2단계 인증을 켜고 Google 계정 → 보안 → 앱 비밀번호에서 16자리 비밀번호를 만든다.
     - `SCENE_MAIL_ENABLED=true`, `SCENE_MAIL_HOST=smtp.gmail.com`, `SCENE_MAIL_PORT=587`, `SCENE_MAIL_USERNAME=<그 Gmail 주소>`, `SCENE_MAIL_PASSWORD=<앱 비밀번호>`, `SCENE_MAIL_FROM=SCENE <그 Gmail 주소>`를 넣는다. 메일 속 주소는 `https://${SCENE_HOST}`로 자동으로 만든다.
     - `SCENE_MAIL_ENABLED=true`인데 `SCENE_MAIL_FROM`이 비어 있으면 백엔드가 뜨지 않는다. 다른 SMTP 업체도 HOST·PORT·계정만 바꾸면 된다. Gmail은 하루 약 500통까지 보낸다.
     - 확인: 운영자 화면에서 본인 다른 주소로 초대 → "초대 메일을 보냈어요"와 메일 수신, 메일 링크로 로그인 후 수락.
5. 실행한다.

```bash
docker compose up -d --build
```

6. 확인: `docker compose ps`에서 모두 `healthy`·`running`인지 본다. 브라우저에서 `https://scene.greengroove.app`이 열리는지 본다.

### 자동 배포 (#257, 2026-11-17)

main에 병합하면 서버가 5분 안에 스스로 반영한다. 서버가 밖으로 확인하러 나가는 방식이라, 집으로 들어오는 경로는 열지 않는다.

- cron이 5분마다 [`auto-deploy.sh`](../../deploy/home/auto-deploy.sh)를 실행한다 (`crontab -l`의 `# scene-auto-deploy` 줄).
- `origin/main`이 바뀌었고 그 커밋의 `ci`·`docs-ci` 실행이 성공했을 때만 움직인다. CI가 도는 중이면 다음 차례에 다시 본다.
- `backend/`, `frontend/`, `deploy/home/compose.yaml`이 바뀌지 않았으면 코드만 맞추고 아무것도 재시작하지 않는다 (문서 PR 등).
- 바뀌었으면: DB 덤프(`~/scene-backups/pre-deploy-*.sql.gz`, 최근 10개 보관하고 30일이 지난 것은 지운다) → `docker compose up -d --build --wait` → 공개 주소 스모크 테스트(`/` 200, `/api/v1/operator/me` 401).
- 실패하면 이전 커밋으로 되돌려 다시 띄우고, 같은 커밋은 다시 시도하지 않는다. **DB 변경(Flyway)은 되돌려지지 않는다.** 그때는 배포 전 덤프로 직접 복구한다.
- 기록: `~/.local/state/scene-deploy/auto-deploy.log`. 배포 완료·실패·되돌림은 휴대폰 알림으로 온다(8절). 알림을 설정하기 전에는 실행 코드를 병합한 뒤 이 기록이나 사이트를 한 번 본다.
- 이미지를 먼저 빌드하고, 빌드가 실패하면 돌고 있는 컨테이너는 건드리지 않는다.
- cron에는 Windows PATH가 없어 `~/.docker/config.json`의 Docker Desktop 인증 도우미(`desktop.exe`)를 못 찾는다. 그래서 스크립트는 빈 설정(`~/.local/state/scene-deploy/docker-config`)을 쓴다. 공개 이미지만 쓰므로 인증이 필요 없다.
- `.env`를 바꿨거나 지금 바로 다시 띄우려면: `~/scene/deploy/home/auto-deploy.sh --force`
- 잠시 멈추기·다시 켜기·상태: `auto-deploy.sh --pause "이유"`, `--resume`, `--status`. GitHub에서 거는 동결(`deploy/home/FREEZE`, 날짜로 거는 `deploy/home/freeze-dates`)과 동결 중 급한 수정은 10절.
- DB 변경(Flyway 파일)이 든 커밋은 배포 전에 `backup.sh`(집 밖 백업)를 먼저 돌린다. 최근 60분 안에 백업이 있으면 건너뛴다(`SCENE_DEPLOY_DB_BACKUP_MINUTES`). 백업이 실패하면 배포하지 않고 알린다. 고친 뒤 `auto-deploy.sh --force`. 손으로 배포할 때는 `cd ~/scene && git pull && cd deploy/home && docker compose up -d --build`.
- 배포 전 덤프는 같은 디스크에 있는 임시 안전망이다. 집 밖 백업(4절)을 대신하지 않는다.
- 스테이징이 없으므로 병합이 곧 운영 반영이다. 병합 규칙은 10절에 있다.

### 기존 `retreat.greengroove.app` 종료 (2026-11-17)

같은 기기의 `~/server`(church-retreat-ops: Caddy 80/443 + 백엔드 + postgres:16)는 더 운영하지 않는다(2026-11-17 사용자 결정).

- [x] 최종 덤프를 받고 `~/server` 스택을 중지했다.
- [x] Windows 작업 스케줄러의 **Retreat WSL Server** 사용 안 함 (부팅 때 `~/server`에서 `docker compose up -d`를 실행하던 작업). WSL을 켜는 **Start WSL Server**는 그대로 둔다. — 사용자 처리, 상태 `Disabled` 확인
- [x] `retreat-auto-deploy.timer`, `retreat-db-backup.timer` 끄기 — 사용자 처리, `disabled`·`inactive` 확인
- [x] Cloudflare DNS의 `retreat` 레코드 삭제 — 사용자 처리, 공개 DNS에서 NXDOMAIN 확인
- [x] 공유기의 80/443 포트 포워딩 삭제 — 사용자 처리. 집 안에서는 확인할 수 없어 서버 쪽 검증은 하지 않았다 (SCENE은 터널만 쓰므로 열린 포트가 필요 없다)
- [x] 옛 신청 데이터 전부 삭제 (2026-11-17 사용자 결정 "새로 시작"): 컨테이너와 DB 볼륨(`server_postgres_data`, `retreat_postgres_data`), Caddy 볼륨, 로컬 덤프 전부(최종 덤프 포함), R2 `retreat-db-backups` 버킷의 백업 86개(암호화 85, 암호화 전 초기 덤프 1). 삭제 뒤 볼륨·덤프·버킷 객체 0개 확인. 되돌릴 수 없다. `~/server`의 코드·설정 파일과 빈 R2 버킷은 남아 있다.

## 4. 백업 (매일 03:30, 암호화, 집 밖 보관)

저장소는 Cloudflare R2의 `retreat-db-backups` 버킷, `scene/` 폴더다 (2026-11-17 사용자 결정. 옛 서비스가 쓰던 버킷과 rclone 원격 `r2`를 그대로 쓴다). 암호화는 rclone의 `r2crypt`가 아니라 age를 쓴다. `r2crypt`의 비밀번호는 이 서버에 있지만, age는 서버에 공개키만 두므로 서버를 도난당해도 백업은 풀리지 않는다.

1. **키는 다른 기기에서 만든다** (휴대폰·다른 PC): `age-keygen -o scene-backup.key`. 출력된 공개키(`age1…`)만 `.env`의 `BACKUP_AGE_RECIPIENT`에 넣는다. 개인키는 비밀번호 관리자 등 서버 밖에 둔다. 개인키를 잃으면 백업을 풀 수 없다.
2. 서버에는 `age`(v1.3.2, `~/.local/bin`, sudo 없이 공식 배포 파일로 설치)와 `rclone`(원격 `r2`)이 있다. `.env`의 `BACKUP_REMOTE=r2:retreat-db-backups/scene`.
3. 직접 한 번 실행해 본다: `~/scene/deploy/home/backup.sh`.
4. 매일 자동으로 돌게 cron에 등록한다 (`crontab -e`). WSL이라 sudo가 필요한 systemd 타이머 대신 자동 배포와 같은 cron을 쓴다.

```
30 3 * * * /home/user/scene/deploy/home/backup.sh >> /home/user/.local/state/scene-deploy/backup.log 2>&1 # scene-backup
```

5. **복구 리허설 (신청 시작 전 한 번 필수)**: 개인키가 있는 기기에서 파일을 풀어 `scene_restore` DB에 넣고 건수를 비교한다. 운영 DB에 바로 덮어쓰지 않는다.

```bash
docker compose exec -T postgres createdb -U scene scene_restore
```

```bash
age -d -i scene-backup.key scene-YYYYMMDD-HHMMSS.sql.gz.age | gunzip \
  | docker compose exec -T postgres psql -U scene -d scene_restore -q -v ON_ERROR_STOP=1 --single-transaction
```

- `ON_ERROR_STOP`과 `--single-transaction`: 오류가 하나라도 나면 멈추고 아무것도 남기지 않는다. 그냥 `psql`은 오류를 찍고 끝까지 가서 반쯤 된 DB가 멀쩡해 보인다. 끝에 `exit 0`이 아니면 다시 만든 `scene_restore`에 처음부터 넣는다.
- 2026-12-24 전 백업에는 GRANT가 들어 있다(그 뒤로는 `--no-privileges`). 없는 계정에 대한 GRANT로 멈추면 그 계정을 먼저 만들고(`CREATE ROLE 이름;`) 다시 넣는다. 보기·고치기 계정은 복구 뒤 다시 만든다.
- 건수 비교: 두 DB의 모든 표 건수를 뽑아 `diff`한다. 백업 뒤 쌓인 로그·세션·신청만 차이가 나야 한다.
- 새 기기에 복구할 때는 `docker compose up -d postgres`로 **DB만 먼저** 띄우고 `scene`에 바로 넣은 뒤 나머지를 띄운다. 백엔드가 먼저 뜨면 Flyway가 빈 표를 만들어 복구가 충돌한다.
- 운영 DB를 바꿀 때는 백엔드를 멈추고(`docker compose stop backend`) 이름만 바꾼다: `ALTER DATABASE scene RENAME TO scene_before_restore;` → `ALTER DATABASE scene_restore RENAME TO scene;`. 옛 DB가 남아 있어 되돌릴 수 있고, 아래 다시 지우기 확인에도 쓴다.

**백업 속 개인정보와 복구 뒤 다시 지우기 (DEC-113):** 행사 OWNER가 참가자 개인정보를 지워도 그 전에 받은 백업에는 남아 있다. 백업은 `BACKUP_KEEP_DAYS`(기본 30일)가 지나면 `prune` 단계가 지우므로, 지운 개인정보는 **최대 30일** 동안 암호화 백업 안에 남는다. 배포 전 로컬 덤프(`pre-deploy-*.sql.gz`)는 암호화되지 않은 채 같은 기간(30일) 뒤 지워진다. 배포 직후와 매일 도는 `backup.sh`가 `local-dumps.sh`로 지우므로 배포가 멈춰도 같다. 암호화는 열린 결정이다(#1032). 복구할 때:

- 가장 최근 백업으로 복구하면 그 백업 전에 한 삭제는 이미 반영돼 있다.
- 운영 DB가 살아 있으면 `deploy/home/restore-check.sh <운영 DB> <복구한 DB>`가 아래 원장을 읽어, 백업 뒤에 지웠는데 복구한 DB에 다시 있는 것만 보여 준다(읽기만 한다). 줄이 하나도 없어야 서비스를 연다. 손으로 볼 때는 덮어쓰기 전에 운영 DB에서 삭제 원장을 뽑아 둔다: `SELECT event_id, executed_at FROM event_privacy_cleanups ORDER BY executed_at;` 복구한 DB에서 그중 백업 시각 뒤에 실행된 행사를 서비스 재개 전에 다시 지운다(행사 설정 → 개인정보 삭제, 또는 `POST /api/v1/operator/events/{eventId}/privacy-cleanup`).
- 운영 DB를 잃었으면 마지막 백업 뒤(최대 하루)의 삭제 기록도 함께 사라진다. 그 사이 삭제한 행사 OWNER에게 다시 실행을 부탁한다.
- 계정·참가자 한 명·조직 삭제(#1394, DEC-155)도 같다. 운영 DB에서 `SELECT action, space_id, event_id, detail, occurred_at FROM audit_logs WHERE action IN ('ACCOUNT_DELETED', 'PARTICIPANT_DELETED', 'SPACE_DELETED') ORDER BY occurred_at;`를 뽑아 두고, 복구한 DB에서 백업 시각 뒤의 것을 다시 지운다. 계정은 `POST /api/v1/operator/watch/accounts/{detail.userId}/delete`, 조직은 `…/watch/spaces/{space_id}/delete`(본문에 조직 이름)로 조직 현황 열쇠를 써서 지운다. 참가자는 그 행사 Owner에게 신청자 상세의 참가자 삭제를 다시 부탁한다(`POST /api/v1/operator/events/{event_id}/participants/{detail.participantId}/delete`).
- 휴지통에 넣은 행사(`EVENT_TRASHED`)와 영구 삭제한 행사(`EVENT_PURGED`)도 원장에 넣는다. 영구 삭제는 그 행사의 `event_privacy_cleanups` 행까지 지우므로, 그 행사의 기록은 감사 기록에만 남는다. 백업 시각 뒤에 휴지통에 넣은 행사는 다시 휴지통에 넣는다. 영구 삭제는 휴지통 30일이 지나면 저절로 다시 된다.
- 보관 기한이 지나 자동으로 지운 참가자, 휴지통 30일, 로그 보관 기한처럼 **날짜로 지우는 것**은 복구 뒤 한 시간 안에 각 작업이 다시 지운다. 손으로 지운 것만 위처럼 다시 지운다.

**확인한 것 (2026-12-24, 시험 환경, 가짜 참가자 2,700명·답 27,000개):** `backup.sh`와 같은 덤프·압축·암호화 → `scene_restore` 복구 → 표 88개 건수 일치, 백엔드가 복구한 DB로 정상 기동(Flyway 86개 검증). 백업 0.4초, 복구 0.7초. 옛 백업에서 다시 살아난 행사 개인정보 삭제·참가자 삭제·탈퇴·휴지통 행사를 `restore-check.sh`가 모두 찾았고, 앱으로 다시 지우면 목록에서 빠졌다. 잘린 덤프는 `ON_ERROR_STOP`으로 멈추고 표를 하나도 남기지 않았다.

**확인한 것 (2026-11-17, 서버 검증, 임시 키·`scene-test` 폴더):** cron과 같은 짧은 PATH로 `backup.sh` 실행 → R2 업로드 → 내려받아 복호화 → `scene_restore`에 복구 → 운영 DB와 사용자·조직·멤버·Flyway·테이블 수 일치. 확인 뒤 임시 키, 시험 백업, `scene_restore`는 지웠다. **실제 키로 한 백업과 복구 리허설은 아직 하지 않았다.**

백업이 실패하면 알림이 오고, 백업이 아예 돌지 않으면 heartbeat가 끊겨 외부 서비스가 알린다(8절). 알림을 설정하기 전에는 `backup.log`나 버킷의 최신 파일 날짜를 가끔 본다.

## 5. 신청 시작 전 체크리스트 (12/15 전)

- [ ] Google 로그인(#232): 첫 관리자 로그인 → 조직이 생겼는지 확인 → 행사 만들기 → 다른 운영진을 초대해 Google로 수락
- [ ] 참가자 카카오 로그인(DEC-121, #822): [카카오 로그인 설정](kakao-login.md)대로 앱을 만들고 `.env`의 `SCENE_KAKAO_*`를 채운 뒤 카카오톡 안에서 신청·다른 브라우저에서 들어오기를 확인한다. **신청은 이것이 된 뒤에 연다**(12/15 고정 아님)
- [ ] 11/30까지 리허설: 운영자 로그인 → 신청서 구성 → 휴대폰으로 신청 → 명단 확인을 이 서버에서 한 번 끝까지 해 본다
- [ ] 리허설로 만든 행사·신청 삭제 (또는 DB를 새로 만들기). 지우기 전에 백업 1회를 받아 둔다
- [ ] 백업 자동 실행 + 복구 리허설 1회
- [ ] 휴대폰 LTE(집 Wi-Fi 아님)로 신청 페이지 접속 확인
- [ ] Cloudflare에서 `scene.greengroove.app`이 프록시(주황 구름) 상태인지 확인
- [ ] Cloudflare 요청 제한 규칙(공개 POST) 추가 — 위 "공개 신청·참가자 들어오기 요청 제한"

### 공개 신청·참가자 들어오기 요청 제한 (#401, DEC-078)

서버가 먼저 막는다(설정 `scene.participant.*`, 숫자는 잠정, 서버 메모리라 재시작하면 0부터). 배포 동결 중처럼 재시작이 없어도, 마지막 잠금이 끝나고 마지막 실패도 14일 지난 전화번호와 창(10분)이 지난 IP 기록은 실패·신청 요청이 올 때 1분에 한 번 지운다(#418, #1021). 그래서 없는 번호로 틀린 시도가 계속 와도 백엔드 메모리는 14일치에서 멈춘다(한 IP당 하루 약 13 MB, 최대 약 180 MB).

| 대상 | 서버 제한 |
|---|---|
| 공개 신청 POST `/api/v1/public/events/*/forms/*/applications` | 같은 IP 10분 1,000번 초과 → `429 RATE_LIMITED` |
| 참가자 들어오기 POST `/api/v1/public/events/*/participant-sessions` | 같은 IP 실패 10분 300번 초과 → `429`. 전화번호별 실패 5번마다 → 잠금 5분·30분·24시간·72시간·7일(실패·단계는 14일 동안 조용해야 잊힘, 맞히면 최근 10분 실패만 지움, 운영자 "생년월일로 들어오게 하기"로 풀림, #1021). 세 번째 단계(24시간) 이상·IP 초과는 백엔드 로그 경고(`docker compose logs backend | grep 'over limit\|long stage'`) |

**현장에서 한도 올리기(배포 없이).** 숫자는 `deploy/home/.env`의 `SCENE_PARTICIPANT_*`로 바꾼다(비우면 기본값). 짧은 주소 `/e/{code}`의 한도는 `SCENE_ENTRY_MISSLIMIT`(#1428)다. 수련회 당일 와이파이에서 여러 사람이 `429`("요청이 너무 많아요", "시도가 너무 많아요")를 보면 `.env`에 예를 들어 `SCENE_PARTICIPANT_IPFAILURELIMIT=1000`, `SCENE_PARTICIPANT_SUBMITIPLIMIT=5000`을 넣고(제출 한도 안의 "이미 신청함" 응답 한도는 `SCENE_PARTICIPANT_ALREADYAPPLIEDIPLIMIT`) `cd ~/scene/deploy/home && docker compose up -d backend`를 실행한다. 백엔드만 다시 뜨고(약 1분) 코드는 바뀌지 않으므로 배포 동결 중에도 된다. 카운터와 잠금은 다시 뜨면서 모두 풀린다. 한 사람의 잠금만 풀려면 운영자가 참가 현황에서 "생년월일로 들어오게 하기"를 한다(DEC-121).

**참가자 화면 갱신 주기(배포 없이).** 참가자 화면은 `GET /api/v1/participant/updates`를 `pollAfterSeconds`(기본 25초, 화면이 ±20%로 불러 20–30초) 안팎마다 부른다(DEC-080, #423, #425). 서버가 느리면 `.env`에 `SCENE_PARTICIPANT_POLLAFTERSECONDS=60`처럼 넣고(10–300, 밖의 값은 가까운 끝으로 맞춘다) `docker compose up -d backend`를 실행한다. 화면은 다음 확인부터 새 주기를 쓴다. 참가자 조회 경로(`/api/v1/participant/**` GET)에는 IP 제한이 없다(서버·nginx·위 Cloudflare 규칙 모두). 200명이 같은 와이파이에서 25초 안팎마다 불러도(초당 8건 안팎) 막히지 않는다. 부하 확인 결과 25초 그대로가 권장이고, 열어 둔 화면 2,000개까지 오류가 없었다([부하 확인](load-check.md), J6).

**운영자 화면 갱신 주기(배포 없이).** 운영자 화면은 보이는 동안 `GET /api/v1/operator/events/{eventId}/updates`를 `pollAfterSeconds`(기본 15초) 안팎마다 불러 알림 배지를 갱신한다(DEC-080 §7.5, #436). 바꾸려면 `.env`에 `SCENE_OPERATOR_POLLAFTERSECONDS=30`처럼 넣고(10–300) `docker compose up -d backend`를 실행한다. 이 경로에도 IP 제한이 없다(운영진도 같은 와이파이를 쓴다).

### 웹 푸시 키 (D7, DEC-098, #582)

참가자가 "알림 받기"를 켠 휴대폰에 새 공지·일정 변경을 휴대폰 알림으로 보낸다. 키가 없으면 푸시만 꺼지고(화면에 스위치가 나오지 않는다) 서버와 다른 기능은 그대로다. 키가 틀려도 서버는 뜨고 로그에 `web push is off: …` 한 줄만 남는다.

1. **키 한 쌍을 Surface에서 만든다(한 번).** 개인 키는 `.env`에만 둔다. 저장소·대화·메신저에 붙여 넣지 않는다.
   ```bash
   openssl ecparam -name prime256v1 -genkey -noout -out /tmp/vapid.pem
   openssl ec -in /tmp/vapid.pem -pubout -outform DER | tail -c 65 | base64 | tr '/+' '_-' | tr -d '=\n'; echo   # 공개 키
   openssl ec -in /tmp/vapid.pem -outform DER | head -c 39 | tail -c 32 | base64 | tr '/+' '_-' | tr -d '=\n'; echo  # 개인 키
   rm /tmp/vapid.pem
   ```
   공개 키는 `B`로 시작하는 87자, 개인 키는 43자다.
2. `~/scene/deploy/home/.env`에 `SCENE_PUSH_VAPIDPUBLICKEY=`(공개 키), `SCENE_PUSH_VAPIDPRIVATEKEY=`(개인 키)를 채운다. `SCENE_PUSH_SUBJECT`는 compose가 `https://${SCENE_HOST}`로 넣는다.
3. `cd ~/scene/deploy/home && docker compose up -d backend` → `docker compose logs backend | grep -i "web push"`에 `web push is off`가 **없으면** 켜진 것이다.
4. 휴대폰 확인: 안드로이드 Chrome은 참가자 화면 → 종(알림함) → "알림 받기"를 켜고 허용. iPhone은 Safari에서 공유 → **홈 화면에 추가** → 홈 화면 아이콘으로 열어야 "알림 받기"가 보인다(iOS 16.4 이상). 운영자가 전체 공지를 발행하면 화면을 닫은 휴대폰에 알림이 온다.

- **키를 바꾸지 않는다.** 바꾸면 이미 켠 휴대폰은 알림이 끊기고, 참가자가 알림함에서 다시 켜야 한다. 키를 잃었으면 새로 만들고 공지로 다시 켜 달라고 안내한다.
- **밖으로 나가는 연결이 생긴다.** 서버가 푸시 서비스로 HTTPS(443) 요청을 보낸다: `fcm.googleapis.com`(안드로이드 Chrome·삼성 인터넷), `web.push.apple.com`(iPhone), `updates.push.services.mozilla.com`(Firefox), `*.notify.windows.com`(Windows Edge). 이 밖의 주소로 된 구독은 서버가 받지 않는다(`scene.push.allowed-hosts`). 집 공유기·방화벽에서 나가는 연결을 막고 있다면 이 호스트를 연다. 들어오는 포트는 늘지 않는다.
- 보내기는 공지 발행·일정 공개 요청이 끝난 **뒤** 서버 안의 작은 작업 줄(스레드 4개)에서 한다. 푸시 서비스가 느리거나 실패해도 발행은 실패하지 않고, 다시 보내지 않는다(알림함에는 남는다). 푸시 서비스가 "없는 구독"(404·410)이라 하면 그 구독을 지운다. 실패는 `docker compose logs backend | grep "push to"`로 본다(주소는 호스트만 남긴다).
- 끄려면: `.env`의 두 값을 비우고 `docker compose up -d backend`. 화면의 스위치가 사라지고, 저장된 구독은 남지만 보내지 않는다.

IP는 nginx가 넘기는 `CF-Connecting-IP`(→ `X-Forwarded-For`, `SERVER_FORWARD_HEADERS_STRATEGY=framework`)다. Cloudflare를 거치지 않는 요청은 없으므로 이 값을 믿는다.

**Cloudflare 규칙 (사용자가 대시보드에서 설정한다. 이 저장소에서는 설정하지 않았다):** `scene.greengroove.app` → Security → WAF → Rate limiting rules에 규칙 하나를 더한다. 무료 플랜은 규칙 1개, 10초 단위다.

- 조건: `http.request.method eq "POST" and starts_with(http.request.uri.path, "/api/v1/public/")`
- 기준: IP, 10초에 100번 초과 → Block 10초(무료 플랜 기본값)
- 이유: 서버 제한(10분 1,000번)보다 짧은 폭주만 Cloudflare에서 끊는다. 교회·수련회장 와이파이처럼 한 IP 뒤에 많은 사람이 있어도 200명이 동시에 눌러도 10초에 100번은 잘 넘지 않는다. 막히는 사람이 보이면 Security → Events에서 확인하고 숫자를 올린다.
- 확인: 설정 뒤 휴대폰에서 신청 한 번이 되는지 본다. Security → Events에서 막힌 요청을 본다.

### 공지 다듬기 키 (DEC-099, #598)

공지 쓰기 화면의 "다듬기"가 운영자가 쓴 제목·본문을 Claude API로 보내 다듬은 글과 단체 대화방 공유 문구를 받는다. 키가 없으면 버튼만 보이지 않고 서버와 다른 기능은 그대로다.

1. **키를 만든다.** [Claude Console](https://console.anthropic.com) → API keys → Create key. 결제 수단·사용 한도(Limits)를 Console에서 정한다. 키는 `.env`에만 둔다. 저장소·대화·메신저·PR에 붙여 넣지 않는다.
2. `~/scene/deploy/home/.env`에 `ANTHROPIC_API_KEY=`(키)를 채운다. 모델·하루 상한은 비워 두면 `claude-opus-5-5`, 행사 30번·교회 100번이다(`SCENE_AI_MODEL`, `SCENE_AI_EVENTDAILYLIMIT`, `SCENE_AI_SPACEDAILYLIMIT`).
3. `cd ~/scene/deploy/home && docker compose up -d backend`.
4. 휴대폰 확인: 운영자로 공지 쓰기 → 내용을 적고 "다듬기" → 칸이 바뀌고 "되돌리기"·공유 문구가 보이면 된다. 실패하면 "다듬지 못했어요."가 보이고 `docker compose logs backend | grep "notice polish"`에 이유(오류 종류)만 남는다. 성공 줄의 `inputTokens`·`outputTokens`가 1회 사용량이다.

- **밖으로 나가는 연결이 생긴다:** `api.anthropic.com`(443).
- 끄려면 `ANTHROPIC_API_KEY`를 비우고 `docker compose up -d backend`. 키를 바꿔도 다른 데이터에는 영향이 없다.
- 로그에는 공지 글이 남지 않는다(행사 id·결과·토큰 수·시간만).
- 같은 키로 일정표 "AI로 만들기"(DEC-104, DEC-149)도 켜진다. 확인: 일정표 → "AI로 만들기" → "AI로 일정표 짜기" → 줄이 하나씩 나오면 된다. "그대로 옮기기"는 일정표 글을 붙여 넣고 "AI로 표 만들기". 로그는 `grep "schedule draft"`(첫 줄까지 `firstMs`)와 `grep "schedule paste"`, 하루 상한은 같은 설정값을 기능마다 따로 센다.
- **기능별 모델 (#1182):** 기능 하나만 다른 모델을 쓰려면 `.env`에 `SCENE_AI_MODELS_<기능>=`(모델 ID)을 채우고 `docker compose up -d backend`. 비우면 `SCENE_AI_MODEL`을 따른다. 기능 이름: `NOTICEPOLISH`(공지 다듬기), `TASKSUGGEST`(업무 추천), `TASKCHECKLIST`(체크리스트 추천), `RETRODRAFT`(회고 초안), `NEXTSTEPS`(지금 할 일), `SHEETCHAT`(시트 AI 채팅), `GROUPAUTO`(조 자동 편성), `SCHEDULEPASTE`(일정표 그대로 옮기기), `SCHEDULEDRAFT`(일정표 새로 짜기), `NAMETAGREFERENCE`(명찰 참고 사진), `NAMETAGSUGGEST`(명찰 추천), `RECEIPTREAD`(영수증 읽기), `DESIGNBRIEF`(디자인 장면 짜기·고치기), `DESIGNLETTERS`(디자인 글자 놓기, 비우면 `claude-sonnet-5-6`), `ONELINE`(참가자 빠른 수정), `ASK`(AI에게 묻기), `FORMIMPORT`(쓰던 구글 폼 옮기기), `EVENTPLAN`(기획서로 행사 만들기), `ANSWERDRAFT`(질문 답변 쓰기). 예: `SCENE_AI_MODELS_NOTICEPOLISH=claude-haiku-5-5`. 바꾼 뒤에는 그 기능을 몇 번 써 보고 결과가 괜찮은지 본다. 크레딧은 모델 값에 맞춰 덜 깎인다(Opus 5.5 대비 Sonnet 5.5 절반, Haiku 5.5 1/40).
- **시간 제한 (#1182):** AI 한 번은 최대 85초, 재시도 없음. nginx는 AI 경로에서 95초를 기다려 Cloudflare(100초)보다 먼저 답한다. 실제로 걸린 시간은 로그 끝의 `ms=`다: `docker compose logs backend | grep "model=.*ms="`.
- 같은 키로 조 편성판의 "자동 편성"(DEC-103)도 AI를 쓴다. 키가 없으면 자동 편성은 코드 분배로만 동작한다. 확인: `docker compose logs backend | grep "group auto"`의 `method=AI`와 토큰 수.

### AI 디자인 키 (DEC-190, #1528)

행사 메뉴의 "디자인"은 Claude가 장면과 글자 자리를 정하고 OpenAI의 GPT Image 2.5가 그림을 그린다. OpenAI 키가 없으면 메뉴가 보이지 않고 주소도 없는 것으로 답한다. 다른 기능은 그대로다.

1. **키를 만든다.** [OpenAI Platform](https://platform.openai.com) → Billing에서 금액을 채우고 → API keys → Create new secret key. 이미지 모델은 조직 본인 확인(Settings → Organization → General → Verify)을 요구할 수 있다. 키는 `.env`에만 둔다. 저장소·대화·메신저·PR에 붙여 넣지 않는다.
2. `~/scene/deploy/home/.env`에 `OPENAI_API_KEY=`(키)를 채운다. `ANTHROPIC_API_KEY`도 있어야 한다.
3. `cd ~/scene/deploy/home && docker compose up -d --wait backend && docker compose restart web`. 빌드나 배포는 필요 없고 1~2분 끊긴다. `web`의 nginx는 시작할 때 찾은 backend 주소를 계속 쓰므로 함께 다시 켠다.
4. 확인: 운영자로 행사 → 디자인 → "AI로 디자인하기" → 시안 세 개가 차례로 채워지면 된다. 실패하면 `docker compose logs backend | grep "design ai"`에 단계와 이유(`http 401`, `http 429 insufficient_quota`, `http 403`은 본인 확인)만 남는다.

- **밖으로 나가는 연결이 생긴다:** `api.openai.com`(443). 영어로 쓴 장면 설명과 앞서 그린 그림만 간다. 행사 이름·날짜·장소·사람 이름은 가지 않는다.
- 그림 품질은 `SCENE_AI_IMAGE_QUALITY`(`low`·`medium`·`high`, 비우면 `medium`). 높일수록 비싸고 오래 걸린다. 한 번은 85초를 넘기지 못한다.
- 끄려면 `OPENAI_API_KEY`를 비우고 3번을 다시 한다. 이미 바꾼 포스터·명찰·표지·큰 화면은 남는다.

### 조직 현황 화면 (DEC-151, #1390)

앱을 만든 사람만 여는 보기 전용 화면이다. 두 값을 모두 채워야 열린다. 비워 두면 없는 주소다.

1. 열쇠를 만든다: `openssl rand -hex 16`.
2. `~/scene/deploy/home/.env`에 `SCENE_WATCH_EMAIL=`(내 Google 계정)과 `SCENE_WATCH_KEY=`(열쇠)를 채운다. 두 값은 `.env`에만 둔다. 저장소·PR·메신저에 붙여 넣지 않는다.
3. `cd ~/scene/deploy/home && docker compose up -d backend`.
4. 그 계정으로 로그인한 브라우저에서 `https://scene.greengroove.app/x/`(열쇠)를 열고 즐겨찾기에 넣는다.

- 로그아웃했거나 다른 계정이면 "페이지를 찾을 수 없어요."가 보인다. 먼저 로그인한 뒤 주소를 다시 연다.
- 새 조직이 생기면 알림을 받으려면: 알림을 받을 휴대폰에서 그 계정으로 로그인하고 왼쪽 아래 계정 메뉴 → 설정에서 "이 기기에서 알림 받기"를 켠다.
- 주소가 새어 나갔으면 열쇠를 새로 만들어 바꾸고 3번을 다시 한다. 계정이 다르면 주소를 알아도 열리지 않는다.
- 열리지 않으면 `docker compose logs backend | grep "watch overview"`에 설정이 빠졌는지 남는다.

## 6. 수련회 당일 (가장 큰 위험: 집 정전·인터넷 장애)

- 전날 밤: 신청자 명단 CSV를 내려받아(#233) 운영진 휴대폰과 종이에 보관한다. 서버가 멈춰도 명단으로 체크인을 이어 간다.
- **전날 인쇄본 뽑기 (J11, #960, DEC-114):** 조·방·일정표를 모두 공개한 뒤(공개하지 않은 작업본은 종이에 없다) 행사 → 현장 운영 → "인쇄본"을 연다. "조별"(조장에게 조별로), "방별"(접수대), "일정표"(접수대·조장)를 차례로 고르고 "인쇄"를 눌러 종이로 뽑거나 "PDF로 저장"해 USB·휴대폰에도 둔다. 확인: 조 하나·방 하나·하루가 쪽 중간에서 끊기지 않는지 미리보기로 본다. 전화 끝 4자리는 연락처 권한이 있는 계정에서만 나온다. 분실하지 않게 접수대·조장 외에는 나눠 주지 않고 행사 뒤 파쇄한다. 공개를 다시 하면 인쇄본도 다시 뽑는다.
- 당일 아침: 집 밖 네트워크에서 접속을 확인한다. 집에 있는 사람이 재부팅할 수 있게 연락을 정해 둔다.
- 서버가 멈추면: 가동 확인 알림(8절)이 먼저 온다. Surface 재부팅 → 재부팅 알림을 기다린다(9절). 모든 서비스가 `restart: unless-stopped`라서 부팅 후 자동으로 올라오고, `boot-check.sh`가 결과를 알린다. 알림이 없으면 `~/scene/deploy/home/boot-check.sh --report`.
- 수련회 기간에는 배포 동결 중이다(10절). 급한 수정만 10.3의 순서로 배포한다.
- 장애가 하루 이상 이어지면: 최신 백업을 클라우드 VM에 복구하고 터널 토큰만 옮겨 같은 주소로 띄운다(compose 파일이 같다).
- 서버에 닿지 않는 동안 참가자 휴대폰은 마지막으로 받은 홈·일정·공지·도착 QR을 보인다(DEC-093, 한 번이라도 연 휴대폰만). 현장 체크인은 서버가 필요하므로 명단 CSV로 이어 간다.
- 참가자 서비스 워커(`/sw.js`)를 끄려면: `frontend/pwa/participant-sw.js`의 내용을 `self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", () => self.registration.unregister());` 두 줄로 바꾸고 `frontend/src/main.tsx`의 `setUpParticipantPwa` 호출을 빼서 배포한다. 다음 방문에 휴대폰의 워커가 스스로 지워진다. 화면 코드만 되돌리면 이미 설치된 워커는 남는다(온라인에서는 네트워크 우선이라 새 화면이 나온다). 배포 뒤 `curl -sI https://<도메인>/sw.js`의 `Cache-Control: no-store`와 Cloudflare `cf-cache-status`가 `HIT`가 아닌지 본다.

## 7. 아직 하지 않은 것

- **확인한 것 (2026-11-17, 이 Surface, 가짜 비밀값·임시 프로젝트 이름, 터널 제외):** `backend`·`web` 이미지 빌드, postgres:17 + 백엔드(prod 프로필) 기동과 Flyway 11개 적용, 세 서비스 healthy. nginx를 거쳐 `/`와 SPA 경로 200, `/api/v1/operator/me` 401, `/oauth2/authorization/google`이 `redirect_uri=https://scene.greengroove.app/login/oauth2/code/google`로 302. 메모리는 백엔드 약 330 MB, postgres 약 50 MB. 확인 뒤 임시 스택과 볼륨은 지웠다.
- **운영 기동 (2026-11-17 00:55):** `~/scene`(main `4f02023`)에서 `docker compose up -d --build`. 터널 연결 4개 등록, 외부에서 `https://scene.greengroove.app/` 200, `/api/v1/operator/me` 401, Google 로그인 시작이 실제 클라이언트 ID와 올바른 `redirect_uri`로 302.
- **실제 클릭 (2026-11-17, 사용자):** 첫 관리자 Google 로그인 성공. 서버 DB에서 조직 1개·사용자 1명·멤버 1명·Google 계정 연결 1건 생성 확인.
- **아직 확인하지 않은 것:** 행사 만들기와 운영진 초대, 휴대폰 신청, 백업·복구(4절), Windows 재부팅 뒤 자동 기동(9절 체크리스트).
- 자동 배포 확인 (2026-11-17, 서버 검증): 변경 없음 실행, `--force` 배포 1회(덤프 → 빌드 → 스모크 통과), 스모크 주소를 틀리게 주어 실패·되돌림 경로 1회 실행. 되돌린 뒤 스모크가 통과하는 경우와 실제 DB 변경이 있는 배포는 아직 겪지 않았다. cron을 통한 실제 병합 반영 결과는 #257에 남긴다.
- **장애 기록 (2026-11-17 15:00 ~ 11-18 22:00):** cron에서 실행된 코드 배포 9건이 모두 이미지 pull 단계에서 실패했다(위 `desktop.exe` 문제). 손으로 실행한 시험은 Windows PATH가 있는 셸이라 통과해서 놓쳤다. 빌드 전에 실패해 사이트는 이전 버전(8f64cdb)으로 계속 떠 있었다. 수정 뒤 cron과 같은 환경(`env -i`, 짧은 PATH)으로 main `b5075b1`을 배포해 V16까지 Flyway 적용과 스모크 통과를 확인했다(서버 검증). 빌드 실패 시 컨테이너를 건드리지 않는 경로는 아직 실행해 보지 않았다.
- 알림·가동 확인(8절), 재부팅 확인(9절), 배포 규칙(10절)은 스크립트와 문서가 준비됐고(2026-11-19, #409·#410·#411), Surface에서의 설정과 확인은 아직이다.

## 8. 알림과 가동 확인 (#409, 2026-11-19)

서버 안의 스크립트는 자기 실패를 알리고, 서버 밖의 서비스는 서버가 통째로 멈춘 것(집 전기·인터넷, WSL 종료)을 알린다. 서버 안에서는 서버 중단을 알릴 수 없기 때문이다.

### 8.1 무엇이 어디로 오나

| 상황 | 누가 알리나 | 받는 곳 |
|---|---|---|
| 배포 완료, 빌드 실패, 배포 실패와 되돌림(성공·실패), 배포 전 덤프 실패 | `auto-deploy.sh` | `SCENE_ALERT_URL` |
| main의 CI 실패, CI 결과를 1시간째 못 읽음, 30분째 `git fetch` 실패, 운영 사본에 손댄 파일, 동결 켜기·끄기, 그 밖의 예상 못 한 중단 | `auto-deploy.sh` | `SCENE_ALERT_URL` |
| 백업 실패(어느 단계인지) | `backup.sh` | `SCENE_ALERT_URL` + `BACKUP_HEARTBEAT_URL/fail` |
| 백업이 아예 안 돎(cron 꺼짐, 서버 꺼짐) | 외부 heartbeat 서비스 | `BACKUP_HEARTBEAT_URL`이 하루 넘게 안 불림 |
| 자동 배포 cron이 멈춤, WSL·Surface가 꺼짐 | 외부 heartbeat 서비스 | `SCENE_DEPLOY_HEARTBEAT_URL`이 15분 넘게 안 불림 |
| 사이트 중단(집 전기·인터넷, 터널, nginx, 백엔드, DB) | 외부 가동 확인 서비스 | `https://scene.greengroove.app/actuator/health`가 `UP`이 아님 |
| 재부팅 뒤 다시 켜짐 / 켜졌지만 응답 없음 | `boot-check.sh` (cron `@reboot`) | `SCENE_ALERT_URL` |

- 세 값은 모두 `.env`에 넣고 비워 두어도 된다. 비어 있으면 아무것도 보내지 않고 기존 동작 그대로다.
- 알림 본문은 한 줄이다. 들어가는 것은 주소(`scene.greengroove.app`), 단계 이름, 커밋 앞 7자리, 서비스 이름과 상태뿐이다. 비밀값·이름·전화번호·DB 내용·로그는 넣지 않는다. 자세한 내용은 서버의 `auto-deploy.log`·`backup.log`·`boot-check.log`에서 본다.
- 같은 종류의 알림은 6시간에 한 번만 보낸다(`SCENE_ALERT_DEDUPE_HOURS`). 같은 커밋의 빌드 실패는 다시 시도하지 않으므로 한 번만 온다.
- 알림 주소에는 토큰이 들어 있다. 스크립트는 주소를 기록에 남기지 않는다. 알림 전송이 실패해도 배포·백업은 계속된다.
- 준비 확인 주소: `GET /actuator/health`는 백엔드와 DB가 모두 살아 있을 때만 `{"status":"UP"}`(200)이고, 아니면 503이다. 세부 정보는 보이지 않는다(`show-details: never`). nginx는 이 한 경로만 백엔드로 넘긴다(`frontend/nginx.conf`). 이 변경이 배포되기 전에는 이 주소가 화면(HTML)을 돌려준다.

### 8.2 서버 밖 가동 확인: 비교와 추천

| 방법 | 비용 | 간격 | 알림 | 판단 |
|---|---|---|---|---|
| **UptimeRobot** (HTTP 키워드 확인) | 무료 50개 | 5분 | 휴대폰 앱 푸시, 이메일, 웹훅 | **추천(주)**. 주소를 직접 확인하므로 집 정전·인터넷 장애·백엔드 장애를 모두 잡는다 |
| **Healthchecks.io** (heartbeat) | 무료 20개 | 받는 쪽 기준 | 이메일, 앱 연동(Discord, Telegram 등) | **추천(heartbeat)**. 백업·자동 배포가 "안 돈 것"을 잡는다 |
| GitHub Actions 예약 실행 (`.github/workflows/uptime.yml`) | 공개 저장소라 무료 | 15분으로 적었지만 실제로는 하루 두 번 남짓 돈다(2026-12-06~13, 7일에 13번) | `SCENE_ALERT_URL` 저장소 비밀값, 실패 메일 | **보조**. 저장소에 구현했다. 이것만 믿으면 반나절 넘게 모를 수 있다 |
| Cloudflare Tunnel 상태 알림 (Zero Trust → Notifications) | 무료(Zero Trust 플랜 포함) | 터널 상태가 바뀔 때 | 이메일. 웹훅은 유료 영역 조건이 있어 확인 필요 | **보조**. 터널만 보고 백엔드·DB는 못 본다 |
| Cloudflare Health Checks | 유료 요금제 기능으로 안다 | — | — | 제외(가입 화면에서 확인) |

- 추천 조합: UptimeRobot(5분) + Healthchecks.io heartbeat 2개 + `uptime.yml`(보조) + Cloudflare 터널 이메일 알림(보조).
- **12월 안에 먼저 켤 것(약 20분):** ① UptimeRobot 모니터와 휴대폰 앱 푸시(8.4의 5) ② ntfy로 `SCENE_ALERT_URL`(8.4의 1·2·6) ③ Healthchecks.io heartbeat 2개(8.4의 3·4). ①만 켜도 "서버가 멈춰도 아무도 모른다"는 풀린다. ②·③은 배포·백업이 조용히 실패하는 것을 잡는다.
- 2026-12-13 확인: `https://scene.greengroove.app/actuator/health`는 200, 본문 `{"groups":["liveness","readiness"],"status":"UP"}`. 8.4의 키워드 `"status":"UP"`가 그대로 맞는다. UptimeRobot 무료는 회사 사이트에도 쓸 수 있다고 자기 블로그에 적었지만(2026), 새 계정 한도가 10개라는 글도 있다. 이 일에는 모니터 1개면 된다.
- "서버를 끄면 5분 안에 알림"은 UptimeRobot 무료의 5분 간격이라 최악의 경우 5분을 조금 넘을 수 있다. 실제로 꺼 보고 걸린 시간을 적는다(8.5). 더 빨라야 하면 1분 간격 유료 요금제를 쓴다.
- 요금제·한도는 2026-11-19에 검색으로 확인한 것이다. 가입할 때 화면에서 다시 본다.

### 8.3 알림 채널 고르기 (`SCENE_ALERT_URL`)

웹훅 주소 하나를 받는다. 주소 모양으로 보내는 형식을 정하고, 맞지 않으면 `SCENE_ALERT_FORMAT=text|discord|slack|telegram`으로 정한다.

| 채널 | 주소 예 | 장점 | 주의 |
|---|---|---|---|
| **ntfy** (추천) | `https://ntfy.sh/<길고 무작위인 토픽>` | 가입 없음, 무료, 앱에서 토픽만 구독 | 토픽 이름이 곧 비밀번호다. `openssl rand -hex 16`으로 만든다. 공용 서버라 본문은 한 줄 요약만 보낸다 |
| Discord | `https://discord.com/api/webhooks/<id>/<token>` | 운영진과 채널 하나로 함께 받기 쉽다 | 서버(길드)와 채널을 만들어야 한다 |
| Telegram | `https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>` | 운영진 단톡방에 바로 | BotFather로 봇을 만들고 chat id를 알아내야 한다 |
| Slack | `https://hooks.slack.com/services/...` | 이미 Slack을 쓰면 | 무료 워크스페이스의 기록 보관 제한 |

- 추천: 혼자 받으면 ntfy, 운영진이 함께 받아야 하면 Telegram 또는 Discord. 결정은 #409의 "결정 대기"에 있다.
- UptimeRobot·Healthchecks.io는 자기 앱 푸시나 이메일로 따로 알린다. 같은 채널(예: Telegram)로 모으고 싶으면 각 서비스의 연동 화면에서 붙인다.

### 8.4 설정 순서 (Surface와 휴대폰에서, 사용자)

1. 알림 채널을 고르고 휴대폰 앱을 설치한다. ntfy라면 앱에서 토픽을 구독한다.
2. `~/scene/deploy/home/.env`에 `SCENE_ALERT_URL=`을 채운다(`.env.example` 참고). 시험: `~/scene/deploy/home/auto-deploy.sh --test-alert` → 휴대폰에 "시험 알림"이 오는지 본다.
3. Healthchecks.io에 가입하고 check 두 개를 만든다.
   - `scene-auto-deploy`: Period 5분, Grace 10분 → Ping URL을 `SCENE_DEPLOY_HEARTBEAT_URL`에
   - `scene-backup`: Cron `30 3 * * *`, 시간대 `Asia/Seoul`(서버 시간대와 맞춘다), Grace 2시간 → Ping URL을 `BACKUP_HEARTBEAT_URL`에
   - Integrations에서 휴대폰으로 받을 채널(이메일은 기본)을 켠다.
4. 5분 기다려 `scene-auto-deploy`가 초록인지 본다. 백업은 `~/scene/deploy/home/backup.sh`를 한 번 돌려 `scene-backup`이 초록이 되는지 본다.
5. UptimeRobot에 가입하고 모니터를 만든다: 종류 **Keyword**, URL `https://scene.greengroove.app/actuator/health`, 키워드 `"status":"UP"`, "키워드가 없으면 장애", 간격 5분. 휴대폰 앱을 설치하고 푸시 알림을 켠다. (위 nginx 변경이 배포된 뒤에 만든다.)
6. GitHub 저장소 → Settings → Secrets and variables → Actions → New repository secret: 이름 `SCENE_ALERT_URL`, 값은 2와 같은 주소. Actions 탭에서 `uptime` 워크플로를 **Run workflow**로 한 번 돌려 초록인지 본다.
7. Cloudflare Zero Trust → Notifications(또는 계정 Notifications) → **Tunnel Health Alert**를 이메일로 만든다.
8. `boot-check.sh`의 cron 줄을 넣는다(9절).

### 8.5 확인할 것 (사용자, Surface에서)

- [ ] `--test-alert`가 휴대폰에 온다
- [ ] 두 heartbeat가 초록이다
- [ ] **서버 중단:** `docker compose stop web` → 알림이 몇 분 만에 오는지 적는다 → `docker compose start web` → 복구 알림
- [ ] **WSL 중단:** Windows에서 `wsl --shutdown` → UptimeRobot과 `scene-auto-deploy` heartbeat 알림 → Surface 재부팅으로 복구(9절 확인과 함께 해도 된다)
- [ ] **백업 실패:** `.env`의 `BACKUP_REMOTE`를 잠시 없는 원격(`nope:x`)으로 바꾸고 `backup.sh` → 실패 알림(단계 `upload`)과 heartbeat 빨강 → 되돌리고 다시 실행해 초록
- [ ] 배포 알림은 다음 실제 병합 때 "배포 완료"가 오는지 본다

## 9. 재부팅 뒤 자동 시작 (#410, 2026-11-19)

### 9.1 부팅 순서

| 순서 | 무엇이 | 무엇을 켜나 | 확인 |
|---|---|---|---|
| 1 | Windows 시작 | 로그인 없이도 작업 스케줄러가 돈다 | 2의 작업이 "사용자가 로그온했는지 여부에 관계없이 실행"인지 |
| 2 | 작업 스케줄러 **Start WSL Server** (트리거: 시스템 시작 시) | WSL Ubuntu | `wsl -l -v`에서 `Running` |
| 3 | WSL이 계속 살아 있음 | — | 아래 9.2. 할 일이 없으면 WSL이 스스로 꺼질 수 있다 |
| 4 | WSL 안의 systemd (`/etc/wsl.conf`의 `[boot] systemd=true`) | `docker.service`, `cron.service` | `systemctl is-enabled docker cron` |
| 5 | Docker | `restart: unless-stopped`인 컨테이너 | `docker compose ps` |
| 6 | cron `@reboot` → `boot-check.sh` | 멈춰 있던 서비스가 있으면 `docker compose up -d --wait`(빌드 없음), 공개 주소 확인, 알림 | 휴대폰 "재부팅 뒤 다시 켜졌습니다" |
| 7 | cron | 5분마다 `auto-deploy.sh`, 매일 03:30 `backup.sh` | heartbeat 초록 |

`boot-check.sh` cron 줄 (`crontab -e`):

```
@reboot sleep 60 && /home/user/scene/deploy/home/boot-check.sh >> /home/user/.local/state/scene-deploy/boot-check.log 2>&1 # scene-boot-check
```

연결된 모든 단계를 한 번에 보려면: `~/scene/deploy/home/boot-check.sh --report` (알림은 보내지 않는다).

### 9.2 빈 곳과 조치

- **WSL이 스스로 꺼질 수 있다.** 작업 동작이 `wsl.exe -d Ubuntu --exec /bin/true`이면 명령이 바로 끝난다. WSL은 연결된 Windows 쪽 프로세스가 없으면 잠시 뒤 배포판과 VM을 끈다고 알려져 있고, systemd만으로는 막지 못한다는 보고가 있다(버전마다 다르다). 지금까지 살아 있던 이유는 확인하지 않았다(열어 둔 터미널 등). 조치:
  - 작업 동작을 `wsl.exe`, 인수 `-d Ubuntu --exec /bin/sh -c "exec sleep infinity"`로 바꾼다. 작업 설정의 **"다음 기간 이상 작업이 실행되면 중지"(기본 3일)를 끈다.** 이 `wsl.exe`가 떠 있는 동안 WSL이 유지된다.
  - `%UserProfile%\.wslconfig`에 다음을 넣는다(없으면 만든다). 바꾼 뒤 `wsl --shutdown`.

```
[wsl2]
vmIdleTimeout=-1
```

- **로그인해야 뜨는가.** Docker가 WSL 안의 Docker Engine이면(`docker info --format '{{.OperatingSystem}}'`가 `Ubuntu …`) 로그인이 필요 없다. `Docker Desktop`이라고 나오면 Windows 로그인 뒤에야 뜨므로, 자동 로그인을 켜거나 WSL 안의 Docker Engine으로 바꿔야 한다.
- **Windows 업데이트 재부팅.** 수련회 전주부터 끝날 때까지 Windows 업데이트를 일시 중지한다(설정 → Windows 업데이트 → 업데이트 일시 중지). 활성 시간도 넓혀 둔다.
- **정전.** Surface는 배터리(50% 제한)로 버틴다. 배터리가 바닥나 꺼지면 전기가 돌아와도 스스로 켜지는지 확인하지 않았다. 켜지지 않으면 집에 있는 사람이 전원 버튼을 눌러야 한다(6절 연락).
- **손으로 멈춘 컨테이너.** `docker compose stop`으로 멈춘 서비스는 `unless-stopped`라서 재부팅 뒤에도 그대로 멈춰 있다. `boot-check.sh`가 `up -d`로 올린다.
- **같은 기기의 `ongi` 스택**은 이 순서와 따로 움직인다. 메모리를 함께 쓰므로 재부팅 직후 느릴 수 있다.

### 9.3 재부팅 확인 체크리스트 (사용자, Surface에서)

- [ ] `crontab -l`에 `# scene-auto-deploy`, `# scene-backup`, `# scene-boot-check` 세 줄이 있다
- [ ] `boot-check.sh --report`가 모두 `[ok]`다(알림 값을 아직 안 넣었다면 그 줄만 FAIL)
- [ ] 작업 스케줄러 **Start WSL Server**: 트리거 "시스템 시작 시", "사용자가 로그온했는지 여부에 관계없이 실행", 동작이 `sleep infinity`, 3일 중지 꺼짐 (9.2)
- [ ] `.wslconfig`의 `vmIdleTimeout=-1`
- [ ] Windows 업데이트 일시 중지 날짜
- [ ] **실제 재부팅:** 시작 → 다시 시작. **로그인하지 않고** 기다린다. 휴대폰 LTE로 사이트가 열리기까지 걸린 시간과 "재부팅 뒤 다시 켜졌습니다" 알림 시각을 적는다
- [ ] 30분 뒤 로그인하지 않은 상태 그대로 사이트가 열린다(WSL이 꺼지지 않았다)
- [ ] 로그인해서 `docker compose ps` 모두 `healthy`·`running`, `~/.local/state/scene-deploy/boot-check.log`에 결과
- [ ] 결과를 #410에 남긴다

## 10. 배포 규칙 (#411, 2026-11-19)

스테이징이 없어 main 병합이 곧 운영 배포다. 병합 뒤 5분 안에 서버가 가져가고, 코드가 바뀌었으면 몇 분 안에 다시 뜬다.

### 10.1 병합 전 확인 (모든 PR)

- [ ] `ci-ok`와 `docs-check`가 초록이다(빨강이면 서버는 배포하지 않고 알린다)
- [ ] 동결 중이 아니다(10.3). 동결 중이면 급한 수정만, 10.3 순서로
- [ ] DB를 바꾸는가: `backend/src/main/resources/db/migration/`에 새 파일이 있으면 10.2를 따른다
- [ ] `deploy/home/compose.yaml`이나 `.env`에 새 값이 필요한가: 필요하면 **병합 전에** 서버 `.env`에 먼저 넣는다(값이 없으면 compose가 멈춘다)
- [ ] 신청이 몰리는 시간(공지 직후 등)을 피한다
- [ ] 병합한 사람이 뒤 15분 동안 휴대폰을 본다: "배포 완료" 또는 실패 알림. 알림 설정 전이면 사이트를 직접 연다

### 10.2 12/15 이후 DB를 바꾸는 PR

배포가 실패하면 코드는 되돌아가지만 Flyway 변경은 되돌아가지 않는다. 그래서 집 밖 백업을 먼저 받는다.

1. 집 밖 백업은 서버가 배포 직전에 스스로 받는다(`auto-deploy.sh`가 `backup.sh`를 먼저 돌린다, 2026-12-14). 실패하면 배포하지 않고 알림이 온다. `--status`의 `off-site backup:` 줄에 마지막 백업 시각이 나온다. 배포 전 덤프(`~/scene-backups/pre-deploy-*`)는 같은 디스크라 이것을 대신하지 않는다.
2. PR을 병합한다. **2027-02-01부터는 DB 변경이 든 커밋은 배포되지 않는다**(`freeze-dates`의 `db-from`, 10.3).
3. "배포 완료"를 기다리고 사이트에서 바뀐 화면을 한 번 연다.
4. 실패·되돌림 알림이 오면: 먼저 `auto-deploy.sh --pause "DB 복구"`로 자동 배포를 멈춘다. 바뀐 DB에서 이전 코드가 뜨는지 본다. 뜨지 않으면 배포 전 덤프나 1의 백업으로 복구한다. 복구 순서는 4절의 복구 리허설과 같고, 실제 키로 한 리허설(J1)에서 운영 DB에 쓰는 순서까지 확인한 뒤 여기에 적는다.

### 10.3 수련회 배포 동결

- **기간 (2026-12-14, 수련회 2027-02-25~27):** [`deploy/home/freeze-dates`](../../deploy/home/freeze-dates)에 적어 main에 병합해 두었다. 서버가 날짜(한국 시간)를 보고 스스로 걸고 푼다.
  - 2027-02-01부터: DB 변경(Flyway 파일)이 든 커밋은 보류한다. 다른 커밋은 배포된다.
  - 2027-02-22부터 2027-02-27까지: 모든 커밋을 보류한다. 02-28에 그동안 병합된 것이 함께 배포된다.
  - 줄은 `db-from`, `all-from`, `until`(그날 포함) 세 가지다. 날짜를 바꾸려면 이 파일을 고치는 PR을 병합한다. 잘못 쓴 파일은 모든 배포를 보류하므로 오타가 배포를 통과시키지는 않는다. 규칙과 시험: `freeze.sh`, `bash deploy/home/test-freeze.sh`.
- **날짜와 상관없이 바로 거는 법 (어디서나):** main에 `deploy/home/FREEZE` 파일을 더하는 PR을 병합한다. 파일 안에는 기간과 이유를 한 줄 적는다. 서버는 이 파일이 있는 커밋을 배포하지 않고 "배포 동결 중" 알림을 한 번 보낸다. `auto-deploy.sh --status`의 `freeze:` 줄로도 본다.
- **동결 푸는 법:** `deploy/home/FREEZE`를 지우는 PR을 병합한다. 그동안 병합된 것이 모두 함께 배포된다.
- **서버에서 바로 멈추는 법:** `auto-deploy.sh --pause "이유"` / `--resume`. 이 기기에서만 켜고 끌 수 있으므로, 집을 떠나는 수련회 동결에는 FREEZE 파일을 쓴다. `--pause`가 켜져 있으면 FREEZE와 상관없이 아무것도 배포하지 않는다.
- **동결 중 급한 수정:**
  1. 정말 수련회 진행을 막는 문제인지 운영진과 정한다. 화면 문구·편의 기능은 기다린다.
  2. 고칠 것만 담은 PR을 만들고 CI를 통과시킨다. 동결 중에는 다른 PR을 병합하지 않는다(급한 수정과 함께 배포된다).
  3. DB를 바꾸면 10.2의 백업이 필요한데, 수련회장에서는 Surface에 손이 닿지 않는다. 그래서 동결 중 급한 수정은 DB를 바꾸지 않는 것으로 한정한다.
  4. Squash and merge 할 때 커밋 메시지 본문에 다음 한 줄을 넣는다: `Deploy-During-Freeze: yes`
  5. 10분 안에 "배포 완료" 또는 실패 알림을 확인한다. 실패하면 서버가 이전 버전으로 되돌린다.
- **서버 앞에서 바로 배포:** `auto-deploy.sh --force`는 `--pause`와 FREEZE를 모두 무시하고 지금의 origin/main을 배포한다.

### 10.4 확인할 것 (사용자, Surface에서)

- [ ] `auto-deploy.sh --pause "시험"` → 알림 → `--status`에 PAUSED → `--resume` → 알림
- [ ] `--status`에 `freeze dates:` 줄과 `off-site backup:` 줄이 나온다(이 변경이 배포된 뒤)
