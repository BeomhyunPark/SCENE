# 클라우드 서버로 옮기기 (AWS Lightsail 서울)

- 상태: **옮길 곳 결정 (2026-12-25, 사용자)**. 실제 이전은 아직이다. 옮기기 전까지 운영은 [홈서버](home-server.md)다.
- 이유: 집의 전기·인터넷·기기 중 하나만 멈춰도 앱이 멈추고, 밖에서는 고칠 수 없다(2026-12-25 장애).
- 서버: Lightsail 서울(`ap-northeast-2`), Ubuntu 24.04, 2 vCPU·4 GB·SSD 80 GB, 월 $24(부가세 별도), 자동 스냅샷(7일 보관). 부하 연습에서 모자라면 스냅샷으로 8 GB(월 $44)를 새로 만든다.
- **연습 결과 (2026-12-26, 이 서버 4 GB):** 300명 동시 신청 26.6초(가장 늦은 제출 22.5초), 300명 동시 다시 들어오기 19.1초, 당일 5분(화면 300개·접수대 3대) 6,452건, 모두 오류 0. 백엔드 메모리 최대 525 MiB, 재시작 없음. 부하를 보내는 프로그램도 같은 서버에서 돌았다. 동시 신청이 nginx 한도 30초에 가깝지만 8 GB도 vCPU가 2개라 나아지지 않으므로 4 GB로 간다.
- 구성은 홈서버와 같다: `deploy/home/`의 compose, Cloudflare Tunnel, 자동 배포, R2 암호화 백업. 배포 규칙과 동결(home-server.md 10절), 백업·복구(4절)도 그대로 쓴다.

## 1. 지켜야 할 것

1. **두 서버의 `cloudflared`를 동시에 켜지 않는다.** 같은 터널에 둘이 붙으면 Cloudflare가 요청을 나눠 보내서, 신청이 두 DB에 갈라져 저장된다.
2. **연습 서버에는 진짜 터널 토큰, 푸시 키, 메일 비밀번호, AI 키를 넣지 않는다.** 복구한 DB에는 실제 참가자가 있어서 예약 작업이 진짜 알림을 한 번 더 보낼 수 있다.
3. 백업을 푸는 age 개인키는 이 서버에도 두지 않는다.
4. 처리방침에 AWS가 적힌 버전이 배포된 뒤에 옮긴다(이용약관 4번).

## 2. 서버 준비 (한 번)

Lightsail에서 만든 인스턴스의 "SSH를 사용하여 연결"로 들어가 실행한다. 먼저 `sudo apt-get update && sudo apt-get -y full-upgrade && sudo reboot`로 최신 상태로 만든다. 스크립트는 Docker, 스왑 4 GB, 한국 시간, 자동 보안 업데이트, `~/scene`을 준비한다. 앱은 켜지 않는다.

```bash
curl -fsSL https://raw.githubusercontent.com/BeomhyunPark/SCENE/main/deploy/home/setup-server.sh -o setup-server.sh && bash setup-server.sh
```

끝나면 나갔다가 다시 들어온다(그래야 `docker`를 `sudo` 없이 쓴다).

- **Tailscale:** 새 서버와 Surface의 WSL 양쪽에 설치하고([공식 안내](https://tailscale.com/kb/1031/install-linux)) 새 서버에서 `sudo tailscale up --ssh --hostname scene-cloud`를 실행한다. 설정 파일과 DB를 이 길로 옮긴다.
- **방화벽:** Lightsail 네트워킹 탭에서 HTTP(80) 규칙을 지운다. 앱은 터널만 쓴다. Tailscale로 들어가는 것을 확인한 뒤 SSH(22)도 지운다. 막히면 콘솔에서 22번을 다시 연다.
- **gh:** 자동 배포가 CI 결과를 읽는 데 쓴다. 권한이 "Public repositories (read-only)"뿐인 토큰을 만들어 `gh auth login --with-token`에 넣는다.
- **rclone:** Surface의 `~/.config/rclone/rclone.conf`를 `scp`로 옮긴다.

## 3. 연습 (옮기기 전)

1. `~/scene/deploy/home/.env`에 연습 값만 넣는다.
   - `SCENE_DB_PASSWORD`, `SCENE_CHECKIN_CODE_SECRET`: `openssl rand -hex 32`로 새로 만든 값
   - `SCENE_GOOGLE_CLIENT_ID`, `SCENE_GOOGLE_CLIENT_SECRET`, `CLOUDFLARE_TUNNEL_TOKEN`: `rehearsal` (가짜 값이라 터널에 붙지 못한다)
   - 나머지는 비워 둔다.
2. 앱만 켠다. `cloudflared`는 넣지 않는다.

```bash
cd ~/scene/deploy/home && docker compose up -d --build --wait postgres backend web
```

3. 응답 확인: `docker compose exec web wget -qO- http://backend:8080/actuator/health`
4. `~/scene/scripts/loadtest/retreat-day.sh`로 300명 몰림과 당일 5분을 돌린다(약 8분, 따로 뜨는 시험용 DB만 쓰고 끝나면 지운다). 오류가 있거나 백엔드가 메모리 부족으로 죽으면 8 GB로 바꾼다. Lightsail 지표에서 CPU 버스트 용량이 얼마나 줄었는지도 적는다.
5. 끝나면 연습 DB까지 지운다. 남겨 두면 옮기는 날 DB 비밀번호가 맞지 않고 표가 겹쳐 복구가 멈춘다. **Surface에서 실행하면 운영 DB가 지워지므로** 가짜 터널 토큰이 있을 때만 돌게 해 두었다.

```bash
cd ~/scene/deploy/home && grep -qx 'CLOUDFLARE_TUNNEL_TOKEN=rehearsal' .env && docker compose down -v
```

## 4. 옮기는 날

30분 안팎 멈출 것으로 본다(추정). 신청이 적은 밤에 하고, 운영진에게 미리 알린다.

**Surface에서**

1. 자동 실행을 끈다: `crontab -e`에서 `# scene-`으로 끝나는 세 줄을 지운다.
2. 바깥 접속을 끊는다. 이때부터 새 신청이 들어오지 않는다.

```bash
cd ~/scene/deploy/home && docker compose stop cloudflared web backend
```

3. 마지막 백업을 받는다: `./backup.sh`
4. 설정 파일을 보낸다.

```bash
scp .env ubuntu@scene-cloud:scene/deploy/home/.env
```

**새 서버에서**

5. DB만 켠다. 백엔드가 먼저 뜨면 빈 표를 만들어 복구와 충돌한다.

```bash
cd ~/scene/deploy/home && chmod 600 .env && docker compose up -d --wait postgres
```

**Surface에서**

6. DB를 바로 옮긴다. 파일로 남기지 않으므로 개인키가 필요 없다. 오류가 하나라도 나면 아무것도 들어가지 않는다.

```bash
set -o pipefail
docker compose exec -T postgres pg_dump -U scene -d scene --no-owner --no-privileges \
  | ssh ubuntu@scene-cloud 'cd scene/deploy/home && docker compose exec -T postgres psql -U scene -d scene -q -v ON_ERROR_STOP=1 --single-transaction' \
  && echo "옮기기 끝"
```

7. 양쪽에서 아래를 실행해 결과가 같은지 본다.

```bash
docker compose exec -T postgres psql -U scene -d scene -Atc "SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1] FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1" | md5sum
```

8. 건수가 같으면 Surface의 컨테이너를 없앤다. 이제 재부팅해도 앱이 켜지지 않는다. **`-v`는 붙이지 않는다**(DB가 지워진다).

```bash
docker compose down
```

**새 서버에서**

9. 전부 켠다.

```bash
docker compose up -d --build --wait
```

10. 휴대폰 LTE로 확인한다: 운영자 Google 로그인, 참가자 카카오 로그인, 명단, 체크인 QR, 휴대폰 알림.
11. 자동 배포·백업·재부팅 확인을 등록하고 백업을 한 번 돌린다.

```bash
./setup-server.sh --cron && ./backup.sh
```

12. 재부팅(`sudo reboot`) 뒤 사이트가 저절로 열리는지 본다.

### 되돌리기

새 서버에 신청이 들어오기 전이면 새 서버에서 `docker compose down`, Surface에서 `docker compose up -d`를 하고 cron 세 줄을 다시 넣는다. 신청이 들어온 뒤에는 6번을 반대 방향으로 해야 하므로 먼저 새 서버를 고친다.

### Surface가 켜지지 않을 때

R2의 가장 최근 백업을 개인키가 있는 기기에서 풀어 새 서버에 넣는다(home-server.md 4절). 백업 뒤에 들어온 신청은 되살릴 수 없다. `.env`의 키는 새로 발급받는다. VAPID 키가 바뀌면 참가자가 알림을 다시 켜야 하고, 체크인 비밀값이 바뀌면 전에 받은 QR이 무효가 된다.

## 5. 옮긴 뒤

- [ ] 2주 동안 이상이 없으면 Surface의 DB 볼륨(`docker volume rm scene_pg-data`)과 `~/scene-backups`, `.env`를 지운다. 참가자 정보가 두 곳에 남지 않게 한다.
- [ ] 가동 감시와 휴대폰 알림(home-server.md 8절)을 새 서버 기준으로 켠다.
- [ ] 수련회 주에는 Docker 업데이트로 앱이 다시 뜨지 않게 묶는다: `sudo apt-mark hold docker.io containerd`. 끝나면 `sudo apt-mark unhold docker.io containerd`.
- [ ] home-server.md와 hosting-decision.md의 상태를 "클라우드로 옮김"으로 바꾼다.
