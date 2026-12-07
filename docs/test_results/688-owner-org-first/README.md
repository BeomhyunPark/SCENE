# #688 처음 여는 브라우저에서는 내가 Owner인 조직이 먼저 열린다 — 확인 기록

- 날짜: 2026-12-07, 클라우드 세션
- 브랜치: `claude/688-owner-org-first`
- 원인: `useCurrentSpace`가 고른 조직이 없으면(또는 나간 조직이면) 목록의 첫 조직(이름순)을 열었다.
- 고침: 고르는 규칙을 `pickSpace`로 빼고(#685와 같은 이름·모양) 순서를 "고른 조직 → 내가 OWNER인 첫 조직 → 첫 조직"으로 했다. 메뉴의 조직 알림(`useOrgNotifications`)도 같은 `pickSpace`를 써서 열린 조직과 어긋나지 않는다(#666과 같은 기준).

| 구분 | 무엇 | 결과 |
|---|---|---|
| 문서 작성 | 이 기록 | 작성 |
| 화면 검증 | `pnpm typecheck`·`lint`·`test`. 새 `src/api/useCurrentSpace.test.ts`(5개) | 통과. 전체 실행 때 `scheduleNoticeDraft.test.tsx` 1개가 한 번 실패했으나 main·이 브랜치 모두 단독 실행에서 통과(부하 때 시간 의존, 이 변경과 무관) |
| 서버 검증 | backend는 바꾸지 않았다(spotlessApply 대상 없음) | 해당 없음 |
| 실제 클릭 | 로컬 서버(`local` 프로필, PostgreSQL 16) + Vite(`VITE_API_MOCK=0`). [flow.cjs](flow.cjs), 기록 [click-log.txt](click-log.txt) | 수정 전 재현, 수정 뒤 통과 |
| 운영 서버 | 하지 않았다 | 사용자 확인 필요 |

## 준비(로컬 DB에 직접)

조직 만들기 API는 이미 조직이 있는 계정에게 막혀 있어(#584), 시드 위에 둘째 조직을 DB로 더했다.

```sql
insert into spaces(id,name) values ('00000000-0000-4000-8000-000000000688','나 조직');
insert into members(space_id,user_id,role) values
 ('00000000-0000-4000-8000-000000000688','00000000-0000-4000-8000-000000000002','OWNER');  -- Local manager
```

Local manager의 조직 목록(`GET /api/v1/operator/spaces`): Local space(MEMBER), 나 조직(OWNER) 순.

## 한 흐름 (Local manager, 조직을 고른 적 없는 새 브라우저로 `/events`)

| # | 기기 | 수정 전 | 수정 뒤 | 캡처 |
|---|---|---|---|---|
| 1 | 데스크톱 | Local space(초대받은 조직) | 나 조직(내가 Owner) | `before-1`, `after-1` |
| 2 | 휴대폰(전체 메뉴 서랍) | Local space | 나 조직 | `before-2`, `after-2` |
| 3 | 데스크톱, 메뉴에서 Local space를 고르고 새로고침 | — | Local space 유지(고른 조직이 먼저) | `after-3` |
