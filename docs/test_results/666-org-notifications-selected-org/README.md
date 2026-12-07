# #666 조직 알림 메뉴와 읽지 않은 숫자가 고른 조직을 따른다 — 확인 기록

- 날짜: 2026-12-07, 클라우드 세션
- 브랜치: `fix/666-org-notifications-selected-org`
- 원인: `useOrgNotifications`가 조직 목록의 첫 조직(이름순)만 보고, 조직·계정 칸에서 고른 조직(`useCurrentSpace`, #606)을 보지 않았다.
- 고침: 고른 조직을 고르는 규칙을 `pickSpace`로 빼서 `useCurrentSpace`와 `useOrgNotifications`가 함께 쓴다(고른 조직, 없거나 나간 조직이면 첫 조직).

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | 이 기록 | 작성 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test`. 새 `OperatorShell.test.tsx` "follows the organization picked in the account menu, not the first one (#666)" — 수정 전 코드에서 실패 | 통과 136파일 1036개 |
| 서버 검증 | backend는 바꾸지 않았다(spotlessApply 대상 없음) | 해당 없음 |
| 실제 클릭 | 로컬 서버(`local` 프로필, PostgreSQL 16) + Vite(`VITE_API_MOCK=0`). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 수정 전 재현, 수정 뒤 통과 |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

## 준비(로컬 DB에 직접)

조직 만들기 API는 이미 조직이 있는 계정에게 막혀 있어(#584), 시드 위에 둘째 조직을 DB로 더했다.

```sql
insert into spaces(id,name) values ('00000000-0000-4000-8000-000000000666','나 조직');
insert into members(space_id,user_id,role) values
 ('00000000-0000-4000-8000-000000000666','00000000-0000-4000-8000-000000000001','MEMBER'),  -- Local owner
 ('00000000-0000-4000-8000-000000000666','00000000-0000-4000-8000-000000000002','OWNER');   -- Local manager
-- Local manager에게 나 조직의 읽지 않은 알림 1개(MEMBER_JOINED)
```

이름순으로 Local space가 첫 조직, 나 조직이 둘째다.

## 한 흐름 (조직·계정 칸에서 "나 조직"을 고른 뒤 `/events`)

| # | 계정 | 기기 | 수정 전 | 수정 뒤 | 캡처 |
|---|---|---|---|---|---|
| 1 | Local owner (Local space OWNER, 나 조직 MEMBER) | 데스크톱 | 알림 있음(잘못) | 알림 없음. `/notifications`는 "조직 Owner만 볼 수 있어요" | `before-1`, `after-1` |
| 2 | Local manager (Local space MEMBER, 나 조직 OWNER) | 데스크톱 | 알림 없음(잘못) | 알림 + 1 | `before-2`, `after-2` |
| 3 | Local manager | 휴대폰 아래 막대 | 알림 없음(잘못) | 알림 + 1 | `before-3`, `after-3` |
