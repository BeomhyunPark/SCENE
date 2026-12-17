# 운영 DB 직접 보기·고치기

- 상태: 준비 (2026-12-17, [#1266](https://github.com/BeomhyunPark/SCENE/issues/1266)). Surface에서 설정과 접속 확인은 아직이다(6절).
- 파일: [`deploy/home/db-accounts.sh`](../../deploy/home/db-accounts.sh)(계정), [`db-watch-queries.sql`](db-watch-queries.sql)(보기), [`db-fix-queries.sql`](db-fix-queries.sql)(현장 수정)

## 1. 구성

```
내 PC (DBeaver) ──Tailscale──▶ scene-server(Surface의 WSL) ─▶ localhost:15432 ─▶ postgres
```

- Tailscale은 내 기기끼리만 보이는 사설망이다. 집에서도 수련회장에서도 같은 주소(`scene-server:15432`)로 붙는다. 공유기 포트는 열지 않는다.
- DB 포트는 WSL 안의 `127.0.0.1:15432`에만 열린다(`compose.yaml`). Tailscale이 이 포트를 내 기기에만 넘긴다.
- 계정은 둘이다. 앱이 쓰는 `scene`(관리자)으로는 붙지 않는다.

| 계정 | 언제 | 할 수 있는 것 | 못 하는 것 |
|---|---|---|---|
| `scene_ro` (보기) | 평소 | 읽기 | 쓰기 전부, 참가자 전체 전화번호·PIN, 운영자 로그인 세션 |
| `scene_fix` (고치기) | 현장에서 고칠 때만 | 줄 읽기·고치기·지우기 | 표 만들기·지우기·바꾸기, DB 변경 기록, 운영자 로그인 세션 |

`scene_fix`는 앱이 쓰는 줄을 5초 넘게 기다리지 않고, 5분 넘게 커밋하지 않은 수정은 저절로 되돌린다. 커밋을 잊어도 앱이 멈추지 않는다.

## 2. Surface에서 한 번 (사용자, WSL 터미널)

1. **이 변경이 배포됐는지 본다.** 병합되면 자동 배포가 postgres를 다시 띄운다(몇 초 끊김).
   `docker compose -f ~/scene/deploy/home/compose.yaml port postgres 5432` → `127.0.0.1:15432`
2. **계정 만들기.** `~/scene/deploy/home/db-accounts.sh` → 비밀번호 두 개가 한 번만 나온다. 바로 저장한다.
   잃어버리면 다시 실행한다(`ro`나 `fix`를 붙이면 그 계정만). 이전 비밀번호는 막힌다.
3. **Tailscale.**
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up --ssh --hostname scene-server
   sudo tailscale serve --bg --tcp 15432 tcp://localhost:15432
   ```
   두 번째 줄이 보여 주는 주소를 브라우저로 열어 로그인한다. 그다음 [Tailscale 관리 화면](https://login.tailscale.com/admin/machines)에서 `scene-server` → "Disable key expiry"(만료되면 수련회 중에 끊긴다).

## 3. 내 PC에서 한 번 (사용자)

1. [Tailscale](https://tailscale.com/download) 설치, 2.3과 같은 계정으로 로그인.
2. [DBeaver Community](https://dbeaver.io/download/) 설치 → 새 연결 → PostgreSQL을 두 번 만든다.

   | | SCENE 보기 | SCENE 고치기 |
   |---|---|---|
   | Host / Port / Database | `scene-server` / `15432` / `scene` | 같음 |
   | Username | `scene_ro` | `scene_fix` |
   | General → Connection type | Production | Production |
   | General → Read-only connection | 켬 | 끔 |

   Production은 자동 커밋이 꺼지고 실행 전에 한 번 더 묻는다. 창 테두리가 빨개서 운영 DB인 것을 잊지 않는다.
3. 확인: 두 연결 모두 "Test Connection" 성공. PowerShell에서 `ssh <WSL 사용자 이름>@scene-server`가 열린다(처음엔 브라우저 로그인을 한 번 묻는다). 백업과 서버 로그를 이 길로 본다.

## 4. 현장에서 고치기

**먼저 앱에서 되는지 본다.** 앱에서 하면 변경 기록이 남고, 참가자 화면과 알림이 맞게 바뀐다.

| 고칠 것 | 앱에서 |
|---|---|
| 체크인·귀가 잘못 찍음 | 현장 운영에서 취소 |
| 신청 취소 / 되살리기 | 참가 현황에서 그 신청 → 취소·되살리기 |
| 신청 내용 고치기 | 참가 현황에서 그 신청의 답 고치기 |
| 참가자가 PIN을 잊음 | 참가 현황에서 그 사람의 로그인 다시 설정 |
| 조·방 옮기기 | 조 편성·숙소에서 옮기고 공개 |
| 회비 냄 표시 | 회비 |
| 신청 열기·닫기 | 신청서의 신청 받기·신청 마감 |

앱이 멈췄거나 앱에 길이 없을 때만 DB로 고친다. [`db-fix-queries.sql`](db-fix-queries.sql)에 준비해 둔 것: 참가자 찾기, 체크인·귀가 취소, 조·방 옮기기, 회비 냄, 신청 열기·닫기, AI 크레딧 한도 올리기(앱에 없음), 참가자 휴대폰 새로 고치기.

순서:
1. 여러 줄을 바꾸거나 지울 때는 먼저 백업: PowerShell `ssh <WSL 사용자>@scene-server ~/scene/deploy/home/backup.sh`. 한 사람 고치기는 RETURNING으로 나온 값이 기록이 되므로 건너뛰어도 된다.
2. "SCENE 고치기" 연결에서 쿼리 하나만 실행한다(커서를 두고 Ctrl+Enter).
3. RETURNING 줄 수와 값을 보고 맞으면 DBeaver 위쪽의 **Commit**, 아니면 **Rollback**.
4. 조·방을 고쳤으면 앱에서 다시 공개한다. 마지막에 9번으로 참가자 휴대폰을 새로 고치게 한다.

준비해 두지 않은 수정을 직접 쓸 때도 같은 순서다. `UPDATE`·`DELETE`에는 반드시 `WHERE`를 붙이고, 먼저 같은 `WHERE`로 `SELECT`해서 줄 수를 본다.

## 5. 보기 쿼리와 서버 로그

[`db-watch-queries.sql`](db-watch-queries.sql). "SCENE 보기" 연결에서 연다(File → Open File). 시각은 한국 시간.

| 번호 | 볼 때 |
|---|---|
| 1 행사별 한눈에 | 매일. 신청·오늘 새 신청·취소·체크인·귀가 |
| 2 오늘 시간대별 신청 | 신청을 열거나 공지를 보낸 직후 |
| 3 최근 신청·수정·취소 30건 | "신청했는데 안 보여요" |
| 4 같은 이름 두 번 신청 | 마감 전 정리 |
| 5 회비 | 회비 마감 전 |
| 6·7 AI 크레딧·기능별 사용량 | 주 1회, 한도 알림이 왔을 때 |
| 8 운영자 활동·최근 기록 | 누가 무엇을 바꿨는지 |
| 9 접속 수·오래 도는 쿼리·크기 | 앱이 느릴 때 |
| 10 마지막 DB 변경 | DB를 바꾸는 배포 직후 |

서버 오류는 DB에 없다. PowerShell에서:
`ssh <WSL 사용자>@scene-server "docker compose -f ~/scene/deploy/home/compose.yaml logs --since 24h backend | grep -E 'ERROR|Exception' | tail -50"`

쿼리 결과를 CSV로 내보내면 개인정보다. 다 보면 지우고 메신저·메일로 보내지 않는다.

## 6. 확인 목록 (사용자)

- [ ] 2.1 `127.0.0.1:15432` (배포 뒤)
- [ ] 2.2 비밀번호 두 개 저장
- [ ] 2.3 `tailscale serve status`에 `tcp://localhost:15432`, key expiry 꺼짐
- [ ] 3.3 두 연결 Test Connection, `ssh` 접속
- [ ] "SCENE 보기"에서 `UPDATE events SET name = name;` → 오류가 나야 한다
- [ ] 휴대폰 테더링(집 밖)에서 Tailscale 켜고 3.3 다시 성공

계정을 없애려면 WSL에서:
`docker compose -f ~/scene/deploy/home/compose.yaml exec postgres psql -U scene -d scene -c "DROP OWNED BY scene_ro, scene_fix; DROP ROLE scene_ro; DROP ROLE scene_fix;"`
Tailscale로 넘기는 것을 끄려면 `sudo tailscale serve --tcp 15432 off`.
