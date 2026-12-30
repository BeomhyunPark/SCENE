# 백엔드 소스 안내

처음 이 디렉터리를 연 사람이 코드를 따라갈 수 있게 적은 지도다. 실행 방법과 로컬 시드 계정은 [README](../README.md)에 있다. 지금 서버가 받는 요청과 응답, 쿠키, 로컬 호출 순서는 [API](api.md)에 있다. 제품 결정의 근거는 저장소 루트의 `docs/architecture`와 `docs/product`에 있다. 이 문서는 그 결정을 다시 적지 않고, 지금 소스에서 어느 파일을 열면 되는지만 적는다.

코드와 이 문서의 경로가 다르면 코드를 따른다. 설계 문서 표지(`docs/README.md`)는 결정 baseline이고, 실행되는 서버는 `backend/`다. 각 설계 문서 안의 "implementation 전"은 그 문서를 적을 때의 상태다.

관련 이슈: [#87](https://github.com/BeomhyunPark/SCENE/issues/87), [#93](https://github.com/BeomhyunPark/SCENE/issues/93), [#97](https://github.com/BeomhyunPark/SCENE/issues/97), [#99](https://github.com/BeomhyunPark/SCENE/issues/99), [#103](https://github.com/BeomhyunPark/SCENE/issues/103).

## 한 줄

하나의 Spring Boot 프로세스다. 모듈 경계는 패키지다. 데이터는 PostgreSQL 하나이고, SQL은 MyBatis XML이며, 스키마는 Flyway가 넣는다.

진입점은 `src/main/java/app/scene/SceneApplication.java`다. 기본 사용자 자동 설정은 빼 두었다. 로그인은 `OperatorSessionController`가 직접 세션을 만든다.

## 처음 여는 순서

1. [README](../README.md)로 서버를 띄우고, 시드 사용자 id로 `POST /api/v1/operator/auth/login`을 본다.
2. 이 문서의 패키지 지도와 요청 층을 본다.
3. `SceneApplication` 다음으로 `common/security/SecurityConfiguration.java`를 연다. URL이 어느 필터 체인으로 들어가는지가 여기 있다.
4. 업무 목록 한 줄을 끝까지 따라간다.
   `event/task/TaskCommandController`
   → `OperatorTaskCommandService`
   → `event/lifecycle/EventAccessGate`
   → `TaskCommandService`
   → `TaskRepository`
   → `event/task/mapper/TaskMapper.java`와 `src/main/resources/mapper/TaskMapper.xml`
5. 패키지 방향을 어기면 깨지는 규칙은 `src/test/java/app/scene/ArchitectureTest.java`다.

기능 하나를 읽을 때는 컨트롤러의 URL부터 연다. 패키지 전체를 위에서 내려다보지 않는다.

## 고칠 때 여는 파일

| 고치는 것 | 먼저 여는 파일 |
| --- | --- |
| URL, 상태 코드, 누가 호출했는지 | 해당 `*Controller` |
| 행사를 열 수 있는지 | `event/lifecycle/EventAccessGate` |
| 공간 경로의 멤버십, `GET /spaces/{spaceId}/events/{eventId}` | `common/tenant/OperatorAccess` |
| 역할 기본값과 GRANT/REVOKE | `common/permission/RoleDefaults`, `PermissionEvaluator` |
| 로그인 쿠키 | `identity/OperatorSessionController`, `common/security/SecurityConfiguration` |
| CSRF 쿠키 이름과 `Secure` | `SecurityConfiguration`의 `shared` |
| 초대 토큰이 어디로 가는지 | `event/invitation/CapturingInvitationMailer` |
| 업무 저장 | `event/task/TaskCommandService` 또는 `TaskProgressService` |
| 감사 로그 이름 | `common/audit/AuditActions`. 업무 진행 네 이름은 `TaskProgressService`, 수락 이름은 `OwnerTransferService` 안에 있다 |
| 공간 탈퇴 | `space/OperatorLeaveController`, `space/MembershipLeaveService` |
| 내 공간 목록 | `space/OperatorSpaceController`, `space/OperatorSpaceListService`, `mapper/SpaceAccessQueryMapper.xml` |
| 행사 기간·장소·유형 | `event/EventType`, `event/OperatorEventCommandService`, `db/migration/V7__event_period_place_type.sql` |
| 행사 소유권 이전 | `event/transfer/OwnerTransferController`, `event/transfer/OwnerTransferService` |
| 공간 소유자 대신 실행 알림 | `event/lifecycle/OperatorNoticeRepository` |
| 참가자 갱신 값(`updates`의 행사 범위 값) 올리기 | `event/feed/ParticipantFeedVersions`, `FeedArea` |
| 공지·일정의 대상(`audience`) 검증과 참가자 판정 | `event/audience/Audience`, `ParticipantAudience` |
| 알림 만들기·읽기(참가자·운영자 공용) | `event/notification/Notifications` |
| 참가자 홈·`updates`·`features` | `event/home/ParticipantHomeService`, `ParticipantFeatures` |
| 일정표 작업본·공개·참가자 일정 | `event/schedule/ScheduleService`, 본문 검증 `ItemInput`, 변경 표시 `ScheduleService.change` |
| 운영자 화면이 읽을 일정 작업본 `boardVersion` | `event/schedule/ScheduleBoards` |
| 공지 쓰기·상태·고정·알림 | `event/notice/NoticeService` |
| 식수 현황 숫자(도착·올 예정·아직 안 옴, 다음 끼니) | `event/application/MealTally`, 읽기는 `MealCountService` |
| 체크인 명단의 도착 상태(왔어야 함·올 예정·지남·예정 모름, E4) | 규칙은 `MealTally.standing`, 읽기는 `ArrivalRoster`(식수 현황과 같은 입력 `ArrivalSource`) |
| 사람마다 도착 예정 칸(식수 현황·E4 도착 명단 공용) | `event/form/ArrivalSlots` |
| 다른 기능이 읽는 일정 칸별 시작 시각 | `event/schedule/ScheduleSlotTimes` |
| 식사·집회 칸을 일정표 작업본에 저절로 채움(설정 저장 뒤), 지운 칸 기억 (DEC-090) | `event/schedule/ScheduleSlotFill`(설정 저장은 `OperatorFormService.putSetup`이 부른다), 기본 시각·분류 `event/form/MealSlots.defaultStart`·`category` |
| 참가자 공지 목록·상세 | `event/notice/ParticipantNoticeService` |
| 공지 사진(5장까지, 순서, 저장) | `event/notice/NoticePhotos` |
| 운영자가 대신 고치기·직접 추가(검사 차이, 임시 번호, 전화번호 바꾸기) | `event/application/OperatorApplicationEditService`, 운영자 검사 `AnswerEvaluator.evaluateForOperator`, 동의·숨긴 답 옮기기 `ApplicationRevisions.revise` |
| 운영자 공지 갱신 값(`notice_boards`) | `event/notice/NoticeBoardVersions` |
| 참가 현황 운영 시트(운영 열·운영 줄·칸 값·서식, 연산 합치기, DEC-091) | `event/rostersheet/RosterSheetService`, 문서 검사·연산 `RosterSheetDoc` |
| 참가 현황 표의 행 순서(처음 제출 순, 표·CSV 공용)·도착 상태(`arrival`, 현장 운영 명단과 같은 `ArrivalRoster`) | `ApplicationQueryMapper.xml`의 `findSubmitted`, `event/application/ApplicationTableService` |
| SQL | `src/main/resources/mapper/`의 같은 이름 XML |

초대 메일은 SMTP로 나가지 않는다. `InvitationMailer`의 구현은 `CapturingInvitationMailer` 하나이고, 링크를 그 프로세스의 리스트에만 넣는다. 응답 JSON과 로그에는 토큰이 없다.

CSRF를 받는 주소는 없다. 변경 요청은 쿠키 `XSRF-TOKEN`과 헤더 `X-XSRF-TOKEN`에 같은 값을 넣는다. 세션 쿠키 값은 Base64가 아닌 세션 id다. 속성과 로컬 `curl`은 [API](api.md)의 공통 절과 로컬 호출 절에 있다.

## 패키지 지도

방향은 한쪽으로만 간다. `ArchitectureTest`가 컴파일된 클래스로 검사한다.

```text
common  ←  identity, space, event 가 써도 된다
identity, space  ←  event 가 써도 된다
event 를 identity, space, common 이 import 하면 안 된다
```

| 패키지 | 두는 것 | 대표 파일 |
| --- | --- | --- |
| `app.scene.common` | 오류, 보안 필터, 페이지, 권한 계산, 테넌트 조회, 감사 로그, 시계 | `error/ErrorCode`, `security/SecurityConfiguration`, `permission/PermissionEvaluator`, `tenant/OperatorAccess` |
| `app.scene.identity` | 운영자 계정과 세션 로그인 | `OperatorSessionController`, `OperatorPrincipal` |
| `app.scene.space` | 공간 멤버, 행사 운영자 행, 권한 override 행, 담당자 행 | `EventUserRepository`, `MembershipLeaveService`, `OperatorSpaceController` |
| `app.scene.event` | 행사 HTTP와 그 트랜잭션 | `lifecycle`, `invitation`, `task`, `operator`, `permission`, `transfer` |

`common` 안에 도메인 규칙을 넣지 않는다. 권한 키와 역할 기본값, 접근 행 조회는 여러 도메인이 같이 써서 `common`에 있다. 행사 상태 전이나 업무 저장은 `event`에 있다.

### 행사 운영자 코드가 `space`에 있는 이유

테이블 이름은 `event_users`다. Java 저장 코드는 `app.scene.space`에 있다. `event`가 `space`를 호출하고, `space`는 `event`를 import하지 않기 때문이다. 운영자 목록 HTTP는 `event/operator/EventOperatorController`에 있고, 그 컨트롤러가 `space`의 저장소를 쓴다.

담당자를 비우는 코드도 `space/TaskAssigneeRepository`에 있다. 이 저장소는 `task_assignees`에서 그 사람의 행만 지운다(#834). 업무의 생성과 수정은 `event/task`다.

## 파일 이름

한 기능 폴더 안에서는 이름이 역할을 말한다.

| 이름 | 역할 |
| --- | --- |
| `*Controller` | URL, HTTP 상태, 로그인 사용자 id. 저장은 하지 않는다. |
| `Operator*Service` | 행사를 열고, 권한을 보고, JSON으로 바꿀 응답을 만든다. 업무 명령 쪽은 트랜잭션을 걸지 않는다. 409를 돌려준 뒤에도 롤백된 행을 다시 읽을 수 있게 하려고다. |
| `*Service` | 실제 변경. `@Transactional`이 여기 있다. |
| `*Repository` | MyBatis를 호출한다. 조회 키에 `spaceId`와 `eventId`를 같이 넘긴다. |
| `mapper/*Mapper` | INSERT, UPDATE, DELETE. |
| `mapper/*QueryMapper` | SELECT. |
| `param/*` | SQL에 넘기는 값 묶음. |
| `*Row` | DB에서 읽은 한 행. API로 그대로 나가지 않는다. |
| `*Response`, `*View`, `*Item` | JSON. |

XML은 Java 패키지와 따로 있다. 인터페이스는 `src/main/java/.../mapper/`에 있고, SQL은 `src/main/resources/mapper/*.xml`에 있다. 파일 이름이 같다. `application.yml`의 `map-underscore-to-camel-case`가 `space_id`를 `spaceId`로 맞춘다.

업무를 예로 들면 층이 둘이다.

- `OperatorTaskCommandService`가 HTTP 경계를 담당한다. 목록, 상세, 생성 응답의 모양은 여기 있다.
- `TaskCommandService`가 생성, 수정, 삭제의 트랜잭션을 담당한다. `TASK_WRITE`도 여기서 다시 본다.

진행(체크, 완료, 다시 열기)도 같다. `OperatorTaskProgressService`가 HTTP이고 `TaskProgressService`가 트랜잭션이다.

## 요청이 지나가는 길

운영자 업무 목록 `GET /api/v1/operator/events/{eventId}/tasks` 기준이다.

1. `SecurityConfiguration`의 operator 체인이 세션을 본다. 세션이 없으면 `AUTHENTICATION_REQUIRED`(401)다.
2. `TaskCommandController`가 `OperatorPrincipal`에서 사용자 id를 꺼낸다.
3. `EventAccessGate.open`이 행사와 멤버십을 연다. 없는 행사는 `RESOURCE_NOT_FOUND`(404)다. 접근이 끊긴 운영자는 `NOT_A_MEMBER`(403)다.
4. 읽기 권한이 없으면 `FORBIDDEN`(403)이다.
5. `TaskRepository`가 `spaceId`와 `eventId`로 목록을 읽는다.
6. 컨트롤러가 `ItemPage`를 반환한다. 모양은 `items`와 `page`다.

로그인 사용자는 스프링 시큐리티 컨텍스트의 `OperatorPrincipal`이다. 컨트롤러가 `SecurityContextHolder`에서 꺼낸다. 메서드 인자로 사용자 id가 들어오지 않는다.

## 로그인과 세 개의 필터 체인

`SecurityConfiguration`이 체인을 세 개 둔다. 순서는 order 값이다.

| 순서 | 경로 | 세션 | 지금 제품 컨트롤러 |
| --- | --- | --- | --- |
| 1 | `/api/v1/operator/**` | Spring Session JDBC. 쿠키 값은 세션 id다. | 있다. 아래 HTTP 표. |
| 2 | `/api/v1/participant/**` | 쿠키 `SCENE_PSESSION`을 컨트롤러가 `ParticipantSessionCookie`로 읽는다(`participant_sessions` 테이블). Spring 세션은 없다. | 있다. 아래 참가자 표. |
| 3 | `/api/v1/public/**` | 세션을 만들지 않는다. | 있다. 공개 신청서·신청, 참가자 들어오기. |

`POST /api/v1/operator/auth/login`은 `local`·`test` profile에만 있다(`DevLoginController`). 다른 profile에서는 핸들러가 없어 404다. `me`와 `logout`은 모든 profile에 있다. 로그인 본문은 `users.id`다. 비밀번호 검사는 없다. 자격 증명 형식은 아직 정해지지 않았다. 없는 id는 세션을 만들지 않고 401이다. 성공하면 세션 id를 바꾼다.

쿠키 이름은 `SCENE_SESSION`(운영자, 경로 `/`)과 `SCENE_PSESSION`(참가자, 경로 `/api/v1/participant`)이다. 둘 다 `HttpOnly`, `Secure`, `SameSite=Lax`다. CORS origin `http://scene-frontend.placeholder.invalid`은 자리표시자다. `application.yml`이 그 값의 출처다.

CSRF 쿠키는 `XSRF-TOKEN`, 헤더는 `X-XSRF-TOKEN`이다. 변경 요청은 둘을 맞춘다.

`/actuator/health`는 세 체인 밖에 있다.

참가자 체인에서 쿠키를 읽는 경로는 `SecurityConfiguration`의 `participantChain`에 하나씩 `permitAll`로 적혀 있다. 새 참가자 경로를 만들면 여기에 더하고, 컨트롤러에서 `ParticipantSessionCookie.require()`를 부른다.

## 접근과 권한

접근 검사는 두 입구다. 역할을 합쳐서 읽지 않는다.

`common/tenant/OperatorAccess`는 공간 경로와, 행사 한 건을 운영자 행으로 바로 여는 경로가 쓴다.

- 행사 행이 없거나, 운영자도 아니고 접근 취소 기록도 없으면 404다.
- 운영자가 아니면 `NOT_A_MEMBER`다.
- 운영자인데 `EVENT_READ`가 없으면 `FORBIDDEN`이다.
- 공간 조회는 멤버십 행이 없으면 404, 상태가 `ACTIVE`가 아니면 `NOT_A_MEMBER`다.

`event/lifecycle/EventAccessGate`는 라이프사이클과 업무 HTTP가 같이 쓴다. 모르는 사람은 404, 제거된 운영자는 `NOT_A_MEMBER`, 공간 멤버십이 끝난 사람도 `NOT_A_MEMBER`다. 활성 공간 멤버는 행사 운영자 행이 없어도 여기까지는 통과하고, 그 다음 권한 검사에서 갈린다. 공간 `OWNER`는 행사 행이 없어도 읽기가 된다.

권한 계산은 `PermissionEvaluator`다. 결과는 역할 기본값에 `GRANT`를 더하고 `REVOKE`를 뺀 집합이다. 세션에 저장하지 않는다. 요청마다 `event_user_permissions`를 읽는다.

역할 기본값은 `RoleDefaults`에만 있다.

| 행사 역할 | 지금 코드가 주는 키 |
| --- | --- |
| `OWNER` | `Permission`에 등록된 전부 |
| `MANAGER` | `Permission`에 등록된 전부에서 `ownerOnly()`인 `EVENT_LIFECYCLE`·`EVENT_USER_MANAGE`와 `grantOnly()`인 `GROUP_SEPARATION_MANAGE`를 뺀 것 |
| `STAFF` | `EVENT_READ`, `CHECKIN_WRITE` |
| 그 외 | 없음 |

`EVENT_LIFECYCLE`과 `EVENT_USER_MANAGE`는 소유자만 가진다. `GRANT`로 넘길 수 없다. `EVENT_READ`는 `REVOKE`로 빼지 않는다. 운영자 제거와 공간 탈퇴가 그 접근을 끊는다. 기본값 표는 DEC-079와 그 Follow-up(2026-11-20)이다. STAFF의 나머지 키는 행사 `OWNER`가 사람별 `GRANT`로 주고, MANAGER에게서는 `REVOKE`로 뺀다. `Permission`에 키를 더하면 OWNER와 MANAGER가 기본으로 갖는다. OWNER 전용으로 둘 키라면 `ownerOnly()`에도 더한다. OWNER만 기본으로 갖되 OWNER가 사람별로 줄 수 있게 둘 키라면 `grantOnly()`에 더한다(DEC-125, `GROUP_SEPARATION_MANAGE`). `ownerOnly()`는 "누구에게도 줄 수 없음", `grantOnly()`는 "MANAGER 기본에서 빠지고 `GRANT`로만 받음"이라 둘은 겹치지 않는다.

인수인계로 소유 권한이 끝난 `OWNER`는 역할 기본값을 잃는다. 그 사람에게 남아 있는 것은 저장된 `GRANT`뿐이다.

## 지금 열려 있는 HTTP

모두 `/api/v1/operator` 아래다.

| 하는 일 | 컨트롤러 |
| --- | --- |
| 로그인, `GET /me`, 로그아웃 | `identity/OperatorSessionController` |
| 공간 이름 조회, 내 공간 목록 | `space/OperatorSpaceController` |
| 행사 만들기, 목록, 상세, 이름 변경 | `event/OperatorEventCommandController` |
| 공간 탈퇴 미리보기, 탈퇴 | `space/OperatorLeaveController` |
| 행사 한 건 조회 | `event/OperatorEventController` |
| 활성화, 종료, 다시 열기, 보관, 보관 해제, 전이 목록 | `event/lifecycle/EventLifecycleController` |
| 초대 생성, 재발송, 취소, 미리보기, 수락 | `event/invitation/EventInvitationController` |
| 조직 초대, 조직 멤버 목록 (DEC-076) | `space/invitation/SpaceInvitationController` |
| 초대 토큰·링크 규칙 (두 초대 공통) | `common/invitation/InvitationTokens` |
| 운영자 목록과 역할, 권한 override | `event/operator/EventOperatorController` |
| 행사 소유권 이전 요청, 조회, 수락, 거절, 취소 | `event/transfer/OwnerTransferController` |
| 업무 목록, 생성, 상세, 수정, 삭제 | `event/task/TaskCommandController` |
| 체크 항목, 완료, 다시 열기 | `event/task/TaskProgressController` |
| 체크인 현황, 명단, 체크인, 취소, 이력 | `event/checkin/CheckInController` |
| 편성판, 조 만들기·수정·삭제·순서, 배정, 조장, 공개, 공개본 조회 | `event/group/GroupController` |
| 참가자 설정(조원 명단 공개 스위치, 숙소 공개 범위) | `event/participantsettings/ParticipantSettingsController` |
| 숙소 배정판, 방 만들기·고치기·지우기·순서, 배정, 공개, 공개본 조회 | `event/room/RoomController` |
| 일정표 작업본, 항목 만들기·고치기·지우기, 공개, 저장하고 바로 공개, 공개본 조회 | `event/schedule/ScheduleController` |
| 공지 목록·상세·만들기·고치기·지우기·발행·보관·보관 해제 | `event/notice/NoticeController` |
| 식수 현황(끼니별 예정·도착 반영 식수, DEC-089) | `event/application/MealCountController` |
| 운영자의 신청 고치기·참가자 직접 추가(DEC-088, A12) | `event/application/OperatorApplicationEditController` |
| 참가 현황 운영 시트 읽기·연산(DEC-091) | `event/rostersheet/RosterSheetController` |

참가자 경로(`/api/v1/participant`, 쿠키 `SCENE_PSESSION`)와 공개 경로(`/api/v1/public`)다.

| 하는 일 | 컨트롤러 |
| --- | --- |
| 참가자 들어오기, `GET /me`, 번호 정하기, 로그아웃 | `event/participant/ParticipantSessionController` |
| 공개 신청서 읽기, 신청 | `event/application/PublicApplicationController` |
| 내 신청 읽기·고치기 | `event/application/ParticipantApplicationController` |
| 참가자 QR | `event/checkin/ParticipantCheckInController` |
| 참가자 내 조, 조장의 조원 상세 | `event/group/ParticipantGroupController` |
| 참가자 내 숙소와 방 배정표 | `event/room/ParticipantRoomController` |
| 참가자 홈, 갱신 확인(`updates`) | `event/home/ParticipantHomeController` |
| 참가자 알림 목록, 읽음 | `event/notification/ParticipantNotificationController` |
| 참가자 일정 | `event/schedule/ParticipantScheduleController` |
| 참가자 공지 목록·상세 | `event/notice/ParticipantNoticeController` |

### 다른 기능이 부르는 공용 코드 (DEC-080)

- **사람별 참석 칸·숙박 밤:** `event/form/MealSlots.attended`(칸)와 `MealSlots.lodgingNights`(밤, DEC-085 §6). 신청 집계·편성판·조장 보기·숙소 배정판이 같은 함수를 쓴다. 숙소의 `LODGING`·`NOT_LODGING`·`UNKNOWN`은 `event/room/Lodging.of(nights)`다.
- **공개본 기준 참가자 → 방:** `event/room/PublishedRooms.placements(spaceId, eventId).of(participantId)`(가장 최근 숙소 공개본 한 번 읽기, 공개 전이나 방이 없으면 `null`). 조장 보기의 `room`이 쓴다. 활성 참가자 거르기는 부르는 쪽이 한다. 공개본이 있는지는 `exists(spaceId, eventId)`.
- **접수대·참가 현황의 방(G5 #460):** `event/room/RoomDesk.all(spaceId, eventId)`·`of(spaceId, eventId, ids)`가 위 `placements`와 배정판의 숙박 판정(`Lodging`)을 한 번에 읽어 `Stay(room, lodging)`를 준다. 참가 현황 표(`ApplicationTableService`), CSV `방` 열(`ApplicationExportService.roomCell`), 체크인 명단·결과(`CheckInService`)가 쓴다.
- **신청 취소 때 배정 지우기:** `ApplicationWithdrawalService`가 같은 트랜잭션에서 `GroupService.removeWithdrawn`과 `RoomService.removeWithdrawn`을 부른다.
- **열람 기록:** 개인정보를 보여 준 읽기는 같은 트랜잭션에서 `event/privacy/PrivacyLogs`로 `privacy_logs` 한 줄을 남긴다(`MANDATORY`). 번호·이름·답 값은 detail에 넣지 않는다.
- **참가자 설정 읽기:** `ParticipantSettingsRepository.groupRosterVisibleToMembers(spaceId, eventId)`(행이 없으면 기본 켬)와 `roomRosterScope(spaceId, eventId)`(행이 없으면 `ALL`).
- **갱신 값 올리기:** 공개·발행 경로의 `@Transactional` 메서드 안에서 변경을 쓴 뒤 `ParticipantFeedVersions.bump(spaceId, eventId, FeedArea.SCHEDULE)`(또는 `NOTICES`·`ROOMS`·`MEAL_ORDER`). 한 문장 upsert이고 호출한 쪽 트랜잭션에 들어간다(`MANDATORY`라 트랜잭션 밖에서 부르면 예외). `PUBLISHED`처럼 참가자에게 보이는 변경일 때만 부른다. `ALREADY_PUBLISHED`·작업본 저장·`DRAFT` 저장에는 부르지 않는다. 읽기는 `read(spaceId, eventId)`(행이 없으면 모두 0).
- **대상 검증:** 요청 본문의 `audience`는 `Audience.parse(body.get("audience"))`(어기면 `400 VALIDATION_FAILED` 필드 `audience`), 저장은 `audience.toJson(json)`을 `jsonb` 열에, 읽기는 `Audience.read(json, text)`(깨진 값도 예외 없이 "아무도 못 봄"). `includesParticipants()`는 공지 갱신 값 판단에, `leadersOnly()`는 응답의 `leadersOnly`에 쓴다.
- **참가자 판정:** 요청마다 `ParticipantAudience.viewer(self)`를 한 번 부르고(한 문장) 항목마다 `viewer.sees(audience)`. 활성 참가자(`SUBMITTED` 신청이 있음)만 본다. 알림 받는 사람은 `participantIds(spaceId, eventId, audience)`(`ALL`은 활성 참가자 전원, `LEADERS`는 최근 공개본의 활성 조장, `STAFF`·모르는 값은 없음).
- **골라 보내기(DEC-178, 공지만):** `GROUP`·`RIDE`·`ROOM`·`UNPAID`가 누구인지는 `AudienceTargets` 한 곳이 정한다. 요청마다 `Lookup` 하나를 쓰고, 대상에 그 종류가 있을 때만 공개본을 한 번 읽는다. `viewer.sees`와 `participantIds`가 이것을 쓰므로 부르는 쪽은 종류를 나누지 않는다.
- **알림 만들기:** 같은 트랜잭션에서 `Notifications.toParticipants(spaceId, eventId, ids, draft)` 또는 `toOperators(spaceId, eventId, userIds, draft)`. `draft`는 `new NotificationDraft(kind, targetType, targetId, title, body, important)`(제목 80자·본문 200자를 넘으면 자른다). 만든 사람 자신은 호출한 쪽이 목록에서 뺀다. 같은 받는 사람·`kind`·대상의 읽지 않은 알림은 합친다. 받는 사람 1,000명까지 한 문장이다.
- **운영자 받는 사람:** `OperatorRecipients.withPermission(spaceId, eventId, Permission.X, exceptUserId)`(그 권한이 유효한 활성 운영자, 한 문장), `owners(…)`(넘긴 권한이 끝나지 않은 OWNER), `all(…, exceptUserId)`(그 행사 운영자 전원, 운영진 공지용). 기준은 `event_users` 행과 `PermissionEvaluator`다.
- **대상 id 옮기기:** 대상이 새 행으로 바뀌는 기능(신청 revision)은 `Notifications.retarget(spaceId, eventId, targetType, fromIds, toId)`로 옛 행을 가리키던 알림을 옮긴 뒤 새 알림을 만든다(같은 트랜잭션). 신청 알림은 `event/application/ApplicationNotices`가 한곳에서 만든다(`revised`·`resubmitted`, 운영자 수정 `operatorRevised`(참가자에게 `APPLICATION_UPDATED_BY_OPERATOR`, 다른 운영자에게 `APPLICATION_REVISED`)·직접 추가 `operatorAdded`, 취소·되돌리기는 `ApplicationStatusChanged` 리스너).
- **일정 작업본 버전:** 운영자 `GET …/events/{eventId}/updates`의 `schedule`(I3)은 `ScheduleBoards.boardVersion(spaceId, eventId)`(기본 키 한 번 읽기, 처음은 0)를 쓴다. 공개는 이 값을 올리지 않는다.
- **알림 읽기:** `summary(recipient)`(최신 `seq`·읽지 않은 수, 한 문장), `page(recipient, NotificationListQuery.parse(before, limit))`, `markRead(recipient, NotificationReadRequest.parse(body))`. 받는 사람은 `NotificationRecipient.participant(self)` 또는 `NotificationRecipient.operator(spaceId, eventId, userId)`. 공지 쪽은 `markTargetReadForAll(spaceId, eventId, "NOTICE", noticeId)`(보관 때, 같은 트랜잭션)와 `unreadTargets(recipient, "NOTICE", noticeIds)`(목록의 `unread`)를 쓴다.
- **운영자 공지 갱신 값:** `NoticeBoardVersions.read(spaceId, eventId)`(기본 키 한 문장, 행이 없으면 0). 대상·상태와 상관없이 공지 쓰기마다 오르는 운영자 범위 값이다(참가자 값 `participant_feed_versions.notices`와 다르다). 운영자 `GET …/events/{eventId}/updates`(I3)의 `notices`가 이 값을 쓴다. 올리기는 `NoticeService`만 한다.
- **활성 운영자(알림 받는 사람):** `NoticeQueryMapper.findActiveOperatorIds`. 그 행사의 `event_users` 행이 있는 사람 중 인수인계로 권한이 끝난 OWNER(`CommonMapper.ownerAuthorityEnded`, 개별 `EVENT_READ` GRANT 없음)를 뺀다. 운영자 제거·공간 탈퇴는 그 행을 지우므로 빠진다.

초대 수락도 operator 경로다. 수락하는 사람은 운영자 세션으로 들어와 있다. 공개 URL이 아니다.

운영자 제거와 공간 탈퇴는 끊는 행사마다 `MembershipLeaveService.revokeEventAccess`를 호출한다. 감사 `reason`은 제거가 `운영자 제거`, 탈퇴가 `이탈`이다. 탈퇴에서 유지한 행사는 이 메서드를 호출하지 않는다.

전용 URL이 없는 동작도 있다.

- 공간 소유권 이전은 전용 컨트롤러가 없다.

오류 본문은 `application/problem+json`이다. 분기 값은 `code`다. 등록부는 `common/error/ErrorCode`다. `SceneException`을 던지면 `SceneExceptionHandler`가 상태로 바꾼다. 모르는 예외의 메시지는 응답에 넣지 않는다. 헤더 `X-Request-Id`와 본문 `traceId`는 같은 값이다.

## 데이터베이스

Flyway만 스키마를 쓴다. `V1__baseline.sql`이 제품 테이블이고, `V2__spring_session.sql`이 운영자 세션이다.

`V1`에 있는 테이블은 `users`, `spaces`, `members`, `events`, `event_users`, `event_user_permissions`, `event_invitations`, `event_lifecycle_transitions`, `operator_notices`, `owner_transfers`, `tasks`, `task_checklist_items`, `audit_logs`다. `V7__event_period_place_type.sql`이 `events`에 `start_date`, `end_date`, `place`, `event_type`을 더한다.

행사 아래 행은 `space_id`와 `event_id`를 같이 가진다. 조회도 그 둘을 같이 넘긴다. id 하나만으로 찾은 뒤 서비스에서 공간을 비교하는 형태를 기본으로 두지 않는다.

`local` 프로파일만 `db/seed/R__local_seed.sql`을 넣는다. dev, stg, prod와 테스트는 이 시드를 쓰지 않는다. 테스트는 Testcontainers의 PostgreSQL을 띄운다.

`audit_logs`는 쓰이지만 읽는 URL이 없다. `V20__participant_feed_and_notifications.sql`이 `participant_feed_versions`와 `notifications`를, `V22__notices.sql`이 `notices`와 `notice_boards`를, `V23__schedule.sql`이 일정표의 `schedule_boards`·`schedule_items`·`schedule_publications`를 더한다. 어떤 명령이 어떤 `action`을 남기는지는 [API의 기록 절](api.md#응답에-안-나오는-기록)에 있다. `V24__operator_notices_to_notifications.sql`(#436)이 `operator_notices`의 행을 `notifications`로 옮겼고, 코드는 더 이상 `operator_notices`에 쓰지 않는다. 그 테이블은 되돌림에 대비해 남겼고 나중 마이그레이션에서 지운다. `V26__participant_settings_and_privacy_logs.sql`(#452, DEC-083)이 행사 참가자 설정 `event_participant_settings`와 참가자 행위자도 받는 열람 기록 `privacy_logs`를 더한다. `privacy_logs`도 읽는 URL이 없다. `V27__rooms.sql`(#457, DEC-085)이 숙소의 `room_boards`·`rooms`·`room_assignments`·`room_assignment_logs`·`room_publications`와 `event_participant_settings.room_roster_scope`를 더한다. `room_assignment_logs`도 읽는 URL이 없다. `V28__operator_added_application.sql`(#462, DEC-088)이 `applications_revision_shape` 제약을 넓혀, 운영자가 직접 추가한 첫 revision이 `revised_by = 'OPERATOR'`와 `revised_by_user_id`를 갖게 한다. `V29__schedule_slot_items.sql`(DEC-090)이 `schedule_items.auto_filled`와 운영자가 뺀 칸 `schedule_slot_dismissals`를 더하고, 이미 있던 `DRAFT`·`ACTIVE` 행사의 작업본에 빠진 식사·집회 칸 항목을 한 번 채운다. `V30__roster_sheets.sql`(#508, DEC-091, 작업 때 V29)이 참가 현황 운영 시트 `event_roster_sheets`(행사마다 문서 하나, `doc jsonb`·`version`)를 더한다.

설계 문서의 참가자, 신청, 재정, 조, 방, 차량, 체크인 테이블은 이 마이그레이션에 없다.

## 테스트

`./gradlew check`가 포맷(`spotlessCheck`)과 테스트를 같이 돌린다. 통합 테스트는 Docker가 필요하다.

| 고친 곳 | 같이 보는 테스트 |
| --- | --- |
| 패키지가 서로를 import하는 방향 | `ArchitectureTest` |
| 필터 체인, CSRF, 세션 쿠키 | `common/security/SecurityChainsIT` |
| 오류 JSON | `common/error/ProblemDetailsIT` |
| 권한 계산 | `common/permission/PermissionEvaluatorTest` |
| 테넌트와 탈퇴 뒤 조회 | `space/OperatorTenantIsolationIT` |
| 탈퇴와 접근 취소 | `space/MembershipLeaveRevokeIT`, `space/OperatorLeaveHttpIT` |
| 행사 상태 전이 HTTP | `event/lifecycle/EventLifecycleHttpIT` |
| 초대 | `event/invitation/EventInvitationIT`, `EventInvitationAcceptIT` |
| 조직 초대 | `space/invitation/SpaceInvitationIT` |
| 운영자와 권한 override | `event/operator/EventOperatorIT`, `OperatorPermissionHttpIT` |
| 행사 소유권 이전 HTTP | `event/transfer/OwnerTransferHttpIT` |
| 업무 명령 | `event/task/TaskCommandHttpIT` |
| 체크와 완료 | `event/task/TaskProgressHttpIT` |
| 조 편성 작업본 | `event/group/GroupHttpIT` |
| 조 편성 공개, 공개본, 참가자 내 조 | `event/group/GroupPublicationHttpIT` |
| 조원 명단·조장 보기·조원 상세·전화 열람 기록·참가자 설정(DEC-083 시험 조건 12가지) | `event/group/ParticipantGroupRosterHttpIT` |
| 숙소 방 CRUD·배정·경고·숙박 안 함 거절·공개·알림·참가자 숙소·공개 범위·신청 취소·조장 보기의 방·"다시 볼 것"(api.md "숙소" 시험 조건 1~15) | `event/room/RoomHttpIT` |
| 참가 현황 표·CSV·체크인 명단·결과의 공개본 방(G5, 숙소 시험 조건 1의 G5 부분) | `event/room/RoomDeskHttpIT` |
| 운영자 대신 고치기·직접 추가와 집계·편성판·CSV·표·식수·숙소 다시 볼 것·조장 보기의 일치(DEC-088, #339) | `event/application/OperatorApplicationEditHttpIT`, 운영자 검사 `AnswerEvaluatorTest` |
| 참가 현황 운영 시트: 합치기·지우기·감사·권한·검증 순서(DEC-091) | `event/rostersheet/RosterSheetHttpIT` |
| 참가 현황 표·CSV가 처음 제출 순서를 지킴(고치기·취소·되돌리기·재신청·직접 추가, DEC-091 Follow-up) | `event/application/OperatorApplicationEditHttpIT.tableAndCsvKeepEachPersonWhereTheyFirstApplied`, 표의 `arrival`이 명단과 같음은 `MealCountHttpIT` |
| 사람별 숙박 밤 | `event/form/MealSlotsLodgingTest`, 조장 보기와 집계 비교 `event/application/AttendanceRangeHttpIT` |
| 참가자 홈, 갱신 값, 대상 판정, 알림 | `event/home/ParticipantHomeHttpIT` |
| `updates` 한 요청의 SQL 문장 수 | `event/home/ParticipantUpdatesCostIT` |
| 일정표 작업본·공개·저장하고 바로 공개·참가자 일정·알림 | `event/schedule/ScheduleHttpIT`, 변경 표시 `ScheduleChangeTest` |
| 식사·집회 칸 자동 채움, 고친 항목 유지, 지운 칸이 되살아나지 않음(칸 연결로 돌아옴), 식수 현황 시각·"지남", V29 기존 행사 채움 | `event/schedule/ScheduleSlotFillHttpIT` |
| 참가자 일정 한 요청의 SQL 문장 수, 200명 읽기 | `event/schedule/ParticipantScheduleCostIT` |
| 공지 운영자·참가자 경로, 갱신 값, 알림, audit | `event/notice/NoticeHttpIT` |
| 공지 사진 저장·순서·받는 사람 검사 | `event/notice/NoticePhotosHttpIT` |
| 참가자 공지 목록 한 요청의 SQL 문장 수(200명) | `event/notice/NoticeCostIT` |
| 운영자 알림, 신청 변경 알림의 받는 사람·문구·합치기, 운영자 `updates` | `event/notification/OperatorNotificationHttpIT` |
| 운영자 `updates` 한 요청의 SQL 문장 수 | `event/notification/OperatorUpdatesCostIT` |
| `operator_notices` 이전 마이그레이션 | `event/notification/OperatorNoticeMigrationIT` |
| 여러 기능이 한 행사에서 맞는지 | `event/LifecycleAndTaskIT`, `event/ServerContractRegressionIT` |
| 로컬 시드 | `LocalSeedIT` |

이름 끝의 `IT`는 PostgreSQL을 띄운다. `Test`는 띄우지 않는다. 보안 테스트 안의 `/api/v1/participant/probe`와 `/api/v1/public/probe`는 제품 API가 아니다.

## 아직 코드에 없는 것

다음을 소스에서 찾아도 컨트롤러가 없다.

- 비밀번호, 토큰 로그인
- SMTP. 초대 링크는 `CapturingInvitationMailer`의 메모리에만 있다
- 회비, 차량 테이블과 그 API. 체크인은 `V12__checkins.sql`과 운영자 API가 있고, 참가자 QR 받기는 #283이다. 조는 `V13__groups.sql`(작업본)·`V14__group_publications.sql`(공개본)과 운영자 API, 참가자 내 조(`GET /api/v1/participant/group`)·조장의 조원 상세가 있다. 숙소는 `V27__rooms.sql`과 운영자 API, 참가자 내 숙소(`GET /api/v1/participant/rooms`), 참가 현황 표·CSV·현장 명단의 공개본 방(G5), "다시 볼 것"(A11)이 있다
- 회비·차량 등 다른 권한 키는 쓰는 경로가 없다. 일정표는 `event/schedule`(`SCHEDULE_WRITE`), 공지는 `event/notice`에 있다

`Permission`에 키가 있는 것은 그 API가 열렸다는 뜻이 아니다. `OWNER`는 등록된 키를 모두 갖고, 그 키를 쓰는 명령은 각 서비스에 있을 때만 동작한다.
