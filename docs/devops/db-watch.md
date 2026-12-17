# 운영 DB 직접 보기

- 상태: 준비 (2026-12-17, [#1266](https://github.com/BeomhyunPark/SCENE/issues/1266)). Surface에서 계정 만들기와 접속 확인은 아직이다(아래 확인 목록).
- 파일: [`deploy/home/db-readonly.sh`](../../deploy/home/db-readonly.sh)·[`db-readonly.sql`](../../deploy/home/db-readonly.sql)(읽기 전용 계정), [`db-watch-queries.sql`](db-watch-queries.sql)(감시 쿼리)

## 1. 구성

```
내 PC (DBeaver) ──SSH 터널──▶ Surface(Windows, OpenSSH) ─▶ localhost:15432 ─▶ WSL ─▶ postgres 컨테이너
                    (Tailscale 안에서)
```

- DB 포트는 Surface 안의 `127.0.0.1:15432`에만 열린다(`compose.yaml`). 공유기·인터넷·집 와이파이에서는 닿지 않는다.
- 밖에서 닿는 길은 SSH 하나이고, SSH도 Tailscale(내 기기끼리만 보이는 사설망) 안에서만 쓴다. 공유기 포트를 열지 않는다.
- 접속 계정은 `scene_ro`. 읽기만 된다. 앱이 쓰는 `scene` 계정(관리자 권한)으로는 직접 붙지 않는다.

`scene_ro`가 못 하는 것:

| 막힌 것 | 이유 |
|---|---|
| 쓰기·지우기·표 만들기 | 권한 없음. 실수로 `UPDATE`를 쳐도 바로 실패한다 |
| 참가자 전체 전화번호·PIN | `participants`의 `phone`·`phone_key`·`pin_hash`는 빠진다. 끝 4자리(`phone_last4`)는 보인다 |
| 운영자 로그인 세션 | `spring_session*` 표는 빠진다. 새면 남이 로그인한 채로 들어올 수 있다 |
| 30초 넘는 쿼리, 동시 접속 4개 이상 | 무거운 쿼리가 앱을 느리게 하지 않게 |

## 2. Surface에서 한 번 (사용자)

1. **이 변경이 배포됐는지 본다.** 병합되면 자동 배포가 postgres 컨테이너를 다시 만든다(몇 초 끊김). WSL에서:
   `docker compose -f ~/scene/deploy/home/compose.yaml port postgres 5432` → `127.0.0.1:15432`
2. **계정 만들기.** WSL에서 `~/scene/deploy/home/db-readonly.sh`. 마지막에 나오는 비밀번호를 비밀번호 관리자에 바로 저장한다. 다시 실행하면 새 비밀번호가 나오고 이전 것은 막힌다(잃어버렸을 때도 이렇게).
3. **Windows에서 포트가 보이는지.** PowerShell: `Test-NetConnection localhost -Port 15432` → `TcpTestSucceeded : True`.
   False면 WSL의 localhost 전달이 꺼진 것이다. `%UserProfile%\.wslconfig`의 `[wsl2]`에 `localhostForwarding=true`가 빠졌거나 `false`인지 보고, 고친 뒤 `wsl --shutdown`.
4. **OpenSSH 서버 켜기.** 설정 → 시스템 → 선택적 기능 → 기능 추가 → "OpenSSH 서버". 관리자 PowerShell:
   ```powershell
   Start-Service sshd
   Set-Service sshd -StartupType Automatic
   ```
5. **Tailscale.** Surface와 내 PC 둘 다 [tailscale.com](https://tailscale.com/download)에서 설치하고 같은 계정으로 로그인한다. 관리 화면에서 Surface의 이름(예: `surface`)을 확인한다. Surface는 "Key expiry"를 끈다(만료되면 수련회 중 접속이 끊긴다).

## 3. 내 PC에서 한 번 (사용자)

1. **SSH 키 만들기.** PowerShell: `ssh-keygen -t ed25519` (엔터 세 번 대신 키 비밀번호를 정해도 된다). 공개 키는 `C:\Users\<나>\.ssh\id_ed25519.pub`.
2. **Surface에 공개 키 넣기.** Surface의 Windows 계정이 관리자면 키는 `C:\ProgramData\ssh\administrators_authorized_keys`에 넣어야 한다(사용자 폴더의 `authorized_keys`는 무시된다). Surface 관리자 PowerShell에서 공개 키 한 줄을 붙여 넣고 권한을 맞춘다:
   ```powershell
   Add-Content C:\ProgramData\ssh\administrators_authorized_keys "<id_ed25519.pub 내용 한 줄>"
   icacls C:\ProgramData\ssh\administrators_authorized_keys /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F"
   ```
3. **키로 들어가지는지.** 내 PC에서 `ssh <Surface의 Windows 사용자 이름>@surface` → 비밀번호를 묻지 않고 들어가면 된다.
4. **비밀번호 로그인 끄기.** 3이 된 뒤에만. Surface의 `C:\ProgramData\ssh\sshd_config`에서 `PasswordAuthentication no`(앞의 `#` 지우기) → 관리자 PowerShell `Restart-Service sshd`.
5. **DBeaver 연결.** [DBeaver Community](https://dbeaver.io/download/) → 새 연결 → PostgreSQL.
   - Main: Host `localhost`, Port `15432`, Database `scene`, Username `scene_ro`, Password(2.2의 것, "Save password").
   - SSH 탭: "Use SSH Tunnel" 켜기, Host `surface`, Port `22`, User `<Surface의 Windows 사용자 이름>`, Authentication "Public Key", Private key `C:\Users\<나>\.ssh\id_ed25519`.
   - General: Connection type **Production**, "Read-only connection" 켜기. 창 테두리가 빨갛게 보여 운영 DB인 것을 잊지 않는다.
   - "Test Connection" → 성공.
6. [`db-watch-queries.sql`](db-watch-queries.sql)을 DBeaver의 SQL 편집기로 연다(File → Open File). 볼 쿼리에 커서를 두고 Ctrl+Enter.

DBeaver 없이 잠깐 볼 때: `ssh -L 15432:localhost:15432 <사용자>@surface`를 켜 둔 채로 `psql -h localhost -p 15432 -U scene_ro scene`.

## 4. 쿼리 모음

[`db-watch-queries.sql`](db-watch-queries.sql). 시각은 모두 한국 시간이다.

| 번호 | 볼 때 |
|---|---|
| 1 행사별 한눈에 | 매일. 신청·오늘 새 신청·취소·체크인·귀가 |
| 2 오늘 시간대별 신청 | 신청을 열거나 공지를 보낸 직후 |
| 3 최근 신청·수정·취소 30건 | 참가자가 "신청했는데 안 보여요" 할 때 |
| 4 같은 이름 두 번 신청 | 마감 전 정리 |
| 5 회비 낸 사람·안 낸 사람 | 회비 마감 전 |
| 6·7 AI 크레딧·기능별 사용량 | 주 1회, 또는 한도 알림이 왔을 때 |
| 8 운영자 활동·최근 기록 | 누가 무엇을 바꿨는지 볼 때 |
| 9 접속 수·오래 도는 쿼리·크기 | 앱이 느릴 때 |
| 10 마지막 DB 변경 | DB를 바꾸는 배포 직후 |

**서버 오류는 DB에 없다.** 백엔드 로그에서 본다. Surface WSL에서:
`docker compose -f ~/scene/deploy/home/compose.yaml logs --since 24h backend | grep -E "ERROR|Exception" | tail -50`
(SSH로 Surface에 들어간 뒤 `wsl` 입력 → 위 명령)

## 5. 지킬 것

- 운영 DB에서 고칠 것이 보이면 DB를 직접 고치지 않고 앱 화면에서 고친다. 앱 화면으로 안 되는 것은 이슈로 남긴다.
- 쿼리 결과를 CSV로 내보내면 개인정보다. 다 본 뒤 지우고, 메신저·메일로 보내지 않는다.
- 계정을 없애려면: WSL에서 `docker compose -f ~/scene/deploy/home/compose.yaml exec postgres psql -U scene -d scene -c "DROP OWNED BY scene_ro; DROP ROLE scene_ro;"`
- 참가자 표에 열이 새로 생기는 DB 변경이 배포되면 `db-readonly.sh`를 한 번 더 실행해야 그 열이 보인다(비밀번호도 바뀐다). 새 표는 저절로 보인다.

## 6. 확인 목록 (사용자)

- [ ] 2.1 `127.0.0.1:15432` (배포 뒤)
- [ ] 2.2 `db-readonly.sh` 실행, 비밀번호 저장
- [ ] 2.3 `TcpTestSucceeded : True`
- [ ] 3.3 키로 SSH 접속
- [ ] 3.5 DBeaver Test Connection 성공
- [ ] DBeaver에서 `UPDATE events SET name = name;` → 오류가 나야 한다 (읽기 전용 확인)
- [ ] 집 밖(휴대폰 테더링)에서 Tailscale 켜고 3.5 다시 성공
