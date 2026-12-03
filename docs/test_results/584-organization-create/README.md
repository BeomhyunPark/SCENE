# 조직 만들기 (#584, DEC-097) 검증 기록

2026-12-03 · 브랜치 `claude/584-organization-create` · DEC-097 · Flyway V34 (작업 지시의 V33·DEC-096은 main에 이미 있어 다음 번호를 썼다)

## 구분
| 종류 | 결과 |
|---|---|
| 문서 작성 | DEC-097, DEC-036·DEC-069·DEC-076 메모, `organization-entry-review.md` "현재 범위", `backend/docs/api.md` "조직 만들기와 조직 정보", 개인정보처리방침 |
| 서버 자동 검사 | `./gradlew check` 통과(654 테스트, spotless). 새 `SpaceCreateHttpIT` 9개(Testcontainers PostgreSQL 17): 만들기·OWNER·감사 기록, 활성 멤버 409, 탈퇴만 남은 사람 허용, 세션·검증 이메일, 필드 검증, 같은 계정 동시 4번 → 1개, OWNER 조직 정보 읽기·바꾸기, 기존 조직 빈 값, OWNER 아닌 접근 |
| 화면 자동 검사 | `pnpm typecheck`·`pnpm lint`·`pnpm build` 통과. `pnpm test` 927개 중 926개 통과. 실패 1개 `scheduleNoticeDraft.test.tsx` "stays on the board when only 운영진 items changed"는 전체 실행 때만 나는 시간 문제로, 단독 실행 3번 모두 통과하고 이 변경 전에도 같다 |
| mock 화면 | `OrganizationCreate.test.tsx`(11개)가 mock API로 등록·권한 확인·만든 뒤 화면·오류·빈 상태·안내·조직 설정을 클릭한다. 개발 빌드에서만 샘플 "사랑교회"·"가입 요청"이 보이는 것도 여기서 확인 |
| 실제 서버(로컬) | 로컬 백엔드(`bootRun --spring.profiles.active=local`, PostgreSQL 17, V34 적용) + **운영 빌드** 화면(`pnpm build` 후 `vite preview`). 세션은 local profile의 개발용 로그인 API로 만들었다(운영 빌드에는 개발용 로그인 버튼이 없고 이 컨테이너에서 Google에 닿지 않는다). [shots.mjs](shots.mjs), 1440·390 폭 |
| 운영 서버 | 누르지 않음. 배포 뒤 시크릿 창에서 조직 없는 다른 Google 계정으로 확인 필요(사용자) |

## 캡처 (운영 빌드 + 로컬 서버)
| 단계 | 1440 | 390 |
|---|---|---|
| 로그인 전 "초대 링크로 들어와 주세요" 안내에 "새 교회·단체 등록" | [1-invite-notice-1440.png](1-invite-notice-1440.png) | [1-invite-notice-390.png](1-invite-notice-390.png) |
| 조직 없는 운영자의 행사 화면 빈 상태 | [2-no-organization-1440.png](2-no-organization-1440.png) | [2-no-organization-390.png](2-no-organization-390.png) |
| 등록 화면(샘플 후보·가입 요청 없음) | [3-register-1440.png](3-register-1440.png) | [3-register-390.png](3-register-390.png) |
| 권한 확인 | [4-authority-1440.png](4-authority-1440.png) | [4-authority-390.png](4-authority-390.png) |
| 만든 뒤 그 조직의 행사 화면 | [5-created-1440.png](5-created-1440.png) | [5-created-390.png](5-created-390.png) |
| 조직 설정 "조직 정보"(OWNER) | [6-settings-1440.png](6-settings-1440.png) | [6-settings-390.png](6-settings-390.png) |
| 지역을 고쳐 저장 | [7-settings-saved-1440.png](7-settings-saved-1440.png) | [7-settings-saved-390.png](7-settings-saved-390.png) |
| 이전에 만든 조직(로컬 시드, 첫 관리자 지정 조직과 같음): 세 값이 빈 칸 | [8-settings-existing-1440.png](8-settings-existing-1440.png) | — |

## 실제 서버에서 확인한 것 (shots.mjs 출력, 1440·390 각각)
| 확인 | 결과 |
|---|---|
| 로그인 전 `/register-organization` → `/login?next=%2Fregister-organization` | PASS |
| 운영 빌드에 "사랑교회"·"가입 요청" 없음 | PASS |
| 만들기 → `/events`, "{이름}의 행사" | PASS |
| `GET /spaces` 한 개, `role: OWNER` | PASS |
| 네 값이 서버에 저장 | PASS |
| 같은 계정이 다시 만들면 `409 CONFLICT` | PASS |
| 조직에 속한 계정: 안내에 등록 버튼 없음, `/register-organization` → `/events` | PASS |
| 조직 설정 저장이 서버에 반영 | PASS |
| `MEMBER`의 조직 설정에는 "조직 정보" 없음 | PASS |
