# API

지금 서버가 받는 operator, public, participant HTTP 계약이다. 설계 초안은 저장소 루트의 [API Architecture](../../docs/architecture/api-architecture-v0.1.md)에 있고, 파일을 찾는 순서는 [소스 안내](source-guide.md)에 있다. 이 문서와 코드가 다르면 코드를 따른다.

관련 이슈: [#89](https://github.com/BeomhyunPark/SCENE/issues/89), [#93](https://github.com/BeomhyunPark/SCENE/issues/93), [#97](https://github.com/BeomhyunPark/SCENE/issues/97), [#99](https://github.com/BeomhyunPark/SCENE/issues/99), [#103](https://github.com/BeomhyunPark/SCENE/issues/103), [#176](https://github.com/BeomhyunPark/SCENE/issues/176).

operator 경로는 운영자 세션이 필요하다. public 경로는 세션을 만들지 않는다. participant 경로는 참가자 세션 쿠키가 필요하다. 로그인 없는 공개 온보딩과 비밀번호 로그인은 없다.

로컬 기준 주소는 `http://localhost:8080`이다. 시드 사용자 id는 [README](../README.md)에 있다.

## 공통

| 항목 | 값 |
| --- | --- |
| JSON 이름 | `camelCase` |
| 식별자 | UUID 문자열 |
| 시각 | ISO-8601. 예: `2026-10-07T00:00:00Z` |
| 성공 본문 | `application/json`. 값이 없는 필드는 `null` |
| 오류 본문 | `application/problem+json` |
| 요청 id | 헤더 `X-Request-Id`. 형식은 1–128자의 `A-Za-z0-9._-`. 없거나 형식이 다르면 서버가 UUID를 만든다. 응답 헤더와 오류 본문 `traceId`가 같은 값이다. 분산 trace id가 아니다 |

`Idempotency-Key`는 읽지 않는다. 예외는 [체크인](#체크인)의 체크인·취소다(#282).

### CSRF

변경 요청은 쿠키 `XSRF-TOKEN`과 헤더 `X-XSRF-TOKEN`에 같은 문자열을 넣는다. 토큰을 발급하는 주소는 없다. 클라이언트가 정한 값이면 된다. 두 값이 없거나 다르면 `403 FORBIDDEN`이다. 로그인도 이 검사를 받는다. 조회 `GET`은 CSRF가 필요 없다.

쿠키는 `HttpOnly`가 아니고 `Secure`이며 경로는 `/`다. 자바스크립트가 읽을 수 있다.

### 세션 쿠키

로그인 성공의 `Set-Cookie` 이름은 `SCENE_SESSION`이다. 값은 Spring Session의 세션 id이고, Base64가 아니다. `HttpOnly`, `Secure`, 경로 `/`, `SameSite=Lax`다. 참가자 쿠키 이름은 `SCENE_PSESSION`이고 경로는 `/api/v1/participant`다. 이름은 `application.yml`의 `scene.security.session`에 있다. 로그인 성공 시 서버는 `changeSessionId()`로 세션 id를 바꾼다. 운영자 세션은 마지막 요청 뒤 60분 동안 요청이 없으면 만료된다(`spring.session.timeout: 60m`, DEC-067 Follow-up 2026-11-02). 참가자 세션 TTL은 아직 결정이 아니다.

서버는 이 쿠키를 Spring Session JDBC(`spring_session`)에 저장한다. 로그인 이후의 operator 경로는 이 쿠키가 필요하다. 없거나 만료되면 `401 AUTHENTICATION_REQUIRED`다.

두 쿠키 모두 `Secure`다. Chromium 계열 브라우저는 `http://localhost`를 안전한 출처로 보아 이 쿠키를 보관한다. `curl`은 `http` 응답에 붙은 `Secure` 쿠키를 다음 `http` 요청에 스스로 돌려보내지 않는다. 아래 예시는 쿠키 값을 직접 넣는다.

### 목록

쿼리 `page`는 0부터다. 생략하면 0이다. `size`를 생략하면 50이고, 100을 넘기면 `400 PAGE_SIZE_EXCEEDED`다. 서버가 100으로 줄이지 않는다. `page`가 음수이거나 `size`가 1보다 작으면 `400 VALIDATION_FAILED`이고 `errors[0].field`는 `page` 또는 `size`다.

```json
{
  "items": [],
  "page": { "number": 0, "size": 50, "totalItems": 0, "totalPages": 0 }
}
```

`sort`는 반복 쿼리다. 한 값의 형식은 `필드,asc` 또는 `필드,desc`다. 허용 필드는 각 API에 적혀 있다. 형식이 다르거나 허용되지 않은 필드는 `400 VALIDATION_FAILED`이고 필드는 `sort`다.

### 오류

클라이언트가 분기하는 값은 `code`다. `detail` 문장으로 분기하지 않는다.

```json
{
  "type": "urn:scene:problem:validation-failed",
  "title": "Validation failed",
  "status": 400,
  "detail": "요청 값이 올바르지 않습니다.",
  "code": "VALIDATION_FAILED",
  "traceId": "req-1",
  "errors": [{ "field": "title" }]
}
```

`errors`와 그 밖의 추가 필드는 해당 오류에만 있다. 필드 검증이 스프링 검증에서 나면 `errors[]`에 `field`, `code`, `message`가 있다. `userId`가 빠지면 `code`는 `REQUIRED`다. 경로의 UUID 형식이 틀리면 `400 VALIDATION_FAILED`이고 `errors`는 없다.

예상하지 못한 예외는 `500`이다. `code`는 없고 `type`은 `urn:scene:problem:unexpected`다. 예외 메시지는 본문에 넣지 않는다. 핸들러가 없는 경로는 `404`이고 `code`는 없다. 개발용 로그인이 없는 profile의 `POST /api/v1/operator/auth/login`이 이 경우다.

스프링이 요청 모양 때문에 거절한 4xx도 `code`가 없다. `title`은 HTTP 상태 문구이고 `detail`은 아래 고정 문장이다. 스프링 예외 문장은 본문에 넣지 않는다. `traceId`는 있다. 서버 오류가 아니므로 오류 로그를 남기지 않는다.

| 상태 | 경우 | `detail` |
| --- | --- | --- |
| 405 | 경로는 있지만 그 메서드를 받지 않는다. `Allow` 헤더에 받는 메서드가 있다 | 이 경로에서 허용하지 않는 메서드입니다. |
| 415 | 본문의 `Content-Type`을 읽지 못한다 | 지원하지 않는 Content-Type입니다. |
| 406 | `Accept`에 맞는 형식으로 응답하지 못한다 | 요청한 Accept 형식으로 응답할 수 없습니다. |

스프링이 상태를 정한 그 밖의 4xx도 그 상태 그대로이고 `detail`은 `요청을 처리할 수 없습니다.`다. 위에서 `400 VALIDATION_FAILED`로 적은 검증 오류와 `404`는 그대로다.

등록된 코드의 상태와 문장은 `common/error/ErrorCode.java`가 정본이다. 아래 표는 이 문서의 API가 돌려주는 코드다.

| code | 상태 | 언제 |
| --- | --- | --- |
| `AUTHENTICATION_REQUIRED` | 401 | 세션이 없거나, 로그인 id가 `users`에 없다 |
| `FORBIDDEN` | 403 | 대상은 보이는데 그 작업 권한이 없다. CSRF 불일치는 이 코드로 나간다 |
| `NOT_A_MEMBER` | 403 | 멤버십이 끝났거나 행사 접근이 제거되었다 |
| `OVERRIDE_REQUIRED` | 403 | 공간 소유자가 대신 실행하는데 `override.reason`이 없다 |
| `EMAIL_NOT_VERIFIED` | 403 | 세션에 검증된 이메일이 없다 |
| `INVITATION_EMAIL_MISMATCH` | 403 | 검증된 세션 이메일과 초대 이메일이 다르다 |
| `VALIDATION_FAILED` | 400 | 본문, 쿼리, 경로 형식이 계약과 다르다 |
| `APPLICATION_VALIDATION_FAILED` | 400 | 공개 신청 답변이 계약과 다르다 |
| `SURVEY_CLOSED` | 409 | 열려 있지 않은 설문에 참가자가 답을 낼 때 (DEC-116) |
| `FIELD_LOCKED` | 409 | 신청이 들어온 신청서에서 질문 유형·보기 제거·표시 조건·질문 삭제를 막는다 (DEC-068) |
| `EVENT_PERIOD_LOCKED` | 409 | 신청이 들어온 행사의 기간을 바꾸려 한다 (DEC-092). 날짜 옮기기는 `reason`(`NO_PERIOD`·`DAYS_CHANGED`)을 붙인다 (#916) |
| `PARTICIPANT_LOGIN_FAILED` | 401 | 참가자의 이름·전화번호·생년월일이 맞지 않는다. 무엇이 틀렸는지 구분하지 않는다 (DEC-078, DEC-121) |
| `PARTICIPANT_LOGIN_LOCKED` | 429 | 그 전화번호의 실패가 5번 쌓여 잠겼다. `retryAfterSeconds` |
| `APPLICATION_ALREADY_EXISTS` | 409 | 같은 전화번호·같은 이름의 신청이 이미 있고 생년월일이 맞지 않거나, 다른 카카오·생년월일로 낸 신청이다. 이름·전화를 고쳐 같은 행사의 다른 사람(같은 전화·같은 이름)과 겹쳐도 같다 (DEC-121 §4, DEC-130) |
| `CHOICE_FULL` | 409 | 고른 특강에 남은 자리가 없다 (DEC-189) |
| `CHOICE_CLOSED` | 409 | 선택 특강 신청을 받지 않는다(닫혔거나 일정이 시작했다) (DEC-189) |
| `EDITS_CLOSED` | 409 | 신청 수정을 받지 않는다(스위치가 꺼졌고 참석 확인 중도 아니거나, 행사가 끝났거나(`ENDED`·`ARCHIVED`), 행사 종료일이 지났다, DEC-109·DEC-111) |
| `PAGE_SIZE_EXCEEDED` | 400 | `size`가 100을 넘는다 |
| `RESOURCE_NOT_FOUND` | 404 | 행사가 없거나, 테넌트 밖에 있거나, 그 사람에게 존재를 보여 주지 않는다 |
| `FORM_NOT_FOUND` | 404 | 그 행사의 신청서가 아니다 |
| `FORM_CLOSED` | 409 | 신청을 받지 않는 신청서다(스위치가 꺼졌거나 신청 기간 밖이거나 행사 종료일이 지났다). 여는 시각 전이면 `opensAt`이 붙는다(DEC-095, DEC-109) |
| `CONFLICT` | 409 | 행사에 신청서가 이미 있거나, SYSTEM 필드를 지울 수 없거나, 이미 대표 관리자(`OWNER`)인 조직이 있는 사람이 조직을 만들려 한다 |
| `INVITATION_NOT_FOUND` | 404 | 토큰에 해당하는 초대가 없다 |
| `INVITATION_REVOKED` | 410 | 초대가 취소되었다 |
| `INVITATION_EXPIRED` | 410 | 초대 시각이 지났다 |
| `INVITATION_SUPERSEDED` | 410 | 다시 보낸 초대로 이전 토큰은 쓸 수 없다 |
| `CONCURRENT_MODIFICATION` | 409 | `expectedLifecycleVersion`·`expectedVersion`이 현재와 다르거나, 조 배정의 `fromGroupId`가 지금 조와 다르다 |
| `INVALID_STATE_TRANSITION` | 409 | 현재 행사 상태에서 그 전이를 할 수 없다 |
| `CONFIRMATION_REQUIRED` | 409 | 종료나 보관 전, 미배정자가 있는 조 공개 전, 다른 미공개 변경이 있는 일정 저장하고 바로 공개 전, 체크인이 있는 행사의 날짜 옮기기 전(#916), 고른 사람이 있는 선택 특강을 지우기 전(DEC-189)에 경고 확인이 필요하다 |
| `EVENT_ARCHIVED` | 409 | 보관된 행사에서는 그 변경을 할 수 없다 |
| `INVITATION_ALREADY_ACCEPTED` | 409 | 다른 사용자가 이미 초대를 수락했다 |
| `TASK_VERSION_CONFLICT` | 409 | 완료·다시 열기에서 `version`이 현재와 다르다 |
| `INVALID_TASK_STATE` | 409 | 업무 상태 때문에 체크, 완료, 다시 열기를 할 수 없다 |
| `PERMISSION_OWNER_NOT_OVERRIDABLE` | 422 | 소유자의 권한은 개별 설정할 수 없다 |
| `PERMISSION_OWNER_ONLY` | 422 | `EVENT_LIFECYCLE`, `EVENT_USER_MANAGE`는 소유자만 가진다 |
| `PERMISSION_NOT_OVERRIDABLE` | 422 | `EVENT_READ`는 개별 설정으로 뺄 수 없다 |
| `OPERATOR_LOCKED` | 403 | 운영자 화면을 1시간 쓰지 않아 잠겼다. Google로 다시 로그인하면 풀린다 (#1406) |
| `RATE_LIMITED` | 429 | 공개 신청, 참가자 들어오기 실패가 IP별 한도를 넘었다 (DEC-078) |
| `HANDOVER_NOT_ACCEPTED` | 409 | 수락되지 않은 인수인계가 있어 공간 탈퇴가 막힌다 |
| `LAST_OWNER` | 409 | 마지막 소유자라 공간 탈퇴가 막힌다 |
| `OWNER_ROLE_HELD` | 409 | 소유 역할을 가진 채 공간 탈퇴가 막히거나, 운영자 역할 변경·빼기의 대상이 행사 `OWNER`다 |
| `RESPONSIBILITY` | 409 | 열린 담당 업무가 있어 공간 탈퇴가 막힌다 |
| `ACTIVE_EVENT` | 409 | 혼자 남은 멤버가 나가면 공간이 삭제되는데, 진행 중(`ACTIVE`)인 행사가 있어 막힌다 (DEC-123) |
| `TRANSFER_NOT_PENDING` | 409 | 그 이전을 이 명령으로 진행할 수 없거나, 같은 보내는 사람의 `PENDING`이 이미 있다 |
| `TRANSFER_COMPLETED` | 409 | 끝난 소유권 이전은 바꿀 수 없다 |

공간 소유권 이전은 전용 URL이 없다.

접근은 경로마다 입구가 다르다. 없는 대상은 404, 제거된 접근은 `NOT_A_MEMBER`, 권한 부족은 `FORBIDDEN`이다. 한 경로의 규칙을 다른 경로에 그대로 적용하지 않는다.

## 로컬에서 한 번 호출

서버를 띄우는 명령과 시드 id는 [README](../README.md)에 있다. 아래는 그 시드의 소유자다. `POST`는 CSRF 쿠키와 헤더를 같이 보낸다. 응답의 `Set-Cookie`에서 세션 값만 골라 다음 요청에 넣는다.

```bash
CSRF=dev-csrf
curl -sS -D - \
  -H 'Content-Type: application/json' \
  -H "X-XSRF-TOKEN: $CSRF" \
  -H "Cookie: XSRF-TOKEN=$CSRF" \
  -d '{"userId":"00000000-0000-4000-8000-000000000001","email":"local-invite@example.com"}' \
  http://localhost:8080/api/v1/operator/auth/login

curl -sS \
  -H 'Cookie: SCENE_SESSION=여기에-Set-Cookie-값' \
  http://localhost:8080/api/v1/operator/me
```

로그인 `200`은 `userId`와 `displayName`이다. `email`은 응답에 없고, `local`·`test`에서만 검증된 세션 이메일이 된다. 초대를 수락할 때 그 값과 초대 이메일을 비교하므로, 시드 초대 `local-invite@example.com`을 보려면 로그인 본문에 그 이메일을 넣는다. 시드 행의 id `…0030`은 토큰이 아니다. 미리보기와 수락은 그 id로 호출하지 않는다.

같은 호출 순서는 `src/test/java/app/scene/event/ServerContractRegressionIT.java`의 `login`이 서버에 대해 검증한 방식이다. 이 문서의 예시는 그 테스트를 로컬 서버에 옮겨 적은 것이고, 이 작성에서 서버를 띄워 다시 호출하지는 않았다.

## 준비 확인

`GET /actuator/health`

세 필터 체인 밖이다. 세션과 CSRF가 필요 없다. 정상이면 `{"status":"UP"}`다.

## 세션

### `POST /api/v1/operator/auth/login`

`local`과 `test` profile에서만 있다. 다른 profile에서는 핸들러가 없어 `404`다. 켜는 환경 변수나 property는 없다. 세션 없이 호출한다. CSRF는 필요하다. 개발용 로그인이다([DEC-067](../../docs/product/PRODUCT_DECISIONS.md)).

```json
{ "userId": "00000000-0000-4000-8000-000000000001", "email": "Local@Example.com" }
```

| 필드 | 규칙 |
| --- | --- |
| `userId` | 필수. `users.id`. 비밀번호가 아니다 |
| `email` | 생략 가능. 앞뒤 공백을 자르고 소문자로 검증된 세션 이메일에만 둔다. 응답에는 없다. 이 값을 넣는 코드는 `DevLoginController`뿐이다. `users`에 이메일 컬럼은 없다 |

`200` 본문은 `{ "userId", "displayName" }`다. `Set-Cookie` 이름은 `SCENE_SESSION`이다. 성공 전후의 세션 id는 다르다. 없는 id는 `401 AUTHENTICATION_REQUIRED`이고 세션을 만들지 않는다. `userId`가 없으면 `400 VALIDATION_FAILED`다.

### `GET /api/v1/operator/me`

세션의 사용자. `200` 본문은 로그인과 같다. 역할은 여기 없다.

### `POST /api/v1/operator/auth/logout`

세션을 버린다. `204`이고 본문이 없다. 세션이 없어도 `204`다. 다음 Google 로그인 한 번만 계정 선택 화면이 뜨도록 `SCENE_PICK_ACCOUNT` 쿠키를 남긴다([Google 로그인](#google-로그인), #537).

### 1시간 자리 비움 잠금 (#1406)

로그인(세션 400일)은 그대로 두고, 운영자 화면을 1시간(`scene.operator.idle-lock`, 기본 `1h`, `0`이면 끔) 쓰지 않으면 잠근다(「개인정보의 안전성 확보조치 기준」 제6조 ④). 세션에 마지막 사용 시각을 두고, 로그인과 운영자 쓰기 요청(POST·PUT·PATCH·DELETE, 현장 체크인 스캔 포함)과 아래 사용 알림이 시각을 새로 한다. 읽기만 하는 요청(자동 새로고침)은 세지 않는다. 시간이 지나면 `/api/v1/operator/**` 요청은 `403 OPERATOR_LOCKED`다. `auth/**`, `me`, `push`, `push-subscription`은 잠그지 않아 휴대폰 알림은 그대로 온다. 다시 Google로 로그인하면 풀린다. 이 기능 전부터 있던 세션은 다음 요청부터 시각을 잰다.

### `POST /api/v1/operator/activity`

화면을 쓰는 중이라는 알림이다. 화면은 누르거나 입력할 때 5분에 한 번까지 보낸다. CSRF가 필요하다. `204`, 잠겼으면 `403 OPERATOR_LOCKED`.

## 공간과 행사

### `GET /api/v1/operator/spaces`

로그인한 운영자의 활성 멤버십이다. `members.status`가 `ACTIVE`인 행만 `spaces`와 조인한다. `LEFT`는 빠진다. 순서는 공간 이름, 그다음 `spaceId`다. `sort` 허용 필드는 없다. `sort`를 주면 `400 VALIDATION_FAILED`이고 필드는 `sort`다. 세션이 없으면 `401 AUTHENTICATION_REQUIRED`다. 공간이 없으면 `200`이고 `items`는 `[]`다.

`200`

```json
{
  "items": [{ "spaceId": "…", "name": "Local space", "role": "OWNER", "termsAgreed": true }],
  "page": { "number": 0, "size": 50, "totalItems": 1, "totalPages": 1 }
}
```

`role`은 그 공간에서 호출자의 역할이다. `OWNER`, `ADMIN`, `MEMBER` 중 하나다. `termsAgreed`는 그 조직이 지금 버전의 이용약관(`space/terms/TermsAgreements.CURRENT`)에 동의했는지다. 화면은 `false`인 조직의 `OWNER`에게 한 번 묻는다([약관 동의](#post-apiv1operatorspacesspaceidterms-agreement)).

### `GET /api/v1/operator/spaces/{spaceId}`

활성 멤버가 공간 이름을 본다.

`200`

```json
{ "spaceId": "…", "name": "Local space" }
```

멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`다. 상태가 `ACTIVE`가 아니면 `403 NOT_A_MEMBER`다. 행사 운영자 행만 있고 공간 멤버십이 끝난 경우는 공간을 보지 못한다.

### `GET /api/v1/operator/spaces/{spaceId}/events/{eventId}`

그 행사의 운영자가 이름을 본다. `EVENT_READ`가 필요하다.

`200`

```json
{ "eventId": "…", "spaceId": "…", "name": "Local event" }
```

행사 운영자가 아니며 접근 취소 기록도 없으면 `404`다. 접근이 제거된 운영자는 `403 NOT_A_MEMBER`다. 운영자인데 `EVENT_READ`가 없으면 `403 FORBIDDEN`이다. 공간 소유자라는 이유만으로 이 경로는 열리지 않는다.

### `POST /api/v1/operator/spaces/{spaceId}/events`

활성 공간 `OWNER`·`ADMIN`이 행사를 만든다(DEC-077, #370). 만든 사람은 그 행사의 `OWNER`가 된다. `EVENT_CREATE` 권한 키는 없다. `Idempotency-Key`는 읽지 않는다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`다. 멤버십이 `ACTIVE`가 아니면 `403 NOT_A_MEMBER`다. 활성 `MEMBER`는 `403 FORBIDDEN`이고 행사를 만들지 않는다. 이 판정은 본문 검사보다 먼저다. `MEMBER`는 Event Owner가 운영자로 추가해서 행사에 들어온다(`POST /api/v1/operator/events/{eventId}/operators`).

```json
{
  "name": "2026 가을 수련회",
  "startDate": "2026-11-06",
  "endDate": "2026-11-08",
  "place": "양평 수양관",
  "eventType": "RETREAT"
}
```

| 필드 | 규칙 |
| --- | --- |
| `name` | 필수. 앞뒤 공백을 자르고 1–200자 |
| `startDate`, `endDate` | 생략하거나 `null`, 또는 `YYYY-MM-DD`. 형식이 틀리면 `400`이고 필드는 그 키다. 둘 다 있을 때 끝 날이 시작 날보다 앞이면 필드는 `endDate`다. 하나만 있어도 된다. 시각이 아니다 |
| `place` | 생략하거나 `null`, 또는 문자열. 앞뒤 공백을 자른 뒤 빈 값은 `null`이다. 200자를 넘으면 필드는 `place`다 |
| `eventType` | 생략하거나 `null`, 또는 아래 8개 코드. 대소문자가 다르거나, 빈 문자열, 한국어 라벨, 숫자는 필드는 `eventType`이다 |
| `timeZone` | 생략하면 `Asia/Seoul`. 보낼 때는 IANA 지역 id 문자열(`Asia/Phnom_Penh`, `America/Los_Angeles`)이다. 서버가 아는 id를 대소문자까지 그대로 써야 한다. `null`, 빈 문자열, 고정 오프셋(`+09:00`, `UTC+9`), 약어(`KST`), 모르는 id는 필드 `timeZone`이다(DEC-131, #1227) |
| `checkInDaily` | 선택 boolean, 생략하면 `false`. [날마다 도착·귀가](#날마다-도착귀가)다(DEC-144, #1305). 화면은 성경학교를 만들 때만 `true`를 보내고, 서버는 유형을 보지 않고 받은 값을 저장한다(DEC-003). boolean이 아니면 필드 `checkInDaily` |
| `words` | 생략하면 또래·집회·조. 보낼 때는 `{ "cohort", "meeting", "group" }` 객체이고 셋 다 있어야 한다. `cohort`는 `COHORT`(또래)·`AGE`(나이)·`GRADE`(학년)·`AFFILIATION`(소속), `meeting`은 `GATHERING`(집회)·`WORSHIP`(예배)·`SESSION`(세션)·`MEETING`(모임), `group`은 `GROUP`(조·조장)·`CLASS`(반·교사)·`TEAM`(팀·팀장)이다. 객체가 아니거나 키가 빠지거나 모르는 값이면 필드 `words`다(DEC-142, #1302) |
| 그 밖의 키 | `400`이고 필드는 그 키다. `lifecycleStatus`도 그렇다 |

`eventType`은 선택이다. 없는 값은 `null`이다. 서버는 이 값으로 권한, 검증, 상태 전이를 바꾸지 않는다(DEC-003). 화면 라벨은 클라이언트가 매핑한다.

| 코드 | 화면 라벨 |
| --- | --- |
| `RETREAT` | 수련회 |
| `VISION_TRIP` | 비전트립 |
| `OUTREACH` | 아웃리치 |
| `SHORT_TERM_MISSION` | 단기선교 |
| `BIBLE_SCHOOL` | 성경학교 |
| `CAMP` | 캠프 |
| `WORKSHOP` | 워크숍 |
| `OTHER` | 기타 |

`201`. `Location` 헤더는 없다.

```json
{
  "eventId": "…",
  "name": "2026 가을 수련회",
  "lifecycleStatus": "DRAFT",
  "lifecycleVersion": 0,
  "startDate": "2026-11-06",
  "endDate": "2026-11-08",
  "place": "양평 수양관",
  "eventType": "RETREAT",
  "spaceId": "…",
  "spaceName": "Local space",
  "features": ["groups", "rooms", "meals", "rides", "checkin", "tasks", "wrapup"],
  "timeZone": "Asia/Seoul",
  "checkInDaily": false,
  "words": { "cohort": "COHORT", "meeting": "GATHERING", "group": "GROUP" }
}
```

없는 기간·장소·유형은 `null`이다. `checkInDaily`(#1305)는 [날마다 도착·귀가](#날마다-도착귀가)이고 늘 값이 있다(V77 전 행사는 `false`). `spaceId`·`spaceName`은 그 행사를 운영하는 조직이다(#387). 조직 멤버가 아닌 협력자도 어느 조직 행사인지 알 수 있게 둔다. 멤버·다른 행사·연락처는 없다(DEC-060). 감사 로그와 권한 override는 만들지 않는다.

`features`는 그 행사에서 켠 기능의 키다([행사 기능](#행사-기능), DEC-120). 순서는 늘 `groups`, `rooms`, `meals`, `rides`, `checkin`, `tasks`, `wrapup`이고 꺼진 것은 빠진다. 새 행사는 준비 업무만 켠 채(`["tasks"]`) 뼈대 메뉴와 함께 만들어진다(DEC-127, #1186. 전에는 `[]`, #1007). 행사 유형으로 켜지는 것은 없고, 유형별 추천은 화면(기능 더하기)만 보여 준다(DEC-003). 복제한 행사는 원래 행사의 기능을 가져온다. 상세·수정·날짜 옮기기·복제 응답이 모두 이 필드를 갖는다.

`words`는 행사가 쓰는 낱말이다(DEC-142, #1302). 늘 값이 있고, 정하지 않은 행사(V75 전의 모든 행사 포함)는 `COHORT`·`GATHERING`·`GROUP`이다. 서버는 행사 유형을 보지 않고 이 값만 읽는다. 새 신청서의 나이 질문(`COHORT` 필드의 라벨·설명·형식), 신청서 설정이 만드는 질문의 집회 칸 이름, 기본 조 이름("1조"·"1반"·"1팀"), 조 편성 공개 알림의 조·조장 낱말이 이 값을 따른다.

`timeZone`은 행사의 시간대(IANA id)다([DEC-131](../../docs/product/PRODUCT_DECISIONS.md), #1227). 늘 값이 있고, 정하지 않은 행사(V66 전의 모든 행사 포함)는 `Asia/Seoul`이다. 행사 날짜(시작일·종료일)와 일정표·업무의 시각, 식사·집회 칸 시각은 이 시간대의 벽시계 값이다. 그래서 "오늘"(행사 운영 시작·다시 열기·체크인 날짜·떠날 예정·다음 할 일·마감 지난 업무·AI 업무 제안), 종료일 다음 날 0시(신청·수정 닫힘), 일정표의 `startsAt`·`endsAt`·`timeZone`, 신청 기간 `opensAt`·`closesAt`의 오프셋, 참가자 세션 끝(끝 날짜+8일 0시), 식수·도착의 지금 칸, 회고 초안 재료의 "2일차 21:10"이 모두 이 시간대로 계산된다. 무엇이 일어난 시각(제출 시각과 CSV 파일 이름, 공지·체크인 기록 시각, 초대 메일의 만료 시각)과 조직 단위 한도(AI 하루 호출 수·월 크레딧)는 시간대와 상관없이 한국 시각이다.

### 행사 기능

행사마다 켠 기능이다(DEC-120, #1003). 뼈대 메뉴(홈·참가 현황·공지·일정표·운영자·설정)는 기능이 아니라 늘 있다. 키는 `groups`(조 편성), `rooms`(숙소), `meals`(식수 현황), `rides`(차량), `checkin`(현장 체크인·떠남·귀가 확인), `tasks`(준비 업무), `wrapup`(설문·회고), `fees`(회비, [회비](#회비))이다. `fees`는 V67에서 더했고 기존 행사에는 행이 없다(꺼짐).

| 경로 | 뜻 |
| --- | --- |
| `GET /api/v1/operator/events/{eventId}/features` | 켠 기능. 유효한 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN` |
| `PUT /api/v1/operator/events/{eventId}/features/{feature}` | 켠다. 본문 없음 |
| `DELETE /api/v1/operator/events/{eventId}/features/{feature}` | 끈다. 본문 없음 |

`200`은 세 경로 모두 `{ "features": ["groups", "rooms", …] }`(행사 상세의 `features`와 같은 값)이다.

- 켜고 끄기는 유효한 `EVENT_LIFECYCLE`, 곧 행사 `OWNER`만 한다. 그 밖은 `403 FORBIDDEN`이다.
- 모르는 키(`schedule`, `notices`, 대문자 포함)는 `400 VALIDATION_FAILED`, 필드 `feature`다.
- `ARCHIVED` 행사는 `409 EVENT_ARCHIVED`다. `ENDED` 행사는 바꿀 수 있다(끝난 뒤 설문·회고를 켠다).
- 끄는 것은 켬 표시만 지운다. 조·방·배정·공개본·업무 같은 그 기능의 데이터는 그대로이고 다시 켜면 돌아온다.
- 이미 켠 것을 켜거나 꺼진 것을 끄면 아무것도 바뀌지 않고 `200`이다. 바뀌면 같은 트랜잭션에서 audit `EVENT_FEATURE_ENABLED`·`EVENT_FEATURE_DISABLED`(`{"feature":"groups"}`)를 남기고 참가자 피드 `home`을 올린다.
- 참가자 홈 `features.groups`·`rooms`·`rides`는 그 기능이 꺼져 있으면 공개본이 있어도 꺼진다. `features.checkin`(도착 QR)·`wrapup`(설문 카드)은 규칙 없이 그 기능을 켰는지 그대로다(#1028)([참가자 홈](#참가자-홈갱신-확인알림)). `features.fees`는 켜져 있고 금액이 있을 때만 나타난다([회비](#갱신-값-2)).

### `GET /api/v1/operator/spaces/{spaceId}/events`

그 공간의 행사 목록이다. 활성 멤버만 연다. 공간 `OWNER`와 `ADMIN`은 공간의 행사를 모두 본다. 그 외는 자신이 `event_users`에 있는 행사만 본다. `sort` 허용 필드는 `name`·`startDate`·`place`·`lifecycleStatus`다. 종료·보관한 행사는 `sort`와 관계없이 늘 뒤에 모인다. 생략하면 진행 중, 준비 중(시작일이 가까운 순, 그다음 날짜 없는 행사, 그다음 날짜가 지난 행사), 종료·보관(최근에 끝난 순)이다. 날짜가 지났는지는 행사 시간대로 본다. 비어 있는 값은 방향과 관계없이 뒤로 간다. 같으면 이름, 그다음 `eventId`다(#1534).

항목은 `{ "eventId", "name", "lifecycleStatus", "startDate", "endDate", "place", "eventType" }`다. `lifecycleVersion`은 없다.

### `GET /api/v1/operator/events`

내가 운영자로 있는 행사 목록이다(#387). 공간 멤버십과 관계없이 호출자의 `event_users` 행으로 고른다. 조직 멤버십 없이 행사만 운영하는 협력자(DEC-039, DEC-060), 조직에서 나가며 행사 접근을 유지한 사람, 다른 조직 행사에 협력자로 들어간 멤버가 자기 행사를 여기서 본다. 세션이 없으면 `401 AUTHENTICATION_REQUIRED`다. 행사가 없으면 `200`이고 `items`는 `[]`다.

- 접근이 취소된 사람(탈퇴할 때 끊긴 행사, 운영자 빼기)은 `event_users` 행이 없으므로 나오지 않는다.
- 공간 `OWNER`·`ADMIN`이 운영자 행 없이 읽을 수 있는 행사는 여기 나오지 않는다. 그 목록은 `GET /spaces/{spaceId}/events`다.
- `sort`와 순서는 위 공간 행사 목록과 같다. `page`는 0부터, `size`는 기본 50, 최대 100이다.

`200`

```json
{
  "items": [
    {
      "eventId": "…",
      "name": "2027 겨울 수련회",
      "lifecycleStatus": "DRAFT",
      "startDate": null,
      "endDate": null,
      "place": null,
      "eventType": null,
      "spaceId": "…",
      "spaceName": "Local space",
      "eventRole": "STAFF",
      "spaceMember": false
    }
  ],
  "page": { "number": 0, "size": 50, "totalItems": 1, "totalPages": 1 }
}
```

`eventRole`은 그 행사에서 호출자의 역할(`OWNER`, `MANAGER`, `STAFF`)이다. `spaceMember`는 호출자가 그 공간의 활성 멤버인지다. `false`면 행사 전용 협력자다. 다른 운영자, 조직 멤버, 연락처는 없다(DEC-060).

### `GET /api/v1/operator/events/{eventId}`

행사 상세다. 읽기는 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다. 공간 소유자·관리자는 이 읽기 때문에 `event_users` 행이 생기지 않는다.

`200` 필드는 만들기 응답과 같다(`spaceId`·`spaceName` 포함). 행사 운영자 행이 있으면 공간 멤버십이 끝났어도 열린다. 행사가 없으면 `404 RESOURCE_NOT_FOUND`다. 접근이 제거되었거나 공간 멤버십이 끝났으면 `403 NOT_A_MEMBER`다. 보여 주지만 읽기 권한이 없으면 `403 FORBIDDEN`이다.

### `PATCH /api/v1/operator/events/{eventId}`

이름·기간·장소·행사 종류·시간대를 바꾼다(#252, DEC-092, DEC-131, #1343). 유효한 `EVENT_UPDATE`가 필요하다. 공간 `OWNER`라는 이유만으로는 바꾸지 못한다. version과 감사 로그는 없고, 행사 상태로 막지 않는다.

```json
{ "startDate": "2027-02-26", "endDate": "2027-02-28", "place": "양평 수양관" }
```

| 필드 | 규칙 |
| --- | --- |
| `name` | 선택. 규칙은 만들기와 같다 |
| `startDate`, `endDate` | 선택. 보낼 때는 둘 다 `YYYY-MM-DD`로 같이 보낸다. 하나만 있거나 `null`이거나 형식이 틀리면 `400`이고 필드는 그 키다(시작일이 없으면 `startDate`, 종료일이 없으면 `endDate`). 종료일이 시작일보다 앞이면 `endDate`. 기간은 지우지 않는다 |
| `place` | 선택. 만들기와 같다. `null`이나 빈 글은 장소를 지운다 |
| `eventType` | 선택(#1343). 만들기의 8개 코드 중 하나. `null`로 지울 수 없다(필드 `eventType`). 지금과 다른 종류는 제출된 신청이 있으면 `409 FIELD_LOCKED`(필드 `eventType`)다. 바꾸면 신청서 설정이 만든 질문을 새 종류의 장소 문구(DEC-128)로 다시 만든다. 낱말·도착·귀가는 화면이 같은 요청에 `words`·`checkInDaily`로 보낸다. 서버는 이 값으로 다른 것을 바꾸지 않는다(DEC-003) |
| `timeZone` | 선택. 규칙은 만들기와 같다. `null`로 지울 수 없다(필드 `timeZone`) |
| `checkInDaily` | 선택 boolean(#1305). 언제든 바꿀 수 있고 기록은 지우지 않는다. boolean이 아니면 필드 `checkInDaily` |
| `words` | 선택. 규칙은 만들기와 같다. `cohort`를 바꾸면 신청서의 나이 질문 라벨·설명·형식이 따라 바뀐다. 제출된 신청이 있으면 `cohort`는 바꿀 수 없고 `409 FIELD_LOCKED`(필드 `words.cohort`)다. `meeting`을 바꾸면 신청서 설정이 만든 질문을 다시 만든다. `group`을 바꾸면 기본 이름("N조")인 조를 새 낱말("N반")로 바꾸고, 직접 지은 이름은 그대로 둔다 |
| `confirmCheckInReset` | 선택 boolean. 아래 "진행 중 행사의 시작일을 미룰 때"의 확인이다. boolean이 아니면 `400`. 이것만 보내면 필드 `name`이다 |
| 그 밖의 키 | `400`이고 필드는 그 키다. `lifecycleStatus`도 그렇다. 빈 본문 `{}`는 필드 `name`이다 |

보내지 않은 값은 그대로다. 성공 `200`은 상세와 같다. `lifecycleStatus`, `lifecycleVersion`은 아래 경우에만 바뀐다.

**기간이 바뀔 때**(지금 기간과 다를 때만):

- 그 행사 신청서에 `SUBMITTED`·`WITHDRAWN` 신청이 있으면(DEC-068 잠금과 같은 기준) `409 EVENT_PERIOD_LOCKED`이고 아무것도 저장하지 않는다. 같은 기간을 다시 보내거나 이름·장소만 바꾸는 것은 된다. 예외(#907): 시작일·종료일이 **둘 다 비어 있는** 행사에 **처음** 날짜를 넣는 것은 신청이 있어도 저장한다. 신청서에 설정이 이미 있거나 날짜가 하나만 있으면 그대로 잠긴다. 신청을 받던 도중 처음 넣은 기간부터는 다시 잠긴다. 일수가 같은 이동은 `POST …/shift-dates`로 한다(#916).
- 신청서 설정이 있으면 새 기간이 10일 이하여야 한다(`400`, 필드 `endDate`).
- 같은 트랜잭션에서 신청서 설정을 새 기간으로 다시 저장한다(`PUT …/forms/{formId}/setup`과 같은 규칙, 권한은 `EVENT_UPDATE`로 충분하다). 저장된 선택은 그대로이고 일차 표만 새 일수에 맞춘다: 첫날·마지막 날은 그대로, 가운데 날은 자리대로, 새 가운데 날은 마지막 가운데 날을 따른다(없으면 세 끼와 집회). 하루짜리로 줄거나 하루짜리에서 늘면 추천 표에서 시작한다. `setup.generatedFor`가 새 기간이 되고, 자동 질문과 일정표 식사·집회 칸이 DEC-070 §2·DEC-090대로 따라온다.
- 일정표 항목은 일차로 저장돼 있어 날짜만 옮겨 간다. 새 마지막 날 뒤의 운영자 항목은 `outOfPeriod: true`이고, 그대로면 공개가 `409 CONFLICT`(`ITEMS_OUT_OF_PERIOD`)다.
- 참가자 피드 버전 `schedule`이 오른다. 이름·기간·장소·시간대 중 무엇이 바뀌어도 `home`이 오른다.

**시간대가 바뀔 때**(DEC-131): 저장된 일정·업무의 날짜와 시각은 벽시계 값이라 그대로이고 새 시간대의 같은 시각이 된다(09:30은 09:30). 신청 기간 `opensAt`·`closesAt`은 이미 정한 순간이라 그대로이고 새 오프셋으로 보인다. 신청이 있어도 잠기지 않는다. 참가자 피드 버전 `schedule`이 오른다. 아래 시작일 판단은 새 시간대로 한다.

**진행 중 행사의 시작일을 미룰 때**([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §7, 사용자 결정 2026-12-10): `ACTIVE` 행사의 시작일이 바뀌고 새 시작일이 오늘(행사 시간대)보다 뒤면, 같은 트랜잭션에서

- 상태가 `DRAFT`가 되고 `lifecycleVersion`이 1 오른다(응답의 `lifecycleStatus`·`lifecycleVersion`이 새 값). 신청서 스위치와 기간은 그대로다. 행사 첫날에 다시 [운영 시작](#post-apiv1operatoreventseventidactivate)을 누른다.
- 그 행사의 체크인이 모두 취소된다([체크인](#post-apiv1operatoreventseventidcheck-ins) "행사 날짜가 바뀌어 모두 취소될 때"). 취소될 체크인이 1명 이상이면 본문에 `"confirmCheckInReset": true`가 있어야 하고, 없으면 아무것도 저장하지 않고 `409 CONFIRMATION_REQUIRED`, 확장 필드 `checkedInCount`다. 체크인이 없으면 확인 없이 저장된다.
- audit `EVENT_RETURNED_TO_DRAFT`, detail `{"cause":"START_DATE_MOVED","startDate":{"from","to"},"cancelledCheckIns":N}`.

종료일만 바꾸거나 시작일이 오늘 이하로 남는 저장, `DRAFT` 행사의 저장은 상태·체크인과 무관하다. 판정은 `event/lifecycle/DraftReturn` 한 곳이고 [날짜 옮기기](#post-apiv1operatoreventseventidshift-dates)도 같은 클래스를 부른다.

### `POST /api/v1/operator/events/{eventId}/shift-dates`

신청이 들어온 뒤에도 일수가 같으면 행사 날짜를 통째로 옮긴다(#916, DEC-092 Follow-up 2026-12-10). 유효한 `EVENT_UPDATE`가 필요하다. 신청이 없는 행사에도 쓸 수 있다.

```json
{ "startDate": "2027-02-26" }
```

| 필드 | 규칙 |
| --- | --- |
| `startDate` | 필수. `YYYY-MM-DD`. 없거나 형식이 틀리면 `400`, 필드 `startDate` |
| `confirmCheckInReset` | 선택 불리언(없으면 `false`). 지금 체크인된 사람이 있으면 `true`여야 한다. 불리언이 아니면 `400`, 필드 `confirmCheckInReset` |
| `endDate` | 선택. 보내면 `startDate`와 지금 일수로 계산한 종료일과 같아야 한다. 다르면 `409 EVENT_PERIOD_LOCKED`, `reason: "DAYS_CHANGED"`. 형식이 틀리면 `400`, 필드 `endDate` |
| 그 밖의 키 | `400`이고 필드는 그 키다 |

성공 `200`은 행사 상세(`GET …/events/{eventId}`)와 같다. 종료일은 `startDate` + (지금 일수 − 1)일이다. 같은 시작일이면 아무것도 바꾸지 않고 `200`이다.

거절(아무것도 저장하지 않는다):

| 경우 | 응답 |
| --- | --- |
| 행사가 `ENDED`·`ARCHIVED` | `409 EVENT_ENDED`·`EVENT_ARCHIVED` |
| 지금 시작일이나 종료일이 없다 | `409 EVENT_PERIOD_LOCKED`, `reason: "NO_PERIOD"`. 처음 날짜는 `PATCH`로 넣는다 |
| `endDate`가 같은 일수가 아니다 | `409 EVENT_PERIOD_LOCKED`, `reason: "DAYS_CHANGED"` |
| 지금 체크인된 사람이 있고 `confirmCheckInReset`이 `true`가 아니다 | `409 CONFIRMATION_REQUIRED`, 확장 필드 `checkedInCount` |

한 트랜잭션에서 아래를 모두 하거나 하나도 하지 않는다. 행사 행과 신청서 행을 잠근다. 공개 신청·재신청·참가자 수정은 신청서 행을 공유 잠금으로 잡아 이동과 겹치지 않는다.

- 행사 기간을 새 기간으로 저장한다.
- 신청서 설정이 있으면 일차 표를 그대로 두고 새 기간으로 다시 저장한다(`PATCH` 기간 변경과 같은 길, 신청이 있어도 된다). `setup.generatedFor`, 자동 질문의 날짜 문구·보기 이름·묶음, 도착·출발 시각 질문의 `min`·`max`가 새 날짜가 된다. 운영자가 고친 글은 그대로다. 일정표 항목·식사·집회 칸·일차 답(`opt_d{n}…`, `opt_n{n}`)은 일차로 저장돼 그대로다.
- 지금 `CHECKED_IN`인 체크인을 모두 데스크 취소와 같은 방식으로 취소한다: 사유 "행사 날짜 변경", `checkin_logs` `CANCELLED`(키 `reset:<uuid>`), 감사 `CHECKIN_CANCELLED`. 지우지 않는다. 새 날짜에 다시 체크인할 수 있다.
- 현재 신청(`SUBMITTED`·`WITHDRAWN`)의 자동 질문 `ARRIVAL_AT`·`DEPARTURE_AT` 답 `dateTime`을 같은 일수만큼 옮긴다(시각은 그대로). 지난 판(`SUPERSEDED`)의 답, 수정 이력, 직접 만든 날짜 질문의 답과 범위, 신청 기간(`opensAt`·`closesAt`), 준비 업무 날짜는 옮기지 않는다. 종료일 뒤 신청·수정 닫힘, 참가자 세션 끝, 체크인 창은 종료일에서 계산되어 저절로 따라간다.
- `SUBMITTED` 신청이 있는 참가자에게 알림 `SCHEDULE_CHANGED`(대상 `SCHEDULE`) "행사 날짜가 바뀌었어요" · "2월 26일 (금) ~ 2월 28일 (일)"을 만든다. 웹 푸시도 이 종류를 따른다.
- 참가자 피드 `home`·`schedule`이 오른다.
- `ACTIVE` 행사의 새 시작일이 오늘(행사 시간대)보다 뒤면 `DRAFT`로 돌아가고 `lifecycleVersion`이 1 오르며 audit `EVENT_RETURNED_TO_DRAFT`가 남는다([행사 `PATCH`](#patch-apiv1operatoreventseventid)의 "진행 중 행사의 시작일을 미룰 때"와 같다, DEC-111 §7). 응답의 `lifecycleStatus`가 새 값이다. 체크인 확인은 위의 `confirmCheckInReset` 하나다.
- 감사 로그 `EVENT_DATES_SHIFTED`: `fromStartDate`, `fromEndDate`, `startDate`, `endDate`, `shiftDays`(옮긴 날 수, 당기면 음수), `movedAnswers`, `notified`, `cancelledCheckIns`. 행사 기록(`GET …/history`)에 `kind: "EVENT_DATES_SHIFTED"`, 묶음 `PUBLICATION`, `changedFields: ["2027-01-22~2027-01-24", "2027-02-26~2027-02-28"]`(전, 후)로 한 줄 보인다.

### `POST /api/v1/operator/events/{eventId}/copies`

지난 행사(`{eventId}`, 원본)의 설정을 가져와 같은 조직에 새 행사를 만든다(#965, DEC-115). 새 행사는 `DRAFT`이고 신청을 받지 않는 상태로 시작한다.

```json
{ "name": "2028 겨울 수련회", "startDate": "2028-01-21", "endDate": "2028-01-23", "place": "새 수련원", "eventType": "RETREAT", "groups": true, "rooms": false }
```

| 필드 | 규칙 |
| --- | --- |
| `name` | 필수. 행사 만들기와 같다(1–200자) |
| `startDate`, `endDate` | 필수 `YYYY-MM-DD`. 가져온 날짜가 이 기간으로 옮겨 가므로 비울 수 없다. 없거나 형식이 틀리면 `400`(필드 그 키), 종료일이 시작일보다 앞이면 `400`(필드 `endDate`). 원본에 신청서 설정이 있고 새 기간이 설정 카드 한도(DEC-070, 최대 일수)를 넘으면 `400`(필드 `endDate`) |
| `place`, `eventType` | 선택. 행사 만들기와 같다. 원본 값을 저절로 쓰지 않는다(화면이 원본 값으로 채워 보낸다) |
| (시간대) | 본문에 받지 않는다. 새 행사는 원본의 `timeZone`을 그대로 가진다(DEC-131) |
| (낱말) | 본문에 받지 않는다. 새 행사는 원본의 `words`를 그대로 가진다(DEC-142) |
| `groups`, `rooms` | 선택 불리언(없으면 `false`). `true`면 조 이름·순서, 방(이름·위치·정원·성별)을 가져온다. 배정은 가져오지 않는다 |
| 그 밖의 키 | `400`이고 필드는 그 키다 |

권한: 원본을 읽을 수 있고(유효한 `EVENT_READ`, 또는 조직의 모든 행사를 보는 OWNER·ADMIN) 그 조직에서 행사를 만들 수 있는 사람(활성 조직 OWNER·ADMIN, DEC-077). 원본을 볼 수 없으면 `404 RESOURCE_NOT_FOUND`(휴지통 행사 포함), 볼 수 있지만 행사를 만들 수 없으면 `403 FORBIDDEN`. 플랜 한도는 행사 만들기와 같다(`PLAN_LIMIT_REACHED`). 원본의 상태는 묻지 않는다(`ENDED`·`ARCHIVED`도 된다). 원본의 개인정보가 지워졌어도 설정은 가져온다(설정 표만 읽는다).

성공 `201`은 새 행사의 상세(`GET …/events/{eventId}`와 같은 모양)다. `Location` 헤더는 없다. 만든 사람이 새 행사의 OWNER가 되고 조직 알림 "행사를 만들었어요"가 행사 만들기와 같이 남는다.

한 트랜잭션에서 아래를 모두 하거나 하나도 하지 않는다. 원본은 바뀌지 않는다.

| 가져오는 것 | 방법 |
| --- | --- |
| 신청서 | 설정 카드, 질문 전부(시스템·자동·직접 만든 질문, 9종, 보기, 조건부 표시, 숨김, 순서), 완료 안내. 질문은 새 id를 받고 `showWhen`(질문·보기)의 `fieldId`도 새 id를 가리킨다. 그 뒤 설정을 새 기간으로 다시 저장한다(`PATCH` 기간 변경과 같은 길): 일차 표가 새 일수에 맞춰지고 날짜 문구·묶음·`generatedFor`·도착 시각 범위가 새 날짜가 된다. `acceptingApplications`는 `false`, `acceptingEdits`는 기본값, 신청 기간(`opensAt`·`closesAt`)은 비운다 |
| 일정표 작업본 | 항목은 일차로 저장되므로 그대로 새 기간에 놓인다. 새 기간보다 뒤 일차의 항목은 가져오지 않는다. 신청서 설정을 다시 저장할 때 식사·집회 칸이 설정 저장과 같이 맞춰진다(DEC-090). 직접 지운 식사·집회 칸 기록도 가져온다. 항목 `version`은 1, 작성자는 복사한 사람이다. 공개본은 가져오지 않는다(새 행사에는 공개가 없다) |
| 준비 업무 | 취소(`CANCELLED`)를 뺀 업무의 제목·설명·날짜·시각·별표(`starred`)와 체크 항목. 상태는 `TODO`, 담당자·완료 정보는 비우고 체크 항목은 모두 풀린다. 날짜는 두 시작일의 차이만큼 옮긴다. 원본에 시작일이 없으면 날짜·시각을 비운다 |
| 조(선택) | 이름과 순서. 조원·조장·공개본은 없다 |
| 방(선택) | 이름·위치·정원·성별 보기와 순서. 배정·공개본은 없다 |

가져오지 않는 것: 참가자·참가자 세션·입장 코드, 신청·답·운영 메모, 체크인, 조·방 배정과 공개본, 일정 공개본, 공지, 알림, 회고, 감사 로그·행사 기록, 운영 멤버·초대·개인 권한, 참가 현황 시트, 참가자 화면 설정(`event_participant_settings`). 차량(목록·배정·공개본)과 설문(문항·응답), 떠남 기록도 가져오지 않는다(DEC-115 §4).

감사 로그 `EVENT_COPIED`(새 행사): `sourceEventId`, `fields`, `scheduleItems`, `tasks`, `groups`, `rooms`(가져온 수). 행사 기록(`GET …/history`)에는 보이지 않는다.

### 행사 휴지통 (#888)

조직 OWNER·ADMIN(행사를 만들 수 있는 사람)만 쓴다. 조직에 없는 사람은 404 `RESOURCE_NOT_FOUND`, 떠난 멤버는 403 `NOT_A_MEMBER`, 그 밖의 멤버(행사 OWNER 포함)는 403 `FORBIDDEN`이다. 휴지통에 든 행사는 목록·상세·하위 경로·참가자 경로·입장 코드에서 모두 404로 빠진다.

- `DELETE /api/v1/operator/events/{eventId}`: 준비 중(`DRAFT`, #905)·종료(`ENDED`)·보관(`ARCHIVED`) 행사를 휴지통으로 보낸다. 204, 본문 없음. 진행 중(`ACTIVE`)이면 409 `INVALID_STATE_TRANSITION`. 감사 로그 `EVENT_TRASHED`.
- `POST /api/v1/operator/events/{eventId}/restore`: 휴지통에서 되살린다. 204. 휴지통에 없으면 404. 준비 중 행사는 준비 중으로 돌아오며, 플랜 한도를 켠 조직이 한도에 차 있으면 409 `PLAN_LIMIT_REACHED`. 휴지통의 행사는 플랜의 진행 행사 수에 들지 않는다. 감사 로그 `EVENT_RESTORED`.
- `GET /api/v1/operator/spaces/{spaceId}/events/trash`: `{ "items": [{ "eventId", "name", "deletedAt", "purgeAt" }] }`, 넣은 순서. `purgeAt`은 `deletedAt` + 30일.

30일이 지난 행사는 한 시간마다 도는 작업이 신청서·명단·조·방·업무 등 행사에 딸린 행과 함께 영구 삭제하고 감사 로그 `EVENT_PURGED`(행위자는 휴지통에 넣은 사람)를 남긴다. 감사 로그와 AI 사용량은 남긴다.

## 조직 만들기와 조직 정보

활성 `OWNER`로 있는 조직이 없는 사람이 조직 하나를 만들고 첫 `OWNER`가 된다(DEC-097, DEC-172). 다른 조직의 `ADMIN`·`MEMBER`여도 된다. SCENE은 심사하지 않고(DEC-036), 만드는 사람이 만들 권한이 있다고 확인한다. 조직 정보 네 가지(이름·지역·대표 연락처·대표자 성명)는 조직 설정 한 곳에서만 고친다. 클래스는 `space/organization/SpaceProfileController`다.

### `POST /api/v1/operator/spaces`

```json
{
  "name": "새빛교회",
  "region": "서울 강남구",
  "contactPhone": "02-123-4567",
  "leaderName": "김목사",
  "authorityConfirmed": true,
  "termsAgreed": true
}
```

판정 순서: 세션 없음 `401 AUTHENTICATION_REQUIRED` → 세션에 검증된 이메일 없음 `403 EMAIL_NOT_VERIFIED` → 이미 어느 조직의 `ACTIVE` `OWNER` `409 CONFLICT` → 본문 검증 `400 VALIDATION_FAILED`. `LEFT` 멤버십만 있으면 만들 수 있다. 멤버십 판정은 사용자별 잠금(`pg_advisory_xact_lock`) 안에서 하므로 같은 계정이 동시에 여러 번 보내도 조직은 하나만 생기고 나머지는 `409 CONFLICT`다.

| 필드 | 규칙 |
| --- | --- |
| `name` | 필수 문자열. 앞뒤 공백을 자르고 1–200자 |
| `region` | 필수 문자열. 앞뒤 공백을 자르고 1–100자 |
| `contactPhone` | 필수 문자열. 한국 전화번호만 받는다(아래). 하이픈·공백은 있어도 없어도 되고, 하이픈을 넣은 한 가지 표기로 저장·응답한다. 그 밖의 문자(괄호, 점, `+82` 등)는 `400`이다 |
| `leaderName` | 필수 문자열. 앞뒤 공백을 자르고 1–100자. 대표자 또는 담당 목회자 성명 |
| `authorityConfirmed` | 필수. JSON `true`만 받는다 |
| `termsAgreed` | 필수. JSON `true`만 받는다. 이용약관(참가자 정보 처리 위탁과 처리방침에 적은 업체로의 재위탁 포함)에 동의했다는 뜻이다. `authorityConfirmed` 다음에 본다 |
| 그 밖의 키 | `400`이고 필드는 그 키다(`role` 포함) |

`contactPhone`이 받는 번호와 저장 표기(`space/organization/KoreanPhoneNumbers`):

| 종류 | 자리수(숫자만) | 저장 예 |
| --- | --- | --- |
| 휴대폰 `010` | 11 | `010-1234-5678` |
| 휴대폰 `011`·`016`–`019` | 10–11 | `011-123-4567` |
| 서울 `02` | 9–10 | `02-123-4567`, `02-1234-5678` |
| 지역번호 `031`–`033`, `041`–`044`, `051`–`055`, `061`–`064` | 10–11 | `051-987-6543` |
| 인터넷 전화 `070` | 11 | `070-1234-5678` |
| 평생번호 `0502`–`0508` | 11–12 | `0505-123-4567` |
| 대표번호 `15xx`·`16xx`·`18xx` | 8 | `1588-1234` |

네 문자열은 제어 문자를 받지 않는다. 틀리면 필드는 그 키다. 본문이 객체가 아니면 필드는 `name`이다.

`201`. `Location` 헤더는 없다. 모양은 `GET /spaces`의 항목과 같다.

```json
{ "spaceId": "…", "name": "새빛교회", "role": "OWNER" }
```

`audit_logs`에 `SPACE_CREATED`(공간 id, 행사 없음)를 남긴다. 상세는 `{ "termsVersion": "2026-12-24", "authorityConfirmed": true }`이고 네 값은 넣지 않는다. 같은 트랜잭션에서 `terms_agreements`에 (조직, 만든 계정, 약관 버전, 시각) 한 행을 쌓는다. 만든 사람은 바로 [행사 생성](#post-apiv1operatorspacesspaceidevents)을 할 수 있다. 조직 검색·가입 요청·중복 후보는 없다.

### `POST /api/v1/operator/spaces/{spaceId}/terms-agreement`

약관이 생기기 전에 만든 조직(또는 약관 버전이 바뀐 조직)의 `OWNER`가 지금 버전에 동의한다(V82).

```json
{ "version": "2026-12-24" }
```

권한 판정은 조직 정보 읽기와 같다(멤버 행 없음 `404`, `LEFT` `403 NOT_A_MEMBER`, 다른 역할 `403 FORBIDDEN`). 본문은 `version` 하나이고 지금 버전과 같아야 한다. 다르거나 다른 키가 있으면 `400 VALIDATION_FAILED`이고 필드는 `version`이다. 화면이 보여 준 버전만 받으므로 옛 화면이 새 버전에 동의할 수 없다. `204`이고, 처음 동의할 때만 `terms_agreements`에 한 행과 `audit_logs`에 `TERMS_AGREED`(`{ "termsVersion": "…" }`)를 남긴다. 같은 버전에 다시 동의하면 아무것도 쓰지 않는다.

`terms_agreements`는 고치거나 지우지 않고 쌓기만 한다. 외래키가 없고, 조직을 지워도 `audit_logs`처럼 남는다(`SpaceDeletion.KEPT`). 이름·연락처는 없다.

### `GET /api/v1/operator/spaces/{spaceId}/profile`

활성 공간 `OWNER`만 읽는다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`, `LEFT`면 `403 NOT_A_MEMBER`, `ADMIN`·`MEMBER`는 `403 FORBIDDEN`이다.

`200`

```json
{
  "spaceId": "…",
  "name": "새빛교회",
  "region": "서울 강남구",
  "contactPhone": "02-123-4567",
  "leaderName": "김목사"
}
```

이 기능 전에 만든 조직(첫 관리자 지정, DEC-069)은 `region`·`contactPhone`·`leaderName`이 `null`이다.

### `PUT /api/v1/operator/spaces/{spaceId}/profile`

네 값을 한꺼번에 바꾼다. 권한 판정은 읽기와 같고 본문 검증보다 먼저다. 본문은 `authorityConfirmed`가 없는 만들기 본문이고 필드 규칙도 같다. `authorityConfirmed`를 포함한 그 밖의 키는 `400`이다. `200` 본문은 읽기와 같다. version은 없고 마지막 저장이 남는다.

`name`은 `spaces.name` 하나라서 `GET /spaces`, 행사의 `spaceName`, 초대 미리보기의 `spaceName`이 모두 이 값을 따른다. 바뀐 값이 있으면 `SPACE_PROFILE_UPDATED`를 남긴다. 상세는 `{ "fields": ["region", …] }`로 바뀐 이름만 있고 값은 없다. 바뀐 것이 없으면 남기지 않는다.

## 계정 삭제

#1394, DEC-155. 로그인한 운영자가 자기 계정을 지운다. 컨트롤러는 `space/AccountDeletionController`다.

- `GET /api/v1/operator/me/deletion` → `{ "spaces": [...], "blocks": [...] }`. 모양은 [삭제 요청](#삭제-요청)의 계정과 같고 `SELF`는 없다.
- `POST /api/v1/operator/me/delete` → `204`, 세션이 끝난다. 막히면 `409 CONFLICT`와 `blocks`.
- 지우는 것: Google 연결(이메일), 조직·행사 표시 이름, 세션, 운영자 푸시 구독, 알림 끔 설정, 받은 알림, 그 주소로 온 초대. 행사 접근은 나가기처럼 회수하고, 혼자인 조직은 행사까지 지운다. `users` 행은 이름이 "삭제된 계정"으로 남는다.
- 법정 보관 기록은 `retained_records`로 옮겨 기간(계약 5년 등)이 지나면 지운다.

## 공간 탈퇴

활성 공간 멤버가 그 공간에서 나간다. 컨트롤러는 `space/OperatorLeaveController`다. 막는 순서와 유지·제거는 `MembershipLeaveService`가 한다. 행사만 나가는 URL은 없다.

호출자는 로그인한 본인이다. 경로에 대상 사용자 id는 없다. 멤버 행이 없으면 두 경로 모두 `404 RESOURCE_NOT_FOUND`다. 멤버십이 `ACTIVE`가 아니면 `403 NOT_A_MEMBER`다.

**혼자 남은 멤버 (DEC-123).** 호출자 말고 `ACTIVE` 멤버가 없으면 아래 1–5를 보지 않는다. 그 사람이 나가면 공간이 삭제된다. 진행 중(`ACTIVE`, 휴지통 밖)인 행사가 있으면 `409 ACTIVE_EVENT`이고 아무것도 바뀌지 않는다. 없으면 본문 `deleteSpace: true`일 때만 지운다. `LEFT` 멤버와 행사만 남긴 협력자는 세지 않는다.

막는 조건은 하나다. 아래 순서에서 먼저 걸리는 코드만 돌려준다. 막히면 멤버십, 운영자 행, 담당, 인수인계, 감사 로그는 그대로다.

1. 그 사람이 보낸 `PENDING` 인수인계가 있으면 `409 HANDOVER_NOT_ACCEPTED`
2. 인수인계가 수락되지 않았고, 그 행사에 권한이 끝나지 않은 다른 소유자가 없으면 `409 LAST_OWNER`
3. 공간의 활성 소유자가 그 사람뿐이면 `409 LAST_OWNER`
4. 인수인계가 수락되지 않은 소유 행사가 있으면 `409 OWNER_ROLE_HELD`
5. 그 사람이 담당자 중 한 명인 `TODO` 또는 `DOING` 업무가 **그만 보는 행사**에 있으면 `409 RESPONSIBILITY`(다른 담당자가 있어도 같다)

5번은 그만 보는 행사만 본다(DEC-124). 그만 보는 행사는 `keepEventIds`에 없는 행사와, 유지할 수 없는 행사(Event OWNER이거나 수락된 인수인계가 있는 행사)다. `keepEventIds`에 넣은 행사는 운영자 행과 업무 담당이 그대로 남으므로 열린 업무가 있어도 막지 않는다. 미리보기는 아직 고르기 전이라 유지할 수 없는 행사의 열린 업무만 `RESPONSIBILITY`로 본다. `keepEventIds` 자체의 검사(목록 밖 행사, 유지할 수 없는 행사)는 1–5 뒤다. `DONE`과 `CANCELLED`는 열린 업무가 아니다. 보관된 행사는 `EVENT_ARCHIVED`로 탈퇴를 막지 않는다. 미리보기와 탈퇴는 호출 시점마다 이 순서를 다시 계산한다.

### `GET /api/v1/operator/spaces/{spaceId}/me/leave-preview`

본문이 없다. 행을 바꾸지 않는다.

`200`

```json
{
  "leaveBlocked": true,
  "blockReason": "OWNER_ROLE_HELD",
  "deletesSpace": false,
  "events": [
    {
      "eventId": "…",
      "isOwner": true,
      "handoverAccepted": false,
      "lastOwner": false,
      "openTasks": 0
    }
  ],
  "activeEvents": []
}
```

`deletesSpace`는 지금 나가면 공간이 삭제되는지다(호출자 말고 `ACTIVE` 멤버가 없다, DEC-123). true이면 `events`는 빈 배열이고 `activeEvents`가 `ACTIVE_EVENT`의 원인인 행사 `{ "eventId", "name" }`를 이름순으로 담는다. false이면 `activeEvents`는 빈 배열이다. `leaveBlocked`가 false이면 `blockReason`은 `null`이다. `blockReason`은 위 코드 이름 하나다. `events`는 그 공간에서 호출자가 운영자인 행사만 담는다. `isOwner`는 역할이 `OWNER`인지다. `handoverAccepted`는 그 사람이 그 행사에서 보낸 인수인계가 `HANDOVER`인지다. `openTasks`는 그 사람 담당의 `TODO`와 `DOING` 수다. 행사 이름, 일정, 상태, 표시 그룹은 없다.

### `POST /api/v1/operator/spaces/{spaceId}/me/leave`

```json
{ "keepEventIds": ["…"] }
```

`keepEventIds`는 그 공간에서 자신이 운영하는 행사 id의 배열이다. 빈 배열은 운영 행사를 모두 끊는다. 이 배열에 없는 운영 행사는 끊긴다. 여기 넣은 행사는 운영자 행과 권한 override가 남는다.

막는 조건이 있으면, `keepEventIds`가 없거나 배열이 아니거나 항목이 UUID 문자열이 아니어도 그 `409`다. `errors`는 없다. 막는 조건이 없을 때 아래는 `400 VALIDATION_FAILED`이고 `errors[0].field`는 `keepEventIds`다.

- 본문이 없거나, 객체가 아니거나, `keepEventIds`가 없다
- `keepEventIds`가 배열이 아니거나, 항목이 UUID 문자열이 아니다
- 목록에 자신이 운영하지 않는 행사가 있다
- 목록에 자신의 소유 행사가 있거나, `handoverAccepted`가 true인 행사가 있다

`deleteSpace`(boolean, 없으면 false)는 공간을 지우겠다는 확인이다(DEC-123). 미리보기의 `deletesSpace`와 같아야 한다. 혼자 남은 멤버가 이 값 없이 부르거나, 다른 멤버가 있는데 true로 부르면(막는 조건이 없을 때) `400 VALIDATION_FAILED`이고 `errors[0].field`는 `deleteSpace`다. boolean이 아니어도 같다. 혼자 남은 멤버에게는 `keepEventIds`를 보지 않는다.

```json
{ "keepEventIds": [], "deleteSpace": true }
```

성공은 본문이 없는 `200`이다.

혼자 남은 멤버가 나가면 한 트랜잭션에서 공간을 지운다. 공간 행을 `FOR UPDATE`로 잠근 뒤(초대 수락과 같은 잠금) 다른 `ACTIVE` 멤버 수를 다시 세고, 행사 행을 모두 잠근 뒤 `ACTIVE`를 다시 본다. 그 공간의 모든 행사(휴지통 포함)와 행사 표의 행([휴지통 영구 삭제](#행사-휴지통-888)와 같은 목록), `space_notifications`, `space_invitations`(대기 중인 초대 링크는 이후 `INVITATION_NOT_FOUND`), `ai_usage`, `ai_credit_months`, `ai_credit_limits`, `members`, `spaces`를 지운다. `audit_logs`는 남기고 `SPACE_DELETED`(행사 없음, 상세 `{ "deletedEvents": n }`)를 더한다. 이후 그 공간의 모든 경로는 `404 RESOURCE_NOT_FOUND`다.

다른 멤버가 있을 때 성공하면:

- `members.status`는 `LEFT`가 된다. 이후 공간 조회와 탈퇴 미리보기는 `403 NOT_A_MEMBER`다. 남긴 행사가 있어도 공간 조회는 열리지 않는다.
- 남긴 행사의 `GET /spaces/{spaceId}/events/{eventId}`는 열린다. 그 행사에는 감사 로그가 없다.
- 끊긴 행사는 운영자 행과 권한 override가 지워진다. 그 사람 담당 업무는 `DONE`과 `CANCELLED`를 포함해 그 사람만 담당자에서 빠지고(다른 담당자는 그대로) `version`이 1 증가한다. 이후 그 행사 조회는 `403 NOT_A_MEMBER`다.
- `handoverAccepted`인 행사를 끊으면 그 인수인계 status는 `COMPLETED`가 된다.
- 운영 행사가 없으면 멤버십만 `LEFT`가 된다.

끊길 때 남는 감사 로그는 [기록 절](#응답에-안-나오는-기록)에 있다. 탈퇴 자체를 가리키는 `action`은 없다. `HANDOVER`로 만드는 수락은 [소유권 이전](#소유권-이전)이다.

## 소유권 이전

행사 소유권을 넘기는 요청이다. 컨트롤러는 `event/transfer/OwnerTransferController`다. 행을 바꾸는 규칙은 `OwnerTransferService`다. `scope`는 `EVENT`다. 공간 소유권 이전 URL은 없다. 목록 URL도 없다.

상태 값은 `PENDING`, `HANDOVER`, `DECLINED`, `CANCELLED`, `COMPLETED`다. 이 경로가 `COMPLETED`로 바꾸지는 않는다. 보내는 사람이 그 행사를 유지하지 않고 [공간을 탈퇴](#공간-탈퇴)하면 `COMPLETED`가 된다. `handoverEndsAt`이 지났다는 이유만으로 `COMPLETED`가 되지 않는다. 보관된 행사도 `EVENT_ARCHIVED`로 막지 않는다.

응답에 이메일, 토큰, 세션, `requestedAt`은 없다. `acceptedAt`과 `handoverEndsAt`은 값이 있을 때만 있다. `from`과 `to`는 `{ "userId", "displayName" }`다.

### `POST /api/v1/operator/events/{eventId}/owner-transfers`

행사 `OWNER`만 만든다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`다. 행사 운영자가 아닌데 멤버십이 끝났거나, 접근이 제거된 운영자면 `403 NOT_A_MEMBER`다. 행사 `OWNER`가 아니면, 권한이 끝난 소유자와 공간 `OWNER`를 포함해, `403 FORBIDDEN`이다. 그 다음에 `toUserId`를 본다.

```json
{ "toUserId": "…" }
```

`toUserId`는 그 공간의 활성 멤버다. 행사 운영자일 필요는 없다. 빠지거나 UUID 문자열이 아니면 `400 VALIDATION_FAILED`이고 `errors[0].field`는 `toUserId`다. 멤버가 아니거나 멤버십이 `ACTIVE`가 아니면 같은 400이고 행은 생기지 않는다.

`201`. `Location` 헤더는 없다.

```json
{
  "transferId": "…",
  "scope": "EVENT",
  "spaceId": "…",
  "spaceName": "Local space",
  "eventId": "…",
  "eventName": "Local event",
  "from": { "userId": "…", "displayName": "Local owner" },
  "to": { "userId": "…", "displayName": "Local staff" },
  "status": "PENDING",
  "outcome": "REQUESTED"
}
```

받는 사람의 역할과 권한 override는 그대로다. 감사 로그는 없다. 같은 보내는 사람이 그 행사에 `PENDING`을 하나 더 만들면 `409 TRANSFER_NOT_PENDING`이다. 다른 소유자의 `PENDING`은 따로 있을 수 있다.

### `GET /api/v1/operator/owner-transfers/{transferId}`

보내는 사람, 받는 사람, 그 행사의 `OWNER`가 본다. 그 외와 없는 id는 `404 RESOURCE_NOT_FOUND`다.

`200` 필드는 생성과 같다. `outcome`은 없다.

### `POST /api/v1/operator/owner-transfers/{transferId}/accept`

본문이 없다. 받는 사람만 호출한다. 보내는 사람을 포함한 그 외는 `404 RESOURCE_NOT_FOUND`다.

`PENDING`이면 `200`이고 `outcome`은 `ACCEPTED`, `status`는 `HANDOVER`다. `acceptedAt`은 수락 시각이고 `handoverEndsAt`은 그 시각에서 14일 뒤다. 받는 사람은 `OWNER`가 된다. 수락 전 역할은 그 이전 행에 남고, 권한 override는 지워진 뒤 스냅샷으로 남는다. 운영자 행이 없던 받는 사람은 `OWNER` 행이 생긴다. 보내는 사람의 역할 행은 이 경로가 바꾸지 않는다. 이 수락만으로 보내는 사람의 소유 권한이 바로 끝나지는 않는다. 권한이 끝나는 조건은 [소스 안내의 권한 절](source-guide.md#접근과-권한)과 같다.

같은 받는 사람이 `HANDOVER`를 다시 수락하면 `200`이고 `outcome`은 `ALREADY_ACCEPTED`다. `handoverEndsAt`은 처음 값이다.

`DECLINED`와 `CANCELLED`는 `409 TRANSFER_NOT_PENDING`이다. `COMPLETED`는 `409 TRANSFER_COMPLETED`다. 받는 사람의 멤버십이 `ACTIVE`가 아니면, `PENDING` 수락은 `403 NOT_A_MEMBER`다.

### `POST /api/v1/operator/owner-transfers/{transferId}/reject`

본문이 없다. 받는 사람만 호출한다. 그 외는 `404 RESOURCE_NOT_FOUND`다.

`PENDING`이면 `200`이고 `status`와 `outcome`은 `DECLINED`다. 역할은 바꾸지 않는다. `HANDOVER`, `DECLINED`, `CANCELLED`는 `409 TRANSFER_NOT_PENDING`이다. `COMPLETED`는 `409 TRANSFER_COMPLETED`다.

### `POST /api/v1/operator/owner-transfers/{transferId}/cancel`

본문이 없다.

`PENDING`은 보내는 사람만 취소한다. `200`의 `status`와 `outcome`은 `CANCELLED`다. 받는 사람은 `403 FORBIDDEN`이다. 당사자가 아닌 사람은 `404 RESOURCE_NOT_FOUND`다.

`HANDOVER`는 보내는 사람 또는 받는 사람이 취소한다. `200`의 `status`와 `outcome`은 `CANCELLED`다. 받는 사람의 역할과 권한 override는 수락 전으로 돌아간다. 수락이 만든 `OWNER` 행이고 이전 역할이 없으면 그 행은 지워진다. 업무의 상태, `version`, 담당은 그대로다. `handoverEndsAt`이 지난 `HANDOVER`도 이 취소가 된다.

`DECLINED`와 `CANCELLED`는 `409 TRANSFER_NOT_PENDING`이다. `COMPLETED`는 `409 TRANSFER_COMPLETED`다.

요청, 거절, 취소와 `ALREADY_ACCEPTED`는 감사 로그를 쓰지 않는다. 처음 수락만 [기록 절](#응답에-안-나오는-기록)의 `OWNER_TRANSFER_ACCEPTED`를 남긴다.

## 행사 상태

상태 값은 `DRAFT`, `ACTIVE`, `ENDED`, `ARCHIVED`다.

읽기는 행사 운영자의 `EVENT_READ`, 또는 활성 공간 `OWNER`다. 공간 `ADMIN`은 이 읽기에 포함되지 않는다. 변경은 행사 `OWNER`의 `EVENT_LIFECYCLE`이다. 공간 `OWNER`는 보관과 보관 해제를 자신의 권한으로 하고, 활성화·종료·다시 열기는 `override.reason`이 있을 때 `SPACE_OWNER_OVERRIDE`로 한다. 그 외는 `403 FORBIDDEN`이다. 공간 소유자인데 사유가 없으면 `403 OVERRIDE_REQUIRED`다.

### `GET /api/v1/operator/events/{eventId}/lifecycle`

`200`

```json
{
  "lifecycleStatus": "DRAFT",
  "lifecycleVersion": 0,
  "lastTransition": {
    "command": "ACTIVATE",
    "fromStatus": "DRAFT",
    "toStatus": "ACTIVE",
    "actedAs": "EVENT_OWNER",
    "occurredAt": "2026-10-07T00:00:00Z"
  }
}
```

전이가 한 번도 없으면 `lastTransition` 키는 없다.

### `GET /api/v1/operator/events/{eventId}/lifecycle/transitions`

목록이다. `sort`를 생략하면 최신이 앞이다. 허용 필드는 `occurredAt` 하나다. 정렬을 여러 개 주면 `400`이다.

항목 필드: `command`, `fromStatus`, `toStatus`, `actedAs`, `actorUserId`, `reason`, `occurredAt`, `warnings`.

`warnings`는 그 전이를 실행할 때 저장한 개수다. 키는 `openTasks`, `unsettledFees`, `unassignedParticipants`, `unsentNotices`다. 뒤의 셋은 이 서버에서 0이다.

### 상태 변경

| 메서드와 경로 | 현재 | 다음 |
| --- | --- | --- |
| `POST …/events/{eventId}/activate` | `DRAFT` | `ACTIVE`. 행사 첫날부터 종료일까지만(아래) |
| `POST …/events/{eventId}/end` | `DRAFT`, `ACTIVE` | `ENDED` |
| `POST …/events/{eventId}/reopen` | `ENDED` | 오늘 ≥ 시작일이면 `ACTIVE`, 아니면(시작일 없음 포함) `DRAFT` |

`DRAFT`(준비 중)는 운영 시작 전 전부다. 신청을 열고 받고 고치고 취소한다. `ACTIVE`(진행 중)는 행사 Owner가 "행사 운영 시작"을 누른 뒤의 현장 운영 기간이고, `DRAFT`와 다른 것은 체크인 하나다([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §1·§2).
| `POST …/events/{eventId}/archive` | `ENDED` | `ARCHIVED` |
| `POST …/events/{eventId}/unarchive` | `ARCHIVED` | `ENDED` |

본문:

```json
{
  "expectedLifecycleVersion": 0,
  "acknowledgeWarnings": true,
  "reason": "일정을 다시 연다",
  "override": { "reason": "행사 소유자 대신 종료한다" }
}
```

| 필드 | 규칙 |
| --- | --- |
| `expectedLifecycleVersion` | 필수 정수. 현재 `lifecycleVersion`과 같아야 한다 |
| `acknowledgeWarnings` | `end`와 `archive`에서 열린 업무가 1건 이상이면 `true`여야 한다. 준비 업무(`tasks`) 기능을 끈 행사는 열린 업무를 세지 않는다(`warnings.openTasks`는 0, #1028) |
| `reason` | `reopen`에서 필수. 공백만인 값은 거절한다. 500자를 넘기면 거절한다 |
| `override.reason` | 공간 소유자가 활성화·종료·다시 열기를 대신할 때 필수. 1–500자 |

이미 목표 상태이면 버전을 비교하기 전에 `200`을 돌려주고, 버전은 그대로다. `expectedLifecycleVersion` 필드는 이때도 있어야 한다.

```json
{
  "outcome": "ALREADY_IN_STATE",
  "lifecycleStatus": "ACTIVE",
  "lifecycleVersion": 1,
  "actedAs": "EVENT_OWNER"
}
```

전이가 되면 `outcome`은 `TRANSITIONED`이고 `lifecycleVersion`은 1 증가한다. `actedAs`는 `EVENT_OWNER`, `SPACE_OWNER`, `SPACE_OWNER_OVERRIDE` 중 하나다.

`archive`는 그 행사의 `PENDING` 초대를 `REVOKED`로 바꾼다.

오류:

| 조건 | 코드 | 추가 필드 |
| --- | --- | --- |
| 버전이 다르다 | `409 CONCURRENT_MODIFICATION` | `lifecycleVersion`, `currentStatus`, `lastTransition` |
| 현재 상태에서 그 명령이 아니다 | `409 INVALID_STATE_TRANSITION` | `currentStatus`, `command` |
| `activate`인데 오늘이 행사 기간이 아니다 | `409 INVALID_STATE_TRANSITION` | `currentStatus`, `command`, `reason`(+ `startDate`·`endDate`, [아래](#post-apiv1operatoreventseventidactivate)) |
| 종료·보관인데 열린 업무가 있고 확인이 없다 | `409 CONFIRMATION_REQUIRED` | `warnings` |
| 필드 형식, 빠진 버전, 너무 긴 사유 | `400 VALIDATION_FAILED` | `errors[].field` |

권한 검사를 통과한 뒤에 필드 형식을 본다. 권한이 없으면 본문이 잘못되어도 `403`이다.

### `POST /api/v1/operator/events/{eventId}/activate`

"행사 운영 시작"([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §3). `DRAFT`를 `ACTIVE`로 옮긴다. 행사 Owner가 하고, 조직 Owner는 사유를 남기는 대행(`override.reason`)만 된다. MANAGER·STAFF는 `403 FORBIDDEN`이다.

오늘(행사 시간대, DEC-131)이 행사 시작일 ≤ 오늘 ≤ 종료일이어야 한다. 종료일이 없으면 끝 쪽 제한은 없다. 경계는 체크인([#901](#post-apiv1operatoreventseventidcheck-ins))과 같다: 시작일 0시부터 종료일 다음 날 0시 전까지. 아니면 `409 INVALID_STATE_TRANSITION`에 `currentStatus: DRAFT`, `command: ACTIVATE`와 다음을 더한다. 새 ErrorCode는 없다.

| 경우 | 확장 필드 |
|---|---|
| 시작일 없음 | `reason: NO_START_DATE` |
| 시작일 전 | `reason: BEFORE_START_DATE`, `startDate: "2027-01-22"` |
| 종료일 지남 | `reason: AFTER_END_DATE`, `endDate: "2027-01-24"` |

판정 순서는 404 → 403 → 400 → 상태(`currentStatus`, `reason` 없음) → 날짜(`reason`) → 버전(`CONCURRENT_MODIFICATION`)이다. 이미 `ACTIVE`이면 날짜를 보지 않고 `ALREADY_IN_STATE`다. 신청서 스위치와 기간은 건드리지 않는다(열려 있으면 열린 채, 닫혀 있으면 닫힌 채). 자동 시작은 없다. 조직 Owner 대행 알림 본문은 "행사 운영을 시작했어요"다. 나머지는 [상태 변경](#상태-변경)과 같다.

### `POST /api/v1/operator/events/{eventId}/end`

`DRAFT`·`ACTIVE`를 `ENDED`로 옮긴다([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §4: 신청만 받다가 취소된 행사도 닫는다). 열린 업무가 있으면 `acknowledgeWarnings`가 `true`여야 한다. 같은 트랜잭션에서 그 행사 신청서의 `acceptingApplications`·`acceptingEdits`를 끈다([DEC-109](../../docs/product/PRODUCT_DECISIONS.md)). 실제로 꺼진 스위치가 있으면 `EVENT_END` audit detail에 `"registrationClosed": true`가 붙는다. 신청 기간은 남는다. 나머지 계약은 [상태 변경](#상태-변경)과 같다.

### `POST /api/v1/operator/events/{eventId}/reopen`

`ENDED`를 다시 연다. 오늘(행사 시간대) ≥ 시작일이면 `ACTIVE`, 시작일 전이거나 시작일이 없으면 `DRAFT`로 간다([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §5. 종료일이 지난 뒤에도 `ACTIVE`, DEC-052의 정산·정정 목적). 다시 열면 `DRAFT`·`ACTIVE` 어느 쪽이든 진행 중 행사가 하나 느는 것이라, 플랜 한도를 켠 조직이 한도에 차 있으면 `409 PLAN_LIMIT_REACHED`다(#1028, 행사 만들기와 같다). 응답의 `lifecycleStatus`와 `event_lifecycle_transitions.to_status`가 실제로 간 상태다. 이미 그 상태이면 `ALREADY_IN_STATE`다. `reason`이 필수다. 신청서 스위치는 다시 켜지 않는다(꺼진 채다, DEC-109). 운영자가 신청서 `PATCH`로 직접 켠다. 나머지 계약은 [상태 변경](#상태-변경)과 같다.

### `POST /api/v1/operator/events/{eventId}/archive`

`ENDED`를 `ARCHIVED`로 옮긴다. 그 행사의 `PENDING` 초대를 `REVOKED`로 바꾼다. 열린 업무가 있으면 `acknowledgeWarnings`가 `true`여야 한다. 나머지 계약은 [상태 변경](#상태-변경)과 같다.

### `POST /api/v1/operator/events/{eventId}/unarchive`

`ARCHIVED`를 `ENDED`로 옮긴다. 나머지 계약은 [상태 변경](#상태-변경)과 같다.

## 초대

초대 변경은 행사 `OWNER`만 한다. `EVENT_USER_MANAGE`다. 클래스는 `event/invitation/EventInvitationController`다. 보관된 행사에서는 만들거나 다시 보내지 못한다.

서버는 토큰 해시만 저장한다. 링크 모양은 `/operator/invitations#` 뒤에 토큰이다. SMTP 구현은 없다. 그래서 생성과 다시 보내기의 `200` 본문이 이 링크를 `link`로 **한 번만** 준다(DEC-060 Follow-up 2026-11-16). OWNER가 복사해 전달한다. 같은 링크는 다시 읽을 수 없다. 잃어버리면 다시 보낸다. 링크는 DB·audit·로그에 남지 않는다. 메일 포트(`CapturingInvitationMailer`가 프로세스 메모리에 담는다)도 그대로 부른다. 목록과 취소 본문에는 토큰이 없다. 유효 시간은 7일이다.

같은 행사·이메일의 기존 `PENDING`은 새 초대를 만들 때 `SUPERSEDED`가 된다.

### `GET /api/v1/operator/events/{eventId}/invitations`

대기(`PENDING`) 초대 목록이다. 권한은 초대 변경과 같다. 행사 `OWNER`가 아니면 `403 FORBIDDEN`이다. 보관된 행사에서도 읽는다(보관할 때 대기 초대는 `REVOKED`가 되므로 보통 비어 있다).

`page`는 0부터, `size`는 기본 50, 최대 100이다. `sort`는 받지 않는다. 순서는 만든 시각 최신 순, 그다음 id다. 만료가 지난 `PENDING`도 나온다. 화면이 `expiresAt`으로 만료를 표시한다.

항목은 `{ "id", "email", "role", "status", "expiresAt" }`다. `email`은 소문자로 정규화한 초대 이메일이다. 토큰, 해시, 링크는 없다.

### `POST /api/v1/operator/events/{eventId}/invitations`

```json
{ "email": "Person@Example.com", "role": "STAFF" }
```

`email`은 앞뒤 공백을 자르고 소문자로 둔다. `@`가 하나 있고, 320자 이하이며, 공백이 없어야 한다. `role`은 `MANAGER` 또는 `STAFF`다. `OWNER`는 초대 역할이 아니다.

`200`

```json
{
  "id": "…",
  "role": "STAFF",
  "status": "PENDING",
  "expiresAt": "2026-10-14T00:00:00Z",
  "link": "/operator/invitations#…"
}
```

`link`는 상대 경로다. 화면이 자기 origin을 붙여 보여 준다. 이메일은 본문에 없다. 보관된 행사는 `409 EVENT_ARCHIVED`다.

### `POST /api/v1/operator/events/{eventId}/invitations/{invitationId}/resend`

본문이 없다. 그 `PENDING` 초대를 `SUPERSEDED`로 두고 같은 이메일·역할로 새 `PENDING`을 만든다. `200` 본문은 생성과 같다. 새 id와 새 `link`다. 이전 링크는 `410 INVITATION_SUPERSEDED`가 된다.

초대가 그 행사에 없으면 `404 RESOURCE_NOT_FOUND`다. `PENDING`이 아니면 `400 VALIDATION_FAILED`이고 필드는 `invitationId`다.

### `DELETE /api/v1/operator/events/{eventId}/invitations/{invitationId}`

`PENDING`을 `REVOKED`로 바꾼다. `200` 본문은 `{ "id", "role", "status", "expiresAt" }`이고 `link`가 없다. 이미 `REVOKED`이면 같은 본문으로 `200`이다. `ACCEPTED`나 `SUPERSEDED`는 `400 VALIDATION_FAILED`다. 본문 없는 204가 아니다.

### `POST /api/v1/operator/invitations/preview`

### `POST /api/v1/operator/invitations/accept`

로그인한 운영자가 호출한다. 본문은 `{ "token": "…" }`다. 비교하는 이메일은 본문이 아니라 세션의 검증된 `email`이다. 개발용 로그인이 그 값을 넣는다. 세션에 이메일이 없으면 `403 EMAIL_NOT_VERIFIED`다.

미리보기 `200`

```json
{
  "eventId": "…",
  "eventName": "Local event",
  "role": "STAFF",
  "inviterName": "Local owner",
  "expiresAt": "2026-10-14T00:00:00Z",
  "outcome": "PENDING"
}
```

수락 `200`은 `{ "outcome": "ACCEPTED", "eventId": "…", "role": "STAFF" }`다. 같은 사람이 다시 수락하면 `outcome`이 `ALREADY_ACCEPTED`다. 수락은 그 사용자를 초대의 `role`로 `event_users`에 넣는다. 공간 멤버십은 보지 않는다. 조직에서 나간 사람도 일반 수락이다(#387).

이미 그 행사의 운영자면(예: 조직에서 나가며 이 행사 접근을 유지한 사람) 초대는 `ACCEPTED`로 소비되지만 역할은 바꾸지 않는다. 응답 `role`은 수락 뒤 실제 역할이라 초대의 `role`과 다를 수 있다. 역할 변경은 행사 `OWNER`가 `PATCH /operators/{userId}`로 한다. 다시 수락할 때 그 사이 운영자에서 빠졌으면 `role`은 `null`이다. 미리보기의 `eventId`는 이메일이 맞을 때만 나온다. 수락한 뒤 화면이 그 행사를 바로 열 때 쓴다.

미리보기는 행을 바꾸지 않는다. 미리보기·수락에는 시도 한도가 없다([조직 초대](#조직-초대)도 같다). 토큰이 256비트 난수라 추측으로 맞힐 수 없고, 두 경로 모두 로그인과 CSRF 검사를 먼저 받는다. 같은 회선을 쓰는 운영진이 서로 막히지 않게 하려고 한도를 뺐다(DEC-060 Follow-up 2026-11-19, #391).

토큰이 없으면 `404 INVITATION_NOT_FOUND`다. 이 코드는 초대가 있는지 알려 주지 않는다. 세션에 검증된 이메일이 없으면 `403 EMAIL_NOT_VERIFIED`다. 있고 다르면 `403 INVITATION_EMAIL_MISMATCH`다. 다른 사람이 이미 수락했으면 `409 INVITATION_ALREADY_ACCEPTED`다. 취소는 `410 INVITATION_REVOKED`, 만료는 `410 INVITATION_EXPIRED`, 다시 보낸 이전 토큰은 `410 INVITATION_SUPERSEDED`다. 행사가 보관되었으면 `409 EVENT_ARCHIVED`다.

## 조직 초대

조직(공간) 초대다(DEC-076, #361). 계약은 [행사 초대](#초대)와 같다. 토큰 해시만 저장하고, 유효 시간은 7일이며, 같은 공간·이메일의 `PENDING`은 하나다. 새 초대나 다시 보내기는 이전 `PENDING`을 `SUPERSEDED`로 둔다. 생성과 다시 보내기의 `200` 본문만 `link`를 **한 번** 준다. 링크·토큰은 DB·audit·로그에 남지 않는다. 메일 포트는 부르지 않는다(SMTP는 범위 밖). 클래스는 `space/invitation/SpaceInvitationController`다.

**링크 구분.** 수락 화면은 행사 초대와 같은 `/operator/invitations#<token>`이다. 조직 초대 토큰은 `s.`로 시작한다(`/operator/invitations#s.…`). `.`은 base64url 문자가 아니라서 접두어 없는 행사 토큰과 겹치지 않는다. 화면은 토큰이 `s.`로 시작하면 아래 `space-invitations` 경로를, 아니면 기존 `invitations` 경로를 부른다. 기존 행사 초대 링크는 그대로다. 해시는 접두어를 포함한 토큰 전체의 SHA-256이다. `s.`로 시작하지 않는 토큰을 조직 경로에 보내거나 조직 토큰을 행사 경로에 보내면 `404 INVITATION_NOT_FOUND`다.

**권한.** 판정 순서는 공간 경로와 같다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`, `LEFT`면 `403 NOT_A_MEMBER`, 활성 멤버인데 `OWNER`·`ADMIN`이 아니면 `403 FORBIDDEN`이다(`SpaceMembership.mayInviteMembers()`). 필드 검증은 그다음이다. `ADMIN`으로 초대하는 것과 `ADMIN` 초대를 다시 보내거나 취소하는 것은 공간 `OWNER`만 한다(`mayInviteAsAdmin()`). 아니면 `403 FORBIDDEN`이다. 목록 권한은 초대 변경과 같다.

**audit.** 행사 초대와 달리 명령마다 `audit_logs` 행을 남긴다. `space_id`가 있고 `event_id`는 없다. 액션은 `SPACE_INVITATION_CREATED`·`SPACE_INVITATION_RESENT`·`SPACE_INVITATION_REVOKED`·`SPACE_INVITATION_ACCEPTED`다. 상세는 `invitationId`, `role`이고, 다시 보내기는 `previousInvitationId`, 수락은 `outcome`(`ACCEPTED`·`ALREADY_MEMBER`)과 `membership`(`CREATED`·`REACTIVATED`·`UNCHANGED`)을 더한다. 이메일·토큰·해시·링크는 없다. 이미 취소된 초대를 다시 취소하거나 `ALREADY_ACCEPTED`일 때는 남기지 않는다.

### `GET /api/v1/operator/spaces/{spaceId}/invitations`

대기(`PENDING`) 조직 초대 목록이다. `page`·`size`·순서는 행사 초대 목록과 같다(최신 순, `sort` 없음). 만료가 지난 `PENDING`도 나온다. 항목은 `{ "id", "email", "role", "status", "expiresAt" }`다. 토큰, 해시, 링크는 없다.

### `POST /api/v1/operator/spaces/{spaceId}/invitations`

```json
{ "email": "Person@Example.com", "role": "MEMBER" }
```

`email` 규칙은 행사 초대와 같다. `role`은 `MEMBER` 또는 `ADMIN`이고, 없거나 `null`이면 `MEMBER`다(1월 화면에는 역할 선택이 없다). 그 밖의 값(`OWNER`, 소문자 포함)은 `400 VALIDATION_FAILED`이고 필드는 `role`이다. 초대로 `OWNER`를 만들지 않는다.

`200`

```json
{
  "id": "…",
  "role": "MEMBER",
  "status": "PENDING",
  "expiresAt": "2026-11-26T00:00:00Z",
  "link": "/operator/invitations#s.…"
}
```

### `POST /api/v1/operator/spaces/{spaceId}/invitations/{invitationId}/resend`

본문이 없다. 행사 초대와 같다. 그 `PENDING`을 `SUPERSEDED`로 두고 같은 이메일·역할로 새 `PENDING`과 새 `link`를 준다. 초대가 그 공간에 없으면 `404 RESOURCE_NOT_FOUND`, `PENDING`이 아니면 `400 VALIDATION_FAILED`(필드 `invitationId`)다.

### `DELETE /api/v1/operator/spaces/{spaceId}/invitations/{invitationId}`

행사 초대와 같다. `PENDING`을 `REVOKED`로 바꾸고 `{ "id", "role", "status", "expiresAt" }`를 준다. 이미 `REVOKED`이면 같은 본문으로 `200`, `ACCEPTED`·`SUPERSEDED`는 `400 VALIDATION_FAILED`다.

### `POST /api/v1/operator/space-invitations/preview`

### `POST /api/v1/operator/space-invitations/accept`

본문은 `{ "token": "s.…" }`다. 세션의 검증된 이메일과 비교하는 것, 오류 코드, 판정 순서는 [행사 초대](#post-apiv1operatorinvitationsaccept)와 같다. 시도 한도는 없다. 판정 순서: 토큰 없음 `404 INVITATION_NOT_FOUND` → 세션 이메일 없음 `403 EMAIL_NOT_VERIFIED` → 이메일 다름 `403 INVITATION_EMAIL_MISMATCH` → 다른 사람이 수락함 `409 INVITATION_ALREADY_ACCEPTED`(같은 사람이면 `ALREADY_ACCEPTED`) → 취소 `410 INVITATION_REVOKED` → 다시 보냄 `410 INVITATION_SUPERSEDED` → 만료 `410 INVITATION_EXPIRED`. 행사 보관 단계는 없다.

미리보기 `200`. 행을 바꾸지 않는다.

```json
{
  "spaceName": "Local space",
  "role": "MEMBER",
  "inviterName": "Local owner",
  "expiresAt": "2026-11-26T00:00:00Z",
  "outcome": "PENDING"
}
```

`outcome`은 `PENDING`, `ALREADY_ACCEPTED`(이 사람이 이미 수락), `ALREADY_MEMBER`(대기 중인데 이미 활성 멤버)다.

수락 `200`은 `{ "outcome": "ACCEPTED", "spaceId": "…" }`다. `spaceId`는 화면이 들어간 공간을 열 수 있게 행사 초대와 달리 더 준다.

- 멤버 행이 없으면 초대의 `role`로 `ACTIVE` 행을 만든다.
- `LEFT` 행이면 같은 행을 `ACTIVE`로 바꾸고 역할을 초대의 `role`로 둔다(재가입, DEC-037).
- 이미 `ACTIVE`이면 `outcome`이 `ALREADY_MEMBER`이고 역할을 바꾸지 않는다. 초대는 `ACCEPTED`로 소비된다(역할 변경은 범위 밖).
- 같은 사람이 다시 수락하면 `ALREADY_ACCEPTED`이고 아무것도 바꾸지 않는다.
- 기존 `event_users` 행은 건드리지 않는다(DEC-039).

수락한 사람은 바로 [행사 생성](#post-apiv1operatorspacesspaceidevents)을 할 수 있고 그 행사의 `OWNER`가 된다.

## 조직 멤버

### `GET /api/v1/operator/spaces/{spaceId}/members`

활성(`ACTIVE`) 멤버 목록이다(DEC-076). 활성 멤버면 누구나 읽는다. 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`, `LEFT`면 `403 NOT_A_MEMBER`다. `page`·`size`는 공통 목록 규칙이고 `sort`는 받지 않는다. 순서는 `OWNER`·`ADMIN`·`MEMBER`, 그다음 이름(코드 포인트), 그다음 id다.

항목은 `{ "userId", "displayName", "role" }`다. 보는 사람이 활성 `OWNER`·`ADMIN`이면 `email`을 더한다. 값은 그 멤버의 마지막 Google 로그인에서 받은 검증된 이메일이다. Google 로그인이 없는 계정은 `email` 키가 없다. `MEMBER`가 보면 어떤 항목에도 `email` 키가 없다(`SpaceMembership.maySeeMemberEmails()`).

## 운영자

목록과 한 명 조회는 행사 `EVENT_READ` 또는 활성 공간 `OWNER`다. 추가, 역할 변경, 제거, 권한 교체는 행사 `OWNER`의 `EVENT_USER_MANAGE`다. 공간 역할만으로는 운영자를 바꾸지 못한다. 공간 `OWNER`는 권한 행을 읽을 수 있고, 공간 `ADMIN`은 읽지 못한다.

역할은 `OWNER`, `MANAGER`, `STAFF`다. 기본 권한은 [소스 안내의 권한 표](source-guide.md#접근과-권한)와 같다. 컨트롤러는 `event/operator/EventOperatorController`다.

등록된 권한 키는 이 이름뿐이다. 여기 없는 문자열은 `UNKNOWN_PERMISSION`이다.

`EVENT_UPDATE`, `EVENT_USER_READ`, `PARTICIPANT_READ`, `PARTICIPANT_CONTACT_READ`, `PARTICIPANT_WRITE`, `FORM_WRITE`, `APPLICATION_READ`, `APPLICATION_MANAGE`, `TASK_WRITE`, `SCHEDULE_WRITE`, `NOTICE_WRITE`, `FINANCE_READ`, `FINANCE_WRITE`, `GROUP_WRITE`, `ROOM_WRITE`, `RIDE_WRITE`, `CLASS_WRITE`, `CHECKIN_WRITE`, `MISSION_WRITE`, `GUARDIAN_WRITE`, `GUARDIAN_CONTACT_READ`, `PRIVACY_LOG_READ`, `AUDIT_LOG_READ`, `DATA_EXPORT`, `EVENT_READ`, `EVENT_LIFECYCLE`, `EVENT_USER_MANAGE`, `GROUP_SEPARATION_MANAGE`.

`OWNER`는 이 키를 모두 기본으로 가진다. `MANAGER`의 기본은 이 키 전부에서 OWNER 전용 키 `EVENT_LIFECYCLE`·`EVENT_USER_MANAGE`와 부여 전용 키 `GROUP_SEPARATION_MANAGE`를 뺀 것이다(조 편성, 참가자 정보 수정, 연락처 보기, 명단 다운로드, 신청서·행사 정보 고치기 포함). 키가 새로 생기면 `grantOnly()`가 아닌 한 MANAGER도 기본으로 갖는다. 부여 전용 키(DEC-125)는 OWNER만 기본으로 갖고, 다른 운영자는 행사 `OWNER`의 사람별 `GRANT`로만 받는다. OWNER 전용 키와 달리 `GRANT`할 수 있다. `STAFF`의 기본은 `EVENT_READ`, `CHECKIN_WRITE`다(DEC-071, DEC-079 Follow-up 2026-11-20). STAFF의 그 밖의 키는 행사 `OWNER`가 사람별 `GRANT`로 주고, 특정 MANAGER에게서 빼려면 `REVOKE`한다. 기본값은 계산값이라 바뀌면 모든 행사의 기존 운영자에게 바로 적용된다. 저장된 `REVOKE`는 그대로 남는다. 일정·공지 API는 아직 없어서 `SCHEDULE_WRITE`·`NOTICE_WRITE`로 열리는 경로는 지금 없다. 키가 있다고 그 업무의 API가 열려 있는 것은 아니다. 지금 HTTP가 `PermissionEvaluator`로 보는 키는 `EVENT_READ`, `EVENT_UPDATE`, `FORM_WRITE`, `TASK_WRITE`, `CHECKIN_WRITE`, `DATA_EXPORT`, `EVENT_USER_MANAGE`다. 신청자 CSV는 `DATA_EXPORT`다. 행사 이름 변경은 `EVENT_UPDATE`다. 신청서 쓰기는 `FORM_WRITE`다. 신청 읽기는 `APPLICATION_READ`가 아니라 `EVENT_READ`다. 행사 상태 변경은 그 키 대신 행사 역할 `OWNER`와 공간 역할 `OWNER`를 본다. `EVENT_LIFECYCLE`은 소유자 전용이라 다른 역할에 `GRANT`되지 않는다.

### `GET /api/v1/operator/events/{eventId}/operators`

목록이다. `sort` 허용 필드는 `displayName`, `role`이다. 생략하면 표시 이름, 그다음 `userId`다.

`include`를 생략하면 항목은 `{ "userId", "displayName", "role" }`다. `include=permissions`는 행사 `OWNER`만 호출한다. 항목에 `effectivePermissions` 문자열 배열이 추가된다. 다른 `include` 값은 `400`이고 필드는 `include`다. 소유자가 아닌 사람이 `include=permissions`를 주면 `403 FORBIDDEN`이다.

### `GET /api/v1/operator/events/{eventId}/operators/{userId}`

`200`은 `{ "userId", "displayName", "role" }`다. 그 행사 운영자가 아니면 `404 RESOURCE_NOT_FOUND`다. 연락처, 토큰, 세션은 이 본문에 없다.

### `POST /api/v1/operator/events/{eventId}/operators`

```json
{ "userId": "…", "role": "STAFF" }
```

`role`은 `OWNER`, `MANAGER`, `STAFF`다. 대상은 그 공간의 활성 멤버여야 한다. 멤버가 아니면 `404 RESOURCE_NOT_FOUND`이고 행을 만들지 않는다. 이미 운영자면 `400 VALIDATION_FAILED`이고 필드는 `userId`다. 보관된 행사는 `409 EVENT_ARCHIVED`다.

`200`은 한 명 조회와 같은 모양이다. 개별 권한 행은 만들지 않는다.

### `PATCH /api/v1/operator/events/{eventId}/operators/{userId}`

```json
{ "role": "MANAGER" }
```

`role`은 `MANAGER` 또는 `STAFF`만이다. 이 경로로 `OWNER`를 부여하지 않는다. 요청한 역할이 지금과 같아도 그 사람의 개별 권한 행은 지워지고 역할은 다시 써진다. 대상이 행사 `OWNER`면 자기 자신이어도 `409 OWNER_ROLE_HELD`이고 아무것도 바꾸지 않는다. Owner 변경은 위임·인수인계(DEC-033)로만 한다. 보관된 행사는 `409 EVENT_ARCHIVED`다. `200`은 한 명 조회와 같다.

검사 순서는 `FORBIDDEN`, 없는 운영자 `404`, `role` 검증 `400`, 행 잠금 뒤 대상 역할로 `409 OWNER_ROLE_HELD`, `409 EVENT_ARCHIVED`다. Owner 판정은 보관 여부와 관계없는 규칙이라 보관 검사보다 앞에 둔다.

### `DELETE /api/v1/operator/events/{eventId}/operators/{userId}`

운영자 행을 제거한다. 성공은 `200`이고 본문이 없다. 그 사람이 담당인 업무마다 그 사람만 담당자에서 빠지고(주 담당자였으면 그 칸은 비고, 다른 담당자는 그대로) 업무 `version`이 1 증가한다. 없는 운영자는 `404`다. 대상이 행사 `OWNER`면 자기 자신이어도 `409 OWNER_ROLE_HELD`이고 행·업무·감사 기록을 바꾸지 않는다. 판정은 행 잠금 뒤 역할로 한다. Owner가 빠지는 길은 위임·인수인계(DEC-033)와 수락된 인수인계 뒤의 공간 탈퇴뿐이다.

### `GET /api/v1/operator/events/{eventId}/operators/{userId}/permissions`

행사 `OWNER`, 활성 공간 `OWNER`, 또는 자기 자신만 읽는다.

`200`

```json
{
  "userId": "…",
  "role": "MANAGER",
  "roleDefaults": ["CHECKIN_WRITE", "EVENT_READ", "NOTICE_WRITE", "SCHEDULE_WRITE", "TASK_WRITE"],
  "overrides": { "grants": [], "revokes": [] },
  "effective": ["CHECKIN_WRITE", "EVENT_READ", "NOTICE_WRITE", "SCHEDULE_WRITE", "TASK_WRITE"]
}
```

배열은 이름순이다. `effective`는 역할 기본값에 `GRANT`를 더하고 `REVOKE`를 뺀 결과다. 세션에 저장하지 않는다.

### `PUT /api/v1/operator/events/{eventId}/operators/{userId}/permissions`

보낸 목록이 그 사람의 개별 권한 전부다. 본문에 없는 기존 override는 지워진다.

```json
{
  "grants": ["NOTICE_WRITE"],
  "revokes": ["TASK_WRITE"]
}
```

`grants`와 `revokes`는 둘 다 필수 배열이다. 빈 배열도 된다. 역할 기본값에 이미 있는 키의 `GRANT`와 기본값에 없는 키의 `REVOKE`는 저장하지 않는다. 화면(운영자 화면의 "권한", DEC-079)은 지금 `overrides`를 바탕으로 보이는 키만 바꿔 보낸다. 모르는 키는 `UNKNOWN_PERMISSION`, 같은 요청 안의 중복은 `DUPLICATE_PERMISSION`이다. 이 둘은 `errors[]`의 `code`다.

소유자에게 override를 주면 `422 PERMISSION_OWNER_NOT_OVERRIDABLE`이다. 소유자 전용 키를 `GRANT`하면 `422 PERMISSION_OWNER_ONLY`다. `EVENT_READ`를 `REVOKE`하면 `422 PERMISSION_NOT_OVERRIDABLE`다. 보관된 행사에서 권한이 넓어지면 `409 EVENT_ARCHIVED`다. 같은 내용이면 저장하지 않고 현재 본문을 `200`으로 돌려준다.

## 업무

상태 값은 `TODO`, `DOING`, `DONE`, `CANCELLED`다.

목록과 상세를 읽는 사람은 행사 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다. 만들기, 수정, 삭제는 `TASK_WRITE`다. 담당자라는 이유만으로 만들기·수정·삭제는 되지 않는다.

체크, 완료, 다시 열기와 체크 항목 추가·이름 변경·삭제는 `TASK_WRITE` 또는 그 업무의 담당자 중 한 명이다.

담당자는 주 담당자 한 명과 부담당자 여러 명이다(#834). 응답 `assignees`는 주 담당자를 먼저, 그다음 부담당자를 이름순으로 담은 배열이다(각 `userId`·`displayName`·`primary`). 아무도 없으면 `[]`다. 요청은 `primaryAssigneeUserId`(UUID 또는 `null`)와 `secondaryAssigneeUserIds`(UUID 배열, 최대 20개, 같은 id는 한 번, 주 담당자와 같은 id는 빠진다)다. 부담당자는 주 담당자가 있을 때만 둘 수 있다. 아니면 `400`이고 필드는 `secondaryAssigneeUserIds`다. 운영자가 아닌 id는 그 필드의 `400`이다. 예전의 `assigneeUserId`를 보내면 담당을 조용히 놓치지 않도록 `400`이고 필드는 `primaryAssigneeUserId`다.

주 담당자가 운영자에서 빠지거나 공간을 떠나면 주 담당자 칸만 비고 부담당자는 남는다. 그 업무는 다음에 담당자를 고칠 때 주 담당자를 다시 정해야 부담당자를 바꿀 수 있다.

체크 항목은 업무를 만들 때 `checklist`로 넣고, 만든 뒤에는 [항목 추가·이름 변경·삭제](#post-apiv1operatoreventseventidtaskstaskiditems)로 고친다(#999). 항목 행이 없으면 `checklist.total`은 0이고, 0건은 완료 조건의 "모두 체크됨"을 만족한다.

업무 목록의 `sort`는 받지 않는다. `sort`를 주면 `400`이다. 순서는 `taskId` 오름차순이다. `assignee`와 `status` 필터는 적용하지 않는다. 달력·목록의 날짜·시각 순서는 화면이 정한다.

#### 날짜와 시각

업무의 날짜와 시각은 모두 선택이다(#475, #833). 행사 시간대(`timeZone`, 기본 `Asia/Seoul`, DEC-131)의 벽시계 값이고, 시간대나 오프셋은 붙이지 않는다.

| 필드 | 규칙 |
| --- | --- |
| `startDate`, `dueDate` | `YYYY-MM-DD` 또는 `null`. 마감일만 있으면 하루짜리 업무다. 시작일이 있으면 마감일이 있어야 하고 시작일이 마감일보다 늦으면 안 된다. 어긋나면 필드는 `dueDate`다 |
| `startTime`, `dueTime` | `HH:mm` 또는 `null`. 분은 `00`·`10`·`20`·`30`·`40`·`50`만 받는다. 초가 붙거나(`14:00:00`), 한 자리 시(`9:00`), 다른 분, 문자열이 아닌 값은 `400`이고 필드는 그 키다. 시각은 같은 쪽 날짜가 있을 때만 정할 수 있다(`startTime`은 `startDate`, `dueTime`은 `dueDate`). 없으면 그 날 하루 종일이다 |

시작일과 마감일이 같고 두 시각이 모두 있으면 시작 시각이 마감 시각보다 늦을 수 없다(같은 시각은 된다). 어긋나면 필드는 `dueTime`이다. 날이 다르면 시각끼리 비교하지 않는다. 한쪽 시각만 있으면 다른 쪽은 하루 종일로 보아 어긋나지 않는다. DB 검사 `tasks_date_range`, `tasks_start_time_date`, `tasks_due_time_date`, `tasks_time_step`, `tasks_time_range`가 같은 규칙을 지킨다.

### `GET /api/v1/operator/events/{eventId}/tasks`

항목:

```json
{
  "taskId": "…",
  "title": "안내문",
  "status": "TODO",
  "assignees": [
    { "userId": "…", "displayName": "김하나", "primary": true },
    { "userId": "…", "displayName": "이두리", "primary": false }
  ],
  "checklist": { "done": 0, "total": 0 },
  "version": 0,
  "startDate": null,
  "dueDate": "2027-01-10",
  "startTime": null,
  "dueTime": "14:00",
  "starred": false
}
```

`starred`는 중요 표시(별표, #1138)다. 서버는 목록을 별표로 정렬하지 않고, 화면이 별표 업무를 위로 올린다.

### `POST /api/v1/operator/events/{eventId}/tasks`

```json
{
  "title": "안내문",
  "primaryAssigneeUserId": "…",
  "secondaryAssigneeUserIds": ["…"],
  "description": "인쇄소에 전화\n오후 3시 전 수령",
  "checklist": ["출력", "배포"],
  "dueDate": "2027-01-10",
  "dueTime": "14:00",
  "starred": true
}
```

`startDate`·`dueDate`·`startTime`·`dueTime`은 선택이다. 규칙은 위 [날짜와 시각](#날짜와-시각)을 따른다.

`checklist`는 선택이다(DEC-100). 문자열 배열이고 최대 20개, 각 1~200자이며 앞뒤 공백은 잘린다. 순서대로 `position` 0부터 체크 안 된 항목이 업무와 같은 트랜잭션에서 만들어진다. 어긋나면 `400`이고 필드는 `checklist`다.

`title`은 필수다. 앞뒤 공백은 잘리고, 빈 문자열과 200자를 넘는 값은 `400`이다. `primaryAssigneeUserId`를 생략하거나 `null`이면 담당자가 없다. 담당자 규칙은 위와 같다. 만든 사람이 아닌 담당자에게는 [운영자 알림](#운영자-알림갱신-확인) `TASK_ASSIGNED`가 간다.

`description`은 선택이다. 여러 줄 문자열이고 줄바꿈은 그대로 둔다. 앞뒤 공백은 잘리고, 2000자를 넘거나 문자열이 아니면 `400`이고 필드는 `description`이다. 생략하거나 `null`이거나 공백뿐이면 내용이 없는 업무다.

`starred`는 선택이다(#1138). `true`면 중요 표시(별표)를 단 채로 만든다. 생략하면 `false`다. 불리언이 아니면(`null`, `"true"`, `1` 등) `400`이고 필드는 `starred`다.

`201` 본문은 상세와 같다. `outcome`은 `null`이다. 새 업무 상태는 `TODO`, `version`은 0이다.

보관된 행사는 `409 EVENT_ARCHIVED`다. 행이 생기기 전이면 본문에 `eventStatus`가 있고 `task`는 없다.

### `GET /api/v1/operator/events/{eventId}/tasks/{taskId}`

`200`은 아래 상세다. 그 행사에 업무가 없으면, 권한을 보기 전에 `404 RESOURCE_NOT_FOUND`다.

```json
{
  "taskId": "…",
  "title": "안내문",
  "status": "TODO",
  "version": 0,
  "checklist": {
    "done": 0,
    "total": 0,
    "items": [
      {
        "itemId": "…",
        "label": "출력",
        "position": 0,
        "checked": false,
        "checkedByUserId": null,
        "checkedByDisplayName": null,
        "checkedAt": null
      }
    ]
  },
  "assignees": [],
  "completedByUserId": null,
  "completedByDisplayName": null,
  "completedAt": null,
  "actions": {
    "canCheck": true,
    "canComplete": true,
    "canReopen": false,
    "blockedReason": null
  },
  "outcome": null,
  "startDate": null,
  "dueDate": "2027-01-10",
  "startTime": null,
  "dueTime": "14:00",
  "description": null,
  "starred": false
}
```

`description`은 업무 내용이다. 없으면 `null`이다. 목록에는 싣지 않는다.

`actions`는 이 호출자에게 지금 가능한 진행 동작이다. `blockedReason`은 `FORBIDDEN`, `EVENT_ARCHIVED`, `TASK_CANCELLED`, `TASK_DONE`, `CHECKLIST_INCOMPLETE` 중 하나이거나 `null`이다. 쓸 수 없는 사람이 상세를 열면 본문은 `200`이고 `blockedReason`이 `FORBIDDEN`이다. 쓰기 요청 자체는 `403`이다.

### `PATCH /api/v1/operator/events/{eventId}/tasks/{taskId}`

보낸 필드만 바꾼다. `version`은 읽지 않는다.

| 필드 | 규칙 |
| --- | --- |
| `title` | 생성과 같은 길이 규칙 |
| `primaryAssigneeUserId` | UUID면 주 담당자를 바꾼다(부담당자였던 사람이면 부담당자에서 빠진다). `null`이면 주 담당자를 지우고, `secondaryAssigneeUserIds`를 함께 보내지 않으면 부담당자도 지운다. 생략하면 그대로다 |
| `secondaryAssigneeUserIds` | 부담당자 전체를 이 배열로 바꾼다(순서·중복은 상관없다). `[]`이나 `null`이면 모두 지운다. 생략하면 그대로다. 합친 결과에 주 담당자가 없으면 `400` |
| `status` | 문자열 `CANCELLED`만 받는다. 다른 상태로 바꾸는 값은 `400`이다 |
| `startDate`, `dueDate`, `startTime`, `dueTime` | 값이면 바꾸고 `null`이면 지운다. 생략하면 그대로다. 저장된 값과 합친 뒤 [날짜와 시각](#날짜와-시각) 규칙을 본다. 날짜를 지우면서 그 시각을 보내지 않으면 시각도 함께 지운다 |
| `description` | 생성과 같은 규칙(2000자, 줄바꿈 유지). 빈 문자열·공백뿐·`null`이면 내용을 지운다. 생략하면 그대로다 |
| `starred` | `true`면 별표를 달고 `false`면 뗀다(#1138). 생략하면 그대로다. `null`이나 불리언이 아닌 값은 `400` |

제목·내용·날짜·시각·별표만 바뀌면 `version`은 그대로다. 주 담당자나 부담당자가 실제로 바뀌거나 실제로 `CANCELLED`로 바뀌면 `version`이 1 증가한다. 새 주 담당자(부담당자에서 올라온 사람 포함)와 원래 담당자가 아니던 새 부담당자에게 운영자 알림 `TASK_ASSIGNED`가 간다. 바꾼 본인과, 주 담당자에서 부담당자로 내려간 사람에게는 가지 않는다. 이미 취소된 업무에 다시 `CANCELLED`를 주면 상태 변화로 세지 않는다. 바뀌는 값이 없으면 저장하지 않고 현재 상세를 `200`으로 돌려준다.

보관된 행사는 `409 EVENT_ARCHIVED`다. 이 409에는 `eventStatus`와 `task`가 있다. `task`는 상세에서 `title`과 `outcome`을 뺀 모양이다.

### `DELETE /api/v1/operator/events/{eventId}/tasks/{taskId}`

업무와 그 체크 항목을 지운다. `204`이고 본문이 없다. 보관된 행사는 `409 EVENT_ARCHIVED`다.

### `PUT /api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}`

```json
{ "checked": true }
```

`checked`는 필수 boolean이다. 항목이 없으면 `404 RESOURCE_NOT_FOUND`다.

`200`은 진행 본문이다. 상세와 같고 `title`은 없다. `outcome`은 `UPDATED` 또는 `NO_CHANGE`다. 값이 원래와 같으면 `NO_CHANGE`이고 `version`은 그대로다. 체크가 바뀌면 `version`이 1 증가한다. `TODO`에서 하나를 체크하면 상태가 `DOING`이 된다. 이미 `DOING`이면 상태는 그대로다. 체크를 해제해도 `DOING`을 `TODO`로 되돌리지는 않는다.

`DONE`이면 `409 INVALID_TASK_STATE`이고 `reason`은 `TASK_DONE`이다. `CANCELLED`이면 `reason`은 `TASK_CANCELLED`다.

### `POST /api/v1/operator/events/{eventId}/tasks/{taskId}/items`

```json
{ "label": "명단 출력" }
```

#999. 체크 안 된 항목 하나를 맨 뒤에 더한다. `label`은 필수 문자열이고 앞뒤 공백을 자른 뒤 1~200자다. 어긋나면 `400`이고 필드는 `label`이다. 업무당 20개까지이고(생성의 `checklist`와 같다) 넘으면 `400`이고 필드는 `checklist`다.

`201`은 진행 본문이다. `outcome`은 `ADDED`이고 새 항목은 `checklist.items`의 마지막이다. 진행 수가 바뀌므로 `version`이 1 증가한다. 상태는 그대로다(`TODO`는 `TODO`).

요청에 `version`은 없다(업무 `PATCH`와 같다). 판정 순서는 체크와 같다: 404 업무 → 403 → 400 → 409 `EVENT_ARCHIVED` → 409 `INVALID_TASK_STATE`(`TASK_DONE`, `TASK_CANCELLED`). 완료된 업무는 다시 진행한 뒤 고친다(사용자 결정 2026-12-10). 409에는 체크와 같은 `task`가 붙는다. 감사 기록은 남기지 않는다.

### `PATCH /api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}`

```json
{ "label": "명단 출력·배포" }
```

#999. 항목 이름을 바꾼다. `label` 규칙은 추가와 같다. 항목이 없으면 `404 RESOURCE_NOT_FOUND`다. `200`의 `outcome`은 `UPDATED` 또는 `NO_CHANGE`(이름이 같다)이고 `version`은 그대로다(업무 제목처럼). 체크 값은 지우지 않는다. 같은 이름이면 완료된 업무여도 `NO_CHANGE`다.

### `DELETE /api/v1/operator/events/{eventId}/tasks/{taskId}/items/{itemId}`

#999. 체크 여부와 상관없이 항목 하나를 지운다. 본문은 없다. `200`은 진행 본문이고 `outcome`은 `DELETED`, `version`은 1 증가한다. 남은 항목이 모두 체크돼 있어도 자동으로 완료하지 않는다. 항목이 없으면 `404 RESOURCE_NOT_FOUND`다. 막히는 경우는 추가와 같다.

### `POST /api/v1/operator/events/{eventId}/tasks/{taskId}/complete`

```json
{ "version": 1 }
```

`version`은 필수다. 현재 `version`과 같아야 한다. 체크가 모두 끝나 있어야 한다. 항목이 0건이면 그 조건을 만족한다.

`200`의 `outcome`은 `COMPLETED` 또는 `ALREADY_DONE`이다. 완료되면 상태가 `DONE`이고 `version`이 1 증가하며 `completedByUserId`와 `completedAt`이 채워진다. 이미 `DONE`이면 `ALREADY_DONE`이고 버전은 그대로다.

| 조건 | 코드 | 추가 |
| --- | --- | --- |
| `version`이 다르다 | `409 TASK_VERSION_CONFLICT` | `task` |
| 체크가 남아 있다 | `409 INVALID_TASK_STATE` | `reason` `CHECKLIST_INCOMPLETE`, `task` |
| 취소된 업무 | `409 INVALID_TASK_STATE` | `reason` `TASK_CANCELLED`, `task` |
| 보관된 행사 | `409 EVENT_ARCHIVED` | `eventStatus`, `task` |

### `POST /api/v1/operator/events/{eventId}/tasks/{taskId}/reopen`

```json
{ "version": 2, "reason": "항목을 다시 본다" }
```

`version`은 필수다. `reason`은 생략할 수 있고, 있으면 500자 이하다. `DONE`을 연다. 체크 항목의 체크 값은 지우지 않는다.

`200`의 `outcome`은 `REOPENED` 또는 `ALREADY_OPEN`이다. `TODO`나 `DOING`이면 `ALREADY_OPEN`이다. 다시 열리면 상태는 `DOING`, `version`은 1 증가, 완료자와 완료 시각은 비운다. `CANCELLED`는 `409 INVALID_TASK_STATE`이고 `reason`은 `TASK_CANCELLED`다. 버전 불일치는 `409 TASK_VERSION_CONFLICT`다.

## 카카오 로그인

참가자 신청·들어오기([DEC-121](../../docs/product/PRODUCT_DECISIONS.md)). 브라우저가 페이지째 이동하는 경로라 JSON API가 아니다. 카카오 OpenID Connect 인가 코드 방식이고, 카카오와 말하는 부분은 `identity/kakao`, 참가자 흐름은 `event/participant/kakao`다.

### `GET /api/v1/public/events/{eventId}/kakao`

카카오 인가 주소로 `302`(`response_type=code`, `scope=openid`, `client_id`, `redirect_uri`, `state`, `nonce`). `state`·`nonce`는 서버 메모리에 10분 두고, 쿠키 `SCENE_KAKAO_STATE`(HttpOnly, Secure, SameSite=Lax, 경로 `/api/v1/public/kakao`, `Max-Age` 600, 값 `{eventId}.{state}`)를 준다. 같은 IP의 시작이 10분에 1,000번을 넘으면(공개 신청과 같은 설정) `302 /participate/{eventId}?kakao=failed`. 카카오 설정(`scene.kakao.client-id`)이 비어 있고 `local`·`test`가 아니면 `302 /participate/{eventId}?kakao=unavailable`. 없는 행사도 `?kakao=failed`로 보낸다(행사 유무를 따로 알리지 않는다).

### `GET /api/v1/public/kakao/callback`

카카오가 돌려보내는 주소(Redirect URI)다. `code`·`state`(또는 `error`·`state`)를 받는다. 쿠키 `SCENE_KAKAO_STATE`를 지운다.

1. 쿠키 값과 `state`가 같고 서버에 그 `state`가 있어야 한다(10분, 한 번만 쓴다). 아니면 실패.
2. `error=access_denied`(동의 취소)면 `302 /participate/{eventId}?kakao=cancelled`.
3. 토큰 주소(`https://kauth.kakao.com/oauth/token`)에 `grant_type=authorization_code`, `client_id`, `client_secret`, `redirect_uri`, `code`를 보낸다. 받은 `id_token`의 서명을 카카오 JWKS로 확인하고 `iss`=`https://kauth.kakao.com`, `aud`=`client_id`, `exp`, `nonce`를 검사한다. `sub`(회원번호)만 쓴다. access·refresh token은 버린다.
4. 그 행사에서 이 회원번호의 참가자를 찾는다. 한 카카오가 이름이 다른 여러 사람을 가질 수 있다(DEC-130).
   - `SUBMITTED` 신청이 있는 사람이 있다 → 가장 먼저 신청한 사람의 세션을 열고(`Set-Cookie SCENE_PSESSION`, [참가자 세션](#참가자-세션)과 같은 쿠키) `302 /participate/{eventId}`. 둘 이상이어도 같다: 그 세션이 같은 카카오의 사람 모두를 함께 본다([가족](#가족-participantid)).
   - 없고 신청을 받는 중이다(공개 신청서를 열 수 있는 때, DEC-095·DEC-109) → 확인 기록(이 행사·회원번호, 60분)을 서버 메모리에 두고 쿠키 `SCENE_KAKAO`(HttpOnly, Secure, SameSite=Lax, 경로 `/api/v1/public`, `Max-Age` 3600, 값은 난수)를 준 뒤 `302 /apply/{eventId}/{formId}?kakao=1`.
   - 그 밖 → `302 /participate/{eventId}?kakao=not_found`.
5. 1·3에서 틀리면 `302 /participate/{eventId}?kakao=failed`(행사를 모르면 `/participate?kakao=failed`). 카카오의 오류 내용은 화면·로그에 남기지 않는다(로그에는 실패 종류 한 단어).

설정: `scene.kakao.client-id`(REST API 키), `scene.kakao.client-secret`, `scene.kakao.redirect-uri`(`https://<host>/api/v1/public/kakao/callback`). 홈서버 `.env`의 `SCENE_KAKAO_CLIENT_ID`·`SCENE_KAKAO_CLIENT_SECRET`·`SCENE_KAKAO_REDIRECT_URI`다([카카오 로그인 설정](../../docs/devops/kakao-login.md)).

**가짜 카카오(`local`·`test`).** 카카오 설정이 비어 있으면 시작이 `GET /api/v1/public/dev-kakao/authorize`(작은 HTML: 회원번호 칸과 "동의하고 계속하기")로 보내고, 돌아오기는 서버 안에서 만든 RSA 키로 서명한 ID 토큰을 같은 검사(서명·`iss`·`aud`·`exp`·`nonce`)로 확인한다. 다른 프로필에는 이 경로가 없다.

## Google 로그인

[DEC-069](../../docs/product/PRODUCT_DECISIONS.md). 브라우저가 페이지째 이동하는 경로라 JSON API가 아니다. 컨트롤러 대신 `identity/GoogleLoginSecurity`의 보안 체인이 처리한다. 운영자 세션 저장소(`SCENE_SESSION`)를 함께 쓴다.

- `GET /oauth2/authorization/google`: Google 동의 화면으로 `302` 이동한다. 범위는 `openid email profile`이다. `state`는 세션에 둔다. SCENE에서 로그아웃(초대 화면 "계정 바꾸기" 포함)한 뒤 첫 요청에만 `prompt=select_account`를 붙여 Google 계정 선택 화면을 띄운다. 로그아웃이 `SCENE_PICK_ACCOUNT` 쿠키(HttpOnly·Secure·SameSite=Lax, 브라우저를 닫으면 사라짐)를 남기고, 이 요청이 쿠키를 지운다. 평소 로그인은 계정 선택 없이 바로 들어간다([#537](https://github.com/BeomhyunPark/SCENE/issues/537)).
- `GET /login/oauth2/code/google`: Google이 돌려보내는 주소다. 성공하면 세션 id를 바꾸고 `OperatorPrincipal`을 세션에 넣은 뒤 `302 /login/done`이다. 화면이 로그인 전 페이지(`next`)로 이어 간다.
  - Google 이메일이 확인되지 않았으면 `302 /login?error=google_unverified`다.
  - 그 밖의 실패(취소, state 불일치 등)는 `302 /login?error=google`이다. Google의 오류 내용은 화면과 로그에 남기지 않는다.
- 처음 로그인한 Google 계정(OIDC `sub`)은 새 사용자가 된다. 이름은 Google 이름이고, 없으면 이메일 `@` 앞부분이다. 이후 로그인은 같은 사용자이고 확인된 이메일만 갱신한다.
- 확인된 이메일은 세션의 초대 확인용 이메일이 된다(DEC-067 `EMAIL_NOT_VERIFIED`). `/me`에는 나오지 않는다.
- Google의 access·refresh token은 저장하지 않는다.
- 첫 관리자: `scene.bootstrap.owner-email`(`SCENE_BOOTSTRAP_OWNER_EMAIL`)과 같은 이메일이 로그인할 때 조직(`spaces`)이 하나도 없으면, `scene.bootstrap.space-name` 조직을 만들고 OWNER로 넣는다. 동시에 로그인해도 한 번만 만든다(advisory lock).
- 설정: `SCENE_GOOGLE_CLIENT_ID`, `SCENE_GOOGLE_CLIENT_SECRET`. 승인된 리디렉션 URI는 `https://<host>/login/oauth2/code/google`이다.

## 신청서

컨트롤러는 `event/form/OperatorFormController`다. 행사당 신청서는 하나다. 읽기는 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다. 쓰기는 유효한 `FORM_WRITE`다. 공간 역할만으로는 쓰지 못한다. `sort` 허용 필드는 없다. `Idempotency-Key`는 읽지 않는다. 감사 로그는 없다.

필드 `kind`는 `SYSTEM` 또는 `CUSTOM`이다. `systemKey`는 `NAME`, `PHONE`, `COHORT`, 또는 CUSTOM의 `null`이다. 질문 유형·설정·표시 조건과 신청 접수 후 잠금은 [DEC-068](../../docs/product/PRODUCT_DECISIONS.md)을, 기본항목·신청서 설정·자동 질문은 DEC-070을 따른다.

필드 항목의 키는 `fieldId`, `kind`, `systemKey`, `label`, `position`, `answerType`, `required`, `description`, `config`, `showWhen`, `hidden`, `presetKey`, `presetActive`다.

- `presetKey`: 신청서 설정이 만든 자동 질문의 고정 키다(예: `ATTENDANCE`, `MEALS`). 자동 질문도 `kind`는 `CUSTOM`이다. 다른 질문은 `null`이다. 키 목록과 보기 id는 DEC-070 §1에 있다.
- `presetActive`: 자동 질문이 설정에서 켜져 있으면 `true`, 설정이 껐으면 `false`(이때 `hidden: true`)다. 다른 질문은 `null`이다.

- `answerType`: `SHORT_TEXT`, `LONG_TEXT`, `SINGLE_CHOICE`, `MULTI_CHOICE`, `DROPDOWN`, `DATE`, `DATE_RANGE`, `NUMBER`, `YES_NO`. SYSTEM은 늘 `SHORT_TEXT`, `required: true`다. `COHORT`(또래)는 `maxLength` 2, `format` `DIGITS`이고 SYSTEM 가운데 혼자 `hidden`이 될 수 있다.
- `config`: 유형별 설정이다. 서버가 기본값을 채운 전체 객체를 돌려준다. 모르는 키는 `400`이고 필드는 `config`다.

| 유형 | `config` 키 (기본값) |
|---|---|
| `SHORT_TEXT` | `maxLength` 1–200 (200), `format` `NONE`·`PHONE`·`DIGITS` (`NONE`), `placeholder` ≤100 (`null`) |
| `LONG_TEXT` | `maxLength` 1–2000 (1000), `placeholder` |
| `SINGLE_CHOICE` | `options` (필수), `allowOther` (`false`), `display` `LIST`·`BUTTONS` (`LIST`) |
| `MULTI_CHOICE` | `options` (필수), `allowOther`, `minSelect` (0), `maxSelect` (`null` = 제한 없음) |
| `DROPDOWN` | `options` (필수) |
| `DATE`·`DATE_RANGE` | `includeTime` (`false`), `min`·`max` (`null`). `YYYY-MM-DD`, 시간 포함이면 `YYYY-MM-DDTHH:mm`(행사 현지 시각, offset 없음) |
| `NUMBER` | `min`·`max` 정수 (`null`), `unit` ≤10 |
| `YES_NO` | `style` `YES_NO`·`CONSENT` (`YES_NO`), `yesLabel`·`noLabel` ≤20 |

- `options` 항목은 `{ "optionId", "label", "group", "hidden", "showWhen" }`이고 1–50개다. 새 보기는 `optionId`를 빼고 보내면 서버가 `opt_` 접두 id를 준다. 있는 보기는 받은 `optionId`를 그대로 보낸다. 모르는 `optionId`는 `400`이다. `label` 1–100자, `group` ≤50자(예: 날짜 묶음).
- `showWhen`: `null`이면 늘 보인다. `{ "fieldId", "optionIds": [...] }`(선택형 대상, 보기 중 하나면 참) 또는 `{ "fieldId", "equals": true|false }`(`YES_NO` 대상), 또는 그런 조건 2–5개를 묶은 `{ "anyOf": [조건, …] }`(하나라도 참이면 참, 중첩 불가, `anyOf` 외 키 불가)이다. `anyOf`는 서로 다른 질문을 OR로 묶을 때 쓴다(자동 질문의 차량 보기, #324). AND는 없다. 대상은 같은 신청서에서 position이 더 앞인 CUSTOM 선택형·`YES_NO` 질문이다(자동 질문 포함). 보기의 `showWhen`도 같은 규칙이고, 보기를 가진 질문보다 앞을 가리킨다. `anyOf`면 모든 항목이 이 규칙을 지킨다. 어기면 `400`이고 필드는 `showWhen`(보기면 `config`)이다.
- `hidden`: 숨긴 질문은 공개 신청서에 나오지 않고 답을 받지 않는다. 숨긴 보기도 같다.
- 신청서당 필드는 최대 100개다. 넘으면 `400`이고 필드는 `fields`다.
- **잠금:** 신청서에 `SUBMITTED` 신청이 하나라도 있으면 질문 유형 변경, 있던 보기 제거, 질문·보기의 `showWhen` 변경, CUSTOM 필드 삭제는 `409 FIELD_LOCKED`다. 라벨·설명·필수·숨김, 보기 추가·문구 수정·숨김, 순서 변경은 된다.

### `GET /api/v1/operator/events/{eventId}/forms`

목록이다. 항목은 `{ "formId", "acceptingApplications", "acceptingEdits", "opensAt", "closesAt", "registration" }`다(뜻은 아래 상세와 같다).

### `POST /api/v1/operator/events/{eventId}/forms`

```json
{ "customLabel": "비고" }
```

본문을 생략하거나 `customLabel`을 생략·`null`로 두면 CUSTOM 필드 없이 만든다. `customLabel`이 있으면 앞뒤 공백을 자르고 1–200자다. 다른 키는 `400`이고 필드는 그 키다.

`201`은 상세다. `acceptingApplications`는 `false`, `setup`은 `null`이다. SYSTEM 필드 `NAME` 라벨 "이름"(position 0), `PHONE` 라벨 "전화"(position 1), `COHORT` 라벨 "또래"(position 2, 설명 "출생연도 뒤 두 자리를 적어 주세요.", 안내 문구 "예: 94")가 생긴다. `customLabel`이 있으면 CUSTOM 필드(`SHORT_TEXT`, 필수 아님)가 position 3이다. 질문은 이후 필드 추가로 더 만든다. 두 번째 POST는 `409 CONFLICT`다. 데이터베이스 인덱스 `forms_one_per_event`도 같은 코드로 막는다.

### `GET /api/v1/operator/events/{eventId}/forms/{formId}`

`200`

```json
{
  "formId": "…",
  "acceptingApplications": false,
  "acceptingEdits": true,
  "opensAt": null,
  "closesAt": null,
  "registration": "CLOSED",
  "fields": [
    {
      "fieldId": "…",
      "kind": "SYSTEM",
      "systemKey": "NAME",
      "label": "이름",
      "position": 0,
      "answerType": "SHORT_TEXT",
      "required": true,
      "description": null,
      "config": { "maxLength": 200, "format": "NONE", "placeholder": null },
      "showWhen": null,
      "hidden": false,
      "presetKey": null,
      "presetActive": null
    }
  ],
  "locked": false,
  "setup": null,
  "startNotice": null,
  "completionNotice": null
}
```

`acceptingApplications`는 저장된 "신청 받기" 스위치다. 신청 열기(`acceptingApplications: true`)와 열림 예약(`opensAt`·`closesAt` 저장)은 행사에 시작일·종료일이 **둘 다** 있어야 하고, 없으면 `409 CONFLICT`에 `reason: "EVENT_PERIOD_REQUIRED"`다(일정표와 같은 코드, #907). 이미 열려 있는 신청서(이 규칙 전에 날짜 없이 열린 것)는 닫히지 않고, 그 신청서의 닫는 시각 저장·수정 받기 스위치·닫기는 그대로 된다. `opensAt`·`closesAt`은 신청 기간의 여는 시각·닫는 시각이고 행사 시간대의 오프셋이 붙은 시각 문자열(서울이면 `+09:00`, 예: `"2026-12-15T09:00:00+09:00"`, 프놈펜이면 `+07:00`, DEC-131) 또는 `null`이다. 보낼 때는 어느 오프셋이든 받고 그 순간으로 저장한다. `registration`은 서버가 **요청 시점**에 계산한 열림 상태다([DEC-095](../../docs/product/PRODUCT_DECISIONS.md)): 스위치가 켜졌고 (`opensAt`이 없거나 지났고) (`closesAt`이 없거나 아직 안 왔으면) `OPEN`, 스위치가 켜졌고 `opensAt` 전이면 `SCHEDULED`, 그 밖은 `CLOSED`다. 행사가 `ENDED`·`ARCHIVED`이거나 행사 종료일 다음 날 0시(행사 시간대)가 지났으면 스위치와 기간과 상관없이 `CLOSED`다([DEC-109](../../docs/product/PRODUCT_DECISIONS.md)). 공개 신청서와 제출이 같은 판단을 쓴다.

`startNotice`는 신청 화면의 행사 이름 아래, 첫 질문 위에 보이는 시작 안내다(#1374). 없으면 `null`이다. 아래 `PUT …/start-notice`로 쓴다.

`completionNotice`는 신청을 마친 사람에게 보이는 완료 안내다(참가비 계좌, 문의처, 다음에 할 일). 없으면 `null`이다. 아래 `PUT …/completion-notice`로 쓴다.

`setup`은 마지막으로 저장한 신청서 설정이다(아래 `PUT …/setup`의 본문 모양에 `generatedFor`가 붙는다). 저장한 적이 없으면 `null`이다.

`locked`는 그 신청서에 `SUBMITTED` 신청이 하나라도 있으면 `true`다. 이때 아래 잠금 규칙이 적용된다. 공개 신청서에는 이 키가 없다.

그 행사의 신청서가 아니면, 권한보다 먼저 `404 RESOURCE_NOT_FOUND`다.

### `PATCH /api/v1/operator/events/{eventId}/forms/{formId}`

```json
{ "acceptingApplications": true, "acceptingEdits": true }
```

두 boolean 중 하나 이상을 받는다. 다른 키는 `400`이다. `acceptingApplications: true`는 **지금 연다**: 아직 오지 않은 `opensAt`과 이미 지난 `closesAt`을 지우고, 앞으로 올 `closesAt`은 남긴다. `false`는 스위치를 끄고 아직 오지 않은 `opensAt`을 지운다(예약 취소). `closesAt`은 남아 다음 `true`에서 그대로 쓰인다(#698). `acceptingApplications`는 신청 받기, `acceptingEdits`는 "신청 수정 받기"다([DEC-078](../../docs/product/PRODUCT_DECISIONS.md) §6, 기본 켜짐). `true`는 끝나지 않은 행사(`DRAFT`·`ACTIVE`, [DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §2)에서 된다. 준비 중 행사도 바로 연다(행사 운영 시작과 무관). `ENDED`·`ARCHIVED`는 `409 INVALID_STATE_TRANSITION`이다. 신청 받기를 켜려면 행사 시작일·종료일이 있어야 한다(#907, `409 CONFLICT` `reason: EVENT_PERIOD_REQUIRED`). `false`는 상태와 상관없이 된다. `200`은 상세다. 상세와 목록에도 `acceptingEdits`가 있다. 수정은 행사가 `DRAFT`·`ACTIVE`이고 `acceptingEdits`이고 행사 종료일 다음 날 0시(행사 시간대) 전일 때만 받는다(DEC-109). 행사가 끝나면 스위치와 상관없이 닫힌다. 신청 기간은 수정에 쓰이지 않는다(닫는 시각 뒤에도 `acceptingEdits`만 본다).

**신청 기간 저장**([DEC-095](../../docs/product/PRODUCT_DECISIONS.md)):

```json
{ "opensAt": "2026-12-15T09:00:00+09:00", "closesAt": "2027-02-01T00:00:00+09:00" }
```

두 키를 함께 보내고, 이때 `acceptingApplications`·`acceptingEdits`는 같이 보내지 않는다(어기면 `400`, 필드는 빠진 키나 같이 온 키). 값은 offset이 있는 ISO-8601 시각 문자열이나 `null`이고, 초 아래는 버리고 분 단위로 저장한다. 형식이 틀리면 `400`이고 필드는 그 키다. 둘 다 있으면 `opensAt < closesAt`이어야 하고, `closesAt`은 지금보다 뒤여야 한다(아니면 `400`, 필드 `closesAt`).

- 하나 이상이 시각이면 기간을 저장하고 **스위치를 켠다**(예약). `DRAFT`·`ACTIVE`에서 된다. 끝난 행사면 `409 INVALID_STATE_TRANSITION`, 날짜가 없으면 #907의 `EVENT_PERIOD_REQUIRED`이고 아무것도 저장하지 않는다. `opensAt`이 이미 지났으면 바로 `OPEN`이다.
- 둘 다 `null`이면 기간을 지우고, 스위치는 지우기 직전의 `registration`이 `OPEN`이었는지로 둔다(열려 있으면 열린 채, 아니면 닫힌 채 수동으로 돌아간다). 상태와 상관없이 된다.
- `200`은 상세다. audit는 남기지 않는다(스위치와 같다).

### `POST /api/v1/operator/events/{eventId}/forms/{formId}/fields`

```json
{
  "label": "참석 방식",
  "answerType": "SINGLE_CHOICE",
  "required": true,
  "description": "부분 참석이면 일정을 더 묻습니다.",
  "config": { "options": [{ "label": "전체" }, { "label": "부분" }], "display": "BUTTONS" },
  "showWhen": null,
  "hidden": false
}
```

CUSTOM 필드를 맨 뒤에 추가한다. `label`만 필수이고 앞뒤 공백을 자르고 1–200자다. `answerType`을 빼면 `SHORT_TEXT`, `required`·`hidden`은 `false`다. `description`은 ≤500자이고 빈 값은 `null`이다. `kind`, `systemKey`, `position` 같은 다른 키는 `400`이고 필드는 그 키다. `201`은 신청서 상세다.

### `PATCH /api/v1/operator/events/{eventId}/forms/{formId}/fields/{fieldId}`

```json
{ "label": "참석 형태", "required": false }
```

보낸 키만 바꾼다. 키는 추가와 같고 빈 객체는 `400`이다.

- **SYSTEM 필드**는 `label`, `description`, `config`, `hidden`만 받는다. `showWhen`은 구분이 켜진 신청서의 `COHORT`만 갖고 서버가 정한다(DEC-150). `config`에는 `placeholder`만 올 수 있고(다른 키는 `400`, 필드 `config`) 길이·형식은 그대로다. `hidden: true`는 `COHORT`만 되고 `NAME`·`PHONE`은 `409 CONFLICT`다. `required`·`answerType`·`showWhen`은 `400`이고 필드는 그 키다.
- **자동 질문**(`presetKey`가 있는 필드)은 문구만 바꾼다: `label`, `description`, `required`, `hidden`, 그리고 `config`의 `placeholder`와 보기 `label`. `config`를 보낼 때는 받은 설정 전체를 문구만 고쳐 보낸다. 유형, `showWhen`, 보기의 수·순서·`group`·`hidden`·`showWhen`이 달라지면 `409 CONFLICT`다. 설정이 끈 질문(`presetActive: false`)에 `hidden: false`를 보내도 `409 CONFLICT`다.
 `config`를 보내면 그 유형의 설정 전체를 바꾼다(보기 목록도 전체). `answerType`을 바꾸고 `config`를 빼면 새 유형의 기본값이 된다. 선택형으로 바꿀 때는 `options`가 있어야 한다. 바뀐 뒤 다른 질문의 `showWhen`이 맞지 않으면 `400`이다. 잠금은 위와 같다. `200`은 신청서 상세다. 필드가 없으면 `404 RESOURCE_NOT_FOUND`다.

### `PUT /api/v1/operator/events/{eventId}/forms/{formId}/fields/order`

```json
{ "fieldIds": ["…", "…"] }
```

신청서의 모든 필드 id를 한 번씩, 새 순서로 보낸다. SYSTEM 필드와 꺼진 자동 질문도 포함한다. SYSTEM 필드도 자리를 옮길 수 있다. position은 0부터 다시 매긴다. 빠지거나 겹치거나 모르는 id는 `400`이고 필드는 `fieldIds`다. 새 순서에서 `showWhen`이 뒤를 가리키면 `400`이다. 잠금과 상관없이 된다. `200`은 신청서 상세다.

### `DELETE /api/v1/operator/events/{eventId}/forms/{formId}/fields/{fieldId}`

운영자가 직접 만든 CUSTOM 필드를 지운다. `204`이고 본문이 없다. SYSTEM 필드와 자동 질문 삭제는 `409 CONFLICT`다. 자동 질문은 `hidden`으로 끄거나 설정에서 뺀다. 다른 질문이나 보기의 `showWhen`이 가리키는 필드도 `409 CONFLICT`다. 신청이 들어온 신청서는 `409 FIELD_LOCKED`이고, 대신 `hidden: true`로 숨긴다. 없는 필드는 `404 RESOURCE_NOT_FOUND`다.

### `PUT /api/v1/operator/events/{eventId}/forms/{formId}/start-notice`

시작 안내를 쓰거나 지운다([#1374](https://github.com/BeomhyunPark/SCENE/issues/1374)). 본문은 `{ "startNotice": "회비 3만원\n신청은 1월 10일까지" }`이고, 권한·글자 규칙·길이·잠금·응답은 아래 `PUT …/completion-notice`와 같다(필드 이름만 `startNotice`). 공개 신청서 `GET`이 이 값을 싣는다. 참가자 홈에는 없어서 `updates.home`은 오르지 않는다.

### `PUT /api/v1/operator/events/{eventId}/forms/{formId}/completion-notice`

완료 안내를 쓰거나 지운다([#406](https://github.com/BeomhyunPark/SCENE/issues/406), DEC-070 Follow-up 2026-11-19). 유효한 `FORM_WRITE`가 필요하다. 그 행사의 신청서가 아니면, 권한보다 먼저 `404 RESOURCE_NOT_FOUND`다.

```json
{ "completionNotice": "참가비 3만원은 12월 31일까지 보내 주세요.\n신한 110-000-000000 (예금주 홍길동)\n문의: 010-0000-0000" }
```

- `completionNotice`만 받는다. 키가 꼭 있어야 하고 값은 문자열이나 `null`이다. 다른 키, 빠진 키, 다른 타입은 `400 VALIDATION_FAILED`(`errors[0].field`가 그 키)다.
- **글자 그대로의 텍스트다.** CRLF와 CR은 LF로 바꾸고, 앞뒤 공백·빈 줄은 자른다. 안의 줄바꿈·탭·HTML 태그·링크는 그대로 저장하고 그대로 돌려준다. 서버는 HTML을 해석하거나 지우지 않고, 화면도 HTML로 그리지 않는다(링크도 누르는 링크로 바꾸지 않는다).
- 자른 뒤 1000자(유니코드 코드 포인트)까지다. 넘거나, 줄바꿈·탭이 아닌 제어 문자가 있으면 `400 VALIDATION_FAILED`(`completionNotice`)다. 자른 뒤 비면 `null`로 저장한다(안내 없음).
- **잠기지 않는다.** `SUBMITTED` 신청이 있어도(`locked`가 `true`여도) 고칠 수 있다. 행사 상태와 신청 받기 여부와도 상관없다. 이미 신청한 사람은 다음에 읽을 때 새 문구를 본다(아래 참가자 홈).
- `200`은 신청서 상세다. `Idempotency-Key`는 읽지 않는다. audit은 남기지 않는다.

### `PUT /api/v1/operator/events/{eventId}/forms/{formId}/setup`

신청서 설정을 저장하고 자동 질문을 그에 맞춘다(DEC-070). 유효한 `FORM_WRITE`가 필요하다.

```json
{
  "gender": true,
  "middleGroup": true,
  "cell": true,
  "middleGroups": ["1중그룹", "2중그룹"],
  "cells": [],
  "attendance": { "partial": true, "worshipOnly": false, "mode": "RANGE" },
  "schedule": [
    { "breakfast": false, "lunch": false, "dinner": true, "worship": true },
    { "breakfast": true, "lunch": true, "dinner": false, "worship": false }
  ],
  "transport": {
    "groupBus": true, "worshipShuttle": false, "car": true, "publicTransit": true, "support": false,
    "partialByTime": true
  }
}
```

- `version`은 이 신청서의 질문을 만든 규칙이다(DEC-150). 처음 저장하면 `2`이고, 키가 없으면 `1`(그 전에 만든 신청서)이다. 신청 전인 신청서에 `"version": 2`를 보내면 지금 규칙으로 다시 만든다. 보내지 않거나 신청이 들어온 뒤면 저장된 값 그대로다.
- 모든 키가 필수이고 값은 boolean이다. 다만 `middleGroups`·`cells`(이름 목록)는 없어도 되고 없으면 빈 목록이다. `attendance.mode`와 `transport.partialByTime`도 없어도 된다(아래). 응답의 `setup`에는 늘 있다. 모르는 키나 다른 타입은 `400`이고 필드는 `setup`, `attendance`, `schedule`, `transport`, `middleGroups`, `cells` 중 해당 묶음이다. 응답의 `generatedFor`는 다시 보내도 무시한다. 예전 `newcomer` 스위치(같은 날 대체됨)는 보내도 무시하고 응답·저장에서 빠진다.
- 중그룹·셀과 새가족(DEC-070 Follow-up 2026-11-17 "새가족은 중그룹·셀 보기로", [#333](https://github.com/BeomhyunPark/SCENE/issues/333)).
  - `middleGroups`·`cells`는 문자열 배열이다. 앞뒤 공백을 자르고, 빈 항목은 빼고, 같은 이름은 한 번만 둔다. 이름은 50자, 목록은 49개까지이고 넘으면 `400`이다.
  - 스위치가 켜져 있고 목록이 있으면 그 질문은 `DROPDOWN`·필수이고 보기는 목록 순서다. 보기 id는 이름에서 계산한다(`opt_mg_<8자리>`, `opt_cell_<8자리>`). 같은 이름은 저장할 때마다 같은 id이고, 이름을 바꾸면 새 보기다. 목록이 없으면 지금까지처럼 `SHORT_TEXT`·선택(자유 입력)이다.
  - 첫 번째 목록 질문(중그룹, 중그룹 목록이 없으면 셀)의 마지막 보기로 `opt_newcomer`("새가족 (등반X)")가 생긴다. 운영자가 문구를 고칠 수 있고 판정은 id로 한다. 끄는 스위치는 없다.
  - 중그룹이 목록 질문이면 `CELL`은 `MIDDLE_GROUP ∈ {목록 보기 전부}`일 때만 보인다. 새가족은 셀을 묻지 않는다.
  - 신청이 들어온 신청서(`locked`)에서도 목록에 이름을 더하고 빼고 문구를 고칠 수 있다. 뺀 보기는 숨긴다. `CELL` 조건은 이전 보기 id를 그대로 두고 새 id만 더한다. 자유 입력 ↔ 목록 전환(목록을 처음 채우거나 다 비우기)과 중그룹 스위치를 켜고 끄는 것(셀 조건이 생기거나 없어짐)은 `409 FIELD_LOCKED`다. 목록은 접수 전에 정한다.
  - 중그룹·셀이 둘 다 꺼졌거나 둘 다 목록이 없으면 새가족을 알 수 없다(편성판 `newcomer`는 모두 `null`).
- 만들어지는 질문 중 장소를 말하는 문구는 행사 유형을 따른다(DEC-128). `RETREAT`와 유형 없는 행사는 "수련회장", `CAMP`는 "캠프장"이고, 나머지 유형은 장소를 빼고 묻는다: `ARRIVAL_SLOT` "언제부터 참석하나요?", `DEPARTURE_SLOT` "언제까지 참석하나요?", `ARRIVAL_AT` "언제부터 참석할 예정인가요?", `DEPARTURE_AT` "언제까지 참석할 예정인가요?", `opt_no_lodging` "숙박하지 않아요", `PARTIAL_NOTE` 설명 "중간에 나갔다가 다시 오거나 숙박하지 않는다면 적어 주세요.", `TRANSPORT_IN` "갈 때 어떻게 가세요?", `TRANSPORT_OUT` "올 때 어떻게 오세요?", `SHUTTLE_IN`·`SHUTTLE_OUT` 설명 "교회에서 출발하는 차량입니다. …"·"교회로 돌아오는 차량입니다. …". 질문 키·보기 id·조건·유형은 유형과 상관없이 같다. 아래 따옴표 문구는 수련회 기준이다. 문구 표는 `PresetWording.java`(서버)와 `presetWording.ts`(화면 예시·목업) 두 곳에 같게 있다.
- `roles`(참가자·교사 구분, DEC-143)는 **없어도 된다**: 저장된 값을 쓰고, 없으면 `false`다. 응답의 `setup.roles`에는 늘 있다. `true`면 `ROLE`("구분", `SINGLE_CHOICE`·`BUTTONS`·필수, 보기 `opt_participant` "참가자"·`opt_staff` "교사·스태프")이 생긴다. 자리는 신청서 맨 앞이고 또래(`COHORT`)는 참가자에게만 묻는다(`showWhen` = `ROLE ∈ {opt_participant}`). `version`이 없는 예전 설정은 전처럼 이름·전화·또래 뒤에 두고 또래를 모두에게 묻는다. 끄면 직접 만든 질문 중 `ROLE`을 가리키는 조건을 지운다(그 질문은 모두에게 다시 보인다). 신청이 들어온 신청서에서 그런 질문이 있는데 끄면 `409 FIELD_LOCKED`다.
- `newcomerOption`(boolean, DEC-145)은 **없어도 된다**: 없으면 `true`이고, `false`면 소속 목록에 `opt_newcomer`("새가족")를 붙이지 않는다. `false`일 때만 응답·저장에 있다.
- `middleGroupWord`·`cellWord`·`columns`(DEC-145, #1320)는 **없어도 된다**. 단위 이름은 20자까지, 비우면 `null`(중그룹·셀)이다. `columns`는 `{ key, label, kind, start }` 목록(1~6칸, 시각 `HH:mm` 순으로 저장)이다. 기본 키 `breakfast`·`lunch`·`dinner`·`worship`은 종류가 `BREAKFAST`·`LUNCH`·`DINNER`·`WORSHIP`로 정해져 있고 `label`이 `null`이면 기본 이름이다. 운영자 칸은 키 `c[a-z0-9]{1,11}`, 종류 `MEAL` 또는 `WORSHIP`, 이름 필수다. 없으면 기본 네 칸이다. `schedule`의 각 날은 칸 키만 쓸 수 있고 없는 키는 `false`다. 체크한 칸은 모두 합쳐 50개까지다. 틀리면 `400`이고 필드는 `columns`·`schedule`·`middleGroupWord`·`cellWord`다. 기본값과 같으면 응답·저장에 이 키들이 없다. 칸 보기 id는 `opt_d<일차>_<칸 키>`이고, 식수·편성판·일정표 칸의 `meal`은 운영자 식사 칸이면 `MEAL`이다.
- `attendance.noLodging`(통근자 숙박 제외, DEC-074 Follow-up 2026-11-17)은 **없어도 된다**: 저장된 값을 쓰고, 없으면 `false`다. 응답의 `setup.attendance.noLodging`에는 늘 있다. `true`이고 행사가 이틀 이상이며 `RANGE`이거나 참석 방식 질문이 없으면 `NO_LODGING`(`MULTI_CHOICE`, 보기 `opt_no_lodging` "수련회장에서 숙박하지 않아요" 하나, 선택, `minSelect` 0)이 `LODGING` 자리(도착·출발 뒤, `MEALS` 앞)에 생긴다. 참석 방식 질문이 있으면 `ATTENDANCE ∈ {opt_full, opt_partial}`일 때만 보인다. 답은 `{ "optionIds": ["opt_no_lodging"] }`이다. 신청이 들어온 뒤에도 켜고 끌 수 있다.
- `attendance.mode`는 부분 참석자가 참석 칸을 알리는 방식이다(DEC-074). `RANGE`(도착~출발만 받기)와 `SLOTS`(칸마다 고르기), `DAYS`(날짜만), `DAY_SLOTS`(날마다 칸 고르기) 중 하나이고 다른 값은 `400`이고 필드는 `attendance`다. **없어도 된다**: 저장된 설정이 있으면 그 방식을 그대로 쓰고(DEC-074 전에 저장돼 키가 없는 설정은 `SLOTS`), 설정이 처음이면 `RANGE`다. 응답의 `setup.attendance.mode`에는 늘 있다.
  - `RANGE`: 부분 참석이 켜져 있고 일정표에 칸이 있으면 `ARRIVAL_SLOT`("수련회장에 언제 도착하나요?")·`DEPARTURE_SLOT`("수련회장에서 언제 출발하나요?")이 생긴다. 둘 다 `SINGLE_CHOICE`·`LIST`·필수이고 `ATTENDANCE = opt_partial`일 때만 보인다. 보기는 일정표의 칸을 칸 순서(일차, 아침 → 점심 → 저녁 → 집회)로 펼친 것이고, 보기 id는 칸 id(`opt_d<일차>_<칸>`, `MEALS` 보기 id와 같다), 문구는 `1월 22일 (금) 저녁부터` / `1월 22일 (금) 저녁까지` 꼴이다. 도착 칸부터 출발 칸까지(둘 다 포함) 모든 칸에 참석한 것으로 센다. `ARRIVAL_AT`·`DEPARTURE_AT`(날짜·시각)과 `LODGING`은 만들지 않는다. 숙박은 구간에서 계산한다. `MEALS`는 집회만 참석이 켜져 있고 집회 칸이 있을 때만 생기고, 제목 "참석할 집회를 선택해주세요", `ATTENDANCE = opt_worship`일 때만 보이며, 식사 보기는 숨긴(`hidden: true`) 채 집회 보기만 보인다. `PARTIAL_NOTE` 설명은 "중간에 나갔다가 다시 오거나 수련회장에서 자지 않는다면 적어 주세요."다.
  - `SLOTS`: 지금까지와 같다(`ARRIVAL_AT`·`DEPARTURE_AT`·`LODGING`·`MEALS`). `MEALS` 설명 기본 문구는 "참석하는 일정에 포함되는 식사와 프로그램을 모두 선택해 주세요. ※ 식사는 실제 식사 여부와 관계없이 참석 일정에 포함된 경우 신청 인원에 반영됩니다."다.
  - `DAYS`(#1328): 부분 참석자는 `MEALS`에서 날짜(`opt_d<일차>`)만 고르고, 고른 날의 모든 칸에 참석한 것으로 센다. `DAY_SLOTS`(DEC-147): 같은 행사에서 날마다 참석할 칸(`opt_d<일차>_<칸>`)을 `MEALS`로 고르고, 고른 칸만 센다. 둘 다 `ARRIVAL_*`·`DEPARTURE_*`·`LODGING`이 없고 부분 참석자는 숙박 0박이며, `worshipOnly: true`와 함께 보내면 `400`이다.
  - 신청이 들어온 신청서(`locked`)에서 저장된 방식과 다른 `mode`를 보내면 `409 FIELD_LOCKED`이고 아무것도 저장하지 않는다. 같은 방식이거나 키를 빼면 저장된다.
- `transport`의 이동 보기(#324, DEC-070 Follow-up 2026-11-17 이동 수단 분기). `TRANSPORT_IN` 보기는 `opt_group`(단체 이동 차량), `opt_shuttle`(집회 차량), `opt_car`(자차 (직접 운전)), `opt_ride`(카풀 (다른 사람 차를 타요)), `opt_public`, `opt_support` 순서다. `opt_car`·`opt_ride`는 `car`로 같이 켜고 끈다. 동승 질문(`CARPOOL_*`)은 `opt_car`일 때만 묻는다. `TRANSPORT_OUT`은 가는 길이 `opt_car`면 묻지 않고, 카풀(`opt_ride`)로 온 사람에게는 묻는다. 오는 길 보기에도 `opt_ride`가 있다(DEC-150). `version`이 없는 예전 설정은 가는 길이 `opt_ride`여도 묻지 않고 오는 길 보기에 `opt_ride`가 없다.
  - 자차·대중교통 없이 단체 이동 차량이나 집회 차량만 받으면 마지막에 `opt_own`("따로 이동해요")이 붙는다. 단체 이동 차량만 받으면 그 차량을 탈 수 있는 사람에게만 이동 질문을 묻는다(질문의 `showWhen` = `opt_group`의 `showWhen`).
  - `partialByTime`(부분 참석자 차량을 도착·출발 시점에 맞춤)은 **없어도 된다**: 저장된 값을 쓰고, 저장된 값이 없으면(처음 저장, 또는 키가 생기기 전 설정) `false`다. 응답의 `setup.transport.partialByTime`에는 늘 있다.
  - `false`이거나 부분 참석이 꺼져 있거나 일정표에 칸이 없으면 지금까지와 같다: `opt_group`은 `ATTENDANCE ∈ {opt_full, opt_partial}`, `opt_shuttle`은 `ATTENDANCE ∈ {opt_partial, opt_worship}`(가는 길·오는 길 같음).
  - `true`이고 `RANGE`면: 가는 길 `opt_group` = `anyOf[ATTENDANCE ∈ {opt_full}, ARRIVAL_SLOT ∈ {첫 칸}]`, `opt_shuttle` = `anyOf[ATTENDANCE ∈ {opt_worship}, ARRIVAL_SLOT ∈ {집회 칸 전부}]`. 오는 길은 `DEPARTURE_SLOT`과 마지막 칸·집회 칸으로 같다. 그래서 중간에 오는 부분 참석자에게는 자차·카풀·대중교통·이동 지원만 보인다.
  - `true`이고 `SLOTS`면: `opt_group`만 바뀐다. 가는 길 `anyOf[ATTENDANCE ∈ {opt_full}, MEALS ∈ {첫 칸}]`, 오는 길 `anyOf[ATTENDANCE ∈ {opt_full}, MEALS ∈ {마지막 칸}]`. `opt_shuttle`은 위의 기본 조건 그대로다.
  - 이 조건은 일정표의 첫·마지막·집회 칸에 따라 정해진다. 신청이 들어온 신청서에서 `partialByTime`을 바꾸거나, 켜진 상태에서 부분 참석을 켜고 끄거나, 첫·마지막·집회 칸이 바뀌는 일정 변경은 조건이 바뀌므로 `409 FIELD_LOCKED`다. 보기 켜고 끄기(`publicTransit` 등)는 보기를 숨길 뿐이라 된다. 다만 단체 이동 차량·집회 차량만 남거나 다른 수단이 처음 더해지는 저장은 이동 질문의 조건이 바뀌므로(DEC-150) `409 FIELD_LOCKED`다.
- `schedule`은 행사 기간의 하루마다 한 항목이고 날짜순이다. 항목 수가 행사 일수와 다르면 `400`이고 필드는 `schedule`이다.
- 행사에 `startDate`·`endDate`가 없거나 기간이 10일을 넘으면 `400`이고 필드는 `eventPeriod`다.
- 서버는 이 설정과 행사 기간으로 질문을 만들어 저장된 질문과 맞춘다: 없는 질문은 추가하고, 더는 필요 없는 질문은 삭제하거나(신청이 없고, 운영자가 손대지 않았고, 다른 질문이 가리키지 않을 때) 숨기고 `presetActive: false`로 둔다. 운영자가 고친 문구와 순서는 유지한다.
- 신청이 들어온 신청서(`locked`)에서는 없어진 보기를 삭제하지 않고 숨긴다. 이미 있는 질문·보기의 `showWhen`이 바뀌는 설정은 `409 FIELD_LOCKED`이고 아무것도 저장하지 않는다.
- 직접 만든 질문의 조건이 이 설정으로 없어지는 질문·보기를 가리키면 `409 CONFLICT`다. 질문이 100개를 넘으면 `400`이고 필드는 `fields`다.

`200`은 신청서 상세다. `setup`에는 보낸 값과 `"generatedFor": { "startDate", "endDate" }`(질문을 만들 때 쓴 행사 기간)가 있다.

## 쓰던 신청서 옮기기

[DEC-175](../../docs/product/PRODUCT_DECISIONS.md), #1499. 운영자 세션 쿠키. `POST`는 CSRF가 필요하다. 저장하는 것이 없고, 화면이 확인을 받은 뒤 보통의 신청서 설정·질문 추가 요청으로 만든다. 감사 기록은 없다. 컨트롤러는 `event/form/importer/FormImportController`다.

### `GET /api/v1/operator/form-import`

```json
{ "available": true }
```

- 서버에 `ANTHROPIC_API_KEY`가 없으면 `false`이고, 화면은 "쓰던 구글 폼 옮기기"를 보이지 않는다. `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/form-import`

```json
{ "text": "이름 *\n처음 오셨나요? 네 / 아니오\n누구 소개로 오셨나요? ('네'라고 답한 분만)", "images": [] }
```

```json
{
  "notice": "",
  "questions": [
    { "number": 1, "label": "이름", "description": "", "type": "SHORT_TEXT", "required": true, "options": [], "allowOther": false,
      "use": "NAME", "transport": [], "when": null },
    { "number": 2, "label": "처음 오셨나요?", "description": "", "type": "YES_NO", "required": true, "options": [], "allowOther": false,
      "use": null, "transport": [], "when": null },
    { "number": 3, "label": "누구 소개로 오셨나요?", "description": "", "type": "SHORT_TEXT", "required": false, "options": [], "allowOther": false,
      "use": null, "transport": [], "when": { "question": 2, "answers": ["예"] } }
  ]
}
```

- `text` 0–10,000자, `images` 0–5장. 둘 중 하나는 있어야 한다. `images`의 모양과 검사는 [일정표 붙여넣기](#일정표-붙여넣기)와 같고, nginx도 이 주소에 같은 본문 크기와 대기 시간을 준다. 화면은 세로로 긴 캡처를 여러 장으로 잘라 보낸다.
- 질문은 앞에서 60개까지, 0개일 수 있다. `notice`는 신청서 위의 안내 글(1,000자까지)이다.
- `type`: `SHORT_TEXT`, `LONG_TEXT`, `SINGLE_CHOICE`, `MULTI_CHOICE`, `DROPDOWN`, `DATE`, `NUMBER`, `YES_NO`, 그리고 `PHONE`(전화번호 형식의 단답)과 `CONSENT`(동의 모양의 예/아니요).
- `use`: 앱이 원래 묻는 것과 같은 질문이면 `NAME`, `PHONE`, `COHORT`, `GENDER`, `UNIT`(소속), `ATTENDANCE`(참석 일정), `LODGING`(숙박), `TRANSPORT`(이동 방법), `CONSENT`(개인정보 동의), 아니면 `null`. `ATTENDANCE`·`LODGING`·`TRANSPORT`·`CONSENT`는 여러 질문에 붙을 수 있다. `transport`는 `GROUP_BUS`, `CAR`, `PUBLIC_TRANSIT` 중 자료에 나온 것.
- `when`: 앞 질문(`question`은 그 `number`)의 답이 `answers` 중 하나일 때만 묻는다. 예/아니요의 답은 `예`, `아니요`다.
- 모델의 답은 서버 코드가 한 번 더 본다. 보기 없는 선택형은 단답형으로, 네/아니오 둘뿐인 질문은 `YES_NO`로, "기타" 보기는 `allowOther`로 바꾼다. 앞 질문이나 그 보기에 없는 조건은 버리고 그 질문은 필수에서 뺀다. 답의 모양이 맞지 않는 `use`는 `null`이 된다.
- 밖으로 가는 것: 행사의 또래 질문 이름과 설명, 붙여 넣은 글, 캡처. 글의 전화번호·이메일은 `[연락처N]`으로 바꿔 보내고 결과에서 되돌린다. 캡처가 있으면 모델이 읽어 온 전화번호·이메일은 지운다. 행사 이름과 참가자 정보는 보내지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → `404`·`403 FORBIDDEN`(`FORM_WRITE`)·`409 EVENT_ENDED`·`409 EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`text`, `images`) → `429 AI_CREDITS_EXHAUSTED`·`429 AI_DAILY_LIMIT` → `502 AI_FAILED`.
- 하루 상한과 크레딧은 기능 `FORM_IMPORT`로 따로 센다. 로그에는 행사 id·모델·글자 수·캡처 수·질문 수·토큰 수·걸린 시간만 남는다.

## 기획서로 행사 만들기

[DEC-191](../../docs/product/PRODUCT_DECISIONS.md), #1526. 운영자 세션 쿠키와 CSRF가 필요하다. 행사가 생기기 전이라 주소가 공간에 있다. 저장하는 것이 없고, 화면이 확인을 받은 뒤 보통의 행사 생성·행사 개요·일정표 한꺼번에 넣기·준비 업무·신청서 요청으로 만든다. 감사 기록은 없다. 컨트롤러는 `event/planimport/EventPlanController`다. AI 키가 있는지는 [준비 업무 추천](#준비-업무-추천)의 `available`로 안다.

### `POST /api/v1/operator/spaces/{spaceId}/event-plan/stream`

```json
{ "text": "", "images": [{ "mediaType": "image/jpeg", "data": "<base64>" }] }
```

읽는 대로 `text/event-stream`으로 하나씩 보낸다. 끝은 `done`이다.

```text
event: info
data: {"name":"2026 전교인 여름캠프","eventType":"CAMP","startDate":"2026-08-06","days":3,"place":"푸른솔수양관","purpose":"","audience":"전교인 120명","budgetWon":9600000}

event: schedule
data: {"day":1,"startTime":"14:00","endTime":null,"title":"여는 예배","place":null,"note":"[이름3] 목사","category":"WORSHIP","page":2}

event: task
data: {"title":"버스 3대 예약","note":null,"daysBefore":42,"page":3}

event: question
data: {"count":1}

event: form
data: {"notice":"회비는 어른 6만 원이에요.","questions":[],"page":4}

event: done
data: {}
```

- `text` 0–30,000자, `images` 0–20장(기획서의 쪽, 모두 합쳐 15 MB). 둘 중 하나는 있어야 한다. 한 장의 모양과 검사는 [일정표 붙여넣기](#일정표-붙여넣기)와 같고, nginx도 이 주소에 같은 본문 크기와 대기 시간을 준다.
- 화면은 이름과 연락처를 기기에서 가리고 보낸다. 그림에는 검은 칸에 `이름1`·`연락처1`, 글에는 `[이름1]`·`[연락처1]`로 적는다. 서버는 원래 이름을 받지 않고, 결과의 자리표시를 화면이 되돌린다. 화면이 놓친 전화번호·이메일은 서버가 보내기 전 글과 모델의 답에서 지운다.
- `info`: `eventType`을 알 수 없으면 `OTHER`. `startDate`는 기획서에 없으면 `null`이고, 연도 없이 월일만 있으면 오늘부터 처음 오는 그 날짜다. `days`는 알 수 없으면 `0`. `budgetWon`은 없으면 `null`.
- `schedule`: 100개까지. `day`는 1부터. `startTime`이 적혀 있지 않거나 읽을 수 없으면 `null`이고 화면이 시각을 받는다. `endTime`이 시작보다 늦지 않으면 `null`.
- `task`: 60개까지. `daysBefore`는 첫날의 며칠 전인지, 행사 뒤면 음수, 날짜가 없으면 `null`.
- `question`: 신청서 질문을 읽는 동안 지금까지 읽은 수만 보낸다. 질문은 모두 본 뒤 `form`으로 한꺼번에 온다. 모양과 검사는 [쓰던 신청서 옮기기](#쓰던-신청서-옮기기)와 같다. 기획서에 신청서 내용이 없으면 `form`이 오지 않는다.
- `page`: 그 내용이 적힌 쪽(`images`의 차례), 알 수 없으면 `null`.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 행사 생성과 같은 `404`·`403 NOT_A_MEMBER`·`403 FORBIDDEN`·`409 PLAN_LIMIT_REACHED` → `400 VALIDATION_FAILED`(`text`, `images`) → `429 AI_CREDITS_EXHAUSTED`·`429 AI_DAILY_LIMIT`(`scope`: `SPACE`) → `502 AI_FAILED`. 첫 항목을 보낸 뒤의 실패는 `failed` 이벤트(`{"code":"AI_FAILED"}`)다.
- 하루 상한은 공간만 센다. 크레딧은 기능 `EVENT_PLAN`, 행사 없이 기록한다(`ai_usage.event_id`가 `NULL`). 남은 크레딧은 [AI 사용 내역](#get-apiv1operatorai-usage)의 `balance`로 읽는다. 로그에는 공간 id·모델·글자 수·쪽 수·바이트·항목 수·토큰 수·걸린 시간만 남는다.

## 신청 읽기

컨트롤러는 `event/application/OperatorApplicationController`다(참가 현황 표는 `ApplicationTableController`). 읽기는 신청서와 같다. `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. [신청 집계](#get-apiv1operatoreventseventidapplicationssummary)도 같다. 신청자 CSV만 `DATA_EXPORT`다(아래). `APPLICATION_READ`는 보지 않는다. `sort` 허용 필드는 없다. 순서는 신청 id다.

`status` 쿼리는 `SUBMITTED`, `SUPERSEDED`, `WITHDRAWN`만 받는다. 다른 값은 `400`이고 필드는 `status`다. 아는 값이어도 목록을 거르지 않는다. 순서는 `submittedAt`, 그다음 신청 id다.

### `GET /api/v1/operator/events/{eventId}/applications`

항목은 `{ "applicationId", "formId", "status", "submittedAt", "name" }`다. `name`은 신청서 SYSTEM `NAME` 필드 답변의 `value.text`다. 그 답변이 없으면 `null`이다. 전화와 CUSTOM 답변은 목록에 없고 한 건 조회에서만 읽는다.

### `GET /api/v1/operator/events/{eventId}/applications/{applicationId}`

그 행사에 신청이 없으면, 권한보다 먼저 `404 RESOURCE_NOT_FOUND`다.

권한은 목록·표와 같다(`EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`). **전화 답은 참가 현황 표와 같은 기준**이다(#332, DEC-054 Follow-up).

- 전화 질문(SYSTEM `PHONE`, `format: PHONE`인 글 질문)의 답에는 `contact: true`가 붙는다.
- effective `PARTICIPANT_CONTACT_READ`가 없으면 그 답의 `value`는 `null`이고 최상위 `contactVisible`은 `false`다. 답 항목은 남기므로 화면은 그 자리에 "연락처 권한이 있는 운영자만 볼 수 있어요"를 보인다. 행사 역할 없는 공간 `OWNER`·`ADMIN`도 마찬가지다.
- 권한이 있고 전화 답이 하나라도 값과 함께 나가면 audit `APPLICANT_CONTACTS_VIEWED` 한 줄을 남긴다. detail은 `{ "count": 1, "applicationId" }`다. 번호·이름은 없다. 표와 같은 action이고, `CONTACT_VIEW` privacy log가 생기면 함께 옮긴다.
- 체크인 명단의 끝 4자리(DEC-071)와 CSV(`DATA_EXPORT`)는 이 규칙과 상관없다.

`200`

```json
{
  "applicationId": "…",
  "formId": "…",
  "status": "SUBMITTED",
  "submittedAt": "2026-10-15T00:00:00Z",
  "contactVisible": true,
  "answers": [
    {
      "fieldId": "…",
      "kind": "SYSTEM",
      "systemKey": "NAME",
      "label": "이름",
      "position": 0,
      "answerType": "SHORT_TEXT",
      "hidden": false,
      "config": { "maxLength": 200, "format": "NONE", "placeholder": null },
      "value": { "text": "김" },
      "contact": false
    }
  ]
}
```

`operation`은 운영 정보다(#335, DEC-075). 참가 현황 표의 `rows[].operation`과 같다. `answers`는 바뀌지 않는 원본이다.

`answers`는 필드 position 순이다. 받은 답만 있고, 답이 없는 질문은 빠진다. `answerType`·`hidden`·`config`는 그 질문의 **현재** 값이다(운영자 신청서 상세의 필드와 같은 모양). 화면은 이것으로 선택형 답의 `optionId`를 지금 보기 문구로 바꾸고, 숨긴 질문(`hidden: true`)과 숨긴 보기(`config.options[].hidden: true`)에 "(숨김)"을 붙인다(DEC-068 §6). `value` 모양은 DEC-068 §1을 따른다.

한 건 조회와 참가 현황 표의 행에는 `revision`(1부터)과 `participantId`가 있다. `SUPERSEDED` 신청도 한 건 조회로 읽는다(변경 전 답). 연락처 규칙(`PARTICIPANT_CONTACT_READ`가 없으면 전화 답의 `value`가 `null`)과 audit도 지금 신청과 같다(#437).

참가 현황 표의 행에는 `revisedBy`도 있다(#437). 지금 revision을 누가 저장했는지이고 참가자가 첫 신청을 냈으면(`revision` 1) `null`, 참가자가 고쳤으면 `PARTICIPANT`, 운영자가 고쳤으면 `OPERATOR`다. `addedByOperator`는 그 참가자의 첫 revision을 운영자가 저장했으면(직접 추가, [DEC-088](../../docs/product/PRODUCT_DECISIONS.md) §3) 고친 뒤에도 `true`다. 화면은 `revision`이 1보다 크면 "수정됨", `addedByOperator`면 "직접 추가"를 함께 그린다(#699). 그 행의 `submittedAt`은 마지막 수정 시각이다.

`seenRevision`은 읽는 운영자 자신이 신청 한 건 조회(`GET …/applications/{applicationId}`)로 열어 본 그 참가자의 가장 높은 revision이고, 연 적이 없으면 `0`이다(#844). 한 건 조회가 열 때마다 기록하며 낮은 revision을 열어도 내려가지 않는다. 화면은 `revision > 1`이고 `revision > seenRevision`일 때만 "수정됨"을 그리고 "수정" 열의 거르기·세기·정렬도 같은 기준이다. 운영자마다 따로이고, 행사 데이터가 아닌 읽음 표시라 끝난·보관된 행사에서도 기록하며(#802 쓰기 제한 밖) 감사 기록과 내보내기(CSV)에 넣지 않는다.

한 건 조회의 `previousSeenRevision`은 이번 조회가 기록되기 **전**에 읽는 운영자가 그 참가자의 신청을 열어 본 가장 높은 revision이고, 연 적이 없으면 `0`이다(#859). 이번 조회가 이미 `seenRevision`을 올렸으므로 같은 신청을 다시 열면 지금 revision이 온다. 같은 운영자가 같은 참가자를 동시에 두 번 열면 트랜잭션 잠금으로 차례대로 기록해 앞선 조회만 이전 값을 받는다. 화면은 지금(마지막) revision을 열었고 `revision > max(previousSeenRevision, 1)`일 때만 그 사이 revision들의 `changes`를 모아 `max(previousSeenRevision, 1)`번째 → 지금의 누적 차이로 바뀐 질문을 강조한다. 값은 두 revision의 한 건 조회에서 읽으므로 연락처 규칙(`contactVisible`)이 그대로 적용되고, 볼 수 없는 연락처는 강조하지 않는다.

한 건 조회의 `withdrawal`은 그 신청이 참가자의 마지막 revision이고 `WITHDRAWN`일 때 `{ "withdrawnAt", "withdrawnBy", "withdrawnByDisplayName", "reason", "reapplyBlocked" }`이고, 아니면 `null`이다([신청 취소와 되돌리기](#신청-취소와-되돌리기)). `reason`은 운영자 화면에만 보인다.

### `GET /api/v1/operator/events/{eventId}/applications/{applicationId}/revisions`

그 신청의 참가자가 낸 모든 revision이다. 권한은 한 건 조회와 같다. 최신이 먼저다. 신청자 알림(I3)과 변경 전후 화면이 읽는다.

```json
{
  "items": [
    {
      "applicationId": "…",
      "revision": 2,
      "status": "SUBMITTED",
      "submittedAt": "2026-12-17T00:00:00Z",
      "revisedBy": "PARTICIPANT",
      "revisedByUserId": null,
      "revisedByDisplayName": null,
      "changes": [
        { "key": "NAME", "fieldId": "…", "label": "이름" },
        { "key": "FIELD", "fieldId": "…", "label": "참석 일정" }
      ]
    },
    { "applicationId": "…", "revision": 1, "status": "SUPERSEDED", "submittedAt": "…", "revisedBy": null, "revisedByUserId": null, "revisedByDisplayName": null, "changes": [] }
  ]
}
```

`revisedBy`는 첫 신청이면 `null`, 참가자가 고쳤으면 `PARTICIPANT`, 운영자가 고쳤으면 `OPERATOR`다. 운영자가 직접 추가한 첫 revision도 `OPERATOR`다(DEC-088 §3). `revisedByDisplayName`은 `OPERATOR`일 때 그 운영자의 표시 이름이다(탈퇴 등으로 없으면 `null`). `changes`는 바뀐 질문을 그 revision을 저장할 때의 질문 제목으로 담는다. 이름이 바뀌었으면 `key: NAME`이다. 답 값은 없다. 변경 전후 값은 각 `applicationId`의 한 건 조회로 읽는다(연락처 규칙도 그대로). 신청 상세 화면은 revision을 펼칠 때 그 revision과 바로 앞 revision을 한 건씩 읽어 `changes`의 질문만 비교한다(#437).

### `POST /api/v1/operator/events/{eventId}/participants/{participantId}/delete`

참가자 삭제(#1394, DEC-155 §5). 한 사람이 교회에 삭제를 요청했을 때 그 사람과 이 행사의 모든 기록을 지운다. [참가자 개인정보 삭제](#참가자-개인정보-삭제)와 같은 사람만 쓴다: 넘김이 끝나지 않은 행사 `OWNER`, 또는 조직 대표. 그 밖에는 `403 FORBIDDEN`, 그 행사의 참가자가 아니거나 이미 지웠으면 `404 RESOURCE_NOT_FOUND`. 본문 없이 `204`. CSRF 머리말이 필요하다.

- 한 transaction에서 신청·답변·처리 기록·체크인·귀가·조·방·차량·회비·설문·푸시 구독·세션·접근 기록, 그 사람을 대상으로 한 알림, 명단 시트에서 그 사람 줄의 칸을 지운다. 공개한 편성은 id만 들고 있어 그 사람이 빠져 보인다.
- audit `PARTICIPANT_DELETED` — details `{ "participantId", "rows", "sheetCells" }`. 이름·전화번호는 없다. 되돌릴 수 없다.

### `PUT /api/v1/operator/events/{eventId}/participants/{participantId}/sign-in`

"생년월일로 들어오게 하기"([DEC-121](../../docs/product/PRODUCT_DECISIONS.md) §8). 운영자가 본인에게 들은 생년월일을 넣는다. CSRF가 필요하다. effective `PARTICIPANT_WRITE`가 필요하다.

```json
{ "birthDate": "20050315" }
```

`birthDate` 하나만 받는다. 8자리 숫자 `YYYYMMDD`이고 실제 날짜, 1900-01-01 이후, 오늘 이전이어야 한다. 아니면 `400 VALIDATION_FAILED`(`errors[0].field` = `birthDate`). 판정은 404(행사·참가자) → 403 → 400 → 409 `EVENT_ENDED`·`EVENT_ARCHIVED`(끝나거나 보관된 행사, `EventWriteGuard`)다.

`204`. 같은 transaction에서 생년월일 해시를 바꾸고, 카카오 연결(`kakao_user_id`)을 지우고, 그 참가자의 세션을 모두 지운다. 그 전화의 잠금도 푼다. audit `PARTICIPANT_SIGN_IN_RESET`(detail `{ "participantId", "kakaoUnlinked" }`)을 남긴다. 생년월일은 audit·로그·응답에 없다. 참가자는 이름·전화번호·이 생년월일로 들어온다.

### `PUT /api/v1/operator/events/{eventId}/applications/{applicationId}/operation`

운영 정보 저장(#335, DEC-075). 1차는 운영 메모 하나다. **참가자가 낸 답(`answers`)은 바꾸지 않는다.** CSRF가 필요하고 `Idempotency-Key`는 읽지 않는다.

```json
{ "memo": "토요일 저녁 잠시 외출 후 복귀", "expectedVersion": 0 }
```

- 순서는 404 → 403 → 400 → 409 상태 → 409 version이다.
- 행사·신청이 없으면 `404 RESOURCE_NOT_FOUND`.
- 쓰기는 effective `PARTICIPANT_WRITE`다(행사 OWNER·MANAGER 기본, STAFF는 개인별 GRANT). 공간 `OWNER`·`ADMIN`이라는 것만으로는 못 쓴다. 아니면 `403 FORBIDDEN`.
- `memo`는 문자열, 0~2,000자(잠정)다. 빈 글은 메모를 지운다. 없거나 길면 `400 VALIDATION_FAILED`(필드 `memo`). `expectedVersion`은 0 이상의 정수다(필드 `expectedVersion`). 처음 저장은 `0`이다.
- `ARCHIVED` 행사는 `409 EVENT_ARCHIVED`다. `DRAFT`·`ACTIVE`·`ENDED`에서 쓴다(ENDED는 기록 정정, DEC-051). 신청이 `SUBMITTED`가 아니면 `409 INVALID_STATE_TRANSITION`이고 확장 필드 `applicationStatus`가 붙는다.
- 저장된 version이 다르면 `409 CONCURRENT_MODIFICATION`이고 확장 필드 `version`이 지금 version이다.

`200`

```json
{ "memo": "토요일 저녁 잠시 외출 후 복귀", "version": 1, "updatedAt": "2026-12-20T03:00:00Z", "updatedByDisplayName": "김운영" }
```

저장마다 audit `APPLICATION_OPERATION_UPDATED` 한 줄을 남기고 details는 `{ "applicationId", "version", "fields": ["memo"] }`다. 메모 본문은 audit·로그·오류 응답에 넣지 않는다. 누가 언제 고쳤는지는 응답의 `updatedAt`·`updatedByDisplayName`과 audit 행으로 남는다. 참가자 경로(`/api/v1/participant/**`)와 CSV에는 운영 정보가 없다.

### 신청 취소와 되돌리기

운영자가 신청을 취소(`WITHDRAWN`)하고 되돌린다([DEC-084](../../docs/product/PRODUCT_DECISIONS.md)). 컨트롤러는 `ApplicationWithdrawalController`, 서비스는 `ApplicationWithdrawalService`다. 둘 다 CSRF가 필요하고 `Idempotency-Key`는 읽지 않는다(다시 보내도 `ALREADY_…`로 끝난다).

- 권한은 effective `PARTICIPANT_WRITE`다(운영 메모·생년월일로 들어오게 하기와 같다). 조 배정을 지우지만 `GROUP_WRITE`는 보지 않는다.
- 판정 순서는 404(행사·신청) → 403 → 400 → 409 행사 상태 → 409 신청 상태다.
- 행사가 `DRAFT`·`ACTIVE`일 때만 된다. `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`다.
- 경로의 `applicationId`가 기대값이다. 그 사이 참가자가 고쳐 그 행이 `SUPERSEDED`가 됐으면 `409 CONCURRENT_MODIFICATION`이고 확장 필드 `applicationId`·`status`·`revision`이 그 참가자의 지금(마지막) revision이다.

#### `POST /api/v1/operator/events/{eventId}/applications/{applicationId}/withdraw`

```json
{ "reason": "가족 사정으로 못 와요", "blockReapply": false }
```

본문은 없어도 된다. `reason`은 선택이고 앞뒤 공백을 자른 뒤 200자까지다(빈 글은 없음). 문자열이 아니거나 길면 `400 VALIDATION_FAILED`(필드 `reason`). `blockReapply`는 선택 불리언이다(기본 `false`, 필드 `blockReapply`).

같은 transaction에서:

1. 참가자의 지금 `SUBMITTED` 행을 `WITHDRAWN`으로 바꾼다. 새 revision은 없다. 답·이전 revision·운영 메모는 그대로다.
2. 작업본 조 배정 행을 지우고 `group_assignment_logs`에 cause `WITHDRAWN`을 남긴다. `boardVersion`이 오르고, 조장이었으면 그 조의 `version`도 오른다. 공개본은 그대로이고 읽을 때 빠진다. 그 사람이 가장 최근 공개본에 있었으면 참가자 갱신 값 `updates.group`(DEC-080 §4)이 오른다(다른 조원의 조장 이름·명단이 바뀌므로). 숙소도 같다: 작업본 방 배정 행을 지우고 `room_assignment_logs`에 `WITHDRAWN`을 남기며 숙소 `boardVersion`이 오르고, 가장 최근 숙소 공개본에 있었으면 `updates.rooms`가 오른다([숙소](#숙소), #457). 되돌려도 방은 돌아오지 않는다.
3. 그 참가자의 세션을 모두 지운다.
4. `blockReapply: true`면 카카오 연결과 생년월일 해시를 지운다(같은 카카오로도, 같은 전화·생년월일로도 재신청해 돌아오지 못한다, DEC-121 §7).
5. `application_status_logs`에 `WITHDRAWN`(사유, 처리자, 시각, `block_reapply`)을 남긴다.
6. 도착 체크인이 `CHECKED_IN`이면 함께 취소한다([#915](https://github.com/BeomhyunPark/SCENE/issues/915), DEC-084·DEC-071 Follow-up 2026-12-10). [체크인 취소](#post-apiv1operatoreventseventidcheck-inscheckinidcancel)와 같은 기록이다: `checkins` `CANCELLED`, `checkin_logs` `CANCELLED`, audit `CHECKIN_CANCELLED`(detail `checkInId`, `participantId`, `method: null`, `reason`). 처리자는 취소한 운영자, 사유는 고정 문장 `신청 취소로 함께 취소`(신청 취소 사유는 옮기지 않는다), 키는 서버가 만든 `withdraw:<uuid>`다. 행사 상태는 이 취소의 판정(`DRAFT`·`ACTIVE`)을 따르고 체크인 경로의 상태 표를 거치지 않는다. 새 `checkin_logs` 행이 운영자 갱신 값 `checkIns`와 참가자 갱신 값 `checkIn`을 올린다.
7. audit `APPLICATION_WITHDRAWN`, detail `{ "applicationId", "participantId", "groupRemoved", "reasonGiven", "blockReapply" }`. **사유 본문은 audit·로그·오류 본문에 없다.**

`200`

```json
{
  "result": "WITHDRAWN",
  "applicationId": "…",
  "participantId": "…",
  "withdrawal": { "withdrawnAt": "…", "withdrawnBy": "OPERATOR", "withdrawnByDisplayName": "김운영", "reason": "가족 사정으로 못 와요", "reapplyBlocked": false },
  "removedGroup": { "groupId": "…", "name": "1조", "leader": true },
  "checkedInAt": "2027-01-22T09:10:00Z"
}
```

- 이미 취소된 행이면 `result: ALREADY_WITHDRAWN`이고 아무것도 더하지 않는다(`removedGroup`은 `null`, `withdrawal`은 그때의 기록).
- `removedGroup`은 이 요청이 지운 배정이다. 미배정이었으면 `null`이다.
- `checkedInAt`은 이 요청이 함께 취소한 도착 체크인 시각이다(#915). 체크인하지 않았거나 `ALREADY_WITHDRAWN`이면 `null`이다. 참가 현황 표의 `withdrawn[].checkedInAt`은 지금 살아 있는 체크인이라 운영자 취소 뒤에는 `null`이다.
- `withdrawal.withdrawnBy`는 처리자 종류 `OPERATOR`·`PARTICIPANT`다(참가자가 [직접 취소](#post-apiv1participantapplicationwithdraw)했으면 `PARTICIPANT`이고 `withdrawnByDisplayName`은 `null`). 이력 테이블 전에 저장된 취소는 `null`이다.

취소된 사람은 `SUBMITTED`만 읽는 모든 곳에서 바로 빠진다: 신청 집계(식수·숙박·이동), 조 편성판의 활성 명단·미배정 수(편성판 `withdrawn[]`에 "이전 조"와 함께 나온다), 공개본 조회·참가자 내 조·조장 이름, 체크인 현황·명단·QR·수동 체크인(`409 INVALID_STATE_TRANSITION`, `reason: APPLICATION_NOT_SUBMITTED`), CSV, 참가 현황 표의 `rows`(따로 `withdrawn[]`), 참가자 들어오기(`401 PARTICIPANT_LOGIN_FAILED`), 남은 참가자 쿠키(`401 AUTHENTICATION_REQUIRED`). 이 일치는 `ApplicationWithdrawalHttpIT`가 묶는다.

#### `POST /api/v1/operator/events/{eventId}/applications/{applicationId}/restore`

본문은 없다. 그 참가자의 **마지막 revision이 `WITHDRAWN`인 행**만 되돌린다. 같은 행을 `SUBMITTED`로 바꾸고 `application_status_logs`에 `RESTORED`, audit `APPLICATION_RESTORED`(`{ "applicationId", "participantId" }`)를 남긴다. 부분 유일 색인에 걸리면(같은 참가자의 다른 `SUBMITTED`) `409 CONFLICT`다.

`200`

```json
{
  "result": "RESTORED",
  "applicationId": "…",
  "participantId": "…",
  "previousGroup": { "groupId": "…", "name": "1조" },
  "reapplyBlocked": false,
  "checkedInAt": null
}
```

- 이미 `SUBMITTED`면 `result: ALREADY_SUBMITTED`이고 다른 값은 `null`·`false`다.
- **조 배정은 돌아오지 않는다**(DEC-044). 되돌린 사람은 미배정이다. `previousGroup`은 마지막 취소 때의 조이고, 그 조가 지워졌으면 `null`이다. 참고로만 보여 준다.
- 공개본도 마찬가지다. 공개본을 읽는 모든 곳(운영자 조·방 공개본, 참가자 내 조·조장 이름·조원·조원 상세, 참가자 숙소, 데스크 방 안내, 편성판의 공개 비교와 공개 알림, `LEADERS` 대상 판정)은 그 공개 뒤에 신청이 취소된 사람(`application_status_logs` `WITHDRAWN`, 공개 시각 이후)을 스냅샷에서 뺀다. 취소 때 작업본 배정이 없었어도 같다. 되돌린 사람과 다시 신청한 사람은 다음 공개 전까지 공개본의 `unassigned`이고 내 조·숙소는 `UNASSIGNED`, 조장이 아니다. 되돌리기와 다시 신청은 공개본이 있는 참가자 갱신 값 `groups`·`rooms`를 올린다(#805).
- **체크인은 돌아오지 않는다**(#915). 취소 때 함께 취소됐으므로 되돌린 사람은 미도착이고(`checkedInAt`은 `null`), 다시 도착하면 데스크가 다시 체크인한다(같은 `checkInId`가 다시 `CHECKED_IN`). 그때까지 내 조·숙소는 `BEFORE_CHECK_IN`이다(DEC-110).
- 세션은 돌아오지 않는다. 참가자는 카카오(또는 이름·전화번호·생년월일)로 다시 들어온다. `reapplyBlocked`가 `true`면 카카오 연결과 생년월일이 지워졌으므로 [생년월일로 들어오게 하기](#put-apiv1operatoreventseventidparticipantsparticipantidsign-in)를 해 줘야 들어온다.

#### 운영자 알림이 붙을 자리 (I3)

취소·되돌리기·재신청 복귀는 모두 `ApplicationStatusChanges.record(...)`를 지난다. 이곳이 `application_status_logs` 한 행과 Spring 이벤트 `ApplicationStatusChanged`(`spaceId`, `eventId`, `participantId`, `applicationId`, `action` `WITHDRAWN`/`RESTORED`, `actorKind` `OPERATOR`/`PARTICIPANT`, `actorUserId`, `at`)를 같은 transaction에서 낸다. 아직 받는 곳은 없다. I3는 이 이벤트로 `APPLICATION_CANCELLED`·`APPLICATION_RESTORED` 알림 행을 만든다(사유는 넣지 않는다, 처리한 운영자 본인은 빼고).

### 운영자의 신청 고치기·직접 추가

운영자가 참가자 대신 신청 답을 고치고(신청·수정이 닫힌 뒤 포함), 참가자를 직접 추가한다([DEC-088](../../docs/product/PRODUCT_DECISIONS.md), A12 #462, #339). 저장은 참가자 수정(A4)과 같은 revision이고 `revised_by: OPERATOR`·`revised_by_user_id`가 남는다. 그래서 집계·편성판·CSV·참가 현황 표·식수 현황·도착 명단·숙소 배정판·조장 보기가 고친 값을 그대로 쓴다. 컨트롤러는 `OperatorApplicationEditController`, 서비스는 `OperatorApplicationEditService`다. 둘 다 CSRF가 필요하고 `Idempotency-Key`는 읽지 않는다. 권한은 effective `PARTICIPANT_WRITE`다.

**운영자 검사**(두 경로 공통, `AnswerEvaluator.evaluateForOperator`): 답 모양·보기·글자 수·조건 다시 계산·도착≤출발(DEC-074)은 참가자와 같다. 다른 점은 (1) 필수는 이름·전화번호만 지킨다, (2) 신청 받기·수정 받기 스위치를 읽지 않는다, (3) 동의 질문(`YES_NO`, `style: CONSENT`)과 숨긴 질문은 보낸 값을 버리고 이전 답을 그대로 옮긴다(직접 추가는 비워 둔다)이다. 답이 틀리면 `400 APPLICATION_VALIDATION_FAILED`.

#### `PUT /api/v1/operator/events/{eventId}/applications/{applicationId}/answers`

```json
{
  "expectedRevision": 2,
  "answers": [
    { "fieldId": "…", "text": "김참가" },
    { "fieldId": "…", "text": "010-1234-5678" },
    { "fieldId": "…", "value": { "optionId": "opt_partial" } }
  ]
}
```

- 질문 전부를 보낸다(참가자 수정과 같다). 보내지 않은 보이는 질문은 답이 지워진다.
- 판정 순서: 404(행사·신청) → 403 → 400(`expectedRevision`: 1 이상 정수) → 409 행사 상태 → 409 신청 상태·revision → 400 답 → 409 전화번호.
- 행사가 `DRAFT`·`ACTIVE`·`ENDED`일 때 된다(ENDED는 기록 정정). `ARCHIVED`는 `409 EVENT_ARCHIVED`.
- 경로의 `applicationId`가 참가자의 지금 `SUBMITTED` 신청이 아니거나 `expectedRevision`이 지금 revision과 다르면 `409 CONCURRENT_MODIFICATION`(확장 필드 `applicationId`·`status`·`revision` = 지금 마지막 revision). 마지막 revision이 `WITHDRAWN`이면 `409 INVALID_STATE_TRANSITION`(`applicationStatus: WITHDRAWN`) — 먼저 되돌린다.
- 전화번호를 바꿀 수 있다. 고친 뒤의 전화번호 + 이름이 같은 행사의 다른 참가자와 같으면 `409 APPLICATION_ALREADY_EXISTS`(같은 전화에 이름이 다르면 된다, DEC-130). 바꿔도 세션·카카오 연결·생년월일·잠금은 그대로다. 이름을 바꾸면 참가자 이름도 바뀐다.
- effective `PARTICIPANT_CONTACT_READ`가 없는 운영자(연락처 보기를 뺀 Manager 등)가 보내면 연락처 답(시스템 `PHONE`, `format: PHONE`인 글 질문)은 보낸 값을 버리고 저장된 값을 그대로 둔다(#662). 보내지 않아도 된다. 다른 답은 고쳐진다. 보지 못한 번호를 덮어써 참가자가 못 들어오는 일을 막는다.
- 바뀐 것이 없으면 revision을 만들지 않고 `revised: false`로 지금 신청을 돌려준다(audit·알림 없음).

`200`

```json
{ "applicationId": "…", "participantId": "…", "revision": 3, "revised": true }
```

같은 transaction에서:
- audit `APPLICATION_REVISED_BY_OPERATOR` — details `{ "applicationId", "previousApplicationId", "participantId", "revision", "fieldIds": ["…"] }`. 답 값·이름·전화번호는 없다.
- 그 참가자에게 알림 `APPLICATION_UPDATED_BY_OPERATOR`(대상 `APPLICATION` = 새 `applicationId`, 제목 "운영자가 신청 내역을 수정했어요", 본문 = 바뀐 질문 제목을 ", "로 이은 것).
- `PARTICIPANT_READ`를 가진 **다른** 운영자에게 `APPLICATION_REVISED`(제목 "{고친 운영자 표시 이름}님이 OO님의 신청 내역을 수정했어요", 이름을 못 찾으면 "운영자님이…", 본문 = 바뀐 질문 제목). 고친 운영자 자신은 받지 않는다.
- 이전 revision을 가리키던 알림(참가자·운영자 모두)은 새 `applicationId`로 옮긴 뒤 합친다(I3과 같다).
- 조 배정·방 배정·체크인은 그대로, 운영 메모는 새 행으로 옮긴다.

#### `POST /api/v1/operator/events/{eventId}/applications`

참가자 직접 추가(현장 등록 포함).

```json
{
  "formId": "…",
  "answers": [
    { "fieldId": "…", "text": "김현장" },
    { "fieldId": "…", "text": "010-2222-3333" }
  ]
}
```

- 판정 순서: 404(행사) → 403 → 404 `FORM_NOT_FOUND`(그 행사의 신청서가 아님, `formId` 없음·형식 틀림은 `400 VALIDATION_FAILED` 필드 `formId`) → 409 행사 상태 → 400 답 → 409 전화번호.
- 행사가 `DRAFT`·`ACTIVE`일 때 된다. `ENDED`는 `409 EVENT_ENDED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`. 신청서가 닫혀 있어도 된다.
- 그 전화번호 + 이름의 참가자가 이미 있으면 `409 APPLICATION_ALREADY_EXISTS`(같은 전화에 이름이 다르면 새 참가자다, DEC-130)이고 확장 필드 `applicationId`·`status`가 그 참가자의 마지막 신청이다. 취소된 사람(`status: WITHDRAWN`)은 취소 목록에서 되돌린 뒤 고친다(DEC-084). 새 참가자를 만들지 않는다.

`201`, `Cache-Control: no-store`

```json
{ "applicationId": "…", "participantId": "…", "revision": 1 }
```

- 본문에 `birthDate`(선택, 8자리 `YYYYMMDD`, [생년월일로 들어오게 하기](#put-apiv1operatoreventseventidparticipantsparticipantidsign-in)와 같은 검사)를 함께 보낼 수 있다(DEC-121 §8). 넣으면 해시만 저장하고 그 사람은 이름·전화번호·생년월일로 들어온다. 비우면 들어올 수 없고 나중에 생년월일로 들어오게 하기로 넣는다. 세션은 만들지 않는다. 임시 번호(`temporaryPin`)는 없앴다.
- 첫 revision은 `revision: 1`, `revisedBy: OPERATOR`, `revisedByUserId` = 추가한 운영자, `changes: []`다(V28).
- audit `PARTICIPANT_ADDED` — details `{ "participantId", "applicationId" }`.
- `PARTICIPANT_READ`를 가진 다른 운영자에게 알림 `APPLICATION_ADDED`(제목 "OO님을 운영자가 직접 추가했어요"). 참가자 알림은 없다.

### `POST /api/v1/operator/events/{eventId}/applications/export`

신청자 명단을 암호 걸린 엑셀 파일(.xlsx)로 내려받는다(#233, #1406). 본문은 `{ "purpose": "방 배정", "password": "…" }`이다. 용도는 1~100자, 암호는 6~64자이고 어기면 `400 VALIDATION_FAILED`다. CSRF가 필요하다. `Idempotency-Key`는 읽지 않는다. 컨트롤러는 같은 `OperatorApplicationController`이고 서비스는 `ApplicationExportService`다.

권한은 그 행사의 effective `DATA_EXPORT`다(DEC-054). 행사 `OWNER`·`MANAGER`는 기본으로 갖고(DEC-079 Follow-up 2026-11-20), `STAFF`는 개인별 `GRANT`로 받는다. 개별 `REVOKE`된 MANAGER, `EVENT_READ`만 있는 운영자, 행사 역할 없는 공간 `OWNER`·`ADMIN`은 `403 FORBIDDEN`이다. 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`)이다. 다른 공간의 행사는 `404 RESOURCE_NOT_FOUND`다. 행사 상태로 막지 않는다(`ARCHIVED` 포함, DEC-061). 실패는 다른 경로와 같은 problem JSON이다.

`200`은 파일이다.

- `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Cache-Control: no-store`, `X-Export-Count`(명단 행 수).
- `Content-Disposition: attachment`이고 파일 이름은 `filename*=UTF-8''…`로 온다. 이름은 `{행사 이름}_신청자_{yyyyMMdd-HHmm}.xlsx`(서울 시각)이고, 행사 이름의 `\ / : * ? " < > |`와 제어 문자는 뺀다.
- 파일은 받은 암호로만 열린다(ECMA-376 agile 암호화, AES-256, 「개인정보의 안전성 확보조치 기준」 제7조 ⑤). 서버는 암호를 저장하지 않는다.
- 칸은 모두 글자 칸이라 `=1+2`나 `-2`도 쓴 그대로 보이고 수식으로 실행되지 않는다. 머리글은 굵게, 첫 줄은 고정이다.

행은 `SUBMITTED` 신청만, 목록과 같은 순서(`submittedAt`, 그다음 신청 id)다. 첫 열은 `제출 시각`(`2026. 12. 15. 12:00`, 서울 시각)이고, 그 뒤로 신청서 질문마다 한 열이 position 순으로 온다. 질문 제목이 열 이름이다.

- 칸 값은 [신청 원본 조회](#get-apiv1operatoreventseventidapplicationsapplicationid) 화면과 같은 규칙으로 쓴다(`frontend/src/components/answerDisplay.ts`, 서버는 `AnswerText`). 선택형은 지금 보기 문구, 묶음이 있는 보기는 `1일차 저녁`, 여러 개는 `, `로 잇고, `other`는 `기타: …`, 모르는 보기 id는 `알 수 없는 보기`다. 날짜는 `2027. 1. 22.`·`2027. 1. 22. 14:30`, 기간은 `… ~ …`, 숫자는 단위를 붙이고, 예/아니오는 질문의 문구(없으면 `예`·`아니오`, 동의형은 `동의함`·`동의 안 함`)다.
- 설정이 `RANGE`(DEC-074)이고 칸이 있으면 마지막에 `참석 일정` 열이 하나 더 있다. 그 사람이 참석하는 칸을 `1월 22일 (금) 저녁, 1월 22일 (금) 집회` 꼴로 칸 순서대로 쉼표로 잇는다. 집계·편성판·참가 현황 표와 같은 규칙이고, 모름이면 빈칸이다. `SLOTS` 설정에서는 이 열이 없다(`MEALS` 열이 그 답이다).
- 마지막 열은 늘 `방`이다(#460, DEC-085 §10). 숙소 **가장 최근 공개본**의 방 이름이고, 공개본에 방이 없는 사람 가운데 숙박하지 않는 사람(`NOT_LODGING`)은 `숙박 안 함`, 그 밖(공개 전·미배정·숙박 모름)은 빈칸이다. 작업본의 방은 쓰지 않는다. `참석 일정` 열이 있으면 그 뒤에 온다.
- 숨긴 질문은 열로 남고 제목 뒤에 ` (숨김)`이 붙는다. 숨긴 보기를 고른 답도 보기 문구 뒤에 ` (숨김)`이 붙는다(DEC-068 §6).
- 답이 없으면 빈칸이다. 조건에 맞지 않아 보이지 않은 질문은 답을 저장하지 않으므로(DEC-068) 빈칸이다. 원본 조회 화면의 "답변 없음"은 쓰지 않는다.

신청이 0건이면 머리글 한 줄만 있는 파일이다. 신청서가 없으면 `제출 시각`과 `방` 열만 있다.

파일은 요청 안에서 만들어 바로 보낸다. 그래서 권한은 내려받을 때마다 다시 본다. 재인증, 생성 작업과 만료 다운로드 링크는 없다. 내려받을 때마다 audit `APPLICATIONS_EXPORTED` 한 줄을 남긴다. 행사·실행자·시각은 그 행의 열이고, detail은 `{ "count", "protected": true }`뿐이다. 개인정보 처리 기록(`personal_data_logs`, V86)에는 `DOWNLOAD` 한 줄로 용도와 파일에 든 신청 id를 남긴다. 답·이름·전화는 audit·로그·오류 응답에 넣지 않는다. 권한이 없어 막힌 요청은 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/applications/sheet`

참가 현황 표를 화면에 보이는 그대로 암호 걸린 .xlsx로 내려받는다(#846, #1406). 본문은 `{ "purpose", "password", "header": ["…"], "rows": [["…"]], "widths": [10], "applicationIds": ["…"] }`이다. 칸은 화면이 만들고 서버는 권한 확인·기록·암호화만 한다. 권한·실패·파일 규칙은 위 `export`와 같다. 20,000행, 500열까지다. 파일 이름은 `{행사 이름}_참가현황_{yyyyMMdd-HHmm}.xlsx`다. audit detail은 `{ "count", "protected": true, "screen": true }`이고, 처리 기록에는 용도와 `applicationIds`를 남긴다.

### `GET /api/v1/operator/events/{eventId}/applications/summary`

신청 집계다. 운영자 화면 하나를 이 응답 하나로 그린다([#251](https://github.com/BeomhyunPark/SCENE/issues/251), [DEC-073](../../docs/product/PRODUCT_DECISIONS.md)). 서비스는 `ApplicationSummaryService`다.

**권한과 기본 동작**
- 권한은 위 신청 읽기와 같다. 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다.
- 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`)이다. 다른 공간의 행사는 `404 RESOURCE_NOT_FOUND`다.
- 행사 상태로 막지 않는다(`ARCHIVED` 포함). audit는 남기지 않는다.
- 세는 대상은 `SUBMITTED` 신청이다. 집계는 저장하지 않고 요청마다 센다.
- **전화·접근 키는 없다.** 연락이 필요하면 `applicationId`로 [신청 원본](#get-apiv1operatoreventseventidapplicationsapplicationid)을 연다.

`200`

```json
{
  "eventStatus": "ACTIVE",
  "formId": "…",
  "fromSetup": true,
  "total": 6,
  "attendance": { "asked": true, "full": 3, "partial": 2, "worshipOnly": 1 },
  "gender": {
    "options": [
      { "optionId": "opt_female", "label": "여성", "hidden": false, "count": 4 },
      { "optionId": "opt_male", "label": "남성", "hidden": false, "count": 2 }
    ],
    "noAnswer": 0
  },
  "cohorts": { "items": [{ "cohort": "00", "count": 1 }, { "cohort": "94", "count": 2 }], "noAnswer": 0 },
  "meals": {
    "days": [
      {
        "day": 1, "date": "2027-01-22", "label": "1월 22일 (금)",
        "slots": [
          { "optionId": "opt_d1_dinner", "meal": "DINNER", "label": "저녁", "count": 4 },
          { "optionId": "opt_d1_worship", "meal": "WORSHIP", "label": "집회", "count": 4 }
        ]
      }
    ],
    "unanswered": 0
  },
  "lodging": {
    "nights": [
      { "optionId": "opt_n1", "night": 1, "date": "2027-01-22", "label": "첫째 밤 (1월 22일 (금))", "count": 3 }
    ],
    "unanswered": 0
  },
  "transport": {
    "in":  { "options": [{ "optionId": "opt_group", "label": "단체 이동 차량", "hidden": false, "count": 1 }], "noAnswer": 0 },
    "out": { "options": [{ "optionId": "opt_car", "label": "자차 (직접 운전)", "hidden": false, "count": 2 }], "noAnswer": 0 }
  },
  "shuttle": {
    "in":  { "options": [{ "optionId": "opt_d1", "label": "1월 22일 (금) 집회 전", "hidden": false, "count": 1 }], "noAnswer": 0 },
    "out": { "options": [{ "optionId": "opt_d2", "label": "1월 23일 (토) 집회 후", "hidden": false, "count": 1 }], "noAnswer": 0 }
  },
  "carpool": {
    "offerCount": 1,
    "seatTotal": 3,
    "offers": [
      { "applicationId": "…", "name": "나래", "cohort": "95", "seats": 3, "area": "분당", "note": "판교 경유 가능" }
    ]
  },
  "mobility": {
    "in":  [{ "applicationId": "…", "name": "라온", "cohort": "00", "area": "수원" }],
    "out": [{ "applicationId": "…", "name": "라온", "cohort": "00", "area": "수원역" }]
  }
}
```

**영역별 규칙.** 답은 자동 질문의 `presetKey`와 보기 id로 찾는다(DEC-070). **꺼진 질문(`hidden`)은 묻지 않은 것으로 본다.** 그 질문의 영역은 `null`이고, 그 질문에 저장된 답은 세지 않는다(DEC-072와 같다).

- `fromSetup`: 신청서를 설정 카드로 만들었는지다. `false`이면 `total`·`cohorts`·`attendance`(모두 전체 참석)만 값이 있고, 나머지는 `null`이다. 신청서가 없으면 `formId: null`, `total: 0`이다.
- `attendance`: `ATTENDANCE`가 없거나 꺼졌으면 `asked: false`이고 모두 `full`이다. 답이 없거나 모르는 보기를 골랐을 때도 `full`이다. 조 편성판의 `attendance`와 같은 규칙이다.
- `gender`: `GENDER`의 보기 순서다. 모든 영역의 `options`는 꺼진 보기도 `hidden: true`로 포함한다. 화면은 `count`가 0인 꺼진 보기를 숨기고, 0이 아니면 "(꺼짐)"으로 보여 준다.
- `cohorts`: SYSTEM `COHORT` 답의 앞뒤 공백을 자른 글자별 인원이다. 글자 오름차순이므로 `00`이 `94`보다 앞이다. 또래가 꺼졌으면 `null`이다.
- `meals`: 조 편성판의 `slots`·`slotIds`와 같은 칸·같은 규칙이다. 일차와 칸은 저장된 설정(`setup.schedule`)의 순서다. 칸은 아침 → 점심 → 저녁 → 집회 순이고, 칸이 없는 날은 빠진다. `label`은 `MEALS` 보기의 지금 문구이고, 보기가 없으면 기본 문구를 쓴다. 칸이 하나도 없으면 `meals`는 `null`이다.
  - 전체 참석자는 모든 칸에 센다.
  - 부분·집회만 참석자는 고른 칸에만 센다. `RANGE` 설정(DEC-074)에서 부분 참석자는 `ARRIVAL_SLOT` 칸부터 `DEPARTURE_SLOT` 칸까지 모든 칸에 센다. 둘 중 하나라도 답이 없으면(꺼짐 포함) `unanswered`다. 집회만 참석자는 두 방식 모두 `MEALS`에서 고른 칸이다.
  - `MEALS` 답이 없는 부분·집회만 참석자(질문이 꺼졌거나 질문이 생기기 전에 낸 신청)는 칸에 넣지 않고 `unanswered`로 센다.
- `lodging`: 밤은 `setup.generatedFor` 기간의 N박이고, 하루짜리 행사면 `null`이다. `date`는 그 밤의 날짜다.
  - 전체 참석자는 모든 밤에 센다. 집회만 참석자는 어느 밤에도 세지 않는다.
  - 부분 참석자는 고른 밤에만 센다. 선택 질문이라 답이 없으면 숙박하지 않는 것이다.
  - `LODGING`이 보이지 않으면 부분 참석자를 `unanswered`로 센다.
  - `RANGE` 설정에서는 `LODGING`을 보지 않는다. 부분 참석자는 도착 칸의 일차가 N 이하이고 출발 칸의 일차가 N+1 이상이면 N번째 밤(N일 저녁)에 센다. 같은 날 도착·출발이면 숙박이 없다. 도착·출발 답이 없으면 `unanswered`로 센다.
  - 보이는 `NO_LODGING`에서 `opt_no_lodging`을 체크한 전체·부분 참석자는 어느 밤에도 세지 않고 `unanswered`에도 넣지 않는다(DEC-074 Follow-up 2026-11-17).
- `transport`: `TRANSPORT_IN`이 없거나 꺼졌으면 `null`이다.
  - `in`은 가는 길 보기 순서다.
  - `out`도 같은 순서다. **가는 길이 자차(`opt_car`)면 오는 길도 자차로 센다**(DEC-070 §3). 카풀(`opt_ride`)은 오는 길 답으로 세고, 오는 길 보기에 카풀이 없는 예전 신청서에서만 같은 카풀로 센다(DEC-150). 묻지 않은 사람은 `opt_own`이 있으면 거기에 센다. 이 두 행의 문구는 가는 길 질문의 것이고, 다른 행은 `TRANSPORT_OUT`의 것이다.
  - `noAnswer`는 답이 없는 신청 수다. 오는 길에서는 가는 길 답이 없는 사람과, 오는 길을 물었는데 답이 없는 사람을 센다.
- `shuttle`: `in`·`out`은 각각 `SHUTTLE_IN`·`SHUTTLE_OUT` 회차별 인원이다. 질문이 없거나 꺼졌으면 그쪽만 `null`이고, 둘 다 `null`이면 `shuttle`이 `null`이다. 한 사람이 여러 회차를 고를 수 있어 합이 인원보다 클 수 있다. `noAnswer`는 집회 차량을 골랐는데 회차 답이 없는 사람이다.
- `carpool`: `CARPOOL_OFFER`가 보일 때만 있다.
  - `offers`는 동승을 "예"라고 답한 사람을 이름순(같으면 `applicationId`순)으로 나열한다.
  - `seats`·`area`·`note`는 답이 없거나 질문이 꺼졌으면 `null`이다. `seatTotal`은 `seats`의 합이다.
- `mobility`: `in`·`out`은 `MOBILITY_IN`·`MOBILITY_OUT`에 동네를 적은 사람을 이름순으로 나열한다. 한쪽 질문만 꺼졌으면 그쪽만 `null`이고, 둘 다 없으면 `mobility`가 `null`이다.
- 카풀과 이동 지원은 나란히 보여 주기만 하고 서버가 짝을 맞추지 않는다.
- `name`·`cohort`는 SYSTEM `NAME`·`COHORT` 답이다. 또래가 꺼졌으면 `cohort`는 `null`이다.
- 숨김이거나 조건에 맞지 않아 보이지 않은 질문의 답은 저장되지 않으므로(DEC-068) 집계에도 없다.

### `GET /api/v1/operator/events/{eventId}/applications/table`

참가 현황 표(#308). 신청자 전원과 답을 한 번에 준다. 화면이 거르기·정렬·세기를 한다. 쪽 나누기·`sort`·검색 쿼리는 없다. 컨트롤러는 `ApplicationTableController`, 서비스는 `ApplicationTableService`다. CSRF와 `Idempotency-Key`는 필요 없다. `Cache-Control: no-store`.

권한은 목록·상세와 같다. `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 아니면 `403 FORBIDDEN`이다. 다른 공간의 행사·없는 행사는 `404 RESOURCE_NOT_FOUND`다. 파일을 만들지 않으므로 `DATA_EXPORT`는 보지 않는다(CSV는 여전히 `DATA_EXPORT`, DEC-054). 열·값은 읽는 사람의 권한에 따라 서버가 뺀다.

| 내용 | 보이는 조건 | 없을 때 |
|---|---|---|
| 전화 질문(SYSTEM `PHONE`, `format: PHONE`인 글 질문) | effective `PARTICIPANT_CONTACT_READ` | 열과 답을 보내지 않는다. `contactVisible: false` |
| 조(작업본, DEC-072 §7) | `GROUP_WRITE` 또는 활성 공간 `OWNER`·`ADMIN` | 모든 행의 `group`이 `null`, `groupVisible: false` |
| 체크인(DEC-071) | 표를 읽을 수 있으면 | — |

전화 열을 보낸 응답은 audit `APPLICANT_CONTACTS_VIEWED` 한 줄을 남긴다. detail은 `{ "count" }`(행 수)뿐이다. `CONTACT_VIEW` privacy log가 아직 없어서 대신 남기는 기록이다(security-privacy §5). 전화 열이 없거나 행이 0건이면 남기지 않는다.

`200`

```json
{
  "formId": "…",
  "contactVisible": true,
  "groupVisible": true,
  "columns": [
    {
      "fieldId": "…",
      "kind": "SYSTEM",
      "systemKey": "NAME",
      "presetKey": null,
      "label": "이름",
      "position": 0,
      "answerType": "SHORT_TEXT",
      "hidden": false,
      "config": { "maxLength": 200, "format": "NONE", "placeholder": null },
      "contact": false
    }
  ],
  "rows": [
    {
      "applicationId": "…",
      "participantId": "…",
      "submittedAt": "2026-12-15T03:00:00Z",
      "answers": { "<fieldId>": { "text": "김하나" } },
      "group": { "groupId": "…", "name": "2조", "leader": false },
      "checkedInAt": null,
      "slotIds": ["opt_d1_dinner", "opt_d1_worship"],
      "operation": { "memo": "토 저녁 잠시 외출", "version": 1, "updatedAt": "…", "updatedByDisplayName": "김운영" },
      "room": { "roomId": "…", "name": "301호" },
      "lodging": "LODGING",
      "arrival": { "status": "COMING", "slot": { "slotId": "opt_d1_dinner", "day": 1, "dayLabel": "1월 22일 (금)", "label": "저녁" } }
    }
  ],
  "roomPublishedAt": "2027-01-20T03:00:00Z",
  "slots": [
    {
      "slotId": "opt_d1_dinner",
      "day": 1,
      "date": "2027-01-22",
      "dayLabel": "1월 22일 (금)",
      "meal": "DINNER",
      "label": "저녁",
      "sortOrder": 0
    }
  ]
}
```

- `columns`는 신청서 질문을 position 순으로 준다. 모양은 상세의 답 항목에서 `value`를 뺀 것과 같다. `presetKey`는 자동 질문의 키(`ATTENDANCE`, `MIDDLE_GROUP`, `CELL` 등, DEC-070)이고 아니면 `null`이다. `contact`는 전화 질문이면 `true`다. 숨긴 질문도 열로 남는다(`hidden: true`, DEC-068 §6). 신청서가 없으면 `formId`는 `null`, `columns`는 빈 배열이다.
- `rows`는 `SUBMITTED` 신청만, CSV와 같은 순서다. 순서는 그 참가자가 **처음 제출한 시각**(revision 1의 `submittedAt`), 그다음 참가자 id·신청 id다(DEC-091 Follow-up 1). 참가자·운영자가 고쳐 새 revision이 생겨도, 취소 뒤 되돌리거나 다시 신청해도 자리가 그대로다. 직접 추가한 사람은 추가한 시각 자리다. 행의 `submittedAt`은 지금 revision의 시각 그대로다. `answers`는 field id를 키로 저장된 값을 그대로 준다(DEC-068 §1). 답이 없는 질문(조건에 맞지 않아 보이지 않은 질문 포함)은 키가 없다. 화면은 이것을 "응답 없음"으로 센다.
- `group`은 작업본 배정이다. 미배정이면 `null`이다. 공개본이 아니다.
- `checkedInAt`은 도착 체크인 시각이다. 체크인이 없거나 취소됐으면 `null`이다.
- `slots`·`rows[].slotIds`(DEC-074)는 [조 편성판](#get-apiv1operatoreventseventidgroup-board)의 `slots`·`slotIds`와 같은 모양·같은 규칙이다. 신청서가 없거나 설정이 없거나 칸이 하나도 없으면 `slots`와 모든 `slotIds`가 `null`이다. `slotIds: null`은 "모름"이다. 전화 열을 볼 수 없어도 `slotIds`는 같은 값이다.
- 0건이면 `rows`가 빈 배열이고 `columns`는 그대로다.
- `participantId`는 조 편성판·`group-assignments`가 쓰는 참가자 id다. 서랍에서 조를 바꿀 때 쓴다(#335).
- `operation`은 운영 정보다(#335, DEC-075). 모양은 [운영 정보 저장](#put-apiv1operatoreventseventidapplicationsapplicationidoperation)의 응답과 같고, 저장된 것이 없으면 `{ "memo": "", "version": 0, "updatedAt": null, "updatedByDisplayName": null }`이다. 표를 읽을 수 있으면 모두 본다. `answers`는 언제나 참가자가 낸 원본이다.
- `room`·`lodging`·`roomPublishedAt`(#460, DEC-085 §10)은 숙소 **가장 최근 공개본**의 방, 지금 숙박 상태(`LODGING`·`NOT_LODGING`·`UNKNOWN`, 배정판과 같은 규칙), 그 공개 시각이다. 공개 전이면 `roomPublishedAt`과 모든 `room`이 `null`이고, 미배정도 `null`이다. 작업본의 방은 배정판에서만 보인다. 표를 읽을 수 있으면 모두 본다(조와 달리 공개된 값이다). 화면은 공개본이 있으면 `방` 열을 기본으로 보이고, `room`이 없고 `NOT_LODGING`이면 "숙박 안 함"으로 거른다. `withdrawn`에는 방이 없다.
- `arrival`은 [현장 운영 명단](#get-apiv1operatoreventseventidcheck-in-roster) 항목의 `arrival`과 같은 값·같은 모양이다(`ArrivalRoster`, DEC-091 Follow-up 3). 화면은 체크인이면 "도착", `status`가 `COMING`이면 "도착 예정", 나머지는 "미도착"으로 현장 운영과 같은 말을 쓴다. 신청서에 칸이 없으면 `null`이다.
- `withdrawn`은 취소된 신청자다(DEC-084 §9). `rows`와 따로 있어 표의 어떤 숫자에도 들어가지 않는다. 최근 취소가 먼저다. 화면은 기본으로 숨기고 "취소 N"으로 연다.

```json
"withdrawn": [
  {
    "applicationId": "…",
    "participantId": "…",
    "name": "나래",
    "submittedAt": "…",
    "withdrawal": { "withdrawnAt": "…", "withdrawnBy": "OPERATOR", "withdrawnByDisplayName": "김운영", "reason": "가족 사정", "reapplyBlocked": false },
    "previousGroup": { "groupId": "…", "name": "1조" },
    "checkedInAt": null
  }
]
```

  `previousGroup`은 취소가 지운 조이고, 조가 지워졌거나 `groupVisible`이 `false`면 `null`이다. 전화·답은 없다. 사유는 운영 메모처럼 표를 읽는 운영자 모두 본다.

### 운영 시트 (참가 현황 스프레드시트)

참가 현황 표의 운영자 전용 열·운영 줄·칸 값·서식·조건부 서식(#508, DEC-091). 참가자는 읽지 않는다. 행사마다 문서 하나(`event_roster_sheets`, V30)다. 컨트롤러는 `RosterSheetController`, 서비스는 `RosterSheetService`, 문서 검사·연산은 `RosterSheetDoc`이다.

**`GET /api/v1/operator/events/{eventId}/roster-sheet`** — 권한은 표와 같다(`EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`, 아니면 `403 FORBIDDEN`). 저장된 것이 없으면 빈 문서와 `version: 0`이다.

```json
{
  "doc": {
    "columns": [{ "id": "pay", "label": "회비", "after": "status" }],
    "rows": [{ "id": "sum" }],
    "cells": {
      "p:<participantId>|c:pay": { "v": "50000" },
      "r:sum|c:pay": { "v": "=SUM([[c:pay]]:[[c:pay]])", "f": { "b": true, "fill": "#fef7e0" } }
    },
    "rules": [{ "id": "r1", "col": "c:pay", "op": "empty", "value": "", "color": "#c5221f" }]
  },
  "version": 3,
  "updatedAt": "…",
  "updatedByDisplayName": "김운영"
}
```

**`POST /api/v1/operator/events/{eventId}/roster-sheet/ops`** — `PARTICIPANT_WRITE`. CSRF가 필요하다. 본문은 `{ "ops": [ … ] }`(1~5000개)이고 응답은 위 `GET`과 같다. 행사 행을 잠그고 연산을 차례로 적용하므로, 서로 다른 칸을 고친 두 운영자는 충돌하지 않고 같은 칸은 나중 쓰기가 이긴다. `version`은 비교하지 않는다(보내지 않는다).

| `op` | 필드 | 하는 일 |
|---|---|---|
| `addColumn` | `id`, `label`, `after`(열 키 또는 `null`) | 운영 열을 더한다 |
| `updateColumn` | `id`, `label` | 이름을 바꾼다 |
| `deleteColumn` | `id` | 열과 그 칸·규칙을 지운다 |
| `addRow` | `id`, `index`(선택) | 운영 줄을 더한다 |
| `deleteRow` | `id` | 줄과 그 칸을 지운다 |
| `setCell` | `row`, `col`, `value`(선택, `null`이면 지움), `format`(선택: `b`·`i`·`u`·`s`, `color`·`fill` `#rrggbb`, `align` `left`·`center`·`right`) | 칸 값·서식 |
| `setRules` | `rules`: `{ id, col, op, value?, color?, fill?, b? }` 목록 | 조건부 서식 전체를 바꾼다(100개까지). `op`는 `empty`·`notEmpty`·`eq`·`neq`·`contains`·`notContains`·`gt`·`gte`·`lt`·`lte` |

- 행 키는 `p:<participantId>`(참가자, revision이 바뀌어도 같음) 또는 `r:<id>`(운영 줄), 열 키는 `c:<id>`(운영 열) 또는 화면의 열 id(field id, `status` 등)다. **참가자 행은 운영 열에만 값을 받는다**(답은 [운영자의 신청 고치기](#운영자의-신청-고치기직접-추가)로 고친다). 서식은 어느 칸에나 둔다.
- 수식은 화면이 보낸 그대로(`[[열 키@행 키]]` 꼴의 id 참조) 저장하고 화면이 계산한다.
- 검사 실패는 `400 VALIDATION_FAILED`(`field`: `ops`, `op`, `id`, `col`, `value`, `rules` …), 없는 열·줄은 `404 RESOURCE_NOT_FOUND`, `ARCHIVED` 행사는 `409 EVENT_ARCHIVED`다. 한도: 열 100, 줄 2000, 칸 100000, 값 5000자, 문서 4MB.
- audit `ROSTER_SHEET_UPDATED` 한 줄을 남긴다. detail은 `{ "version", "ops" }`(연산 수)뿐이고 값은 남기지 않는다.

## 공개 신청서

세션이 없다. 변경 요청은 CSRF가 필요하다. 조회 `GET`은 CSRF가 필요 없다.

### `GET /api/v1/public/events/{eventId}/forms/{formId}`

신청을 받는 신청서의 필드 목록이다. 행사가 없으면 `404 RESOURCE_NOT_FOUND`다. 그 행사의 신청서가 아니면 `404 FORM_NOT_FOUND`다. 열림 상태(`registration`, [DEC-095](../../docs/product/PRODUCT_DECISIONS.md))가 `OPEN`이 아니면 `409 FORM_CLOSED`다. `SCHEDULED`(여는 시각 전)이면 오류 본문에 `"opensAt": "2026-12-15T09:00:00+09:00"`이 붙어 화면이 언제 열리는지 보인다.

`200`은 `{ "formId", "event", "startNotice", "fields" }`다. `event`는 행사 이름·기간·장소와 포스터(`posterId`, 없으면 `null`, [링크 미리보기와 포스터](#링크-미리보기와-포스터))이고, `startNotice`는 운영자가 쓴 시작 안내 글자 그대로이며 없으면 `null`이다. `fields` 항목의 모양은 운영자 상세의 필드와 같다(`presetKey` 포함, `presetActive`는 자동 질문이면 `true`). 숨긴 질문은 빠지고, 남은 질문의 `config.options`에서도 숨긴 보기가 빠진다. `hidden`은 늘 `false`다. `showWhen`은 그대로 있어서 화면이 답에 따라 질문과 보기를 보이고 숨긴다. `acceptingApplications` 키는 없다.

### `POST /api/v1/public/events/{eventId}/forms/{formId}/applications`

CSRF가 필요하다. `Idempotency-Key`는 읽지 않는다.

```json
{
  "answers": [
    { "fieldId": "…", "text": "김" },
    { "fieldId": "…", "text": "010-1234-5678" },
    { "fieldId": "…", "value": { "optionId": "opt_1a2b3c4d" } },
    { "fieldId": "…", "value": { "value": true } }
  ]
}
```

`answers`와 `kakao` 또는 `birthDate`만 받는다(아래). 각 항목은 `fieldId`와 `text` 또는 `value` 중 하나다. `text`는 글 질문의 줄임으로 `value: { "text" }`와 같다. 유형별 `value`는 다음과 같고, 저장되는 답 값(`answers.value`)도 같은 모양이다.

| 유형 | `value` |
|---|---|
| `SHORT_TEXT`·`LONG_TEXT` | `{ "text" }` 앞뒤 공백을 자르고 `maxLength` 이하. `PHONE`은 숫자 4개 이상, `DIGITS`는 숫자만. SYSTEM `COHORT`(또래)는 정확히 숫자 두 자리 |
| `SINGLE_CHOICE`·`DROPDOWN` | `{ "optionId" }` 또는 `{ "other" }`(`allowOther`일 때, ≤200자) |
| `MULTI_CHOICE` | `{ "optionIds": [...], "other"? }` 겹치지 않고, 고른 수가 `minSelect`–`maxSelect` |
| `DATE` | `{ "date" }`, 시간 포함이면 `{ "dateTime" }`. `min`–`max` 안 |
| `DATE_RANGE` | `{ "start", "end" }` 같은 형식, `start ≤ end` |
| `NUMBER` | `{ "number" }` 정수, `min`–`max` 안 |
| `YES_NO` | `{ "value": true\|false }`. 필수 `CONSENT`는 `true`여야 한다 |

서버는 position 순서로 `showWhen`을 다시 계산한다. 화면이 보낸 표시 여부를 믿지 않는다. 숨겨진 질문(숨김이거나 조건이 거짓)은 필수 검사를 하지 않고, 그 답은 거절하지 않고 저장하지 않는다. 숨겨진 보기를 고른 답도 그 보기를 빼고 본다. 빈 글은 답이 없는 것으로 본다. 보이는 필수 질문에 답이 없거나, 모르는 `fieldId`, 겹친 `fieldId`, 유형과 다른 값, 범위 밖 값, 출발 칸(`DEPARTURE_SLOT`)이 도착 칸(`ARRIVAL_SLOT`)보다 앞인 답(같은 칸은 된다, DEC-074)은 `400 APPLICATION_VALIDATION_FAILED`다. `NAME`과 `PHONE`은 늘 필수다. `COHORT`는 켜져 있으면(`hidden`이 아니면) 필수다. `errors`는 없다. 닫힌 신청서(신청 기간 밖 포함, 위와 같은 판단)는 `409 FORM_CLOSED`다. 없는 신청서는 `404 FORM_NOT_FOUND`다. 없는 행사는 `404 RESOURCE_NOT_FOUND`다.

본인 확인은 둘 중 하나다([DEC-121](../../docs/product/PRODUCT_DECISIONS.md)).

- **카카오** `{ "answers": [ … ], "kakao": true }`: [카카오 로그인](#카카오-로그인)에서 돌아온 브라우저의 `SCENE_KAKAO` 쿠키가 가리키는 확인 기록(이 행사, 60분)을 쓴다. 쿠키가 없거나 기록이 끝났거나 다른 행사의 것이면 `401 AUTHENTICATION_REQUIRED`다(화면은 카카오로 다시 확인하게 한다). 성공하면 기록을 지우고 `Set-Cookie`로 `SCENE_KAKAO`도 지운다.
- **생년월일** `{ "answers": [ … ], "birthDate": "20050315" }`: 8자리 숫자 `YYYYMMDD`. 실제 날짜, 1900-01-01 이후, 오늘 이전이 아니면 `400 VALIDATION_FAILED`(`errors[0].field` = `birthDate`). 서버는 bcrypt 해시만 저장하고 응답·로그·오류 본문에 다시 나오지 않는다.

`kakao: true`도 `birthDate`도 없으면 `400 VALIDATION_FAILED`(`errors[0].field` = `birthDate`)다. 답 검사가 먼저이고, 답이 맞을 때 본인 확인을 본다. 예전 `pin`은 받지 않는다(`400 APPLICATION_VALIDATION_FAILED`, 모르는 키).

**처음 신청**이면 `201`이다. `Location` 헤더는 없다.

```json
{ "applicationId": "…", "participantId": "…", "revision": 1, "revised": false, "completionNotice": "참가비 3만원은 …", "restored": false }
```

`completionNotice`는 제출한 순간의 완료 안내다(없으면 `null`). 신청 완료 화면이 글자 그대로 보인다. **공개 신청서 `GET`에는 싣지 않는다.** 신청을 마친 사람만 보게 하려는 것이다(#406). 재신청(수정) 응답에도 같은 값이 있다.

**같은 사람의 신청이 이미 있으면** 그 신청의 수정이 된다(새 revision, [참가자 신청](#참가자-신청)과 같은 저장). `200`이고 `revised: true`다. 수정이 닫혀 있으면 `409 EDITS_CLOSED`다. 바뀐 답이 없으면 revision을 만들지 않고 지금 신청을 돌려준다. "같은 사람"은 다음과 같다(DEC-121 §4·§5, DEC-130). **사람은 이름과 함께 본다**: 아래 표의 "참가자"는 이 카카오(또는 이 전화번호) **이면서 이름이 같은** 참가자다(이름은 NFC, 공백 없이, 영문 소문자로 비교). 같은 전화·같은 카카오에 이름이 다르면 다른 사람이라 처음 신청 `201`이다(보호자가 아이마다 신청한다). 이름을 고치는 재신청은 없다(고치기는 [참가자 신청](#참가자-신청)).

| 본인 확인 | 이 카카오 + 이름의 참가자 | 이 전화번호 + 이름의 참가자(전화는 숫자만 비교) | 결과 |
|---|---|---|---|
| 카카오 | 없음 | 없음 | 처음 신청 `201`(카카오 연결) |
| 카카오 | 없음 | 있음 | `409 APPLICATION_ALREADY_EXISTS` |
| 카카오 | 있음 | 같은 참가자 | 같은 사람 |
| 카카오 | 있음 | 다른 참가자·없음 | `409 APPLICATION_ALREADY_EXISTS` |
| 생년월일 | — | 없음 | 처음 신청 `201` |
| 생년월일 | — | 있고 생년월일이 맞다 | 같은 사람 |
| 생년월일 | — | 있고 생년월일이 틀리거나 저장된 생년월일이 없다(카카오로 신청한 사람) | `409 APPLICATION_ALREADY_EXISTS`. 그 전화의 [잠금](#post-apiv1publiceventseventidparticipant-sessions) 횟수에 들어가고, 잠겨 있으면 `429 PARTICIPANT_LOGIN_LOCKED`다 |

`409 APPLICATION_ALREADY_EXISTS`의 본문에 이전 답은 없다.

**같은 사람의 신청이 취소돼 있으면**([DEC-084](../../docs/product/PRODUCT_DECISIONS.md) §5) 다시 신청한 것으로 돌아온다. `200`이고 `revised: true`, `restored: true`다. 답이 바뀌었으면 새 revision을 만들고 취소된 행은 `SUPERSEDED`가 된다. 답이 같으면 취소된 행이 다시 `SUBMITTED`가 된다. 신청 받기(`acceptingApplications`)만 보고 신청 수정 스위치는 보지 않는다. 조 배정은 돌아오지 않는다. `application_status_logs`에 `RESTORED`(처리자 `PARTICIPANT`)가 남고 audit는 없다. 같은 사람이 아니면(운영자가 "다시 신청 막기"로 취소해 카카오 연결·생년월일이 지워진 경우 포함) 위와 같은 `409 APPLICATION_ALREADY_EXISTS`다. 응답의 `restored`는 그 밖에는 `false`다.

두 경우 모두 `Set-Cookie`로 참가자 세션(`SCENE_PSESSION`)이 열린다. 신청 직후 화면은 바로 들어간 상태다. 접근 키는 더 만들지 않는다.

**요청 제한(#401).** 같은 IP의 신청 POST가 10분에 1,000번을 넘으면 `429 RATE_LIMITED`다. 성공·실패를 모두 센다. 한 IP 뒤에 200명이 있어도 걸리지 않는 남용 방지선이다. IP는 nginx가 넘기는 `X-Forwarded-For`(Cloudflare의 `CF-Connecting-IP`)다. 숫자는 `scene.participant.*` 설정이다. 숫자는 홈서버 `.env`의 `SCENE_PARTICIPANT_*`로 배포 없이 바꾼다([홈서버 운영](../../docs/devops/home-server.md)).

같은 IP에서 `409 APPLICATION_ALREADY_EXISTS` 응답이 한도(`scene.participant.already-applied-ip-limit`, 같은 10분 구간)에 닿으면 그 IP의 다음 신청 POST도 `429 RATE_LIMITED`다. 새 신청과 본인 수정은 이 한도에 세지 않는다. 숫자는 위와 같이 `.env`로 바꾼다.

## 참가자 세션

### `POST /api/v1/public/events/{eventId}/participant-sessions`

CSRF가 필요하다.

```json
{ "name": "김하늘", "phone": "010-1234-5678", "birthDate": "20050315" }
```

카카오 없이 들어오는 길이다(DEC-121 §5). 세 키만 받는다. 다른 키나 문자열이 아닌 값, 8자리 날짜가 아닌 `birthDate`는 `400 VALIDATION_FAILED`다. 전화번호(숫자만)와 이름으로 사람 한 명을 고른다(DEC-130: 한 전화에 이름이 다른 여러 사람이 있을 수 있다). 이름은 NFC로 맞추고 공백을 모두 빼고 영문을 소문자로 바꿔 지금 이름(마지막 revision의 이름)과 비교한다. 행사가 없으면 `404 RESOURCE_NOT_FOUND`다.

| 경우 | 응답 |
| --- | --- |
| 세 값이 맞고 그 참가자에게 `SUBMITTED` 신청이 있다 | `204`. `Set-Cookie` `SCENE_PSESSION` |
| 세 값이 맞지만 행사 끝 날짜+8일 0시(행사 시간대)가 지났다 | `409 EVENT_ENDED`. 세션 행도 쿠키도 만들지 않는다. 세 값이 맞은 뒤에만 이 응답을 주므로, 틀린 값에는 행사가 끝났는지 알려 주지 않는다(아래 줄). 화면은 "행사가 끝나 더 들어올 수 없어요."를 보인다(#904) |
| 이름·전화번호·생년월일 중 하나라도 틀리거나, 그 전화의 신청이 없거나, 그 사람이 카카오로 신청했다(생년월일이 없다) | `401 PARTICIPANT_LOGIN_FAILED`. 무엇이 틀렸는지 구분하지 않는다 |
| 그 전화번호의 실패가 5번 쌓였다(신청이 없는 번호도 똑같이 센다) | 잠금 동안 `429 PARTICIPANT_LOGIN_LOCKED`. 본문 `retryAfterSeconds`. 실패 5번마다 다음 단계: 5분, 30분, 24시간, 72시간, 7일(마지막 반복). 실패와 단계는 14일 동안 실패·잠금이 없어야 잊힌다. 맞히면 최근 10분 안의 실패만 지우고, 운영자가 생년월일로 들어오게 하기를 하면 모두 처음으로 돌아간다 (#1021) |
| 같은 IP의 실패가 10분에 300번을 넘었다 | `429 RATE_LIMITED` |

쿠키는 `HttpOnly`, `Secure`, `SameSite=Lax`, 경로 `/api/v1/participant`이고 `Max-Age`가 있다(브라우저를 닫아도 남는다). `Max-Age`는 아래 세션 끝 시각까지이고, 행사 끝 날짜가 없으면 180일이다(`scene.participant.cookie-max-age-without-end`). 실제로 세션이 끝났는지는 서버가 판정한다. 첫 신청·재신청 응답의 쿠키도 같다. 값은 세션 토큰이고 서버는 해시만 저장한다. 세션은 로그아웃, 생년월일로 들어오게 하기, 신청 취소, 또는 **행사 끝 날짜+8일 0시(행사 시간대)**에 끝난다. 끝 날짜가 없는 행사는 로그아웃까지다. 끝난 세션은 `401 AUTHENTICATION_REQUIRED`다. 이 시각 판정은 세션 조회와 들어오기가 매퍼의 같은 조건(`withinSessionWindow`)을 쓴다. **세션은 그 참가자에게 `SUBMITTED` 신청이 있는 동안만 유효하다**(DEC-084 §4). 신청이 취소되면 세션 행도 지우지만, 조회 자체가 이것을 함께 보므로 모든 참가자 경로(`ParticipantSessionCookie.require()`)가 한곳에서 `401`로 끝난다.

시도 횟수와 잠금은 서버 메모리에 있다. 서버가 다시 뜨면 0부터 센다. 예전 `{ "accessKey" }` 본문은 받지 않는다(`400 VALIDATION_FAILED`, DEC-078 §7).

### `GET /api/v1/participant/me`

참가자 세션 쿠키가 필요하다. CSRF는 필요 없다.

`200`

```json
{ "participantId": "…", "eventId": "…", "spaceId": "…", "name": "김" }
```

쿠키가 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`다. 운영자 세션 쿠키로는 열리지 않는다. 전화·카카오 회원번호·생년월일은 없다.

### 가족 (`participantId`)

DEC-130 §5. 카카오로 들어온 세션은 그 행사에서 같은 카카오 계정의 `SUBMITTED` 신청이 있는 사람 모두(가족)를 함께 본다. 이름·전화·생년월일로 들어온 세션은 그 사람 하나다(생년월일은 그 사람에 대해서만 확인했으므로). 생년월일을 정해 주면 카카오 연결이 지워지므로(DEC-121 §8) 생년월일 세션은 가족이 되지 않는다.

- 목록은 [`GET /participant/home`](#get-apiv1participanthome)의 `family`다.
- 아래 경로는 쿼리 `?participantId=`로 가족 중 한 사람을 고른다: `check-in`, `group`, `group/members/{participantId}`, `rooms`, `rides`, `application`(GET·PUT), `application/withdraw`, `survey`, `survey/response`, `notices`·`notices/{noticeId}`, `schedule`, `notifications`·`notifications/read`. 그 사람이 이 세션의 가족이면 그 사람으로 읽고 쓴다. 아니면(다른 카카오, 다른 행사, 취소한 사람, 생년월일 세션의 형제, 없는 id) `404 RESOURCE_NOT_FOUND`, uuid가 아니면 `400 VALIDATION_FAILED`(필드 `participantId`). 없거나 세션의 사람이면 지금과 같다.
- `me`, `home`, `updates`, `push`·`push-subscription`, `auth/logout`, `people/apply`, [`check-in/family`](#get-apiv1participantcheck-infamily)(DEC-135)는 세션의 것이라 `participantId`를 읽지 않는다.
- 가족의 다른 사람을 `application/withdraw`하면 세션과 쿠키는 그대로다(그 사람의 세션만 끝난다). 세션의 사람을 취소하면 지금처럼 쿠키를 지운다.

### `POST /api/v1/participant/people/apply`

CSRF가 필요하다. "한 명 더 신청하기"(DEC-130 §7). 신청서가 지금 신청을 받지 않으면 `409 FORM_CLOSED`. 받으면 `200 { "formId": "…", "kakao": true|false }`이고, 카카오 세션이면 같은 카카오의 신청 확인 쿠키 `SCENE_KAKAO`([카카오 로그인](#카카오-로그인)과 같은 속성, 60분)도 준다. 세션은 그대로다. 화면은 `/apply/{eventId}/{formId}`(카카오면 `?kakao=1`)를 전화번호를 채워 연다.

### 참가자 세션으로 완료 안내 읽기

[`GET /api/v1/participant/home`](#get-apiv1participanthome)의 `completionNotice`가 세션 행사의 신청서에 있는 **지금** 완료 안내다(제출 때 받은 값이 아니다). 아래 [참가자 홈·갱신 확인·알림](#참가자-홈갱신-확인알림)을 본다.

### `POST /api/v1/participant/auth/logout`

CSRF가 필요하다. 그 쿠키의 세션 행만 지우고, 같은 속성에 `Max-Age=0`인 `Set-Cookie`로 쿠키를 지운다. `204`이고 본문이 없다. 쿠키가 없거나 모르는 값이면 지울 행이 없고 역시 `204`다. 다른 참가자의 세션은 남는다.

## 참가자 신청

참가자 세션으로 자기 신청을 읽고 고치고, 직접 취소한다([DEC-078](../../docs/product/PRODUCT_DECISIONS.md) §4, DEC-084 Follow-up 2026-12-08). 화면은 참가자 "내 정보" 탭이다.

### `GET /api/v1/participant/application`

`200`

```json
{
  "applicationId": "…",
  "formId": "…",
  "revision": 2,
  "submittedAt": "2026-12-16T00:00:00Z",
  "acceptingEdits": true,
  "checkedIn": false,
  "fields": [ … ],
  "answers": [{ "fieldId": "…", "value": { "text": "김하늘" } }]
}
```

`checkedIn`은 도착 체크인이 지금 `CHECKED_IN`이면 `true`다(직접 취소는 `acceptingEdits`이고 `checkedIn`이 아닐 때만 된다). `fields`는 [공개 신청서](#get-apiv1publiceventseventidformsformid)와 같은 모양이다(숨긴 질문·보기는 빠진다). `answers`는 지금(`SUBMITTED`) revision의 답 가운데 숨기지 않은 질문의 답이고, 모양은 저장 값(`answers.value`)과 같다. `acceptingEdits`는 행사가 `ACTIVE`이고 신청서의 `acceptingEdits`가 켜져 있을 때 `true`다. 신청이 없으면(취소 등) `404 RESOURCE_NOT_FOUND`다.

### `PUT /api/v1/participant/application`

CSRF가 필요하다.

```json
{ "expectedRevision": 2, "answers": [ … ] }
```

`answers`는 공개 신청 POST와 같은 규칙으로 검사한다. 전화번호는 숫자가 지금과 같아야 한다(다르면 `400 APPLICATION_VALIDATION_FAILED`). 숨긴 질문의 이전 답은 그대로 옮긴다. 수정이 닫혀 있으면 `409 EDITS_CLOSED`다. `expectedRevision`이 지금과 다르면 `409 CONCURRENT_MODIFICATION`이고 본문 `revision`이 지금 값이다. 성공은 `200`이고 본문은 `GET`과 같다(`checkedIn` 포함). 바뀐 답이 없으면 revision을 만들지 않는다.

저장: 새 `applications` 행(`SUBMITTED`, `revision` +1, `previous_application_id`, `revised_by: PARTICIPANT`, `changes`)을 만들고 이전 행을 `SUPERSEDED`로 바꾼다. 운영 메모는 새 행으로 옮긴다. 조 배정·체크인은 참가자에 붙어 있어 그대로다. 집계·편성판·CSV·참가 현황 표·체크인 명단은 `SUBMITTED`만 읽어 새 답을 쓴다. 이름이 바뀌면 `participants.name`도 바뀐다.

### `POST /api/v1/participant/application/withdraw`

참가자가 자기 신청을 취소한다([DEC-084 Follow-up 2026-12-08](../../docs/product/PRODUCT_DECISIONS.md), #817). CSRF가 필요하고 `Idempotency-Key`는 읽지 않는다.

```json
{ "reason": "가족 일정이 생겼어요" }
```

본문은 없어도 된다. `reason`은 운영자 취소와 같다: 선택, 앞뒤 공백을 자른 뒤 200자까지, 빈 글은 없음, 문자열이 아니거나 길면 `400 VALIDATION_FAILED`(필드 `reason`). "다시 신청 막기"는 없다(보내도 읽지 않는다).

판정 순서는 401(세션) → 400 → 409 수정 기간 → 409 체크인이다.

- 세션이 없거나 끝났으면 `401 AUTHENTICATION_REQUIRED`다.
- 신청 고치기와 같은 기간(끝나지 않은 행사 `DRAFT`·`ACTIVE`, 종료일 전, 신청서 `acceptingEdits` 또는 [참석 확인](#참석-확인) 마감 전)에만 된다. 아니면 `409 EDITS_CLOSED`다. 끝난·보관된 행사도 같다.
- 도착 체크인이 `CHECKED_IN`이면 `409 INVALID_STATE_TRANSITION`, 확장 필드 `reason: CHECKED_IN`이다. 운영자 취소는 그대로 되고 체크인도 함께 취소한다(#915).

같은 transaction에서 [운영자 취소](#post-apiv1operatoreventseventidapplicationsapplicationidwithdraw)의 1–3·5와 같은 일을 같은 함수(`ApplicationWithdrawalService`)로 한다: `WITHDRAWN`, 조 배정 삭제(`group_assignment_logs` cause `WITHDRAWN`, 처리자 없음), 방 배정 삭제(`room_assignment_logs` `WITHDRAWN`), 그 참가자의 세션 모두 삭제, `application_status_logs`(`actor_kind: PARTICIPANT`, `actor_user_id` 없음, 사유). 카카오 연결·생년월일은 그대로다. audit은 쓰지 않는다. `ApplicationStatusChanged`가 운영자 알림 `APPLICATION_CANCELLED`를 받는 사람 전원(effective `PARTICIPANT_READ`)에게 만든다(본문에 사유 없음).

`204`, 본문 없음. 로그아웃과 같은 `Set-Cookie`(`Max-Age=0`)로 쿠키를 지운다. 같은 요청을 다시 보내면 세션이 없으므로 `401`이다. 다시 오려면 공개 신청서를 같은 카카오(또는 같은 전화·생년월일)로 다시 낸다(운영자 취소 뒤 재신청과 같다).

운영자 쪽에서는 신청 상세·참가 현황 `withdrawn[]`의 `withdrawal.withdrawnBy`가 `PARTICIPANT`이고 `withdrawnByDisplayName`은 `null`이다. 행사 기록(DEC-094)에는 처리자 `PARTICIPANT`로 나온다.

## 참가자 홈·갱신 확인·알림

참가자 화면의 홈 머리, 주기 확인, 화면 안 알림이다([DEC-080](../../docs/product/PRODUCT_DECISIONS.md), [#423](https://github.com/BeomhyunPark/SCENE/issues/423)). 화면 규칙(탭·카드·확인 주기·지금·다음 일정 계산)은 [계약 초안](../../docs/architecture/participant-home-contract.md) §1·§2·§5·§6에 있다.

네 경로 모두 참가자 세션 쿠키가 필요하다. 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`. 대상은 세션의 행사·참가자뿐이다. 응답은 `Cache-Control: no-store`이고 audit을 남기지 않는다. 행사 상태로 막지 않는다. 컨트롤러는 `event/home/ParticipantHomeController`, `event/notification/ParticipantNotificationController`다.

### `GET /api/v1/participant/home`

`200`

```json
{
  "event": {
    "eventId": "…",
    "name": "2027 청년부 겨울수련회",
    "status": "ACTIVE",
    "startDate": "2027-01-22",
    "endDate": "2027-01-24",
    "place": "양평 ○○수양관",
    "timeZone": "Asia/Seoul",
    "words": { "cohort": "COHORT", "meeting": "GATHERING", "group": "GROUP" },
    "posterId": null
  },
  "participant": { "name": "김", "applicationStatus": "SUBMITTED" },
  "completionNotice": "참가비 계좌: …\n문의: …",
  "features": { "schedule": true, "notices": true, "groups": true, "rooms": true, "mealOrder": false, "checkin": true, "wrapup": true },
  "updates": { "…": "아래 updates와 같은 객체" },
  "family": [{ "participantId": "…", "name": "김" }],
  "applyFormId": "…",
  "emergencyContacts": [{ "name": "담당자 김은혜 전도사", "phone": "010-2345-6789", "address": null }]
}
```

- `event.status`는 `DRAFT`·`ACTIVE`·`ENDED`·`ARCHIVED`다. `startDate`·`endDate`·`place`는 없으면 `null`이다. `timeZone`은 행사 시간대(기본 `Asia/Seoul`, DEC-131)다. `words`는 행사 낱말(DEC-142)이고 참가자 화면의 조·조장·또래·집회 말이 이를 따른다. `posterId`는 행사 [포스터](#링크-미리보기와-포스터)의 id이고 없으면 `null`이다. 행사가 끝난 뒤 "간직할 추억" 이미지에 쓴다(DEC-184).
- `participant.name`은 지금 이름이다. `applicationStatus`는 `SUBMITTED` 또는 `NONE`(지금 `SUBMITTED` 신청이 없음)이다. 실제로는 `SUBMITTED` 신청이 없으면 세션 조회가 먼저 `401`이므로(DEC-084 §4) `NONE`은 나오지 않는다.
- `completionNotice`는 신청서(행사당 하나)의 **지금** 완료 안내 문자열이고 없으면 `null`이다. 모양은 [`PUT …/completion-notice`](#put-apiv1operatoreventseventidformsformidcompletion-notice)와 같고 글자 그대로 그린다.
- `features`: 행사 유형이 `RETREAT`·`CAMP`면 `schedule`·`notices`·`groups`·`rooms`, 그 밖과 유형 없음은 `schedule`·`notices`만 켠다. `mealOrder`는 유형 기본값으로 켜지 않는다: 식사 순서는 1월 범위 밖이라(DEC-086 보류, 2026-11-20) **1월에는 쓰지 않는다. 키는 응답에 남는다**(늘 `false`). 그와 상관없이 그 영역의 갱신 값(아래 `participant_feed_versions`)이 0보다 크면(무엇이든 공개된 적이 있으면) 켠다. 다만 운영자가 [행사 기능](#행사-기능)에서 `groups`·`rooms`·`rides`를 끄면 그 영역은 위 규칙과 상관없이 꺼진다(DEC-120). #1003 전에 있던 행사는 모든 기능이 켜져 있어 응답이 전과 같다.
- `family`(DEC-130 §5): 이 세션이 함께 보는 사람들, 먼저 신청한 순서(자기 자신 포함). 거의 모두 한 명이다. 카카오로 여러 아이를 신청한 보호자는 아이마다 한 줄이고, 화면은 개인 카드를 아이마다 이름 아래에 보인다. [가족](#가족-participantid).
- `applyFormId`: 행사 신청서가 지금 신청을 받으면 그 id, 아니면 `null`("한 명 더 신청하기", DEC-130 §7).
- `emergencyContacts`(DEC-160): 운영자가 넣은 [비상 연락](#비상-연락) 줄, 넣은 순서. 없거나 행사가 끝났으면(`ENDED`·`ARCHIVED`, 또는 마지막 날 다음 0시, 행사 시간대) 빈 배열이다.
- 전화·카카오 회원번호·생년월일·접근 키·가족 밖 다른 참가자 정보는 없다.

### `GET /api/v1/participant/updates`

화면이 주기적으로 불러 바뀐 카드만 다시 읽는다. 200명이 25초 안팎마다 부르므로 한 요청이 SQL 네 문장(세션 확인, `participant_feed_versions` 한 행, 알림 요약, 내 체크인·신청 revision)만 읽는다. 공개본·공지·일정 테이블은 읽지 않는다.

`200`

```json
{
  "home": 3, "schedule": 12, "notices": 7, "group": 2, "rooms": 0, "rides": 0, "mealOrder": 0,
  "checkIn": 1, "application": 2,
  "notifications": { "latestSeq": 5821, "unreadCount": 2 },
  "pollAfterSeconds": 25,
  "serverTime": "2027-01-22T05:30:12Z"
}
```

| 키 | 범위 | 오르는 때(지금 서버) |
| --- | --- | --- |
| `home` | 행사 | 행사 이름 변경(`PATCH …/events/{eventId}`), 상태 전이(`ALREADY_IN_STATE` 제외), 완료 안내 저장 |
| `group` | 행사 | 조 편성 공개가 `PUBLISHED`일 때만(`ALREADY_PUBLISHED`·작업본 저장은 아님) |
| `schedule` | 행사 | 일정표 공개가 `PUBLISHED`일 때만(저장하고 바로 공개 포함. `ALREADY_PUBLISHED`·작업본 저장은 아님, [일정표](#일정표)) |
| `notices` | 행사 | 참가자에게 보이는 공지의 발행·수정·고정·보관·보관 해제([공지](#공지)의 갱신 값 표). `DRAFT` 저장과 대상이 `STAFF`뿐인 공지는 오르지 않는다 |
| `rooms` | 행사 | [숙소](#갱신-값) 공개 `PUBLISHED`, 공개본이 있을 때의 `roomRosterScope` 변경, 공개본에 있던 사람의 신청 취소 |
| `rides` | 행사 | [차량](#차량) 공개 `PUBLISHED`, 공개본에 있던 사람의 신청 취소, 공개본이 있는 행사의 신청 되돌리기 |
| `mealOrder` | 행사 | 아직 오르는 경로가 없다. 1월에는 쓰지 않는다(식사 순서 보류). 키는 남고 늘 0이다 |
| `checkIn` | 참가자 | 내 `checkin_logs`의 최대 `seq`(체크인·취소)에 `departure_logs`의 최대 `seq`(귀가·취소)를 더한 값. 없으면 0. 카카오 가족이면 가족 전체의 최대(DEC-130 §5) |
| `application` | 참가자 | 내 신청의 최대 `revision`. 없으면 0. 카카오 가족이면 사람마다 최대 `revision`의 합 |
| `fee` | 참가자 | [회비](#회비) 설정 `version` + 내 확인 행 `version`(카카오 가족이면 가족 전체 확인 행 `version`의 합). 설정이 없으면 키가 없다 |
| `notifications.latestSeq` | 참가자 | 내 알림의 최대 `seq`. 없으면 0 |
| `notifications.unreadCount` | 참가자 | 읽지 않은 내 알림 수. 100에서 멈춘다 |

- 값은 같은지만 비교한다. 행사 범위 값은 같은 행사의 모든 참가자에게 같다.
- 값은 각 변경과 **같은 트랜잭션**에서 오른다. 변경이 실패하면 값도 오르지 않는다.
- `pollAfterSeconds`는 설정 `scene.participant.poll-after-seconds`(기본 25. 화면이 ±20%로 부르므로 20–30초 안에 반영된다, 10–300 밖은 가까운 끝으로 맞춘다. 홈서버 `.env`의 `SCENE_PARTICIPANT_POLLAFTERSECONDS`)다.
- 요청 로그는 경로·상태·시간만 남긴다(`RequestIdFilter`). 참가자 조회 경로에는 IP 제한이 없다.

### `GET /api/v1/participant/notifications?before={seq}&limit=30`

`200`

```json
{
  "items": [
    {
      "notificationId": "…",
      "seq": 5821,
      "kind": "NOTICE_PUBLISHED",
      "target": { "type": "NOTICE", "id": "…" },
      "title": "새 공지",
      "body": "내일 아침 집회 장소가 바뀌었어요",
      "important": true,
      "count": 1,
      "createdAt": "2027-01-22T05:30:00Z",
      "readAt": null
    }
  ],
  "unreadCount": 2,
  "nextBefore": 5790
}
```

- `seq` 내림차순이다. `before`(양의 정수)가 있으면 그보다 작은 `seq`만 준다. `limit`은 1–50, 기본 30. 벗어나거나 숫자가 아니면 `400 VALIDATION_FAILED`(필드 `before`·`limit`).
- `nextBefore`는 더 있으면 다음 요청의 `before`, 없으면 `null`이다. `unreadCount`는 100에서 멈춘다. 조회만으로 읽음 처리하지 않는다.
- `kind`·`target.type`의 값은 [계약 초안 §7.2](../../docs/architecture/participant-home-contract.md)다. 지금 서버에서 참가자 알림을 만드는 경로는 공지(`NOTICE_PUBLISHED`·`NOTICE_UPDATED`, [공지](#공지)), 일정표 공개(`SCHEDULE_PUBLISHED`·`SCHEDULE_CHANGED`, [일정표](#일정표)), 조 편성 공개(`GROUP_PUBLISHED`, B5 #463), 숙소 공개(`ROOM_PUBLISHED`, [숙소](#숙소)), 설문 처음 열기(`SURVEY_OPENED`, [설문](#설문)), 참석 확인(`ATTENDANCE_CHECK`, [참석 확인](#참석-확인))이다. 운영자의 신청 수정(`APPLICATION_UPDATED_BY_OPERATOR`)은 A12(#462)가 더한다. 참가자 화면(알림함, B5)은 이 목록을 그대로 보이고, 조장·운영진 대상 공지는 만들 때 받는 사람에서 빠지므로 일반 참가자의 목록에 없다(`ParticipantInboxHttpIT`). 화면은 모르는 `kind`를 받으면 `title`·`body`만 보이고 누를 수 없게 한다.
- `count`는 합쳐진 수다. 같은 받는 사람에게 같은 `kind`·같은 `target`의 읽지 않은 알림이 있으면 그 행을 지우고 새 행(`seq` 새로, `count` = 이전 + 1)을 넣는다. 읽은 알림은 합치지 않는다.

### `POST /api/v1/participant/notifications/read`

CSRF가 필요하다. 본문은 셋 중 정확히 하나다.

```json
{ "notificationIds": ["…"] }
{ "target": { "type": "NOTICE", "id": "…" } }
{ "upToSeq": 5821 }
```

- `notificationIds`: 1–50개 UUID. 내 알림이 아닌 id는 조용히 건너뛴다(응답이 같다).
- `target`: `type`(1–32자)과 `id`(UUID, 또는 일정 `SCHEDULE`처럼 id가 없는 대상이면 `null`. `id` 키는 빠질 수 없다). 그 대상을 가리키는 내 알림을 모두 읽음으로 한다.
- `upToSeq`: 1 이상의 정수. 그 `seq` 이하의 내 알림을 모두 읽음으로 한다.
- 키가 없거나 둘 이상이면 `400 VALIDATION_FAILED`(필드 `body`). 다른 키나 잘못된 값은 그 키가 필드다. 본문이 객체가 아니면 필드 `body`.
- 이미 읽은 알림은 `readAt`을 바꾸지 않는다. `200` 본문은 `{ "unreadCount": 0 }`이다.

### 저장

`V20__participant_feed_and_notifications.sql`.

- `participant_feed_versions`: 행사당 한 행(`space_id`, `event_id` 기본 키), 열 `home`·`schedule`·`notices`·`groups`·`rooms`·`meal_order`·`updated_at`. 처음 오를 때 만든다. 행이 없으면 모두 0이다. 마이그레이션 때 이미 조 편성 공개본이 있는 행사는 `groups`를 공개본 수로 채웠다(`features.groups`가 꺼지지 않게).
- `notifications`: 참가자·운영자 알림 한 테이블. `recipient_kind`가 `PARTICIPANT`면 `recipient_participant_id`, `OPERATOR`면 `recipient_user_id`만 있다. `title` 80자, `body` 200자, `count` ≥ 1, `seq`는 전체에서 늘어나는 번호. 색인은 참가자 목록·참가자 미읽음(부분 색인)·운영자 목록·대상(`event_id`, `target_type`, `target_id`). 보존은 행사 데이터와 같다.
- 둘 다 DB에만 있다. 서버 메모리에 두는 값은 없다.
- 운영자 알림 경로와 `operator_notices` 이전은 아래 [운영자 알림·갱신 확인](#운영자-알림갱신-확인)에 있다.

## 참가자 웹 푸시

D7(#582, [DEC-098](../../docs/product/PRODUCT_DECISIONS.md)). 참가자 세션 쿠키. `PUT`·`DELETE`는 CSRF가 필요하다. 응답은 `Cache-Control: no-store`이고 감사 기록은 없다.

### `GET /api/v1/participant/push`

```json
{ "available": true, "publicKey": "BPpROK…" }
```

- 서버에 VAPID 키가 없거나 키가 틀리면 `{ "available": false, "publicKey": null }`이다. 화면은 이때 아무것도 보이지 않는다.
- `publicKey`는 브라우저 `pushManager.subscribe`의 `applicationServerKey`(base64url, 65바이트 점)다.

### `PUT /api/v1/participant/push-subscription`

본문은 브라우저 `PushSubscription.toJSON()` 그대로다(다른 키는 무시한다).

```json
{ "endpoint": "https://fcm.googleapis.com/fcm/send/…", "keys": { "p256dh": "B…", "auth": "…" } }
```

- `204`. 이 세션의 구독으로 저장한다. 같은 `endpoint`(같은 브라우저)가 이미 있으면 이 세션·참가자로 옮긴다(같은 휴대폰에서 다른 사람이 들어와 켠 경우).
- 참가자 한 명에 휴대폰 5대까지(`scene.push.devices-per-participant`). 넘으면 가장 오래된 것을 지운다.
- `endpoint`는 1,024자 이하의 `https` 주소이고 호스트가 알려진 푸시 서비스(`fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, 설정 `scene.push.allowed-hosts`)여야 한다. 아니면 `400 VALIDATION_FAILED`(필드 `endpoint`). `p256dh`는 65바이트 점, `auth`는 16바이트(base64url)가 아니면 필드 `p256dh`·`auth`.
- 푸시가 꺼져 있으면 `404 RESOURCE_NOT_FOUND`.

### `DELETE /api/v1/participant/push-subscription`

본문 `{ "endpoint": "…" }`. 내 구독 중 그 `endpoint`를 지운다. 없어도 `204`다. 다른 참가자의 구독은 건드리지 않는다.

### 보내는 것

- **종류:** `NOTICE_PUBLISHED`·`SCHEDULE_PUBLISHED`·`SCHEDULE_CHANGED`만 보낸다(`ParticipantPush.KINDS`). 받는 사람은 그 알림 행을 받은 참가자 그대로다(`Notifications.toParticipants`). 조·숙소 공개, 공지 수정, 운영자 수정은 알림함에만 남는다.
- **가족(DEC-130 §10):** 받는 사람이 카카오로 연결돼 있고 `SUBMITTED` 신청이 있으면, 같은 행사·같은 카카오의 사람(가족)이 켠 휴대폰에도 보낸다. 보호자가 한 아이 세션에서 켠 휴대폰이 다른 아이의 알림도 받는다. 한 휴대폰(구독)에는 알림 하나에 한 번만 간다. 지금 종류는 모두 함께 쓰는 알림이라 메시지에 아이 이름을 넣지 않는다.
- **때:** 알림 행을 만든 트랜잭션이 커밋된 뒤 서버 안의 작업 줄(스레드 `scene.push.threads`, 기본 4)에서 보낸다. 롤백되면 보내지 않는다. 공지 발행·일정 공개의 응답은 보내기를 기다리지 않는다.
- **메시지**(RFC 8291 `aes128gcm`로 암호화, VAPID RFC 8292, `TTL` 12시간, `Urgency: high`): 

  ```json
  { "title": "2027 청년부 수련회", "body": "중요 공지", "url": "/participate/{eventId}/notices/{noticeId}", "tag": "notice-{noticeId}" }
  ```

  `title`은 행사 이름(60자), `body`는 알림의 `title`과 `body`를 " · "로 이은 글(#1216, 예: "새 공지 · 저녁 식사 6시", 120자에서 자르고 "…")이다. 공지 본문은 넣지 않는다(알림 `body`는 공지 제목). 일정은 `url` `/participate/{eventId}/schedule`, `tag` `schedule-{eventId}`(여러 번 바뀌어도 휴대폰에 한 줄).
- **응답:** `404`·`410`이면 그 구독을 지운다. 다른 실패는 로그(호스트와 상태 코드)만 남기고 다시 보내지 않는다. 전달 기록 테이블은 없다(알림 행이 기록이다).

### 저장

`V35__participant_push_subscriptions.sql`. `participant_push_subscriptions`(`endpoint` 유일, `p256dh`, `auth`, `participant_id`, `session_id`, `created_at`). `session_id`는 `participant_sessions`를 `ON DELETE CASCADE`로 가리켜 로그아웃·생년월일로 들어오게 하기·신청 취소로 세션이 지워지면 구독도 지워진다.

## 운영자 알림·갱신 확인

운영자가 화면 안에서 받는 알림과 운영자 화면의 주기 확인이다([DEC-080](../../docs/product/PRODUCT_DECISIONS.md) §6·§7과 Follow-up #436, [#436](https://github.com/BeomhyunPark/SCENE/issues/436)). 알림은 행사 단위로 본다. 컨트롤러는 `event/notification/OperatorNotificationController`, `event/updates/OperatorUpdatesController`다.

세 경로 모두 운영자 세션이 필요하다(없으면 `401 AUTHENTICATION_REQUIRED`. 참가자 세션 쿠키로는 열리지 않는다). 판정은 다른 운영자 경로와 같은 `EventAccessGate` 순서다: 행사가 없거나 다른 공간이면 `404 RESOURCE_NOT_FOUND`, 운영자에서 제거됐거나 공간을 떠났으면 `403 NOT_A_MEMBER`. 그 위에 **그 행사의 운영자**(`event_users` 행)여야 한다. 운영자 행이 없는 활성 공간 멤버(공간 `OWNER`·`ADMIN` 포함)도 `403 NOT_A_MEMBER`다(받는 사람별 목록이라 그 행사에 그 사람의 목록이 없다). 권한 키는 보지 않는다(받은 것만 본다). 응답은 `Cache-Control: no-store`이고 audit을 남기지 않는다. 행사 상태로 막지 않는다. IP 제한이 없다.

### `GET /api/v1/operator/events/{eventId}/notifications?before={seq}&limit=30`

[참가자 경로](#get-apiv1participantnotificationsbeforeseqlimit30)와 같은 쿼리·응답이다. 받는 사람이 세션의 운영자이고 그 행사인 행만 준다.

### `POST /api/v1/operator/events/{eventId}/notifications/read`

CSRF가 필요하다. [참가자 경로](#post-apiv1participantnotificationsread)와 같은 본문·응답이다. 다른 운영자의 알림 id는 조용히 건너뛴다(그 알림은 바뀌지 않고 응답은 없는 id를 보낸 것과 같다).

### `GET /api/v1/operator/events/{eventId}/updates`

열린 운영자 화면이 보이는 동안 `pollAfterSeconds` 안팎마다 부른다. 값이 바뀐 것만 다시 읽는다.

`200`

```json
{
  "notifications": { "latestSeq": 9012, "unreadCount": 3 },
  "notices": 8,
  "schedule": 0,
  "checkIns": 154,
  "pollAfterSeconds": 15,
  "serverTime": "2027-01-22T05:30:12Z"
}
```

| 키 | 뜻 |
| --- | --- |
| `notifications` | 세션 운영자의 그 행사 알림 최대 `seq`(없으면 0)와 읽지 않은 수(100에서 멈춘다). 화면은 `latestSeq`가 바뀌면 알림 목록·배지를 다시 읽는다 |
| `notices` | 운영자 범위 공지 값(`NoticeBoardVersions.read`, 행사당 한 행). 대상·상태와 상관없이 공지 쓰기마다 오른다. 운영자 공지 화면(D3)이 이 값으로 다시 읽는다 |
| `schedule` | 일정표 작업본 `boardVersion`(`ScheduleBoards.boardVersion`, 처음은 0). 운영자 일정 화면이 쓴다 |
| `checkIns` | 그 행사 `checkin_logs`의 최대 `seq`(체크인·취소), 없으면 0. 현장 현황(E1)이 쓴다 |

- `pollAfterSeconds`는 설정 `scene.operator.poll-after-seconds`(기본 15, 10–300 밖은 가까운 끝으로 맞춘다. 홈서버 `.env`의 `SCENE_OPERATOR_POLLAFTERSECONDS`)다.
- 한 요청의 SQL은 열두 문장이다(2026-11-20 `OperatorUpdatesCostIT`): Spring Session의 세션 읽기·갱신·다시 읽기 셋(모든 운영자 경로가 같다), 운영자 경로 공통 판정 다섯(행사, 공간 안의 행사, 역할, 공간 멤버십, 넘긴 소유 권한), 알림 요약·공지 값·일정 작업본 버전·체크인 `seq` 하나씩. 목록·공개본·신청 테이블은 읽지 않는다.

### 운영자가 받는 알림

| `kind` | `target` | 받는 사람 | 만드는 때 | 제목·본문 |
| --- | --- | --- | --- | --- |
| `APPLICATION_REVISED` | `APPLICATION`, 지금 신청 id | 만드는 순간 그 행사에서 유효한 `PARTICIPANT_READ`를 가진 운영자 | 참가자가 신청을 고쳐 새 revision이 생길 때(`PUT /participant/application`) | "김OO님이 신청 내역을 수정했어요" · 바뀐 질문 제목("참석 방식, 이동 수단") |
| `APPLICATION_RESUBMITTED` | 같음 | 같음 | 같은 사람(같은 카카오, 또는 같은 전화·맞는 생년월일)이 다시 신청해 수정이 될 때(공개 신청 `200`) | "김OO님이 다시 신청해 내용을 바꿨어요" · 바뀐 질문 제목 |
| `APPLICATION_CANCELLED` | `APPLICATION`, 취소된 신청 id | 같음. 취소한 운영자는 뺀다 | 신청 취소(DEC-084) | "김OO님의 신청이 취소됐어요" (본문 없음, 사유 없음) |
| `APPLICATION_RESTORED` | `APPLICATION`, 지금 신청 id | 같음. 되돌린 운영자는 뺀다 | 운영자 되돌리기, 취소된 사람의 다시 신청(DEC-084 §5) | "김OO님의 신청 취소를 되돌렸어요" / "김OO님이 취소된 신청으로 다시 신청했어요" |
| `APPLICATION_REVISED`(운영자 수정) | 같음 | 같음. 고친 운영자는 뺀다 | 운영자가 신청을 고쳐 새 revision이 생길 때(DEC-088) | "박운영님이 김OO님의 신청 내역을 수정했어요"(고친 운영자 표시 이름) · 바뀐 질문 제목 |
| `APPLICATION_ADDED` | `APPLICATION`, 새 신청 id | 같음. 추가한 운영자는 뺀다 | 운영자가 참가자를 직접 추가할 때(DEC-088) | "김OO님을 운영자가 직접 추가했어요" (본문 없음) |
| `LIFECYCLE_OVERRIDE` | `EVENT`, 행사 id | 넘긴 소유 권한이 끝나지 않은 행사 `OWNER` | 공간 소유자가 대신 시작·종료·다시 열기 등을 할 때 | "행사 상태를 공간 소유자가 바꿨어요" · "행사를 종료했어요" 등 |
| `TASK_ASSIGNED` | `TASK`, 업무 id | 새 주 담당자(부담당자에서 올라온 사람 포함), 원래 담당자가 아니던 새 부담당자. 지정한 본인은 뺀다 | 업무 만들기·수정(#834). 푸시·이메일은 없다 | "박운영님이 나를 주 담당자로 지정했어요" / "…나를 부담당자로 지정했어요"(지정한 운영자 표시 이름) · 업무 제목. 누르면 업무 상세(`/events/{eventId}/tasks/{taskId}`) |

- 유효 권한은 `PermissionEvaluator`(역할 기본값 + 사람별 `GRANT` − `REVOKE`, 넘긴 OWNER는 저장된 GRANT만)다. 기본값으로는 OWNER·MANAGER가 받고, STAFF는 `GRANT`를 받아야, MANAGER도 `REVOKE`되면 받지 않는다. 운영자에서 제거됐거나 공간을 떠나 `event_users` 행이 없는 사람은 받지 않는다. 받는 사람 계산은 그 행사 운영자 수와 상관없이 SQL 한 문장(`event_users` + 그 권한의 override)이다.
- **바뀐 답이 없어 revision이 생기지 않으면** 알림도 없다. 같은 사람이 아닌 재신청(`409`)도 없다. 알림은 revision·상태 변경과 **같은 트랜잭션**에서 넣는다. 변경이 실패하면 알림도 없다.
- 제목·본문에는 이름과 바뀐 질문 제목까지만 넣는다. 답의 내용·전화번호·생년월일·카카오 회원번호·취소 사유는 넣지 않는다. 신청 상세에서 권한대로 본다.
- revision마다 `applications` 행이 새로 생기므로, 새 알림을 넣기 전에 그 참가자의 모든 revision을 가리키던 알림(읽은 것 포함)의 `target.id`를 지금 신청 id로 옮긴다. 그래서 같은 참가자가 다섯 번 고치면 읽지 않은 알림이 한 줄(`count` 5)이고, 어느 알림을 눌러도 지금 신청 상세(`/events/{eventId}/participants/{applicationId}`)로 간다. 변경 이력은 상세의 revision 목록에서 본다.
- 공지 서버(D2)는 `STAFF_NOTICE_PUBLISHED`(`NOTICE`)를 같은 목록에 만든다. 화면은 모르는 `kind`나 아직 화면이 없는 대상을 누를 수 없게 그린다.

### 운영자 알림 설정 (#1212)

운영자 한 사람이 이 행사에서 받을 알림 종류를 끈다. 꺼진 종류는 알림 행을 만들지 않는다(목록·읽지 않은 수에 안 나옴). 다시 켜도 그동안 건너뛴 알림은 돌아오지 않는다. 접근은 알림 목록과 같다. 감사 기록 없음.

| 주제 | 종류 |
|---|---|
| `ALL` (전체) | 끄면 아래 네 주제를 모두 막는다. 아래 주제의 저장값은 그대로 둔다 |
| `APPLICATION_CHANGE` (신청 수정) | `APPLICATION_REVISED`, `APPLICATION_RESUBMITTED`, `APPLICATION_ADDED` |
| `APPLICATION_CANCEL` (신청 취소) | `APPLICATION_CANCELLED`, `APPLICATION_RESTORED` |
| `TASK` (업무 배정) | `TASK_ASSIGNED` |
| `STAFF_NOTICE` (운영진 공지) | `STAFF_NOTICE_PUBLISHED`, `STAFF_NOTICE_UPDATED` |

`LIFECYCLE_OVERRIDE`는 끌 수 없다.

- `GET /api/v1/operator/events/{eventId}/notification-settings` — `{"off": ["APPLICATION_CHANGE"]}`.
- `PUT /api/v1/operator/events/{eventId}/notification-settings/{topic}` — CSRF가 필요하다. 본문 `{"on": false}`. 같은 모양으로 답한다. 모르는 주제는 `404 RESOURCE_NOT_FOUND`, `on`이 불리언이 아니면 `400 VALIDATION_FAILED`.

### 운영자 웹 푸시 (#1214)

운영자 한 사람의 브라우저(휴대폰·PC)마다 한 줄. 운영자 알림 행이 만들어질 때(종류별 끄기 #1212를 거친 뒤) 그 사람의 모든 브라우저로 보낸다. 잠금 화면에는 행사 이름과 알림의 `title` · `body`(참가자와 같은 모양, #1216)가 보인다. 누르면 `/events/{eventId}/notifications`.

- `GET /api/v1/operator/push` — `{"available": true, "publicKey": "…"}`. 서버 키가 없으면 `false`, `null`.
- `PUT /api/v1/operator/push-subscription` — CSRF. 본문은 브라우저의 `PushSubscription.toJSON()`. 204. 키가 없으면 404.
- `DELETE /api/v1/operator/push-subscription` — CSRF. 본문 `{"endpoint": "…"}`. 204. 화면은 로그아웃 전에 부른다.

### 조직 알림

조직 자체의 알림이다([DEC-102](../../docs/product/PRODUCT_DECISIONS.md), [#604](https://github.com/BeomhyunPark/SCENE/issues/604)). 받는 사람은 그 조직의 활성 `OWNER`뿐이다. 컨트롤러는 `space/notification/SpaceNotificationController`다. 운영자 세션이 필요하고(`401`), 조직이 없으면 `404 RESOURCE_NOT_FOUND`, 떠난 사람은 `403 NOT_A_MEMBER`, `ADMIN`·`MEMBER`는 `403 FORBIDDEN`이다. 응답은 `Cache-Control: no-store`이고 audit을 남기지 않는다.

- `GET /api/v1/operator/spaces/{spaceId}/notifications?before={seq}&limit=30` — 행사 알림 목록과 같은 쿼리·응답(`items`, `unreadCount`, `nextBefore`). 항목은 `notificationId`, `seq`, `kind`, `target`, `title`, `body`, `createdAt`, `readAt`(`important`·`count`는 없다. 합치지 않는다).
- `POST /api/v1/operator/spaces/{spaceId}/notifications/read` — CSRF가 필요하다. 본문은 `{"notificationIds": ["…"]}`(1–50개) 또는 `{"upToSeq": 12}` 중 하나다. 다른 사람의 알림 id는 조용히 건너뛴다. 응답 `{"unreadCount": 0}`.

| `kind` | `target` | 받는 사람 | 만드는 때 | 제목·본문 |
| --- | --- | --- | --- | --- |
| `SPACE_EVENT_CREATED` | `EVENT`, 행사 id | 활성 `OWNER`. 행사를 만든 사람은 뺀다 | 행사를 만들 때 | "새 행사가 만들어졌어요" · "행사 이름 · 만든 사람 님" |
| `SPACE_MEMBER_JOINED` | `MEMBER`, 들어온 사람 id | 같음. 들어온 사람은 뺀다 | 조직 초대를 수락해 새로 멤버가 되거나(다시 `ACTIVE`가 되는 것 포함) 할 때. 이미 멤버였으면 없다 | "새 멤버가 들어왔어요" · "이름 님이 초대를 수락했어요" |
| `SPACE_MEMBER_LEFT` | `MEMBER`, 나간 사람 id | 같음 | 멤버가 조직을 나갈 때 | "멤버가 조직을 나갔어요" · "이름 님" |

저장은 `V37__space_notifications.sql`의 `space_notifications`(더하기만)다. 알림은 일어난 일과 **같은 트랜잭션**에서 넣는다.

### 저장

- `V24__operator_notices_to_notifications.sql`이 `operator_notices`의 행을 `notifications`로 옮긴다: `recipient_kind = 'OPERATOR'`, `kind = 'LIFECYCLE_OVERRIDE'`, `target_type = 'EVENT'`, `target_id = event_id`, 제목 "행사 상태를 공간 소유자가 바꿨어요", `read_at = created_at`(읽은 상태), id는 그대로. 그 뒤 코드는 `notifications`에만 쓴다.
- **`operator_notices` 테이블은 지우지 않았다.** 배포가 실패해 옛 코드로 되돌려지면 옛 코드가 그 테이블에 쓰기 때문이다(추가만 하는 마이그레이션). 수련회가 끝나고 되돌릴 일이 없어진 뒤 다음 마이그레이션에서 `DROP TABLE operator_notices`를 한다. 그 사이에 옛 코드가 쓴 행이 있으면 그 마이그레이션이 같은 방식으로 한 번 더 옮긴다.
- 모두 DB에만 있다. 서버 메모리에 두는 상태가 없다.

## 행사 개요

#1208, DEC-127 §9. 운영자 세션 쿠키. 컨트롤러는 `event/overview/EventOverviewController`다. 표는 `event_overviews`(행사당 한 줄, 없으면 모두 `null`).

### `GET /api/v1/operator/events/{eventId}/overview`

```json
{ "purpose": "새가족 정착", "audience": "청년부 40명", "budgetWon": 4000000 }
```

- 세 값 모두 `null`일 수 있다. 권한은 행사 읽기(`EVENT_READ`)이거나 공간 OWNER·ADMIN.

### `PUT /api/v1/operator/events/{eventId}/overview`

- 본문은 위와 같은 모양이고 세 값을 통째로 바꾼다(빠진 값·빈 글은 `null`). CSRF 필요. 권한은 `EVENT_UPDATE`, 끝난·보관된 행사는 행사 정보와 같은 `409`.
- `400 VALIDATION_FAILED`(`field`): `purpose` 200자, `audience` 100자 초과, `budgetWon`이 정수가 아니거나 0 미만·100억 초과.
- 행사 휴지통 영구 삭제 때 함께 지운다. 개인정보 삭제(DEC-113)에서는 남긴다(사람 정보가 아님).

## 준비 업무 추천

[DEC-100](../../docs/product/PRODUCT_DECISIONS.md), #619. 운영자 세션 쿠키. `POST`는 CSRF가 필요하고 본문은 없다. 저장하는 것이 없어 감사 기록은 없다. 컨트롤러는 `event/task/suggest/TaskSuggestController`다. 고른 후보는 화면이 `POST …/tasks`(`checklist`·`dueDate` 포함)로 만든다.

### `GET /api/v1/operator/task-suggest`

```json
{ "available": true }
```

서버에 `ANTHROPIC_API_KEY`가 없으면 `false`이고 화면은 "추천 받기"를 보이지 않는다. 응답은 `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/task-suggest`

```json
{ "suggestions": [ { "title": "회비 안내", "checklist": ["금액 정하기", "계좌 안내"], "dueDate": "2027-01-06" } ] }
```

- 후보는 최대 10개, 체크 항목은 후보마다 최대 3개(#1363)(각 80자 이하), `title`은 60자 이하다. 이미 있는 업무와 같은 제목(공백 무시)과 비어 있거나 긴 후보는 서버가 버린다. `dueDate`는 모델이 말한 "행사 N일 전"을 서버가 `행사 시작일 − N일`로 바꾼 값이고, 시작일이 없거나 오늘보다 이전이면 `null`이다.
- 밖으로 가는 것: 행사명(연락처 가림), 행사 종류 이름, 기간 일수, 시작까지 남은 날, 장소 이름, 이미 있는 업무 제목, 같은 공간에서 같은 종류로 가장 최근에 끝난 행사(종료·보관, 휴지통 제외)의 이름(#1359, 연락처 가림)과 회고 본문(#1202, 2,000자까지. 넘으면 "다음에는"과 "아쉬운 점"을 먼저 남긴다), 행사 개요(#1208)의 목적·대상(연락처 가림)과 예산의 대략 크기("약 300만 원"), 일정표(일차·시작 시각·제목·장소, 40줄까지)와 신청 인원 수(DEC-163, 있을 때만). 회고 속 이름은 `[이름]`으로 바꿔 보낸다: 그 행사 참가자와 공간 멤버 이름(세 글자 이상 한글 이름은 성 뺀 이름도), 그리고 호칭(님·씨·형·간사·목사 등) 앞 단어. 전화번호·이메일은 `[연락처N]`으로 바꿔 보낸다. 참가자·운영자 이름은 따로 보내지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 업무 쓰기와 같은 `404`·`403 FORBIDDEN`(`TASK_WRITE`) → `409 EVENT_ARCHIVED` → `429 AI_DAILY_LIMIT`(`scope`: `EVENT`·`SPACE`) → `502 AI_FAILED`.
- 무료 첫 추천(#1185): 업무가 하나도 없는 행사에서 이 기능의 첫 응답은 공간 크레딧을 보지도 깎지도 않는다(`ai_usage`에 크레딧 0으로 남김). 그 다음 호출부터는 다른 AI 기능처럼 크레딧을 확인·차감한다. 일일 제한은 그대로 적용된다.
- 하루 상한은 공지 다듬기와 같은 설정(행사 30·공간 100)이고 기능 이름 `TASK_SUGGEST`로 따로 센다. 모델을 부르기 전에 센다(실패도 센다). 저장은 `ai_daily_calls`.
- `502 AI_FAILED`: 시간 초과(85초), API 오류, 거절·출력 잘림, 후보가 하나도 없는 응답.
- 로그에는 행사 id·모델·결과·후보 수·토큰 수·걸린 시간(`ms`)·첫 후보까지 걸린 시간(`firstMs`, 하나도 없으면 -1)만 남는다. 장소·업무 제목·후보는 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/task-suggest/stream`

#1363. 위와 같은 추천을 후보가 완성되는 대로 하나씩 보낸다. 화면(행사 만들기, 할 일)은 이 경로를 쓴다. 본문은 없고 CSRF가 필요하다. 응답은 `text/event-stream`이다.

```
event: task
data: {"title":"회비 안내","checklist":["금액 정하기","계좌 안내"],"dueDate":"2027-01-06"}

event: done
data: {}
```

- 보내는 정보, 후보 검증, 판정 순서, 하루 상한, 무료 첫 추천은 위와 같다.
- 첫 후보를 보내기 전의 거절과 실패는 위와 같은 problem 응답(`404`·`403`·`409`·`429`·`502`)이다.
- 첫 후보를 보낸 뒤 실패하면 `event: failed`(`{"code":"AI_FAILED"}`)로 끝난다. 이미 보낸 후보는 그대로 쓸 수 있다. `done`도 `failed`도 없이 끊기면 화면은 실패로 본다.
- 크레딧은 답이 끝까지 왔을 때만 깎는다. 화면이 먼저 떠나도 서버는 답을 끝까지 받고 평소처럼 센다.

### `POST /api/v1/operator/events/{eventId}/tasks/{taskId}/checklist-suggest`

#1072. 업무 상세의 "AI로 체크리스트 추천". 본문은 없다. 저장하는 것이 없어 감사 기록은 없다. 고른 항목은 화면이 [`POST …/items`](#post-apiv1operatoreventseventidtaskstaskiditems)로 하나씩 넣는다.

```json
{ "items": ["탑승 명단 만들기", "교회 앞 집결 안내"] }
```

- 항목은 최대 8개(각 80자 이하)이고, 업무에 남은 자리(20개 − 지금 항목 수)를 넘지 않는다. 이미 있는 항목과 같은 것(공백 무시)·겹치는 것·빈 것·긴 것은 서버가 버린다. 모두 버려지면 `items`는 `[]`다.
- 밖으로 가는 것(사용자 결정 2026-12-10, A안): 행사 종류 이름, 업무 제목, 업무 설명(2000자까지), 이미 있는 항목, 일정표와 같은 팀의 다른 업무 제목(DEC-163, 누른 사람이 볼 수 있을 때만, 일정 40줄·업무 30개까지, 연락처는 지움). 전화번호·이메일은 `[연락처N]`으로 바꿔 보내고 돌아온 항목에서 되돌린다. 설명에 적힌 사람 이름은 그대로 간다. 행사 이름·참가자·담당자 이름은 보내지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 행사 `404`·`403` → `404`(업무 없음) → `403 FORBIDDEN`(항목 추가와 같은 사람: `TASK_WRITE` 또는 담당자) → `409 EVENT_ARCHIVED` → `409 INVALID_TASK_STATE`(`TASK_DONE`·`TASK_CANCELLED`) → `400`(필드 `checklist`, 20개가 참) → `429 AI_DAILY_LIMIT`·`AI_CREDITS_EXHAUSTED` → `502 AI_FAILED`. 막히는 요청은 모델을 부르지 않고 하루 상한도 세지 않는다.
- 하루 상한·크레딧은 `TASK_SUGGEST`와 같은 설정이고 기능 이름 `TASK_CHECKLIST`로 따로 센다.
- `502 AI_FAILED`: 시간 초과, API 오류, 거절·출력 잘림, 항목이 하나도 없는 응답.
- 로그에는 행사·업무 id, 모델, 결과, 항목 수, 토큰 수, 걸린 시간만 남는다. 제목·설명·항목은 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/tasks/checklist-suggest`

#1459. 새 할 일 만들기의 "AI로 체크리스트 추천". 아직 저장하지 않은 할 일이라 적은 내용을 본문으로 보낸다. 저장하는 것은 없다.

```json
{ "title": "차량 배차", "description": "45인승 2대", "checklist": ["버스 예약"], "teamId": null }
```

- 본문은 `POST …/tasks`와 같은 규칙으로 읽는다(`title` 필수). `teamId`는 "다른 할 일"을 어느 팀에서 볼지 정한다. 팀 STAFF는 늘 자기 팀이다.
- 응답, 항목 검증, 밖으로 가는 것, 하루 상한(`TASK_CHECKLIST`)·크레딧, `502`는 위와 같다.
- 판정 순서: `404`(키 없음) → 행사 `404`·`403` → `403 FORBIDDEN`(`TASK_WRITE` 없음) → `400`(필드) → `409 EVENT_ARCHIVED` → `400`(필드 `checklist`, 20개가 참) → `429` → `502`.

## 다음 할 일

[DEC-122](../../docs/product/PRODUCT_DECISIONS.md), #1076 (상위 #1075, 화면 #1077). 운영자 행사 홈 맨 위 "다음 할 일"이 쓴다. 운영자 세션 쿠키. `POST`는 CSRF가 필요하고 본문은 없다. 저장하는 것이 없어 감사 기록은 없다. 컨트롤러는 `event/nextstep/NextStepController`다.

화면은 홈을 열 때 `GET`을 한 번 읽는다. 순서를 묻는 것은 [AI에게 묻기](#ai에게-묻기)로 옮겼고(DEC-193), 그 서버가 아래 `ask`와 같은 일을 부른다. AI가 순서를 정하는 것은 행사 OWNER가 물을 때만이다(사용자 결정 2026-12-11). 문구와 버튼은 화면이 `action`·`count`·`feature`로 만든다. `feature`가 있으면 버튼은 [`PUT …/features/{feature}`](#행사-기능)로 그 기능을 켠 뒤 아래 표의 화면으로 간다(시스템이 묻지 않고 켜지 않는다, DEC-120 §5).

### `GET /api/v1/operator/events/{eventId}/next-steps`

코드 규칙만 쓴다. AI를 부르지 않고 크레딧·하루 상한과 상관없다.

```json
{
  "eventStatus": "DRAFT",
  "askAvailable": true,
  "askAllowed": true,
  "steps": [
    { "action": "EVENT_INFO", "count": null, "feature": null },
    { "action": "ASSIGN_GROUPS", "count": 23, "feature": "groups" },
    { "action": "ASSIGN_ROOMS", "count": 21, "feature": "rooms" }
  ]
}
```

- `steps`: 지금 할 일을 우선순위대로 최대 3개. 없으면 `[]`이다("미완료"가 아니다, DEC-025). 보관(`ARCHIVED`) 행사는 늘 `[]`.
- `count`: 그 할 일의 근거 숫자(뜻은 아래 표). 없으면 `null`. 다른 화면의 응답 값을 그대로 쓴다.
- `feature`: 이 할 일이 켜야 하는 기능 키(`groups`·`rooms`·`meals`·`rides`·`checkin`·`wrapup`). 이미 켜져 있거나 기능과 상관없으면 `null`. 값이 있는 항목은 기능을 켤 수 있는 행사 OWNER(`EVENT_LIFECYCLE`)만 받는다.
- `askAvailable`: 서버에 `ANTHROPIC_API_KEY`가 있는지. 누구에게나 같다. 따로 확인 경로는 없다. DEC-193부터 앱은 이 값과 `askAllowed`를 읽지 않는다(예전에 열어 둔 화면을 위해 남긴다).
- `askAllowed`: 읽는 사람이 물어볼 수 있는지. 기능 켜기와 같은 기준(유효 `EVENT_LIFECYCLE`, 곧 행사 OWNER)이다. AI에게 묻기도 이 값으로 AI의 순서와 규칙의 순서를 가른다.
- 각 운영자는 자기가 할 수 있는 항목만 받는다(아래 표의 권한). 할 수 있는 것이 없으면 `[]`다.
- 판정 순서: 행사 `404` → `403 FORBIDDEN`(행사 읽기: `EVENT_READ`, 또는 행사 줄이 없어도 공간 소유자·관리자. 기능 읽기와 같은 기준이고, 행사 권한이 없는 관리자는 빈 목록을 받는다) → `200`. 응답은 `Cache-Control: no-store`.

| `action` | 언제(상태: 조건) | `count` | 권한(기능이 켜져 있을 때) | 화면 |
|---|---|---|---|---|
| `START_EVENT` | 준비 중: 오늘이 행사 첫날~마지막 날(DEC-111) | `null` | `EVENT_LIFECYCLE` | 홈의 "행사 운영 시작" |
| `END_EVENT` | 준비 중·진행 중: 마지막 날이 지남 | `null` | `EVENT_LIFECYCLE` | `/events/{id}/end` |
| `EVENT_INFO` | 준비 중: 시작일이 없거나 장소가 비어 있음 | `null` | `EVENT_UPDATE` | `/events/{id}/settings` |
| `TASKS_OVERDUE` | 준비 중: 준비 업무(`tasks`) 켜짐, 마감일이 오늘 전인 열린 업무(`TODO`·`DOING`) > 0. 업무는 내가 담당자인 것, 그리고 `TASK_WRITE`가 있으면 담당자가 없는 것(#1187) | 그 업무 수 | 없음(위 업무 범위로 정함) | `/events/{id}/tasks` |
| `TASKS_DUE` | 준비 중: 위와 같은 업무 중 마감 지난 것이 없고, 마감일이 오늘~3일 뒤인 것 > 0 | 그 업무 수 | 없음 | `/events/{id}/tasks` |
| `SET_UP_FORM` | 준비 중: 신청 0명이고 신청서가 없거나 설정 카드로 만들지 않음(신청 집계 `formId: null` 또는 `fromSetup: false`) | `null` | `FORM_WRITE` | `/events/{id}/participants/setup` |
| `OPEN_REGISTRATION` | 준비 중: 신청 0명, 설정 카드 신청서가 있고 신청 상태가 `CLOSED`(신청서 목록의 `registration`과 같은 계산) | `null` | `FORM_WRITE` | `/events/{id}/participants/setup` |
| `SHARE_ADDRESS` | 준비 중: 신청 0명, 설정 카드 신청서가 있고 신청 상태가 `OPEN` (#1440). 화면은 이동하지 않고 그 자리에서 주소·QR 창을 연다 | `null` | `FORM_WRITE` | 없음(주소·QR 창) |
| `ADD_SCHEDULE` | 준비 중: 일정표 항목 0개 | `null` | `SCHEDULE_WRITE` | `/events/{id}/schedule` |
| `PUBLISH_SCHEDULE` | 준비 중: 일정표에 공개 전 변경 있음 | `pendingChanges.added + changed + removed`(홈 "공개 전 변경 n"과 같음) | `SCHEDULE_WRITE` | `/events/{id}/schedule` |
| `INVITE_OPERATORS` | 준비 중: 행사 운영진(`event_users`)이 1명이고 대기 중(`PENDING`) 초대가 없음(#1187) | `null` | `EVENT_USER_MANAGE`(행사 OWNER) | `/events/{id}/operators`(운영 멤버) |
| `CHECK_ATTENDANCE` | 준비 중: 신청 있음, 시작까지 1~7일, [참석 확인](#참석-확인)을 시작하지 않음 | 신청 집계 `total` | `PARTICIPANT_WRITE` | `/events/{id}/participants?check=start` |
| `ASSIGN_GROUPS` | 준비 중: 조 꺼짐, 신청 있음 | 신청 집계 `total` | (켜기만, OWNER) | `/events/{id}/groups` |
| `ASSIGN_GROUPS` | 준비 중: 조 켜짐, 미배정 > 0 | 조 편성판 `publication.unassignedCount` | `GROUP_WRITE` | `/events/{id}/groups` |
| `PUBLISH_GROUPS` | 준비 중: 조 켜짐, 미배정 0, 공개 전 변경 있음 | 조 편성판 `publication.changedParticipantCount` | `GROUP_WRITE` | `/events/{id}/groups` |
| `ASSIGN_ROOMS` | 준비 중: 숙소 꺼짐, 신청서가 숙박을 물음(신청 집계 `lodging` ≠ `null`), 숙박 대상 > 0 | 숙소 배정판 `publication.eligibleCount` | (켜기만, OWNER) | `/events/{id}/rooms` |
| `ASSIGN_ROOMS` | 준비 중: 숙소 켜짐, 미배정 > 0 | 숙소 배정판 `publication.unassignedCount` | `ROOM_WRITE` | `/events/{id}/rooms` |
| `PUBLISH_ROOMS` | 준비 중: 숙소 켜짐, 미배정 0, 공개 전 변경 있음 | 숙소 배정판 `publication.changedParticipantCount` | `ROOM_WRITE` | `/events/{id}/rooms` |
| `ASSIGN_RIDES` | 준비 중: 차량 꺼짐, 신청서가 교통을 물음(차량판 `transportAsked`), 차량 필요 > 0 | 차량판 `publication.eligibleCount` | (켜기만, OWNER) | `/events/{id}/rides` |
| `ASSIGN_RIDES` | 준비 중: 차량 켜짐, 미배정 > 0 | 차량판 `publication.unassignedCount` | `RIDE_WRITE` | `/events/{id}/rides` |
| `PUBLISH_RIDES` | 준비 중: 차량 켜짐, 미배정 0, 공개 전 변경 있음 | 차량판 `publication.changedParticipantCount` | `RIDE_WRITE` | `/events/{id}/rides` |
| `SEND_NOTICE` | 준비 중: 신청 있음, 시작까지 1~7일, 시작 7일 전 0시(행사 시간대)부터 발행한 전체(`ALL`) 대상 공지가 없음(#1187). 조장·운영진만 대상인 공지는 세지 않는다 | 신청 집계 `total` | `NOTICE_WRITE` | `/events/{id}/notices/new` |
| `MEAL_COUNTS` | 준비 중: 식수 꺼짐, 신청서가 식사를 물음(신청 집계 `meals` ≠ `null`), 신청 있음 | 신청 집계 `total` | (켜기만, OWNER) | `/events/{id}/meals` |
| `CHECK_IN` | 준비 중: 체크인 꺼짐, 신청 있음, 시작까지 0~7일 / 진행 중(체크인 가능한 날): 체크인 꺼짐, 신청 있음 | 신청 집계 `total` | (켜기만, OWNER) | `/events/{id}/field` |
| `CHECK_IN` | 진행 중(체크인 가능한 날): 체크인 켜짐, 미도착 > 0 | 미도착 = 체크인 요약 `notCheckedIn − arrival.coming`(현장 운영 칩과 같음) | `CHECKIN_WRITE` | `/events/{id}/field` |
| `PRINT_SHEETS` | 준비 중: 오늘이 행사 전날, 신청 있음, 조나 숙소를 공개한 적 있음 | `null` | `PARTICIPANT_READ` | `/events/{id}/print` |
| `PRINT_NAME_TAGS` | 준비 중: 신청 있음, 시작까지 1~14일(전날까지) | 신청 집계 `total` | `PARTICIPANT_READ` | `/events/{id}/participants/name-tags` |
| `OPEN_SURVEY` | 종료: 설문을 연 적 없음(`status: DRAFT`), 답할 사람 > 0, 아직 열 수 있음(참가자 세션 기간 안. 지나면 설문 열기가 `EVENT_ENDED`로 거절된다) | 설문 `participantCount` | `EVENT_UPDATE` | `/events/{id}/survey` |
| `WRITE_RETROSPECTIVE` | 종료: 회고 글이 비어 있음 | `null` | `EVENT_UPDATE` | `/events/{id}/retrospective` |
| `CLEAN_UP_PRIVACY` | 종료: 남은 참가자 > 0, 설문이 열려 있지 않고, 설문·회고가 켜져 있으면 설문 열기·회고 쓰기가 남아 있지 않음 | 개인정보 지우기 `participants` | 행사 OWNER 또는 공간 OWNER(DEC-113) | `/events/{id}/privacy` |

순서는 표의 위에서 아래다. 준비 중에는 행사 운영 시작·종료 → 행사 정보 → 마감 지난·곧 마감인 업무 → 신청서·신청 받기 → **참가자에게 보일 것**(일정표 → 운영진 초대 → 조 → 숙소 → 차량, 각각 배정 다음 공개 → 안내 공지) → 운영진만 쓰는 식수 → **현장 준비**(체크인 → 전날 인쇄본 → 명찰) 순이다. 명찰은 디자인과 인쇄 시간이 필요해 시작 14일 전부터 전날까지 나오고, 전날 인쇄본은 전날에만 나온다(사용자 결정 2026-12-11)(사용자 결정 2026-12-11). 진행 중에는 미도착 `CHECK_IN`이 맨 위다. 종료에는 설문 → 회고 → 개인정보 지우기이고, 설문·회고(`wrapup`)를 켠 행사는 설문을 열고 회고를 쓴 뒤(그리고 설문을 닫은 뒤)에만 `CLEAN_UP_PRIVACY`가 나온다. 설문·회고를 켜지 않은 행사는 그 둘이 켜기 제안일 뿐이라 개인정보 지우기를 막지 않는다. 같은 `action`은 한 번만 나온다. "신청 있음"은 신청 집계 `total` > 0이다. 날짜는 행사 시간대의 오늘로 판단한다(DEC-131). `OPEN_SURVEY`·`WRITE_RETROSPECTIVE`는 설문·회고(`wrapup`)가 꺼져 있으면 `feature: "wrapup"`으로 OWNER만 받는다. **꺼진 기능 하나는 한 줄로만 제안한다**(사용자 결정 2026-12-11): 같은 `feature`를 켜는 항목은 순서상 첫 항목 하나만 나온다. 그래서 설문·회고가 꺼져 있으면 `OPEN_SURVEY` 한 줄이고 `WRITE_RETROSPECTIVE`는 켠 뒤에 나온다. `GET`의 `steps`와 `ask`의 후보 모두 같다.

### `POST /api/v1/operator/events/{eventId}/next-steps/ask`

DEC-193부터 앱은 이 주소를 직접 부르지 않는다. 예전에 열어 둔 화면을 위해 남긴다.

같은 상태와 **모든** 후보(위 규칙이 만든 전부, 3개로 자르기 전)를 Claude API에 한 번 보내, 후보 중 최대 3개의 순서와 항목마다 한 줄 이유를 받는다.

```json
{
  "steps": [
    { "action": "ASSIGN_GROUPS", "count": 23, "feature": "groups", "reason": "신청한 분들을 먼저 조로 나눠 두면 숙소 배정이 쉬워져요" },
    { "action": "EVENT_INFO", "count": null, "feature": null, "reason": "장소가 정해져야 안내를 보낼 수 있어요" }
  ]
}
```

- `action`·`count`·`feature`는 `GET`의 같은 항목 값 그대로다(모델이 바꾸지 못한다). `reason`은 모델이 쓴 한 줄(1~80자)이다.
- 후보에 없는 `action`, 같은 `action`의 두 번째, 비었거나 80자를 넘는 `reason`은 서버가 버린다(DEC-103 방식). 남은 것이 없으면 `502 AI_FAILED`.
- 후보가 하나도 없으면 모델을 부르지 않고 하루 상한·크레딧도 쓰지 않은 채 `200 { "steps": [] }`.
- 밖으로 가는 것: 행사 종류 이름, 기간 일수, 시작까지 남은 날(또는 진행 중·끝남), 상태 이름, 켠 기능 이름, 신청 인원 수, 후보마다 `action` 키·고정 설명·`count`·기능을 새로 켜는지, 마감이 지났거나 가까운 업무 제목(DEC-163, `TASKS_OVERDUE`·`TASKS_DUE`가 센 것 중 마감이 이른 5개, 연락처는 지움). 행사 이름·장소·참가자·운영자 이름·연락처와 그 밖의 자유 입력 글은 보내지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 행사 `404`·`403`(위 `GET`과 같음) → `403 FORBIDDEN`(`askAllowed`가 `false`: 행사 OWNER가 아님) → `409 EVENT_ARCHIVED` → 후보 없음 `200 []` → `429 AI_CREDITS_EXHAUSTED`([AI 크레딧](#ai-크레딧)) → `429 AI_DAILY_LIMIT`(`scope`: `EVENT`·`SPACE`) → `502 AI_FAILED`.
- 하루 상한·크레딧은 공지 다듬기와 같은 설정이고 기능 이름 `NEXT_STEPS`로 따로 센다. 모델을 부르기 전에 센다(실패도 센다).
- `502 AI_FAILED`: 시간 초과, API 오류, 거절·출력 잘림, 쓸 수 있는 항목이 하나도 없는 응답. 화면은 코드 규칙의 목록을 그대로 둔다.
- 아무것도 저장하지 않고 기능을 켜지 않는다(DEC-066). 로그에는 행사 id·모델·후보 수·결과 수·토큰 수·걸린 시간만 남는다.

## AI 크레딧

#857 (상위 #854). 운영자 세션 쿠키. 컨트롤러는 `ai/credit/AiCreditController`다.

공간(교회·단체)마다 결제일부터 다음 달 결제일 전날까지를 한 달로 치는 크레딧 풀이 하나 있고, 모든 AI 기능(공지 다듬기·업무 추천·조 자동 편성·일정 붙여넣기·회고 초안·다음 할 일 물어보기·시트 AI 채팅·참가자 빠른 수정·AI에게 묻기)이 같은 풀에서 쓴다.

- 차감: 모델이 답한 뒤 실제 입력·출력 토큰 × 모델별 단가(`scene.ai.credits.rates.<모델>`, 100만 토큰당 크레딧, 기본 입력 1,000·출력 5,000)를 올림한 정수. 답을 쓰지 못해도(`502`) 답이 왔으면 차감한다. 기록은 `ai_usage`(누른 사람·기능·모델·토큰·크레딧, 글 없음)와 `ai_credit_months`(공간·기간 첫날·사용량, 한 문장 upsert). `month` 열은 그 기간의 첫날이다.
- 한도: `ai_credit_limits`에 공간 행이 있으면 그 값, 없으면 `scene.ai.credits.monthly-limit`(`SCENE_AI_CREDITS_MONTHLYLIMIT`, 기본 2,000. 1크레딧 ≈ 0.004 USD라 약 1만 1천 원어치).
- 공간의 결제일(`spaces.billing_day`, 1–31) 0시(Asia/Seoul)에 새 기간 행에서 0부터 다시 센다. 따로 도는 작업은 없다. 그 날이 없는 달(예: 31일 결제의 2월)은 그 달 마지막 날에 채운다.
- 결제가 아직 없어서 결제일은 조직을 만든 날(Asia/Seoul)이다(2026-12-17 결정, V71). V71 전에 만든 조직은 `SPACE_CREATED` 감사 기록의 날짜를 쓰고, 그 기록이 없는 조직(처음 공간)은 `NULL`이라 1일이다. 유료 결제를 붙이면 결제가 이 값을 정한다.
- 모든 AI 요청은 하루 상한보다 먼저 남은 크레딧을 본다. 0 이하면 모델을 부르지 않고 하루 횟수도 세지 않은 채 `429 AI_CREDITS_EXHAUSTED`(`limit`, `resetsOn`)다. 조 자동 편성은 이때 기본 규칙(`method: RULE`)으로 나눈다.
- 남은 양을 미리 보고 막는 방식이라, 이미 나간 호출이 동시에 끝나면 한도를 조금 넘을 수 있다. 다음 호출부터 막힌다.

### `GET /api/v1/operator/events/{eventId}/ai-credits`

```json
{ "limit": 2000, "used": 660, "remaining": 1340, "resetsOn": "2027-01-01" }
```

- 행사가 속한 공간의 지금 기간 값이다. `resetsOn`은 다음 결제일(한국 날짜)이다. 행사를 볼 수 있는 운영자(`EVENT_READ`)와 공간 소유자가 읽는다. 그 밖은 행사 읽기와 같은 `404`·`403`. 응답은 `Cache-Control: no-store`.

### `GET /api/v1/operator/ai-usage`

AI 사용 내역([DEC-164](../../docs/product/PRODUCT_DECISIONS.md), #1462). 컨트롤러는 `ai/credit/AiUsageController`, 스키마 `V93__ai_usage_user.sql`.

| 쿼리 | 뜻 |
| --- | --- |
| `spaceId` | 지금 보는 공간. 공간이 없는 협력 운영자는 뺀다 |
| `before` | 앞 쪽의 `nextBefore` |
| `limit` | 1–50, 기본 30 |

```json
{
  "items": [
    { "seq": 812, "createdAt": "2026-12-24T23:40:00Z", "feature": "TASK_SUGGEST", "credits": 18,
      "eventName": "2027년 청년부 겨울수련회", "userName": "김하늘" }
  ],
  "balance": { "limit": 2000, "used": 660, "remaining": 1340, "resetsOn": "2027-01-01" },
  "nextBefore": null
}
```

- `spaceId` 공간의 `OWNER`는 그 공간의 모든 기록을 본다. 그 밖은 어느 공간의 행사든 자기가 누른 것만 보고 `userName`은 `null`이다. 새것부터 준다.
- V93 전 기록은 누가 눌렀는지 몰라 `userName`이 `null`이고, 본인 목록에는 나오지 않는다.
- `eventName`은 완전히 지운 행사면 `null`이다. 본인 목록에서는 그 공간에서 나가고 행사 운영자도 아니면 `null`이다.
- `credits` 0은 무료로 준 호출이다(#1185). `balance`는 `spaceId`가 없으면 `null`이다.
- 멤버가 아닌 공간은 `404 RESOURCE_NOT_FOUND`, 나간 공간은 `403 NOT_A_MEMBER`, 잘못된 값은 `400 VALIDATION_FAILED`. 응답은 `Cache-Control: no-store`.

## 조직 플랜

#889. 운영자 세션 쿠키. 컨트롤러는 `space/plan/SpacePlanController`다. 결제는 아직 없어서(사업자 등록·PG 계약 뒤) 모든 조직이 `FREE`다. 플랜 값은 `space/plan/Plan`에 있다.

| 코드 | 이름 | 월 | 연(10개월 값) | 진행 중인 행사 |
| --- | --- | --- | --- | --- |
| `FREE` | 무료 | 0 | 0 | 1개 |
| `STANDARD` | 스탠다드 | 19,000 | 190,000 | 5개 |
| `PRO` | 프로 | 49,000 | 490,000 | 제한 없음(`null`) |

- 진행 중인 행사는 `lifecycle_status`가 `DRAFT`·`ACTIVE`인 행사다. 종료(`ENDED`)·보관(`ARCHIVED`)은 세지 않는다.
- 한도는 `scene.plans.enforce-limits`(`SCENE_PLANS_ENFORCELIMITS`, 기본 `false`)가 `true`일 때만 지킨다. 그때 [행사 만들기](#post-apiv1operatorspacesspaceidevents)는 권한·본문 검사 뒤, 진행 중인 행사가 플랜 한도 이상이면 `409 PLAN_LIMIT_REACHED`(`plan`, `limit`)다. 동시에 만드는 요청은 서로를 보지 못해 한도를 하나 넘을 수 있다.

### `GET /api/v1/operator/spaces/{spaceId}/plan`

```json
{
  "current": "FREE",
  "activeEvents": 2,
  "limitEnforced": false,
  "yearlyDiscountPercent": 17,
  "plans": [
    { "code": "FREE", "name": "무료", "monthlyPrice": 0, "yearlyPrice": 0, "activeEventLimit": 1 },
    { "code": "STANDARD", "name": "스탠다드", "monthlyPrice": 19000, "yearlyPrice": 190000, "activeEventLimit": 5 },
    { "code": "PRO", "name": "프로", "monthlyPrice": 49000, "yearlyPrice": 490000, "activeEventLimit": null }
  ]
}
```

- 조직의 활성 `OWNER`만 읽는다. 다른 역할은 `403 FORBIDDEN`, 멤버 행이 없으면 `404 RESOURCE_NOT_FOUND`, 떠난 멤버는 `403 NOT_A_MEMBER`. 응답은 `Cache-Control: no-store`.

## 조직 현황

#1390, #1392, DEC-151, DEC-152. 앱을 만든 사람만 여는 보기 전용 조회다. 컨트롤러는 `watch/WatchController`다. 화면 주소는 `/x/{열쇠}`이고 앱 어디에도 링크가 없다.

### `GET /api/v1/operator/watch`

머리말 `X-Watch-Key`에 열쇠를 넣는다. 접속 기록에 경로가 남으므로 경로에는 넣지 않는다.

```json
{
  "spaces": [
    {
      "spaceId": "…",
      "name": "사랑교회 청년부",
      "ownerNames": ["김*표"],
      "memberCount": 2,
      "lastActiveAt": "2026-12-20T01:00:00Z",
      "aiCalls": 4,
      "aiCostUsd": 0.42,
      "events": [
        {
          "eventId": "…", "name": "겨울 행사", "lifecycleStatus": "DRAFT",
          "startDate": "2027-01-09", "endDate": "2027-01-10", "dates": null,
          "formMade": true, "formOpened": true, "applied": true, "applications": 12,
          "schedulePublished": false
        }
      ]
    }
  ],
  "newcomers": [{ "name": "정*우", "signedUpAt": "2026-12-24T05:00:00Z", "lastActiveAt": "2026-12-24T05:20:00Z" }],
  "ai": [{ "feature": "TASK_SUGGEST", "calls": 4, "costUsd": 0.42 }],
  "features": [{ "feature": "rooms", "events": 2 }],
  "errors": [
    {
      "errorId": "…", "spaceId": "…", "spaceName": "사랑교회 청년부", "eventName": "겨울 행사",
      "method": "POST", "route": "/api/v1/operator/events/{eventId}/groups/auto",
      "error": "AI_FAILED", "place": "GroupAutoAssign.ask:210", "times": 2, "lastAt": "2026-12-24T05:10:00Z"
    }
  ]
}
```

- 세션의 검증된 이메일이 `SCENE_WATCH_EMAIL`과 같고 열쇠가 `SCENE_WATCH_KEY`(24자 이상)와 같을 때만 답한다. 다른 계정, 틀린 열쇠, 설정이 없는 서버는 없는 경로와 같은 `404`다(`code` 없음). 세션이 없으면 없는 경로와 같은 `401`이다.
- 참가자 이름·연락처·답변은 읽지 않는다. 조직·행사 이름과 개수만 준다. 사람 이름(조직 대표, 가입자)은 서버가 `김*늘`처럼 가려서 준다. 이메일은 주지 않는다. 휴지통에 있는 행사는 빠진다.
- `lastActiveAt`은 활성 멤버가 앱을 마지막으로 쓴 때다. 여러 조직에 속한 멤버는 모든 조직에 잡힌다.
- `formOpened`는 신청을 받는 중이거나 한 번이라도 신청이 들어왔으면 `true`다. `applications`는 취소한 신청을 빼고 센다.
- `aiCalls`·`aiCostUsd`는 이번 달(1일 0시부터, Asia/Seoul) 답을 받은 AI 호출과 토큰으로 계산한 어림값이다. 크레딧을 받지 않은 호출도 센다. 조직의 크레딧 기간(결제일부터)과 다르다.
- `newcomers`는 Google로 가입했지만 어느 조직에도 속한 적이 없고 맡은 행사도 없는 사람이다.
- `features`는 사람이 직접 켠 행사 수다. V55가 한꺼번에 켠 것과 모든 새 행사에 켜지는 `tasks`는 세지 않는다. 아무도 켜지 않은 기능은 빠진다.
- `errors`는 서버가 5xx로 답한 것 중 지난 7일 안의 것이고, 최근 50개까지다. 같은 조직·행사·자리의 같은 오류는 한 줄이고 `times`가 는다. `route`는 주소가 아니라 경로 모양이다. 오류 문장은 값이 섞일 수 있어 저장하지 않는다. 90일 동안 다시 나지 않으면 지운다(`app_errors`).
- 응답은 `Cache-Control: no-store`.

### `GET /api/v1/operator/watch/spaces/{spaceId}/activity`

한 조직이 한 일을 시간순으로 준다. 여는 조건과 `404`는 위와 같다.

```json
{ "steps": [{ "at": "2026-12-24T05:31:00Z", "kind": "FORM_CREATED", "eventName": "겨울 행사", "detail": null }] }
```

- 최근 200개까지다. 누가 했는지와 누구에게 했는지는 주지 않는다.
- `kind`는 정해 둔 감사 기록 action, 또는 `EVENT_CREATED`·`FORM_CREATED`·`FORM_OPENED`·`FIRST_SCHEDULE_ITEM`·`FIRST_APPLICATION`·`AI`·`ERROR`다. `detail`은 기능 이름, AI 기능, 오류 이름이거나 `null`이다.
- 행사와 신청서를 만든 때는 V81부터 남는다. 그 전 것은 나오지 않는다.

### `GET /api/v1/operator/watch/access`

#1396. 지난 35일의 접속 기록을 최신 순으로 준다. 한 달에 한 번 점검할 때 본다. 여는 조건과 `404`는 위와 같다. 컨트롤러는 `watch/WatchAccessController`다.

```json
{
  "rows": [
    {
      "at": "2026-12-24T03:00:00Z", "kind": "APPLICATIONS_EXPORTED", "name": "박*영",
      "spaceName": "사랑교회", "eventName": "겨울 행사", "reason": null, "count": 42, "ip": "203.0.113.5"
    },
    {
      "at": "2026-12-24T02:30:00Z", "kind": "SIGN_IN_FAILED", "name": null,
      "spaceName": null, "eventName": null, "reason": "GOOGLE_ERROR", "count": null, "ip": "198.51.100.8"
    }
  ],
  "more": false
}
```

- `kind`는 `operator_access_logs`의 `SIGN_IN`·`SIGN_IN_FAILED`·`SIGN_OUT`, 또는 감사 기록 `APPLICANT_CONTACTS_VIEWED`·`APPLICATIONS_EXPORTED`·`NAME_TAGS_READ`·`EVENT_SURVEY_EXPORTED`다.
- `name`은 서버가 가린 표시 이름이다. 계정을 알기 전에 실패한 로그인은 `null`이다. `reason`은 실패한 로그인의 `GOOGLE_ERROR`·`EMAIL_UNVERIFIED`다. `count`는 감사 기록 detail의 사람 수다.
- 최대 1,000줄이다. 더 있으면 `more`가 `true`다.
- 응답은 `Cache-Control: no-store`.

### 새 조직 알림

조직이 만들어지면 `SCENE_WATCH_EMAIL` 계정이 "이 기기에서 받기"를 켠 기기로 푸시를 보낸다. 제목 "새 조직", 본문은 조직 이름이고, 누르면 이 화면이 열린다. 사람 이름은 넣지 않는다. 설정이 비어 있거나 푸시가 꺼진 서버는 보내지 않는다.


### 삭제 요청

#1394, DEC-155. 조직 현황과 같은 열쇠와 계정 검사를 한다. 다른 계정은 없는 경로와 같은 `404`다. 모두 `POST`라 CSRF 머리말이 필요하다.

- `POST /api/v1/operator/watch/deletions/find` `{ "query": "haneul@example.com" }` → `{ "accounts": [...] }`. Google 이메일로 계정을 찾는다. 이메일은 경로에 넣지 않는다. 참가자는 여기서 찾지 않는다. 그 교회의 행사 Owner가 [참가자 삭제](#post-apiv1operatoreventseventidparticipantsparticipantiddelete)로 지운다.
  - 계정: `{ "userId", "name": "김*늘", "signedUpAt", "lastActiveAt", "spaces": [{ "spaceId", "name", "role", "deleted", "events" }], "blocks": [{ "kind", "spaceName", "eventName" }] }`. `deleted`는 계정과 같이 지워지는 조직이다. `kind`는 `SPACE_OWNER`(다른 멤버가 있는 조직의 유일한 대표), `EVENT_OWNER`(다른 Owner가 없는 행사), `RECEIVING`(넘겨받는 중), `RUNNING`(같이 지워질 조직에 진행 중 행사), `SELF`(현황을 여는 계정)다. `blocks`가 비어야 지울 수 있다.
- `POST /api/v1/operator/watch/accounts/{userId}/delete` → `200 { "deletedSpaces": 1 }`. 막히면 `409 CONFLICT`와 `blocks`, 현황을 여는 계정이면 `403`.
- `POST /api/v1/operator/watch/spaces/{spaceId}/delete` `{ "name": "사랑교회" }` → `200 { "deletedEvents": 3 }`. 이름이 다르면 `400 VALIDATION_FAILED`(`field: name`), 진행 중 행사가 있으면 `409 ACTIVE_EVENT`.

## 공지 다듬기

[DEC-099](../../docs/product/PRODUCT_DECISIONS.md), #598. 운영자 세션 쿠키. `POST`는 CSRF가 필요하다. 저장하는 것이 없어 감사 기록은 없다. 컨트롤러는 `event/notice/polish/NoticePolishController`다.

### `GET /api/v1/operator/notice-polish`

```json
{ "available": true }
```

- 서버에 `ANTHROPIC_API_KEY`가 없으면 `false`다. 화면은 이때 "다듬기"를 보이지 않는다. 응답은 `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/notice-polish`

```json
{ "title": "저녁", "body": "저녁 6시반 식당으로 바뀜. 문의 010-1234-5678", "audience": "ALL", "tone": "DEFAULT" }
```

```json
{ "title": "저녁 식사 시간이 바뀌었어요", "body": "…문의 010-1234-5678", "shareText": "[겨울 수련회] 저녁 식사 시간 변경\n…\n자세한 내용은 공지에서 확인해 주세요." }
```

- `title` 0–100자(비어도 된다), `body` 1–5,000자, `audience`는 `ALL`(기본)·`LEADERS`·`STAFF`·`EVERYONE`(참가자 전체와 운영진)·`PICKED`(골라 보내기, 참가자 일부)·`LEADERS_STAFF`(조장과 운영진). 앞뒤 공백은 자른다.
- `tone`은 `DEFAULT`(기본)·`FORMAL`(격식 있게)·`FRIENDLY`(친근하게)·`BRIEF`(짧고 굵게)·`OWN`(내 말투 + 이모지)이고 없으면 `DEFAULT`다. 이 다섯 값 밖이면 `400 VALIDATION_FAILED`(`errors[0].field`는 `tone`)이고 모델을 부르지도, 하루 횟수에 세지도 않는다. 지시문에는 서버가 정한 말투 문장만 들어간다.
- 밖으로 가는 것: 행사 이름, 받는 사람 이름(참가자 전체·조장·운영진, 둘을 골랐으면 둘 다), 제목·본문. 본문·제목의 전화번호·이메일은 `[연락처N]`으로 바꿔 보내고 응답에서 되돌린다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 공지 쓰기와 같은 `404`·`403 FORBIDDEN`(`NOTICE_WRITE`)·`409 EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`errors[0].field`) → `429 AI_CREDITS_EXHAUSTED`([AI 크레딧](#ai-크레딧)) → `429 AI_DAILY_LIMIT`(`scope`: `EVENT`·`SPACE`) → `502 AI_FAILED`.
- 하루 상한은 한국 날짜로 행사 30번·공간 100번(설정값)이고, 모델을 부르기 전에 센다(실패도 센다). 저장은 `ai_daily_calls`.
- `502 AI_FAILED`: 시간 초과(30초), API 오류, 거절·출력 잘림, 빈 제목·본문, 길이 초과(제목 100·본문 5,000·공유 문구 1,000자), 자리표시가 빠진 응답.
- 로그에는 행사 id·모델·결과·토큰 수·걸린 시간만 남는다. 제목·본문은 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/groups/reset`

"편성 초기화". 작업본을 한 번에 비운다. 운영자가 자동 편성을 다시 돌리거나 처음부터 다시 짤 때 쓴다. 컨트롤러는 `event/group/GroupController`다. 권한·행사 상태는 조 쓰기와 같다(`GROUP_WRITE`, `DRAFT`·`ACTIVE`).

```json
{ "expectedBoardVersion": 8, "scope": "PEOPLE", "keepLeaders": true }
```

```json
{ "unassigned": 180, "deletedGroups": 0, "boardVersion": 9 }
```

- `scope`: `PEOPLE`(조는 두고 사람만 모두 미배정), `ALL`(사람을 빼고 조도 모두 삭제). 다른 값이면 `400 VALIDATION_FAILED`(`scope`).
- `keepLeaders`(생략하면 `false`): `PEOPLE`일 때 조장과 부조장을 그 조에 남긴다(자동 편성은 조마다 조장이 필요하다, 부조장 DEC-112). 남은 조장이 조의 맨 앞, 부조장이 그다음이다. `false`면 조장·부조장도 표시와 함께 미배정이 된다. `ALL`에서는 쓰지 않는다. 불리언이 아니면 `400`(`keepLeaders`).
- 판정 순서: `404`·`403 FORBIDDEN` → `400 VALIDATION_FAILED`(`expectedBoardVersion`·`scope`·`keepLeaders`) → `409 EVENT_ENDED`·`EVENT_ARCHIVED` → `409 CONCURRENT_MODIFICATION`(`boardVersion`)이고 이때 아무것도 저장하지 않는다.
- 사람마다 `group_assignment_logs` 한 줄(`PEOPLE`은 `MOVE`, `ALL`은 `GROUP_DELETED`), `boardVersion`은 한 번 오른다. 조장이 빠진 조는 `version`도 오른다. 뺀 사람도 지운 조도 없으면 `boardVersion`이 그대로다.
- 공개본·`updates.groups`·알림·audit는 바뀌지 않는다. 참가자 화면은 운영자가 다시 공개해야 바뀐다.

## 조 자동 편성

[DEC-103](../../docs/product/PRODUCT_DECISIONS.md), #629. 운영자 세션 쿠키, CSRF. 컨트롤러는 `event/group/auto/GroupAutoAssignController`다.

### `POST /api/v1/operator/events/{eventId}/groups/auto-assign`

```json
{
  "expectedBoardVersion": 7,
  "options": { "gender": "SEPARATE", "leaderAge": "UP_TO", "leaderAgeYears": 2, "ageSpanYears": 3 }
}
```

```json
{ "placed": 186, "method": "AI", "boardVersion": 8, "conditionLeft": 4 }
```

`GROUP_SEPARATION_MANAGE`가 있으면 `"apartTogether": 0`이 더해진다(아래).

- 미배정 활성 참가자를 모두 조에 넣어 작업본에 쓴다. 조장·이미 배정된 사람·조 이름·순서는 바꾸지 않는다. 공개는 하지 않는다(`POST …/groups/publish`는 그대로).
- `method`: `AI`(모델 결과를 코드가 검사·인원 보정), `RULE`(키 없음·하루 상한·시간 초과 20초·모델 오류·잘못된 결과·미배정 400명 초과 때 코드 분배), `NONE`(미배정 0명, 쓴 것 없음).
- 판정 순서: `404`·`403 FORBIDDEN`(`GROUP_WRITE`) → `409 EVENT_ENDED`·`EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`expectedBoardVersion`) → `409 CONCURRENT_MODIFICATION`(`boardVersion`; 편성판이 바뀜) → `409 INVALID_STATE_TRANSITION`(`reason: GROUP_LEADER_MISSING`; 조가 없거나 조장이 빈 조가 있음) → 모델 또는 코드 분배 → 쓰기 직전 같은 `409 CONCURRENT_MODIFICATION`.
- 밖으로 가는 것: 요청마다 새로 매긴 임시 번호(`P1`…)와 성별(남·여·모름), 또래 코드(`Y1`…, 실제 또래 글자 아님), 새가족 여부, 참석 구간. 조는 번호(1…)와 조장의 같은 속성. 이름·전화·신청 답·운영 메모·중그룹·셀·id·조 이름은 가지 않는다.
- 결과 검사: 없는 번호·없는 조 번호·중복·누락이 하나라도 있으면 그 결과를 버리고 코드 분배를 쓴다. 조원 수(조장·기존 조원 포함) 차이가 1보다 크면 이번에 넣은 사람을 옮겨 맞춘다.
- 이동마다 `group_assignment_logs`(`MOVE`)가 남고 `boardVersion`이 한 번 오른다. audit는 없다. 하루 상한은 공지 다듬기와 같은 설정값으로 기능(`GROUP_AUTO`)별로 센다. 로그에는 행사 id·방식·대체 이유·넣은 수·토큰 수·시간만 남는다.
- 같은 조 피하기([DEC-125](../../docs/product/PRODUCT_DECISIONS.md)): 누가 누르든 저장된 짝을 피한다. 둘 다 미배정이면 두 임시 번호를 `<apart>`로, 한 사람이 이미 조에 있으면 남은 사람의 번호와 그 조 번호를 `<away>`로 보낸다. 결과에 남은 겹침은 코드가 옮겨 풀고, 코드 분배와 인원 보정도 겹침을 만들지 않는다. 피할 곳이 없으면 그대로 두며, 그때 인원 차이가 1보다 클 수 있다.
- 조장·부조장과의 짝(DEC-125 §2-1)은 반드시 지킨다: 짝이 조장 또는 부조장인 조에는 그 사람을 넣지 않고, 갈 조가 없으면 미배정으로 남긴다(모델에도 보내지 않는다). 그런 사람만 남아 넣을 사람이 없으면 `placed: 0`, `method: RULE`.
- 옵션([DEC-126](../../docs/product/PRODUCT_DECISIONS.md)): `options`가 있으면 검사 뒤(조장 확인을 지난 다음) 행사에 저장하고 그 값으로 나눈다. 없으면 저장된 값(편성판 `autoOptions`)을 쓴다. `gender`: `MIX`·`SEPARATE`(조장과 같은 성별만; 조장 성별을 모르면 그 조는 제한 없음; 성별을 모르는 사람은 제한 없는 조에만). `leaderAge`: `OFF`·`YOUNGER`(조장보다 늦게 태어난 사람만)·`UP_TO`(조장보다 `leaderAgeYears`해 먼저 태어난 사람까지, 0–20, `UP_TO`일 때만 있음). `ageSpanYears`: `null`(끔) 또는 0–30, 한 조(조장·부조장·기존 조원 포함) 안 출생연도 차이. 또래는 두 자리면 올해 끝 두 자리보다 클 때 19xx, 아니면 20xx, 네 자리는 그대로 읽고 그 밖은 모름이다. 또래를 모르면 나이 조건을, 조장 또래를 모르면 그 조의 조장 기준을 따지지 않는다. 잘못된 값은 `400 VALIDATION_FAILED`(`field`: `options`·`options.gender`·`options.leaderAge`·`options.leaderAgeYears`·`options.ageSpanYears`)이고 저장하지 않는다.
- 옵션은 어기지 않는다: 맞는 조가 없는 사람은 미배정으로 남기고 `conditionLeft`(정수)로 센다. 옵션이 하나라도 켜져 있으면 모든 운영자에게 오고, 모두 꺼져 있으면 필드가 없다. 옵션상 갈 조가 짝이 조장·부조장인 조뿐이라 남은 사람은 `conditionLeft`가 아니라 `apartLeft`로 센다. 모델에는 사람마다 갈 수 있는 조(`<only>`)와 규칙 낱말(`<rules>`)이 가고, 나이 폭이 켜지면 또래 코드가 순서를 담는다(`Y0`…, 연도가 아닌 답은 `Z1`…). 결과의 위반은 코드가 옮겨 고치고, 고칠 수 없으면 결과를 버리고 `RULE`. 인원 차이는 1보다 클 수 있다.
- 꼭 같은 조([DEC-126](../../docs/product/PRODUCT_DECISIONS.md) §11, 아래 "꼭 같은 조"): 짝이 이어진 묶음을 코드가 먼저 한 조에 넣는다(모델에 보내지 않음). 이미 조에 있는 사람이 있으면 그 조, 아니면 옵션을 지키는 조 중 인원이 적은 조, 없으면 옵션을 어기고 넣어 `togetherExceptions`(함께 넣은 짝 수)로 센다. 묶음이 두 조에 나뉘어 있거나 미배정 묶음 인원이 올림(전체 인원 ÷ 조 수)보다 크면 그 사람들을 미배정으로 두고 `togetherLeft`로 센다. 묶음 안에 같은 조 피하기 짝이 있거나 갈 조가 모두 피하기 짝이 조장·부조장인 조면 미배정으로 두고 `apartLeft`에만 센다. `togetherLeft`·`togetherExceptions`는 행사에 꼭 같은 조 짝이 있으면 모든 운영자에게 온다.
- `apartTogether`(정수)와 `apartLeft`(정수, 조장·부조장과의 짝 때문에 미배정으로 남긴 수)는 `GROUP_SEPARATION_MANAGE`가 있는 운영자에게만 온다. `apartTogether`는 이번 실행 뒤 같은 조에 남은 짝 수. 다른 운영자에게는 필드 자체가 없고, `method`·`placed`·로그도 짝이 없을 때와 같은 모양이다.

## 꼭 같은 조

[DEC-126](../../docs/product/PRODUCT_DECISIONS.md) §11, #1136. 운영자 세션 쿠키, 쓰기는 CSRF. 컨트롤러는 `event/group/together/GroupTogetherController`다. 세 경로 모두 effective `GROUP_WRITE`가 필요하다. 비밀이 아니다. 사유·메모는 받지도 저장하지도 않는다. 손으로 옮기는 편성 쓰기는 짝을 보지 않는다. 모양과 판정 순서는 [같은 조 피하기](#같은-조-피하기)와 같고 `separationId` 대신 `togetherId`다: `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN`(`GROUP_WRITE` 없음) → `400 VALIDATION_FAILED`(`participantIds`) → `409 EVENT_ENDED`·`EVENT_ARCHIVED`(쓰기) → `404 RESOURCE_NOT_FOUND` → `409 CONFLICT`(이미 있는 짝).

- `GET /api/v1/operator/events/{eventId}/group-togethers` → `{ "items": [{ "togetherId", "people": [{ "participantId", "name", "groupId", "groupName" } ×2], "together" }] }`. 두 사람 모두 `SUBMITTED`인 짝만, 만든 순서로.
- `POST …/group-togethers` `{ "participantIds": [a, b] }` → `201` 같은 항목. 같은 두 사람은 순서와 관계없이 한 번만.
- `DELETE …/group-togethers/{togetherId}` → `204`.
- 신청을 취소한 사람의 짝은 지우지 않고 읽기·자동 편성에서만 빠진다. 개인정보 삭제와 행사 완전 삭제는 지운다.

## 같은 조 피하기

[DEC-125](../../docs/product/PRODUCT_DECISIONS.md), #1104. 운영자 세션 쿠키, 쓰기는 CSRF. 컨트롤러는 `event/group/separation/GroupSeparationController`다. 세 경로 모두 effective `GROUP_SEPARATION_MANAGE`(행사 `OWNER` 기본, 다른 운영자는 `OWNER`의 사람별 `GRANT`)가 필요하다. 공간 `OWNER`·`ADMIN`도 이 키 없이는 읽지 못한다. 사유·메모·분류는 받지도 저장하지도 않는다. audit·편성 이력·서버 로그를 남기지 않는다. 손으로 옮기는 편성 쓰기(`POST …/group-assignments` 등)는 짝을 보지 않는다.

판정 순서: `404`·`403 NOT_A_MEMBER`(행사 열기) → `403 FORBIDDEN`(키 없음) → `400 VALIDATION_FAILED` → `409 EVENT_ENDED`·`EVENT_ARCHIVED`(쓰기) → `404 RESOURCE_NOT_FOUND`(대상) → `409 CONFLICT`(이미 있는 짝).

### `GET /api/v1/operator/events/{eventId}/group-separations`

```json
{
  "items": [
    {
      "separationId": "…",
      "people": [
        { "participantId": "…", "name": "김하나", "groupId": "…", "groupName": "3조" },
        { "participantId": "…", "name": "이두리", "groupId": null, "groupName": null }
      ],
      "together": false
    }
  ]
}
```

- 두 사람 모두 신청이 `SUBMITTED`인 짝만, 만든 순서로. `together`는 작업본에서 지금 같은 조인지다.

### `POST /api/v1/operator/events/{eventId}/group-separations`

```json
{ "participantIds": ["…", "…"] }
```

- `201`, 본문은 위 항목 하나. 서로 다른 두 id가 아니면 `400`(`field: participantIds`), 행사의 활성 참가자가 아니면 `404`, 순서와 관계없이 같은 짝이 있으면 `409 CONFLICT`.

### `DELETE /api/v1/operator/events/{eventId}/group-separations/{separationId}`

- `204`. 없으면 `404`.
- `PUT …/groups/{groupId}/leaders`는 요청한 사람이 이 키를 가졌을 때만, 결과 조장·부조장이 짝이면 `400 VALIDATION_FAILED`(`reason: NOT_ALLOWED_TOGETHER`, `errors[0].field`는 `deputyIds`, `deputyIds`가 없으면 `participantIds`)로 아무것도 쓰지 않는다. 키가 없는 사람의 요청은 짝을 보지 않고 짝이 없을 때와 같은 응답이다. 조장·부조장이 그대로인 요청은 막지 않는다.
- 편성판 경고(DEC-125 §2-2)는 화면이 이 목록과 `group-board` 배치로 계산한다. `group-board` 응답에는 짝 정보가 없다.
- 신청 취소(`…/withdraw`, 참가자 취소 포함)는 그 사람의 짝을 지운다. 되살려도 돌아오지 않는다. 개인정보 삭제(DEC-113)와 행사 완전 삭제도 지운다.

## 회고 초안

[DEC-101](../../docs/product/PRODUCT_DECISIONS.md), #616. 운영자 세션 쿠키. `POST`는 CSRF가 필요하다. 저장하는 것이 없어 감사 기록은 없다(운영자가 고쳐서 `PUT …/retrospective`로 저장하면 기존 기록이 남는다). 컨트롤러는 `event/retrospective/draft/RetrospectiveDraftController`다.

### `GET /api/v1/operator/retrospective-draft`

```json
{ "available": true }
```

- 서버에 `ANTHROPIC_API_KEY`가 없으면 `false`다. 화면은 이때 "초안 받기"를 보이지 않는다. 응답은 `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/retrospective-draft`

본문 없음.

```json
{ "text": "잘된 점\n- 신청 48명 중 45명이 도착했어요.\n\n아쉬운 점\n- …\n\n다음에는\n- …" }
```

- 밖으로 가는 것: 서버가 센 행사 요약 한 덩어리(행사 이름·종류·기간, 신청·취소·도착·조 편성 숫자, 일정 공개 횟수와 다시 공개한 회의 일차·시각·종류·바뀐 칸, 공지 제목·처음 발행 시각, 준비 업무 개수). DEC-163부터 있을 때만 더 보내는 것: 마감을 넘긴 업무 제목(10개까지, 팀 STAFF는 제외), 설문 응답 수와 선택형·예/아니요 문항의 답별 인원(10문항, 많은 답 6개까지), 예산과 분류별 지출 합계(`FINANCE_READ`가 있는 사람만), 자주 묻는 질문의 질문(5개까지). 공지·업무 제목의 전화번호·이메일은 `[연락처N]`으로 바꾸고 나머지에서는 지운다. 참가자·운영자 이름, 전화, 신청 답, 설문에 직접 쓴 글, 참가자가 보낸 질문, 지출의 가게·결제한 사람·메모, 일정 제목은 보내지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 회고 저장과 같은 `404`·`403 FORBIDDEN`(`EVENT_UPDATE`)·`409 EVENT_ARCHIVED`·`409 INVALID_STATE_TRANSITION`(ENDED가 아님) → `429 AI_DAILY_LIMIT`(`scope`: `EVENT`·`SPACE`) → `502 AI_FAILED`.
- 개인정보 삭제를 한 행사는 신청·체크인·조 배정 숫자가 지워져 있으므로 재료에 `인원: 개인정보 삭제 후라 인원 수 없음`과 조 개수만 싣는다(0명으로 보내지 않는다).
- 하루 상한은 공지 다듬기와 같은 숫자(행사 30번·공간 100번)를 기능별로 센다(`ai_daily_calls.feature = RETRO_DRAFT`).
- `502 AI_FAILED`: 시간 초과, API 오류, 거절·출력 잘림, 세 목록이 모두 빔, 회고 글 상한(10,000자) 초과.
- 로그에는 행사 id·모델·결과·토큰 수·걸린 시간만 남는다. 재료와 초안 글은 남기지 않는다.

## 공지

운영자가 쓰는 공지와 참가자가 보는 공지 목록이다([DEC-082](../../docs/product/PRODUCT_DECISIONS.md)와 그 Follow-up 2026-11-20, [#434](https://github.com/BeomhyunPark/SCENE/issues/434)). 화면 규칙(작성 흐름, "수정됨" 표시, 운영진 공지 카드, 공유 문구)은 [계약 초안](../../docs/architecture/notice-contract.md)에 남아 있다. 컨트롤러는 `event/notice/NoticeController`(운영자)와 `ParticipantNoticeController`(참가자)다.

### 공지 객체 (운영자)

```json
{
  "noticeId": "6f1c…",
  "title": "내일 아침 집회 장소 변경",
  "body": "소강당이 아니라 대강당입니다.\n7시 50분까지 모여 주세요.",
  "important": true,
  "pinned": false,
  "audience": [{ "type": "ALL" }],
  "status": "PUBLISHED",
  "version": 4,
  "firstPublishedAt": "2027-01-22T12:00:00Z",
  "publishedAt": "2027-01-22T12:00:00Z",
  "editedAt": "2027-01-22T12:20:00Z",
  "archivedAt": null,
  "createdByDisplayName": "김OO",
  "updatedByDisplayName": "이OO",
  "updatedAt": "2027-01-22T12:20:00Z",
  "reads": { "read": 142, "total": 187 },
  "photoIds": ["9b2e…"]
}
```

| 필드 | 규칙 |
| --- | --- |
| `title` | 필수. 앞뒤 공백을 자르고 1–100자 |
| `body` | 필수. 앞뒤 공백을 자르고 1–5,000자. 일반 글이다. 줄바꿈은 그대로 두고 HTML·마크다운을 해석하지 않는다 |
| `important` | 불리언, 기본 `false` |
| `pinned` | 불리언, 기본 `false`. 행사당 `PUBLISHED`이면서 고정인 공지는 3개까지. `DRAFT`의 값은 발행할 때 적용할 값이다. 보관하면 `false`가 된다 |
| `audience` | 필수. 한 항목 `[{ "type": "ALL" }]`이고 `type`은 `ALL`(참가자)·`LEADERS`·`STAFF` 중 하나, 또는 그 여러 개(#1216·#1218, 예: 전체 = `ALL`+`STAFF`, 조장+운영진 = `LEADERS`+`STAFF`). 순서 무관, `ALL`·`LEADERS`·`STAFF` 순서로 저장하고 `ALL` 옆의 `LEADERS`는 뺀다(이미 포함). 같은 type 두 번·다른 키는 받지 않는다. 골라 보내기 종류는 [아래](#받는-사람-골라-보내기) |
| `status` | `DRAFT`·`PUBLISHED`·`ARCHIVED` |
| `version` | 실제로 바뀔 때마다 1 오른다. 처음은 1. 같은 값 저장과 `ALREADY_…`는 그대로다 |
| `firstPublishedAt` | 처음 발행한 시각. 다시 바뀌지 않는다. 발행한 적이 없으면 `null` |
| `publishedAt` | 목록 순서의 기준 시각. 처음 발행 때 정하고 수정·보관·보관 해제로 바뀌지 않는다 |
| `editedAt` | **발행된 뒤** 제목·본문·중요·대상·사진을 고친 마지막 시각. 발행 전 수정·고정·보관은 바꾸지 않는다. 없으면 `null` |
| `archivedAt` | 보관한 시각. 보관 해제하면 `null` |
| `createdByDisplayName`, `updatedByDisplayName`, `updatedAt` | 처음 쓴 사람, 마지막으로 바꾼 사람과 그 시각(상태 명령 포함) |
| `reads` | 읽음 수(D6, [DEC-082 Follow-up 2026-12-03](../../docs/product/PRODUCT_DECISIONS.md)). `PUBLISHED`이고 대상에 참가자가 있는 공지만 있고, 그 밖(초안·보관·`STAFF`)은 `null`이다. `total`은 이 공지의 알림(`NOTICE_PUBLISHED`·`NOTICE_UPDATED`)을 받은 참가자 중 지금 `SUBMITTED` 신청이 있는 사람 수, `read`는 그중 이 공지를 가리키는 알림을 모두 읽은 사람 수다(참가자 목록의 `unread`가 `false`인 사람). 공지 상세를 열거나 알림함에서 누르면 읽음이 된다. 보관이 읽음으로 바꾼 알림은 세지 않아, 보관했다가 해제한 공지도 실제로 연 사람만 센다(#712). `notify: true`로 고치면 새 알림이 생겨 다시 안 읽음이 된다. 받은 사람이 없으면 `{ "read": 0, "total": 0 }`. 참가자 경로에는 없다 |

### 공지 사진

[DEC-185](../../docs/product/PRODUCT_DECISIONS.md), [#1508](https://github.com/BeomhyunPark/SCENE/issues/1508). 공지 하나에 5장까지, 보이는 순서대로다. 공지 객체와 참가자 상세의 `photoIds`가 그 순서이고 없으면 빈 배열이다. 참가자 목록에는 없다.

만들기(`POST`)와 고치기(`PATCH`)의 `photos`는 사진 전체를 순서대로 담은 배열이다.

```json
{ "photos": [ { "photoId": "9b2e…" }, { "mediaType": "image/jpeg", "data": "…base64…" } ] }
```

- `photoId`는 그 공지에 이미 있는 사진을 그대로 둔다. `mediaType`·`data`는 새 사진이고 JPEG만, 한 장 3 MB까지다. 화면은 긴 변 1,568px로 줄여 보낸다. 배열에서 빠진 사진은 지운다. 빈 배열이면 모두 지운다.
- `PATCH`에서 `photos`를 빼면 사진은 그대로다. 사진이 바뀌면 공지의 **내용**이 바뀐 것이다(`version`·`editedAt`·`notify`가 제목·본문과 같다).
- 6장 이상, 같은 `photoId` 두 번, 그 공지에 없는 `photoId`, JPEG가 아닌 데이터는 `400`(필드 `photos`)이고 아무것도 바꾸지 않는다.
- 요청이 커서 nginx는 이 두 경로에만 21 MB까지 받는다(`frontend/nginx.conf`).

사진 읽기는 `GET /api/v1/operator/events/{eventId}/notices/{noticeId}/photos/{photoId}`(운영자)와 `GET /api/v1/participant/notices/{noticeId}/photos/{photoId}`(참가자)다. `200` 본문은 `image/jpeg`, `Cache-Control: max-age=86400, private`. 그 공지를 읽을 수 있는 사람만 열 수 있고 판정은 공지 상세와 같다. 보이지 않는 공지와 그 공지에 없는 사진은 모두 `404 RESOURCE_NOT_FOUND`다.

개인정보를 지울 때(직접·자동, DEC-113) 사진도 함께 지운다. 공지 글은 남는다.

### 받는 사람 골라 보내기

DEC-178. `audience`에 아래 종류를 더 담을 수 있다. 여럿이면 합집합이다. `ALL`과 함께 보내면 골라 보내기 종류는 뺀다(이미 포함).

| `type` | 요청 | 받는 사람 |
| --- | --- | --- |
| `GROUP`·`RIDE`·`ROOM` | `{ "type": "RIDE", "ids": ["…"] }`. `ids`는 1–300개 | 가장 최근 조·차량·숙소 공개본에서 그 조·차량·방에 있는 활성 참가자. 카풀 차는 없다 |
| `UNPAID` | `{ "type": "UNPAID" }` | 회비 기능이 켜져 있고 금액이 정해진 행사에서 입금 확인이 안 된 활성 참가자. 낼 금액이 0이면 빠진다 |

- 새로 더하는 `ids`는 가장 최근 공개본에 있어야 한다. 아니면 `400`(필드 `audience`). 이미 저장된 id는 공개본에서 사라졌어도 그대로 둘 수 있다.
- `UNPAID`를 더하려면 유효한 `FINANCE_READ`가 필요하다(`403`). 없는 운영자에게 `UNPAID` 공지의 `reads`는 `null`이다.
- 응답의 항목은 `ids` 대신 `targets`를 준다: `{ "type": "RIDE", "targets": [{ "id": "…", "name": "3호차", "leg": "OUTBOUND" }] }`. `leg`는 차량에만 있고, 최근 공개본에 없으면 `name`이 `null`이다.
- 골라 보낸 공지의 `reads`는 알림을 받은 사람 중 **지금** 대상인 사람만 센다.
- 한 카카오 계정의 가족(DEC-130)은 한 사람이라도 대상이면 그 세션에 보인다. 그 공지를 읽으면 가족 모두의 알림이 읽음이 된다.

### `GET /api/v1/operator/events/{eventId}/notices/audience-options`

`NOTICE_WRITE`가 필요하다. 공개 대상에서 고를 수 있는 것과, 겹치는 사람을 한 번만 세기 위한 활성 참가자 id다. 이름은 없다. `200`

```json
{
  "leaderIds": ["…"],
  "groups": [{ "id": "…", "name": "1조", "memberIds": ["…"] }],
  "rides": [{ "id": "…", "name": "3호차", "leg": "OUTBOUND", "memberIds": ["…"] }],
  "rooms": [],
  "unpaidIds": null
}
```

기능이 꺼져 있으면 `null`, 켜져 있고 공개한 적이 없으면 `[]`다. `unpaidIds`는 회비가 꺼져 있거나 `FINANCE_READ`가 없으면 `null`이다.

### `POST /api/v1/operator/events/{eventId}/notices/{noticeId}/remind`

`NOTICE_WRITE`와 CSRF가 필요하고 본문은 없다. 지금 대상이면서 이 공지의 알림을 읽지 않은 참가자에게 `NOTICE_PUBLISHED`를 다시 만든다(읽지 않은 행과 합쳐지고 푸시도 다시 간다). 공지의 `version`·`editedAt`은 그대로다. `PUBLISHED`가 아니면 `409 INVALID_STATE_TRANSITION`, `UNPAID` 공지는 `FINANCE_READ`가 없으면 `403`. `200` 본문은 `{ "notice", "notifiedCount" }`이고, 모두 읽었으면 `notifiedCount`가 0이며 아무것도 쓰지 않는다.

### 권한과 판정 순서

| 동작 | 권한 |
| --- | --- |
| 목록·상세(모든 상태·대상) | 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`. 기본 역할로는 OWNER·MANAGER·STAFF 모두 |
| 만들기·고치기·지우기·발행·보관·보관 해제 | 유효한 `NOTICE_WRITE`. 기본 역할로는 OWNER·MANAGER. 개별 `REVOKE`하면 막힌다 |

행사 상태: `DRAFT`·`ACTIVE`·`ENDED`에서 쓴다(`ENDED`의 후속 공지, DEC-051). `ARCHIVED` 행사의 쓰기는 `409 EVENT_ARCHIVED`(`eventStatus`)다. 읽기는 행사 상태로 막지 않는다.

쓰기의 판정 순서: 행사 없음 `404`·접근 끊김 `403 NOT_A_MEMBER` → 권한 `403 FORBIDDEN` → 본문 `400` → 행사 상태 `409` → 공지 없음 `404` → (상태 명령만) 이미 그 상태면 `200 ALREADY_…` → 버전 `409 CONCURRENT_MODIFICATION` → 상태·고정 규칙 `409` → 결과. 쓰기는 행사 행을 잠근다. 같은 행사의 공지 쓰기는 하나씩 커밋된다.

### 오류

| 경우 | 응답 |
| --- | --- |
| 필드 형식·길이, `audience` 모양, 쿼리 값 | `400 VALIDATION_FAILED`, `errors[0].field`(`title`·`body`·`important`·`pinned`·`audience`·`photos`·`publish`·`notify`·`expectedVersion`·`status`·`limit`·`before`). 본문이 JSON 객체가 아니면 필드 `body` |
| 그 행사의 공지가 아님 | `404 RESOURCE_NOT_FOUND` |
| `expectedVersion`이 지금과 다름 | `409 CONCURRENT_MODIFICATION`, 확장 필드 `notice`: `{ "noticeId", "status", "version", "updatedAt", "updatedByDisplayName" }`. 제목·본문은 오류 본문에 넣지 않는다. 화면은 상세를 다시 읽는다 |
| 보관된 공지 고치기·발행, `DRAFT`가 아닌 공지 지우기, 보관되지 않은 공지 보관 해제 | `409 INVALID_STATE_TRANSITION`, `noticeStatus` |
| 고정 4개째 | `409 CONFLICT`, `reason: "PIN_LIMIT"`, `pinnedNoticeIds`(지금 고정된 발행 공지 id, 최근 발행 순) |
| `ARCHIVED` 행사의 쓰기 | `409 EVENT_ARCHIVED` |

```json
{
  "type": "urn:scene:problem:conflict",
  "status": 409,
  "code": "CONFLICT",
  "reason": "PIN_LIMIT",
  "pinnedNoticeIds": ["…", "…", "…"],
  "traceId": "…"
}
```

### `GET /api/v1/operator/events/{eventId}/notices?status=&audience=&before=&limit=`

- `status`: `DRAFT`·`PUBLISHED`·`ARCHIVED`를 쉼표로 여럿. 생략하면 `DRAFT,PUBLISHED`.
- `audience`: `ALL`·`LEADERS`·`STAFF`를 쉼표로 여럿. 생략하면 모두.
- 순서: 고정된 `PUBLISHED`(최근 발행 먼저) → `DRAFT`(`updatedAt` 내림차순) → 나머지(`publishedAt` 내림차순, 발행한 적 없는 보관 공지는 `updatedAt`). 같은 시각이면 `noticeId` 내림차순.
- `limit`: 1–50, 기본 30. `before`: 직전 응답의 `nextBefore`를 그대로 보낸다(형식을 해석하지 않는 문자열). 깨진 값은 `400`(필드 `before`).

`200`

```json
{
  "items": [ { "noticeId": "…", "title": "…", "status": "PUBLISHED", "…": "공지 객체" } ],
  "pinnedCount": 1,
  "nextBefore": null
}
```

`pinnedCount`는 거르기와 상관없이 그 행사의 고정된 `PUBLISHED` 공지 수다(3이면 고정 단추를 막는다). 운영자 행사 홈의 "운영진 공지" 카드는 `?status=PUBLISHED&audience=STAFF&limit=3`을 부른다.

### `GET /api/v1/operator/events/{eventId}/notices/{noticeId}`

`200` 본문은 공지 객체다. 다른 행사의 공지는 `404`.

### `POST /api/v1/operator/events/{eventId}/notices`

CSRF가 필요하다.

```json
{
  "title": "내일 아침 집회 장소 변경",
  "body": "소강당이 아니라 대강당입니다.",
  "important": false,
  "pinned": false,
  "audience": [{ "type": "ALL" }],
  "publish": true
}
```

`publish: true`면 만들면서 발행한다. 생략하거나 `false`면 `DRAFT`다. 모르는 키는 무시한다. `201`

```json
{ "notice": { "…": "공지 객체" }, "notifiedCount": 187 }
```

`notifiedCount`는 이 요청이 만든 알림 행 수다(참가자 + 운영자). `DRAFT`면 0이다.

### `PATCH /api/v1/operator/events/{eventId}/notices/{noticeId}`

```json
{ "expectedVersion": 4, "title": "집회 장소 변경 (정정)", "notify": true }
```

- 바꿀 키만 보낸다: `title`·`body`·`important`·`pinned`·`audience`·[`photos`](#공지-사진). `expectedVersion`은 필수. 키를 보내며 `null`을 주면 `400`.
- `notify`(기본 `false`)는 `PUBLISHED` 공지의 **내용**(제목·본문·중요·대상·사진)이 바뀔 때만 읽는다. `true`면 지금 대상에게 `NOTICE_UPDATED`(대상이 `STAFF`면 운영자에게 `STAFF_NOTICE_UPDATED`)를 만든다. 고정만 바꾸면 알리지 않는다.
- 값이 모두 그대로면 아무것도 바꾸지 않고 `200`(`version` 그대로, `notifiedCount` 0)이다.
- `PUBLISHED` 공지의 내용이 바뀌면 `editedAt`이 그 시각이 된다. 대상을 바꾸면 바로 반영된다(넓히면 새로 보이고, 좁히면 사라진다).
- `ARCHIVED`면 `409 INVALID_STATE_TRANSITION`. `PUBLISHED` 공지를 고정하면 고정 개수를 센다.

`200` 본문은 `{ "notice", "notifiedCount" }`다.

### `DELETE /api/v1/operator/events/{eventId}/notices/{noticeId}?expectedVersion=1`

`DRAFT`만 지운다(행 삭제). 다른 상태는 `409 INVALID_STATE_TRANSITION`(`noticeStatus`). `204`, 본문 없음.

### 상태 명령

모두 본문 `{ "expectedVersion": n }`(필수)이고 CSRF가 필요하다.

| 경로 | 바뀜 | 이미 그 상태 | 그 밖 |
| --- | --- | --- | --- |
| `POST …/notices/{noticeId}/publish` | `DRAFT` → `PUBLISHED`. `firstPublishedAt`·`publishedAt` = 지금 | `PUBLISHED`면 `ALREADY_PUBLISHED`(버전을 보지 않는다) | `ARCHIVED`는 `409 INVALID_STATE_TRANSITION`(보관 해제를 쓴다). 고정된 `DRAFT`는 고정 개수를 센다 |
| `POST …/notices/{noticeId}/archive` | `DRAFT`·`PUBLISHED` → `ARCHIVED`. `pinned` = `false` | `ARCHIVED`면 `ALREADY_ARCHIVED` | |
| `POST …/notices/{noticeId}/unarchive` | `ARCHIVED` → 발행한 적이 있으면 `PUBLISHED`(`publishedAt` 그대로, 알림 없음), 없으면 `DRAFT`. 고정은 풀린 채 | 없음 | `DRAFT`·`PUBLISHED`는 `409 INVALID_STATE_TRANSITION` |

`200`

```json
{ "result": "PUBLISHED", "notice": { "…": "공지 객체" }, "notifiedCount": 187 }
```

`result`는 `PUBLISHED`·`ALREADY_PUBLISHED`·`ARCHIVED`·`ALREADY_ARCHIVED`·`UNARCHIVED`다. `ALREADY_…`는 아무것도 쓰지 않는다(`version`·갱신 값·알림·audit 그대로).

### 갱신 값과 알림

| 일 | 참가자 `updates.notices` | 알림 | 운영자 범위 값 |
| --- | --- | --- | --- |
| `DRAFT` 만들기·고치기·지우기 | 그대로 | 없음 | +1 |
| 발행(만들며 발행 포함) | 대상이 `ALL`·`LEADERS`면 +1 | 대상의 활성 참가자에게 `NOTICE_PUBLISHED`. 대상이 `STAFF`면 작성자를 뺀 활성 운영자에게 `STAFF_NOTICE_PUBLISHED` | +1 |
| `PUBLISHED` 공지 고치기·고정 바꾸기 | 바뀌기 전이나 뒤의 대상이 참가자를 포함하면 +1 | 내용이 바뀌고 `notify: true`일 때만 `NOTICE_UPDATED`(운영자는 `STAFF_NOTICE_UPDATED`) | +1 |
| 보관 | 발행된 공지였고 대상이 참가자를 포함하면 +1 | 그 공지를 가리키는 모든 사람의 읽지 않은 알림을 읽음으로 | +1 |
| 보관 해제 | `PUBLISHED`로 돌아가고 대상이 참가자를 포함하면 +1 | 없음 | +1 |
| `ALREADY_…`, 같은 값 저장, 오류 | 그대로 | 없음 | 그대로 |

- 값·알림·audit은 변경과 **같은 트랜잭션**에서 쓴다. 변경이 실패하면 아무것도 남지 않는다.
- 받는 사람은 그 순간 정한다. "활성 참가자"는 지금 `SUBMITTED` 신청이 있는 사람이고(취소된 사람은 빠진다), `LEADERS`는 가장 최근 조 편성 공개본의 조장이다. "활성 운영자"는 그 행사에 운영자 행(`event_users`)이 있는 사람 중, 인수인계로 소유 권한이 끝난 OWNER(개별 `EVENT_READ` GRANT가 없는)를 뺀 사람이다. 운영자 제거와 공간 탈퇴는 그 행을 지우므로 빠지고, 탈퇴에서 유지한 행사의 운영자는 남는다.
- 알림 문구: `title`은 `NOTICE_PUBLISHED` "새 공지"(중요면 "중요 공지"), `STAFF_NOTICE_PUBLISHED` "운영진 공지"(중요면 "중요 운영진 공지"), `…_UPDATED` "공지 수정"(중요면 "중요 공지 수정"). `body`는 공지 제목(200자 넘으면 자른다), `important`는 공지 값, `target`은 `{ "type": "NOTICE", "id": noticeId }`. 같은 사람에게 같은 종류·같은 공지의 읽지 않은 알림이 있으면 합친다(`count` + 1).
- **운영자 범위 값**은 `notice_boards.version`이다. 대상·상태와 상관없이 실제 쓰기마다 오른다. 읽는 곳은 `NoticeBoardVersions.read(spaceId, eventId)` 하나다(기본 키 한 문장, 행이 없으면 0). 운영자 `GET …/events/{eventId}/updates`(I3)의 `notices`가 이 값을 쓴다. 그 경로는 아직 없다.

### `GET /api/v1/participant/notices?before=&limit=`

참가자 세션 쿠키가 필요하다. 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`(운영자 쿠키로는 열리지 않는다). 응답은 `Cache-Control: no-store`, audit 없음, 행사 상태로 막지 않는다.

`PUBLISHED`이고 내가 대상에 드는 공지만 준다: `ALL`은 활성 참가자, `LEADERS`는 가장 최근 조 편성 공개본의 활성 조장, 골라 보내기 종류는 [위](#받는-사람-골라-보내기)의 사람, `STAFF`는 아무도 아니다. 판정은 읽을 때마다 한다. 신청이 취소된 사람의 남은 쿠키는 [DEC-084](#참가자-세션)대로 `401`이고, 세션이 있더라도 대상 판정에서 빠진다.

`200`

```json
{
  "items": [
    {
      "noticeId": "…",
      "title": "내일 아침 집회 장소 변경",
      "bodyPreview": "소강당이 아니라 대강당입니다. 7시 50분까지 모여 주세요.",
      "important": true,
      "pinned": true,
      "leadersOnly": false,
      "publishedAt": "2027-01-22T12:00:00Z",
      "editedAt": "2027-01-22T12:20:00Z",
      "unread": true
    }
  ],
  "nextBefore": "MToxNzk…"
}
```

- 순서: 고정 → `publishedAt` 내림차순 → `noticeId` 내림차순. `limit` 1–50, 기본 20. `before`는 직전 응답의 `nextBefore`(형식을 해석하지 않는 문자열, 깨지면 `400` 필드 `before`). 대상으로 거른 **뒤에** 자르므로 마지막이 아닌 페이지는 늘 `limit`개다. 고정은 3개까지라 기본 `limit`이면 첫 페이지에 모두 나온다.
- `bodyPreview`: 본문 앞 80자. 줄바꿈(앞뒤 공백 포함)은 공백 하나로 바꾸고, 잘랐으면 끝에 `…`를 붙인다.
- `leadersOnly`: 참가자 대상이 `LEADERS`뿐이면 `true`. `audience` 원본은 없다.
- `editedAt`: 발행 뒤 내용을 고쳤으면 그 시각. 화면은 "수정됨 HH:mm"을 붙인다.
- `unread`: 이 공지를 가리키는 내 알림 중 읽지 않은 것이 있으면 `true`. 알림이 없는 공지(나중에 조장이 된 사람 등)는 `false`.
- 작성자 이름·다른 참가자 정보는 없다.

### `GET /api/v1/participant/notices/{noticeId}`

`200` 본문은 목록 항목에 `body`(전체)와 [`photoIds`](#공지-사진)를 더한 것이다.

```json
{
  "noticeId": "…",
  "title": "내일 아침 집회 장소 변경",
  "bodyPreview": "소강당이 아니라 대강당입니다. 7시 50분까지 모여 주세요.",
  "body": "소강당이 아니라 대강당입니다.\n7시 50분까지 모여 주세요.",
  "important": true,
  "pinned": true,
  "leadersOnly": false,
  "publishedAt": "2027-01-22T12:00:00Z",
  "editedAt": null,
  "unread": true,
  "photoIds": []
}
```

보이지 않는 공지(없음, 다른 행사, `DRAFT`, `ARCHIVED`, 대상 밖)는 모두 `404 RESOURCE_NOT_FOUND`이고 서로 구분하지 않는다. 조회로 읽음 처리하지 않는다. 화면은 상세를 열 때 [`POST /participant/notifications/read`](#post-apiv1participantnotificationsread) `{ "target": { "type": "NOTICE", "id": "…" } }`를 부른다.

### 읽기 비용

운영자 목록·상세(그리고 쓰기 응답)는 `reads`와 `photoIds` 때문에 SQL 한 문장씩을 더한다(둘 다 페이지의 해당 공지를 한 번에, 색인 `notifications_target`). 읽음 수를 위해 쓰는 것은 없다: 참가자의 읽음은 원래 있던 [`POST /participant/notifications/read`](#post-apiv1participantnotificationsread)뿐이다.

참가자 목록 한 요청은 SQL 네 문장이다(세션 확인, 대상 판정 한 문장, 그 행사의 `PUBLISHED` 공지 한 문장 — 본문은 앞 81자만, 그 페이지의 `unread` 한 문장). 상세는 사진 id를 읽는 한 문장이 더 있다. `NoticeCostIT`가 참가자 200명이 발행 직후 한 번씩 다시 읽을 때 요청마다 세어 확인한다. 공지 수·참가자 수와 상관없이 문장 수가 같다.

### 저장

`V22__notices.sql`(번호는 병합 때 맞춘다).

- `notices`: 공지 한 건이 한 행. `audience`는 `jsonb`(위 모양 그대로), 상태 `CHECK`, `PUBLISHED`면 `published_at`이 있고 `ARCHIVED`면 고정이 아니다. 색인 `(space_id, event_id, status, published_at DESC)`. 고정 3개는 색인이 아니라 행사 행 잠금 아래에서 센다. 전달 기록 열은 없다(알림 행이 기록이다).
- `notice_boards`: 행사당 한 행(`space_id`, `event_id`, `version`, `updated_at`). 운영자 범위 값이다. 첫 쓰기 때 만든다.
- `notice_photos`(`V101__notice_photos.sql`): 사진 한 장이 한 행(`position` 0–4, JPEG `bytea`). 공지를 지우면 함께 지운다.
- 모두 DB에만 있다. 서버 메모리에 두는 상태는 없다. 이전 본문(수정 이력)은 저장하지 않는다.

## 체크인

> 운영자 경로는 [#282](https://github.com/BeomhyunPark/SCENE/issues/282)에서 열렸다. 컨트롤러는 `event/checkin/CheckInController`다. 참가자 QR 경로(`GET /api/v1/participant/check-in`)는 [#283](https://github.com/BeomhyunPark/SCENE/issues/283)에서 열렸고 컨트롤러는 `event/checkin/ParticipantCheckInController`다. 정책은 [DEC-071](../../docs/product/PRODUCT_DECISIONS.md)이다.

참가자는 행사당 한 번 도착 체크인한다. 대상은 그 행사에 `SUBMITTED` 신청이 있는 참가자다. 읽기(현황·명단)는 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다. 쓰기(체크인·취소)와 이력은 유효한 `CHECKIN_WRITE`다. 공간 역할만으로는 쓰지 못한다. 기본 역할은 `OWNER`·`MANAGER`·`STAFF` 모두 `CHECKIN_WRITE`를 갖는다.

판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → `Idempotency-Key`·본문(`400`) → 행사 상태와 행사일(`409`) → 대상 찾기(`404`) → [같은 키](#같은-idempotency-key) → 참가 자격(`409`) → 결과(`200`)다. 같은 키를 다시 보내도 행사 상태와 대상은 다시 본다. 그래서 종료된 행사에 같은 키를 보내면 `409 EVENT_ENDED`다. 읽기는 행사 상태로 막지 않는다.

체크인·취소는 행사 행을 잠그고 처리한다. 같은 행사의 쓰기는 차례로 커밋된다.

| 행사 상태 | 체크인·취소 |
|---|---|
| `DRAFT` | `409 INVALID_STATE_TRANSITION`, 확장 필드 `eventStatus` |
| `ACTIVE` | 행사 기간 안에서만 가능(아래) |
| `ENDED` | `409 EVENT_ENDED` |
| `ARCHIVED` | `409 EVENT_ARCHIVED` |

**행사 기간 안에서만 ([#901](https://github.com/BeomhyunPark/SCENE/issues/901), DEC-071 Follow-up 2026-12-09).** `ACTIVE`여도 오늘(행사 시간대)이 행사 시작일(`startDate`) 전이거나 종료일(`endDate`)이 지났으면 체크인·취소는 `409 INVALID_STATE_TRANSITION`이다. 시작일 자정(행사 시간대)부터 열리고 종료일 다음 날 자정에 닫힌다(신청서의 종료일 경계와 같다). 종료일이 없으면 종료 쪽 제한은 없다. 상태 검사 바로 다음, 같은 "행사 상태" 자리에서 본다.

| 경우 | 확장 필드 |
|---|---|
| 시작일 전 | `reason: BEFORE_START_DATE`, `startDate: "2027-01-22"` |
| 시작일 없음 | `reason: NO_START_DATE` |
| 종료일 지남 | `reason: AFTER_END_DATE`, `endDate: "2027-01-24"` |

#### 날마다 도착·귀가

[#1305](https://github.com/BeomhyunPark/SCENE/issues/1305), DEC-144. 행사의 `checkInDaily`가 `true`면 도착 체크인과 떠남을 **행사일마다** 한 번씩 받는다(며칠짜리 낮 성경학교: 아침에 오고 오후에 집에 간다). `false`(기본, 수련회·유형 없는 행사)면 지금처럼 행사 전체에 한 번이다.

- 오늘은 행사 시간대의 오늘 0시부터다. 그보다 앞서 기록된 도착·떠남은 **지난 날 기록**이라 오늘 수에 들지 않는다. 표는 그대로다: 사람마다 현재 행(`checkins`·`departures`) 하나를 날마다 다시 쓰고, 날마다의 기록은 이력(`checkin_logs`·`departure_logs`)에 남는다. 기록의 날은 `checkedInAt`·`departedAt`의 행사 시간대 날짜다.
- 지난 날 도착이 있는 사람의 체크인은 `ALREADY_CHECKED_IN`이 아니라 새 `CHECKED_IN`이고 같은 `checkInId`를 쓴다. 떠남도 같다(같은 `departureId`, `pickedUpBy`는 그날 값).
- 지난 날 기록의 취소는 `409 INVALID_STATE_TRANSITION`, `reason: OTHER_DAY`다(도착·떠남 모두). 오늘 도착이 없으면 떠남은 `NOT_CHECKED_IN`이다.
- 오늘 것만 보는 곳: [현황](#get-apiv1operatoreventseventidcheck-inssummary)의 수와 `departure`, [명단](#get-apiv1operatoreventseventidcheck-in-roster)의 `checkIn`·`departure`·거르기, 식수 현황과 도착 상태, 참가 현황 표의 도착, 조장·조원 화면의 도착·귀가, 참가자 QR 화면(가족 포함)의 `checkedIn`·`departedAt`. 오늘 도착하고 아직 떠남이 없는 사람은 모두 `DUE`(귀가 예정)다.
- 한 번이라도 도착했는지를 보는 곳(조·방 공개 DEC-110, 회고 재료, 신청 취소 때 함께 취소)은 그대로다.

판정은 `event/checkin/CheckInDay` 한 곳이다. [현황](#get-apiv1operatoreventseventidcheck-inssummary)의 `dateBlock`이 같은 값이라 화면은 날짜를 따로 계산하지 않는다. 참가자 QR(`GET /api/v1/participant/check-in`)은 바뀌지 않는다. `DRAFT`·`ACTIVE`면 행사일 전에도 `AVAILABLE`이다(#549, 미리 받아 두기).

[DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §6 뒤로 **시작일 쪽(`BEFORE_START_DATE`·`NO_START_DATE`)은 안전장치**다. `ACTIVE`는 [행사 운영 시작](#post-apiv1operatoreventseventidactivate)이 첫날부터만 되므로 보통은 걸리지 않고, #917 마이그레이션에서 체크인 기록 때문에 `ACTIVE`로 남은 행사에만 걸린다. **종료일 쪽(`AFTER_END_DATE`)은 규칙이다.** 자동 종료가 없어 `ACTIVE`가 종료일 뒤에도 남을 수 있고, 그때 체크인을 막는 곳은 여기뿐이다.

**행사 날짜가 바뀌어 모두 취소될 때**([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §7): `ACTIVE` 행사의 시작일이 오늘 뒤로 옮겨지면(행사 `PATCH`, #916 날짜 옮기기) 그 행사의 `CHECKED_IN` 체크인이 모두 데스크 취소와 같은 방식으로 `CANCELLED`가 된다. `checkin_logs` `CANCELLED` 행(`idempotency_key` `reset:<uuid>`)과 audit `CHECKIN_CANCELLED`가 한 사람씩 남고, 사유는 "행사 날짜 변경"(DEC-111의 `EVENT_DATE_CHANGED`), 처리자는 저장한 운영자다. 코드는 `event/checkin/CheckInReset`(#916과 같은 클래스)다.

`EVENT_ENDED`의 `detail`은 "종료된 행사에서는 이 작업을 할 수 없습니다."다(#282에서 신청 전용 문장을 바꿨다). 클라이언트는 `code`로 분기한다.

### 체크인 객체

```json
{
  "checkInId": "…",
  "participantId": "…",
  "status": "CHECKED_IN",
  "method": "QR",
  "checkedInAt": "2027-01-15T01:42:00Z",
  "checkedInByUserId": "…",
  "checkedInByDisplayName": "김OO",
  "cancelledAt": null,
  "cancelledByUserId": null,
  "cancelledByDisplayName": null,
  "cancelReason": null
}
```

`status`는 `CHECKED_IN` 또는 `CANCELLED`다. 참가자당 한 행이고 처음 체크인할 때 생긴다. 취소 뒤 다시 체크인하면 같은 `checkInId`가 다시 `CHECKED_IN`이 되고 `checkedIn…`이 새 값, `cancelled…`·`cancelReason`은 `null`이 된다. 지난 값은 이력에 남는다. 처리자 참조는 업무와 같이 `users.id`와 이름만이다(DEC-060). 운영자에서 제거돼도 남는다.

### QR 값

`SCENE-CI1.` + base64url(패딩 없음, 참가자 id 16바이트 ‖ HMAC-SHA256(`scene.checkin.code-secret`, `checkin|1|{eventId}|{participantId}|0`) 앞 16바이트)이다. 서버는 값을 저장하지 않는다. 판정은 접두사 → base64url → 길이 32바이트 → 그 행사의 참가자 → 서명 비교(상수 시간) 순이다. 어느 단계에서 틀려도 `404 RESOURCE_NOT_FOUND`이고 어디서 틀렸는지 구분하지 않는다. 로그에 값을 남기지 않는다.

비밀값은 환경 변수 `SCENE_CHECKIN_CODE_SECRET`이다. 홈 서버 compose는 이 값이 없으면 서버를 띄우지 않는다(#519). 앱만 따로 띄워 비어 있으면 어떤 값도 맞지 않아 QR 체크인은 모두 `404`다. 수동 체크인은 그대로 된다. 바꾸면 이미 보여 준 QR이 모두 무효가 되므로 행사 기간에 바꾸지 않는다.

### `GET /api/v1/participant/check-in`

참가자 세션 쿠키가 필요하다. CSRF는 필요 없다. 쿠키가 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`다. 운영자 세션 쿠키로는 열리지 않는다. 대상은 세션의 행사·참가자뿐이다.

`200`

```json
{ "status": "AVAILABLE", "code": "SCENE-CI1.…", "checkedIn": false, "checkedInAt": null, "departedAt": null }
```

| `status` | 경우 | `code` |
|---|---|---|
| `AVAILABLE` | 행사 `DRAFT`·`ACTIVE`, `SUBMITTED` 신청 있음 | 값 |
| `ENDED` | 행사 `ENDED`·`ARCHIVED` | `null` |
| `NOT_ELIGIBLE` | `SUBMITTED` 신청 없음(철회) | `null` |

행사 상태를 먼저 본다. `ENDED`·`ARCHIVED`면 신청 상태와 상관없이 `ENDED`다. `DRAFT`·`ACTIVE`면 `SUBMITTED` 신청을 보고 `AVAILABLE`·`NOT_ELIGIBLE`을 가린다([DEC-111](../../docs/product/PRODUCT_DECISIONS.md) §2: 신청 직후부터 QR이 보이고, 찍는 쪽이 운영 시작 전에는 막혀 있다). `NOT_STARTED`는 더 내지 않는다(값 목록에서 지웠다).

같은 참가자는 몇 번을 받아도, 세션을 새로 열어도 같은 `code`다. 값에는 이름·전화·접근 키·세션 토큰이 없다. `checkedIn`은 지금 체크인 행의 `status`가 `CHECKED_IN`인지이고, `checkedInAt`은 그때의 체크인 시각이다. 체크인한 적이 없거나 취소됐으면 `false`·`null`이다. 두 값은 `status`와 상관없이 채운다(끝난 행사에서도 도착 여부를 보여 준다). `departedAt`은 지금 [떠남](#떠남) 행이 `DEPARTED`일 때 그 귀가 시각이고, 기록이 없거나 취소됐으면 `null`이다. 이것도 `status`와 상관없이 채운다. 귀가 기록·취소는 `updates.checkIn`을 바꾼다.

조회는 audit을 남기지 않고 `code`를 로그에 남기지 않는다.

비밀값(`SCENE_CHECKIN_CODE_SECRET`)이 비어 있으면 `AVAILABLE`이어야 할 때 `404 RESOURCE_NOT_FOUND`다. 쓸 수 없는 값을 보여 주지 않으려는 것이고, 운영자 QR 체크인이 `404`인 것과 맞춘다. 새 ErrorCode는 만들지 않는다. `NOT_STARTED`·`ENDED`·`NOT_ELIGIBLE`은 값이 없으므로 그대로 `200`이다.

### `GET /api/v1/participant/check-in/family`

[DEC-135](../../docs/product/PRODUCT_DECISIONS.md), [#1242](https://github.com/BeomhyunPark/SCENE/issues/1242). 카카오 가족([가족](#가족-participantid))의 도착 QR 하나. 세션의 것이라 `participantId`를 읽지 않는다. 쿠키·CSRF·`401`은 [한 사람 QR](#get-apiv1participantcheck-in)과 같다. 세션의 사람에게 카카오 연결이 없으면(생년월일 세션) `404 RESOURCE_NOT_FOUND`다. 비밀값이 비어 있어 `AVAILABLE`이어야 할 때도 `404`다.

`200`

```json
{
  "status": "AVAILABLE",
  "code": "SCENE-CF1.…",
  "members": [
    { "participantId": "…", "checkedIn": true, "checkedInAt": "2027-07-20T00:12:00Z", "departedAt": null },
    { "participantId": "…", "checkedIn": false, "checkedInAt": null, "departedAt": null }
  ]
}
```

- `status`는 한 사람 QR과 같은 규칙이다: 행사 `ENDED`·`ARCHIVED`면 `ENDED`, `DRAFT`·`ACTIVE`면 `AVAILABLE`(가족이 아무도 지금 신청하지 않았으면 `NOT_ELIGIBLE`). `code`는 `AVAILABLE`일 때만 있다.
- `members`는 같은 카카오 계정의 지금 신청한(`SUBMITTED`) 사람, 먼저 신청한 순서다. 이름은 없다(`home.family`에 있다). `checkedIn`·`checkedInAt`·`departedAt`은 한 사람 QR과 같다.
- 값: `SCENE-CF1.` + base64url(패딩 없음, 세션 사람(기준) id 16바이트 ‖ HMAC-SHA256(`scene.checkin.code-secret`, `checkin-family|1|{eventId}|{기준 id}|{카카오 계정}|0`) 앞 16바이트). 같은 세션 사람은 늘 같은 값이고 가족의 다른 사람으로 들어오면 그 사람을 기준으로 한 다른 값이다(둘 다 통한다). 저장하지 않고 로그에 남기지 않는다. 값이 서는 사람은 [찍을 때](#여러-명-한-번에) 다시 읽는다.

### `GET /api/v1/operator/events/{eventId}/check-ins/summary`

```json
{
  "eventStatus": "ACTIVE", "startDate": "2027-01-22", "dateBlock": null,
  "total": 120, "checkedIn": 87, "notCheckedIn": 33
}
```

`total`은 `SUBMITTED` 신청이 있는 참가자 수다. `checkedIn`은 그중 `CHECKED_IN`인 수다. 취소는 미완료다.

`day`(#1305)는 [날마다 도착·귀가](#날마다-도착귀가) 행사에서 오늘(행사 시간대, `"2027-07-21"`)이고 모든 수가 그날 것이다. 행사 전체에 한 번인 행사는 `null`이다.

`startDate`는 행사 시작일(없으면 `null`)이다. `dateBlock`(#901)은 `ACTIVE` 행사가 날짜 때문에 지금 체크인을 받지 않는 이유 `BEFORE_START_DATE`·`NO_START_DATE`·`AFTER_END_DATE`이고, 받으면 `null`이다. 체크인·취소가 돌려줄 `409`의 `reason`과 같은 값이다. `ACTIVE`가 아니면 늘 `null`이고 그때는 `eventStatus`를 본다. 화면은 `BEFORE_START_DATE`면 `startDate`로 "○월 ○일부터 체크인할 수 있어요"를, `AFTER_END_DATE`면 "행사 기간이 끝나 체크인할 수 없어요"를 보인다.

**도착 예정 (E4 [#456](https://github.com/BeomhyunPark/SCENE/issues/456), DEC-089 Follow-up, 더하기만).** 응답에 `arrival`이 더해진다. 현장 운영 화면(2026-11-26부터, DEC-089 Follow-up 현장 운영)은 `coming`으로 "도착 예정" 수를, 명단 항목의 `arrival.status`(`COMING`이면 도착 예정, 그 밖의 미체크인은 미도착)와 `slot`(도착 예정 줄의 "2일차 저녁")을 쓰고, 도착 예정 거르기에 `arrival=COMING` 쿼리를 쓴다. `nextMeal`·`overdue`·`passed`·`unknown`은 화면이 쓰지 않는다.

```json
{
  "eventStatus": "ACTIVE", "startDate": "2027-01-22", "dateBlock": null,
  "total": 120, "checkedIn": 87, "notCheckedIn": 33,
  "arrival": {
    "asOf": "2027-01-23T05:10:00Z",
    "nextMeal": { "slotId": "opt_d2_lunch", "day": 2, "dayLabel": "1월 23일 (토)", "label": "점심" },
    "overdue": 6, "coming": 21, "passed": 2, "unknown": 4
  }
}
```

- 신청서 설정이 없거나 칸이 없으면 `arrival`은 `null`이다.
- 미완료(`notCheckedIn`)를 아래 [도착 상태](#도착-상태)로 나눈 수다. `overdue + coming + passed + unknown = notCheckedIn`이다.
- `nextMeal`은 [식수 현황](#식수-현황)의 `nextSlotId`와 같은 칸이고, 모든 끼니가 지났으면 `null`이다. **`overdue`는 식수 현황에서 그 칸의 `missing`(아직 안 옴)과 같은 수다.** 같은 신청 답·체크인·일정표 작업본 시각·기준 시각 규칙으로 센다.

### `GET /api/v1/operator/events/{eventId}/check-in-roster`

쿼리: `q`(선택), `checkedIn`(`true`·`false`, 선택), `arrival`(아래 도착 상태 하나, 선택, E4), `page`, `size`([목록](#목록)과 같음). 대상은 `SUBMITTED` 신청이 있는 참가자다. 순서는 이름, 그다음 참가자 id다.

`q`는 앞뒤 공백을 자르고 1–50자다. 공백뿐이거나 길면 `400 VALIDATION_FAILED`이고 필드는 `q`다. `checkedIn`이 `true`·`false`가 아니면 필드는 `checkedIn`이다. `arrival`이 아래 다섯 값(대문자)이 아니면 필드는 `arrival`이다. `%`·`_`는 일반 글자로 찾는다. 숫자 정확히 4개면 전화 끝 4자리가 같거나 이름에 그 글자가 든 참가자, 그 밖에는 이름에 든 참가자다(대소문자 무시). 끝 4자리 검색은 `CHECKIN_WRITE`가 없으면 이름만 본다.

항목:

```json
{
  "participantId": "…",
  "applicationId": "…",
  "name": "김",
  "cohort": "94",
  "phoneLast4": "1234",
  "checkIn": { "checkInId": "…", "status": "CHECKED_IN", "method": "MANUAL", "checkedInAt": "…", "checkedInByDisplayName": "김OO" }
}
```

- `applicationId`(I6, [#348](https://github.com/BeomhyunPark/SCENE/issues/348), 더하기만)는 가장 최근 `SUBMITTED` 신청의 id다. 화면은 이 값으로 [신청 상세](#get-apiv1operatoreventseventidapplicationsapplicationid)를 연다. 편성판·숙소 배정판의 `participants[].applicationId`와 같은 값이다.
- `cohort`는 `SUBMITTED` 신청의 SYSTEM `COHORT` 답 `value.text`다. 없거나 꺼져 있으면 `null`이다.
- `phoneLast4`는 `CHECKIN_WRITE`가 있을 때만 값이 있고, 없으면 `null`이다. `CONTACT_VIEW`는 남기지 않는다. 전체 전화는 이 응답에 없다.
- `checkIn`은 한 번도 체크인하지 않았으면 `null`이다.
- `allergy`(더하기만)는 그 사람의 알레르기 답이다(한 줄, 100자까지). 식수 현황 `allergy`와 같은 규칙으로 찾고, 답이 없거나 "없음" 같은 답이면 `null`이다. 건강 정보라서 `phoneLast4`처럼 `CHECKIN_WRITE`가 있을 때만 값이 있다.
- `arrival`(E4, 더하기만)은 `{ "status": "OVERDUE", "slot": { "slotId": "opt_d1_dinner", "day": 1, "dayLabel": "1월 22일 (금)", "label": "저녁" } }`이다. 신청서에 칸이 없으면 `null`이다. `slot`은 그 상태의 도착 예정 칸이고, 모르거나 참석 칸이 없으면 `null`이다.
- `arrival` 쿼리가 있으면 그 상태인 사람만 주고, `page`·`totalItems`는 거른 뒤의 수다. `q`·`checkedIn`과 함께 쓸 수 있다.

#### 도착 상태

요청 때마다 식수 현황(DEC-089)과 같은 입력으로 정한다. 지금 칸은 지나지 않은 첫 칸(집회 포함, 시작 1시간 뒤에 지남, 시각은 일정표 작업본 또는 기본 시각), 다음 끼니는 지금 칸이거나 그 뒤인 첫 식사 칸이다. 도착 예정 칸은 `ArrivalSlots.dueSlot`(연속 참석 칸 묶음의 첫 칸)이다.

| `status` | 뜻 | `slot` |
| --- | --- | --- |
| `ARRIVED` | 현재 `CHECKED_IN` | 첫 참석 칸(모르면 `null`) |
| `OVERDUE` | 체크인 없음, 다음 끼니에 참석하고 그 끼니의 도착 예정 칸이 지났다. 식수 현황의 그 끼니 `missing`과 같은 사람들 | 그 도착 예정 칸 |
| `COMING` | 체크인 없음, 지금 칸 이후 참석 칸 가운데 도착 예정 칸이 아직 안 지난 것이 있다 | 그 첫 도착 예정 칸 |
| `PASSED` | 체크인 없음, 위 둘이 아니다(참석 칸이 다 지났거나 이미 떠났을 사람, 다음 끼니 없이 지난 묶음의 남은 집회만 있는 사람, 참석 칸 없음) | 마지막 참석 칸의 도착 예정 칸(없으면 `null`) |
| `UNKNOWN` | 체크인 없음, 참석 칸을 모른다(식수 현황의 `unknown`에서 도착한 사람을 뺀 수) | `null` |

`arrival` 거르기는 서버가 맞는 사람을 모두 읽은 뒤 메모리에서 쪽을 나눈다(행사 한 개 수백 명 기준).

### `GET /api/v1/operator/events/{eventId}/name-tags`

명찰([#963](https://github.com/BeomhyunPark/SCENE/issues/963), 명찰 편집기 [#990](https://github.com/BeomhyunPark/SCENE/issues/990), [DEC-119](../../docs/product/PRODUCT_DECISIONS.md) Follow-up)이다. 편집기 미리보기와 인쇄가 한 번에 읽는다. 쪽 나누기가 없다. 새 테이블이 없다.

권한은 유효 `PARTICIPANT_READ`(OWNER·MANAGER 기본)이거나 조직 OWNER·ADMIN이다. 아니면 `403 FORBIDDEN`이다. 다른 행사·없는 행사는 `404 RESOURCE_NOT_FOUND`다. 행사 상태와 상관없이 읽는다.

`200`, `Cache-Control: no-store`

```json
{
  "groupsPublishedAt": "2026-12-20T09:00:00Z",
  "groups": [{ "groupId": "…", "name": "11조", "count": 4 }],
  "items": [
    {
      "participantId": "…",
      "name": "김하늘",
      "cohort": "94",
      "group": { "groupId": "…", "name": "11조" },
      "role": "LEADER"
    }
  ]
}
```

- `items`는 `SUBMITTED` 신청이 있는 참가자다([체크인 명단](#get-apiv1operatoreventseventidcheck-in-roster)과 같은 대상. 취소된 신청은 없다). 순서는 가장 최근 조 공개본의 조 순서, 조 안은 이름순, 조가 없는 사람은 맨 뒤이고 거기서도 이름순이다.
- `group`은 가장 최근 조 공개본의 조다. 작업본은 읽지 않는다. 공개한 적이 없거나 배정되지 않았으면 `null`이고, 공개한 적이 없으면 `groupsPublishedAt`도 `null`이다.
- `role`은 그 공개본의 조장(`LEADER`)·부조장(`DEPUTY`, DEC-112)이고 아니면 `null`이다.
- QR 값과 방은 담지 않는다(사용자 결정 2026-12-10). 전화번호·신청 답·운영 메모도 없다.
- `groups`는 `items`에 한 명 이상 있는 공개본의 조를 공개본 순서로 담는다. "조 하나만" 거르기에 쓴다.

열 때마다 audit `NAME_TAGS_READ`(detail `count`, 이름 없음)가 한 줄 남는다. 거부된 요청은 남기지 않는다.

### 명찰 템플릿

행사마다 명찰 디자인 하나([#990](https://github.com/BeomhyunPark/SCENE/issues/990), DEC-119 Follow-up). 화면이 이 JSON 하나로 편집·미리보기·인쇄를 그린다. 참가자 정보는 담지 않는다(그릴 때 `GET …/name-tags`로 변수를 채운다). 저장은 낙관적 버전이다. 테이블 `name_tag_templates`(V54).

권한은 읽기·쓰기 모두 `GET …/name-tags`와 같다(유효 `PARTICIPANT_READ` 또는 조직 OWNER·ADMIN). 다른 행사·없는 행사는 `404`.

**복제 대상 후보:** 지난 행사에서 설정을 가져오는 기능([#965](https://github.com/BeomhyunPark/SCENE/issues/965), PR #976)이 이 템플릿을 통째로 복사하면 된다(참가자 정보와 행사 날짜를 담지 않고, 이미지도 JSON 안에 있다). 이번 변경에서는 잇지 않았다.

#### 템플릿 모양

```json
{
  "schema": 1,
  "card": { "widthMm": 105, "heightMm": 148 },
  "front": {
    "background": "#ffffff",
    "elements": [
      { "id": "bg", "type": "image", "x": 0, "y": 0, "w": 105, "h": 148, "src": "data:image/jpeg;base64,…", "role": "background", "fit": "cover", "opacity": 1 },
      { "id": "name", "type": "text", "x": 6, "y": 60, "w": 93, "h": 32, "text": "{이름}", "font": "gothic", "size": 40, "weight": 900,
        "color": "#111111", "letterSpacing": 0.45, "lineHeight": 1.2, "align": "center", "fit": true },
      { "id": "rule", "type": "line", "x": 15, "y": 44, "w": 75, "h": 1, "color": "#1f3a6e", "thickness": 0.5 },
      { "id": "box", "type": "rect", "x": 1, "y": 1, "w": 103, "h": 146, "fill": "none", "stroke": "#cccccc", "strokeWidth": 0.2, "radius": 2 }
    ]
  },
  "back": {
    "background": "#ffffff",
    "elements": [{ "id": "tt", "type": "timetable", "x": 4, "y": 4, "w": 97, "h": 140, "size": 6.5, "color": "#000000", "startHour": 7, "endHour": 26 }]
  }
}
```

서버가 검사하는 것(`NameTagTemplateSchema`). 어긋나면 `400 VALIDATION_FAILED`이고 `errors[0].field`가 `template.front.elements[2].x`처럼 경로를 말한다. 알려진 키만 받고 숫자는 소수 둘째 자리로 저장한다.

- `schema`는 `1`. `card.widthMm`·`heightMm`는 30–200(mm).
- 면마다 `background`(`#rrggbb`)와 `elements`(0–60개, 배열 순서가 아래→위). `id`는 `[A-Za-z0-9_-]{1,40}`이고 한 면에서 겹치지 않는다.
- 위치는 카드 왼쪽 위에서 mm다. `x`·`y` ≥ 0, `w` ≥ 0.5, `h` ≥ 0.1이고 요소는 카드 안에 있어야 한다(0.5mm 여유).
- `text`: `text` 300자 이하. 변수는 `{이름} {조} {역할} {조 역할} {또래} {행사 이름} {조직 이름}`뿐이고 그 밖의 `{…}`는 거부한다. `font`는 `gothic`(Noto Sans KR)·`myeongjo`(Noto Serif KR)·`display`(Black Han Sans), `size` 4–200(pt), `weight` 400·700·900, `color` `#rrggbb`, `letterSpacing` -0.2–2(em), `lineHeight` 0.8–3, `align` `left`·`center`·`right`, `fit`(참이면 글자 크기를 상자 폭에 맞춘다; 이름 길이와 상관없이 폭을 채운다).
- `image`: `src`는 `null`(자리만) 또는 `data:image/png|jpeg|webp;base64,…` 1.5MB 이하이고 앞부분 바이트가 그 형식이어야 한다(SVG 불가). 템플릿 전체에 8장까지. `role` `background`·`logo`·`image`, `fit` `cover`·`contain`, `opacity` 0–1.
- `line`: `color`, `thickness` 0.1–5(mm). 폭이 높이보다 크면 가로선, 아니면 세로선.
- `rect`: `fill`·`stroke`는 `#rrggbb` 또는 `none`, `strokeWidth` 0–5, `radius` 0–50(mm).
- `timetable`: `size` 4–20(pt), `color`(글자색), `startHour` 0–23, `endHour` `startHour`+1–30(26 = 다음 날 02:00). 선택 키 `fill`(일정 칸 색), `headFill`(날짜 머리줄 바탕), `headColor`(날짜 머리줄 글자색), `stroke`(선 색)는 `#rrggbb`이고(2026-12-10, [#1013](https://github.com/BeomhyunPark/SCENE/issues/1013)) 없거나 `null`이면 저장하지 않으며 화면이 기본값 `#f3f3f3`·`#eeeeee`·`#999999`(날짜 글자색은 `color`와 같게)로 그린다. 그 전에 저장한 템플릿은 그대로 읽힌다(마이그레이션 없음). AI 초안은 `fill`(칸 색)만 정할 수 있다.
- `image`·`rect`의 선택 키 `lockRatio`(불리언, 2026-12-10 #1013): 크기를 바꿀 때 폭:높이를 지킨다. 없으면 저장하지 않고 화면 기본값을 쓴다(로고·이미지는 켬, 배경·사각형은 끔). 다른 종류에 붙이면 `400`(그 키). 내용은 화면이 [공개된 일정표](#get-apiv1operatoreventseventidschedulepublished)에서 대상이 `ALL`인 항목만 그린다(운영진 전용·조장 전용 제외).

#### `GET /api/v1/operator/events/{eventId}/name-tag-template`

`200`, `Cache-Control: no-store`. 저장한 적이 없으면 `template: null`, `version: 0`.

```json
{ "template": { "schema": 1, "…": "…" }, "version": 3, "updatedAt": "2026-12-10T09:00:00Z", "updatedByDisplayName": "김운영" }
```

#### `PUT /api/v1/operator/events/{eventId}/name-tag-template`

CSRF가 필요하다. `{ "template": {…}, "expectedVersion": 3 }`. 처음은 `expectedVersion: 0`. 판정 순서는 404 → 403 → 400(`template.…`, `expectedVersion`) → `409 EVENT_ARCHIVED`(보관된 행사) → 버전이 다르면 `409 CONCURRENT_MODIFICATION`(확장 필드 `version`: 지금 버전). 성공하면 `200`에 GET과 같은 본문이고 버전이 1 오른다. audit `NAME_TAG_TEMPLATE_UPDATED`(detail `version`만, 템플릿 없음).

### 명찰 템플릿 AI

공통 AI 규칙(DEC-099 키·하루 횟수, #857 크레딧)을 따른다. 저장하지 않으므로 audit가 없다. 참가자 이름 등 명단 데이터는 요청에 넣지 않는다. 결과는 위 템플릿 검사를 통과한 초안이다: 모델이 쓴 요소 중 카드 밖·모르는 변수·모르는 종류·범위 밖 값은 버리고 그 수를 `dropped`로 준다. 남은 요소가 없는 초안은 빼고, 초안이 하나도 없으면 `502 AI_FAILED`다. 이미지 자리는 항상 `src: null`이다(그림은 만들지 않는다).

- `GET /api/v1/operator/name-tag-ai`: `{ "available": false }`면 서버에 키가 없다. 화면은 AI 버튼을 비활성으로 두고 한 줄 안내한다.
- `POST /api/v1/operator/events/{eventId}/name-tag-template/ai/reference`: `{ "images": [{ "mediaType": "image/jpeg", "data": "<base64>" }], "card": { "widthMm": 105, "heightMm": 148 } }`. 사진 1–2장(앞면, 뒷면), JPEG·PNG·WebP, 한 장 3MB 이하. 초안 1개.
- `POST /api/v1/operator/events/{eventId}/name-tag-template/ai/suggest`: `{ "theme": "TOGETHER", "phrase": "…", "card": {…} }`. `theme` 40자·`phrase` 120자 이하, 둘 다 선택. 서버가 행사 이름·조직 이름을 더해 보낸다. 초안 최대 3개.

하루 상한은 기능 이름 `NAME_TAG_REFERENCE`·`NAME_TAG_SUGGEST`로 따로 센다(모델을 부르기 전에 센다). 한 번 최대 120초(`scene.ai.timeout`이 더 길면 그 값).

판정 순서: 키 없음 `404` → 404/403(템플릿 읽기와 같다)·`409 EVENT_ARCHIVED` → `400`(`images`, `card`, `theme`, `phrase`) → `429 AI_CREDITS_EXHAUSTED`·`AI_DAILY_LIMIT` → `502 AI_FAILED` → `200`.

```json
{ "drafts": [{ "name": "레퍼런스 따라 만들기", "dropped": 0, "template": { "schema": 1, "…": "…" } }] }
```

### `POST /api/v1/operator/events/{eventId}/check-ins`

CSRF와 `Idempotency-Key` 헤더(1–100자)가 필요하다. 헤더가 없거나 길이가 틀리면 `400 VALIDATION_FAILED`이고 필드는 `Idempotency-Key`다.

```json
{ "mode": "QR", "code": "SCENE-CI1.…" }
```

```json
{ "mode": "MANUAL", "participantId": "…" }
```

`mode`가 없거나 다른 값이거나, 그 `mode`의 필드가 없으면 `400 VALIDATION_FAILED`다. 필드는 `mode`, `code`, `participantId` 중 하나다. `participantId`가 UUID가 아니어도 `400`이다. 없는 참가자·틀린 QR은 `404 RESOURCE_NOT_FOUND`다. `SUBMITTED` 신청이 없으면 `409 INVALID_STATE_TRANSITION`이고 확장 필드 `reason`은 `APPLICATION_NOT_SUBMITTED`다.

`200`

```json
{
  "result": "CHECKED_IN",
  "participant": { "participantId": "…", "name": "김", "cohort": "94" },
  "checkIn": { "checkInId": "…", "status": "CHECKED_IN", "…": "체크인 객체" }
}
```

| `result` | 경우 | 기록 |
|---|---|---|
| `CHECKED_IN` | 체크인한 적 없거나 `CANCELLED`였다 | `checkins` 생성·갱신, `checkin_logs` `CHECKED_IN`, audit `CHECKIN_CREATED` |
| `ALREADY_CHECKED_IN` | 이미 `CHECKED_IN`이다 | 없음. `checkIn`은 처음 체크인 그대로 |

두 운영자가 같은 참가자를 동시에 체크인하면 먼저 커밋한 쪽이 `CHECKED_IN`, 다른 쪽이 `ALREADY_CHECKED_IN`이다.

### 명단·체크인 결과의 방

[#460](https://github.com/BeomhyunPark/SCENE/issues/460)(로드맵 G5, [DEC-085](../../docs/product/PRODUCT_DECISIONS.md) §10)에서 더했다. [명단](#get-apiv1operatoreventseventidcheck-in-roster) 항목과 체크인 `200`(수동·QR, `CHECKED_IN`·`ALREADY_CHECKED_IN`, 같은 키 재전송 모두)에 두 키가 붙는다. 접수대가 체크인하면서 방을 바로 안내하게 하려는 것이다.

```json
{
  "room": { "name": "301호", "locationNote": "본관 3층 왼쪽" },
  "lodging": "LODGING"
}
```

- `room`은 **가장 최근 숙소 공개본**의 방이다. 공개 전, 공개본에서 미배정, 공개 뒤 취소로 빠진 사람은 `null`이다. 작업본(배정판)의 방은 여기에 오지 않는다. `locationNote`가 없으면 `null`이다. 방 id·정원·같은 방 사람은 없다.
- `lodging`은 지금 숙박 상태 `LODGING`·`NOT_LODGING`·`UNKNOWN`이다(배정판 `participants[].lodging`과 같은 규칙). 공개 전에도 값이 있다. 화면은 `room`이 없고 `NOT_LODGING`이면 "숙박 안 함"으로 보인다.
- 읽는 권한은 명단·체크인과 같다(방은 참가자도 보는 값이라 따로 가리지 않는다). 서버는 `event/room/RoomDesk`(`PublishedRooms.placements` + 숙박 판정)를 쓴다. 명단 쿼리(`q`·`checkedIn`)와 순서는 그대로다.

### `POST /api/v1/operator/events/{eventId}/check-ins/{checkInId}/cancel`

CSRF와 `Idempotency-Key`가 필요하다. 본문은 `{ "reason": "…" }`이고 생략할 수 있다. `reason`은 앞뒤 공백을 자르고 200자 이하다. 넘으면 `400 VALIDATION_FAILED`이고 필드는 `reason`이다. 자른 뒤 비면 `null`로 저장한다. 철회된 신청이어도 취소는 된다. 그 행사의 체크인이 아니면 `404 RESOURCE_NOT_FOUND`다.

`200` 본문은 `{ "result", "checkIn" }`이다.

| `result` | 경우 | 기록 |
|---|---|---|
| `CANCELLED` | `CHECKED_IN`이었다 | `checkins` 갱신, `checkin_logs` `CANCELLED`, audit `CHECKIN_CANCELLED` |
| `ALREADY_CANCELLED` | 이미 `CANCELLED`다 | 없음 |

운영자가 [신청을 취소](#post-apiv1operatoreventseventidapplicationsapplicationidwithdraw)하면 같은 기록이 이 경로를 거치지 않고 남는다(#915). 처리자는 취소한 운영자, `reason`은 `신청 취소로 함께 취소`, 키는 `withdraw:<uuid>`다(`V46`이 이전 데이터를 정리할 때는 `migration-915:<checkInId>`).

### 같은 `Idempotency-Key`

키는 행사 안에서 `checkin_logs`에 남긴다. 같은 키가 이미 기록을 만들었으면 다시 처리하지 않고 그 기록의 결과(`CHECKED_IN`·`CANCELLED`)와 지금 체크인 객체를 돌려준다. 그 키가 다른 참가자나 다른 동작에 쓰였으면 `409 CONFLICT`다. 기록을 만들지 않은 결과(`ALREADY_…`)는 키를 남기지 않고 상태로 다시 판정한다.

### `GET /api/v1/operator/events/{eventId}/check-in-logs?participantId=…`

`CHECKIN_WRITE`가 필요하다. `participantId`는 필수다. 없거나 UUID가 아니면 `400 VALIDATION_FAILED`(필드 `participantId`)다. 그 행사 참가자가 아니면 `404 RESOURCE_NOT_FOUND`다. 항목은 `{ "logId", "checkInId", "action", "method", "actorUserId", "actorDisplayName", "reason", "createdAt" }`이고 `action`은 `CHECKED_IN`·`CANCELLED`, 순서는 최신부터다. `page`·`size`는 [목록](#목록)과 같다. 행사 전체의 변경은 [변경 기록](#변경-기록)(`AUDIT_LOG_READ`)이다.

### 감사 로그

`CHECKIN_CREATED`, `CHECKIN_CANCELLED`. detail은 `checkInId`, `participantId`, `method`(취소는 `null`), `reason`(체크인은 `null`)이다. actor는 처리한 운영자다. `ALREADY_…` 결과는 남기지 않는다.

## 떠남

[#964](https://github.com/BeomhyunPark/SCENE/issues/964), [DEC-117](../../docs/product/PRODUCT_DECISIONS.md). 도착 다음의 두 번째 체크 지점이다(로드맵 §3 구조 7). **같은 QR 값, 같은 요청 본문, 같은 `Idempotency-Key` 규칙, 같은 권한(`CHECKIN_WRITE`)과 같은 행사 상태·날짜 판정**(위 체크인 §6, #901)을 쓰고, 경로와 저장(`departures`·`departure_logs`, V51)만 따로다. 도착 체크인의 기존 응답·집계(식수 현황, 참가 현황 표, 조 편성)는 바뀌지 않는다.

판정 순서는 체크인과 같다: `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN` → `400`(`Idempotency-Key`·본문) → `409` 행사 상태·날짜 → `404` 대상 → 같은 키 → `409` 대상 자격 → 결과.

### `POST /api/v1/operator/events/{eventId}/departures`

본문은 [체크인](#post-apiv1operatoreventseventidcheck-ins)과 같다: `{ "mode": "QR", "code": "SCENE-CI1.…" }` 또는 `{ "mode": "MANUAL", "participantId": "…" }`.

- **`pickedUpBy`(선택, 더하기만, [#1229](https://github.com/BeomhyunPark/SCENE/issues/1229), DEC-133):** 데려간 사람(보호자 인계), 예: `"엄마"`, `"할머니 김영희"`. 두 모드 모두 받는다. 앞뒤 공백을 지우고 1–50자(코드포인트), 없음·`null`·빈 글자는 `null`이다. 문자열이 아니거나 50자를 넘으면 `400 VALIDATION_FAILED`(필드 `pickedUpBy`). 행사 유형과 상관없이 받는다(DEC-003). 화면은 성경학교·캠프에서만 묻는다. `ALREADY_DEPARTED`와 같은 키 재전송은 처음 기록의 값을 그대로 돌려준다(덮어쓰지 않는다).

- `SUBMITTED` 신청이 없으면 `409 INVALID_STATE_TRANSITION`, `reason: APPLICATION_NOT_SUBMITTED`.
- **지금 도착 체크인(`CHECKED_IN`)이 없으면 `409 INVALID_STATE_TRANSITION`, `reason: NOT_CHECKED_IN`.** 떠나는 칸이 남은 사람만이 아니라 도착한 누구나 떠남을 기록할 수 있다(급한 귀가).

`200`

```json
{
  "result": "DEPARTED",
  "participant": { "participantId": "…", "name": "김", "cohort": "94" },
  "departure": {
    "departureId": "…", "participantId": "…", "status": "DEPARTED", "method": "QR",
    "departedAt": "…", "departedByUserId": "…", "departedByDisplayName": "김OO",
    "cancelledAt": null, "cancelledByUserId": null, "cancelledByDisplayName": null, "cancelReason": null,
    "pickedUpBy": "엄마"
  }
}
```

`pickedUpBy`는 기록한 값이고 없으면 `null`이다. 떠남을 취소해도 현재 행에는 그 값이 남고(`method`·`departedAt`처럼), 다시 기록하면 새 본문의 값(없으면 `null`)으로 바뀐다. `departure_logs`는 `DEPARTED` 행에만 그 값을 남긴다.

| `result` | 경우 | 기록 |
|---|---|---|
| `DEPARTED` | 떠남 기록이 없거나 `CANCELLED`였다 | `departures` 생성·갱신, `departure_logs` `DEPARTED`, audit `DEPARTURE_RECORDED` |
| `ALREADY_DEPARTED` | 이미 `DEPARTED`다 | 없음. `departure`는 처음 기록 그대로 |

### `POST /api/v1/operator/events/{eventId}/departures/{departureId}/cancel`

본문·`reason`·응답 모양은 [체크인 취소](#post-apiv1operatoreventseventidcheck-inscheckinidcancel)와 같고 `checkIn` 자리에 `departure`가 온다. `result`는 `CANCELLED`(기록 `departure_logs` `CANCELLED`, audit `DEPARTURE_CANCELLED`) 또는 `ALREADY_CANCELLED`다. 그 행사의 떠남 기록이 아니면 `404 RESOURCE_NOT_FOUND`다.

### 도착 취소와의 관계

- 떠남이 `DEPARTED`인 사람의 [체크인 취소](#post-apiv1operatoreventseventidcheck-inscheckinidcancel)는 `409 INVALID_STATE_TRANSITION`, `reason: DEPARTED`다. 떠남을 먼저 취소한다.
- 서버가 도착을 함께 취소할 때(신청 취소 #915, 행사 날짜 변경의 체크인 초기화 #916)는 떠남도 먼저 같은 사유·같은 키 접두어로 취소한다(`WithdrawnCheckIns`). 떠남은 도착 없이 남지 않는다.

### 같은 `Idempotency-Key`

키는 행사 안에서 `departure_logs`에 남긴다. 체크인의 키와 따로다(같은 문자열을 써도 충돌하지 않는다). 규칙은 [체크인](#같은-idempotency-key)과 같다.

### 명단·현황의 `departure` (더하기만)

[식수 현황](#get-apiv1operatoreventseventidmeal-counts)의 `arrived`는 떠남 시각 이후에 시작하는 칸에서 그 사람을 뺀다(DEC-117 §7).

[현황](#get-apiv1operatoreventseventidcheck-inssummary)에 `"departure": { "departed": 3, "due": 2 }`가 붙는다. 둘 다 **지금 도착한 사람** 가운데 센다. `departed`는 떠남 기록이 있는 수, `due`는 아래 `DUE`인 수다. 늘 있다(0일 수 있다).

[명단](#get-apiv1operatoreventseventidcheck-in-roster) 항목에 `departure`가 붙는다. 도착하지 않은 사람, 끝까지 있는 사람은 `null`이다.

```json
{
  "status": "DUE",
  "slot": { "slotId": "opt_d2_lunch", "day": 2, "dayLabel": "1월 23일 (토)", "label": "점심" },
  "departureId": null, "method": null, "departedAt": null, "departedByDisplayName": null,
  "pickedUpBy": null
}
```

| `status` | 뜻 |
| --- | --- |
| `DEPARTED` | 도착했고 떠남 기록이 있다. 기록 필드가 채워진다(`pickedUpBy`는 적었을 때만, #1229) |
| `DUE` | 도착했고 기록이 없으며, 참석 칸이 행사의 마지막 칸보다 먼저 끝나고(일찍 떠나는 사람), 그 마지막 참석 칸의 날짜가 오늘(행사 시간대)이거나 지났다 — 화면의 "떠날 예정" |
| `LEAVING` | `DUE`와 같지만 그 날짜가 아직 오지 않았다 |

`slot`은 신청 답으로 정한 마지막 참석 칸(`AttendedSlots`, 식수 현황과 같은 계산)이고 끝까지 있는 사람·모르는 사람은 `null`이다. 명단 쿼리 `departure`(`DEPARTED`·`DUE`·`LEAVING`, 대문자, 그 밖은 `400` 필드 `departure`)로 거르고, `arrival`처럼 메모리에서 쪽을 나눈다.

### 여러 명 한 번에

[DEC-135](../../docs/product/PRODUCT_DECISIONS.md), [#1242](https://github.com/BeomhyunPark/SCENE/issues/1242). `POST /api/v1/operator/events/{eventId}/check-ins/batch`와 `POST /api/v1/operator/events/{eventId}/departures/batch`. 가족 QR 한 번, 또는 현장 운영에서 고른 사람들을 한 요청으로 기록한다. CSRF, `Idempotency-Key`(1–100자), 권한(`CHECKIN_WRITE`), 행사 상태·날짜, 행사 행 잠금, 판정 순서는 한 명 경로([체크인](#post-apiv1operatoreventseventidcheck-ins), [떠남](#post-apiv1operatoreventseventiddepartures))와 같다. 한 명 경로는 바뀌지 않고 가족 값을 받지 않는다(`404`).

```json
{ "mode": "QR", "code": "SCENE-CF1.…" }
```

```json
{ "mode": "MANUAL", "participantIds": ["…", "…"] }
```

- `QR`: 가족 값(`SCENE-CF1.`)이면 **찍는 그때의 가족**(기준 사람과 같은 카카오 계정의 지금 신청한 사람, 먼저 신청한 순서)이다. 기준 사람이 그 행사에 없거나, 카카오 연결이 없거나(지워졌거나), 서명이 맞지 않으면(다른 행사·다른 비밀값·기준이나 계정이 바뀐 값 포함) `404 RESOURCE_NOT_FOUND`이고 아무도 기록하지 않는다. 한 사람 값(`SCENE-CI1.`)이면 그 사람 하나다.
- `MANUAL`: 1–200개 uuid 문자열. 없거나 비었거나 200개를 넘거나 uuid가 아니면 `400 VALIDATION_FAILED`(필드 `participantIds`). 같은 id는 처음 자리에 한 번만 센다. 하나라도 그 행사의 참가자가 아니면 `404 RESOURCE_NOT_FOUND`이고 아무도 기록하지 않는다.
- `departures/batch`는 `pickedUpBy`(떠남과 같은 규칙)를 받아 모두에게 같이 남긴다.
- 사람마다 한 명 경로와 같은 순서(같은 키 → 신청 → 이미 → 기록)로 판정하고 이력·audit을 사람마다 한 줄 남긴다. 사람마다 키는 `B1:` + base64url(요청 키의 SHA-256) + `:` + 참가자 id다. 같은 요청 키를 다시 보내면 사람마다 같은 키 재전송이다. 이 키가 다른 동작·사람에 쓰였으면 `409 CONFLICT`다.

`200`

```json
{
  "items": [
    { "result": "CHECKED_IN", "participant": { "participantId": "…", "name": "김첫째", "cohort": null }, "checkIn": { "…": "체크인 객체" }, "room": null, "lodging": "LODGING" },
    { "result": "APPLICATION_NOT_SUBMITTED", "participant": { "…": "…" }, "checkIn": null, "room": null, "lodging": "UNKNOWN" }
  ]
}
```

항목은 판정한 순서다. 도착 항목은 [체크인 `200`](#post-apiv1operatoreventseventidcheck-ins)과 같은 모양(`room`·`lodging` 포함), 떠남 항목은 [떠남 `200`](#post-apiv1operatoreventseventiddepartures)과 같은 모양이다.

| `result` | 경우 | `checkIn`·`departure` |
|---|---|---|
| `CHECKED_IN`·`ALREADY_CHECKED_IN` | 한 명 체크인과 같다 | 체크인 객체 |
| `DEPARTED`·`ALREADY_DEPARTED` | 한 명 떠남과 같다 | 떠남 객체 |
| `APPLICATION_NOT_SUBMITTED` | `SUBMITTED` 신청이 없다(한 명 경로의 `409`) | `null` |
| `NOT_CHECKED_IN` | 떠남만: 지금 도착 체크인이 없다(한 명 경로의 `409`) | `null` |

### 조장 조원 현황

[참가자 내 조](#get-apiv1participantgroup)의 `leaderView.members[].checkIn`과 조원 상세의 `checkIn`에 `departedAt`이 붙는다(더하기만). 도착했고 떠남 기록이 있으면 그 시각, 아니면 `null`이다.

### 감사 로그

`DEPARTURE_RECORDED`, `DEPARTURE_CANCELLED`. detail은 `departureId`, `participantId`, `method`(취소는 `null`), `reason`(기록은 `null`)이다. 이름·전화·QR 값과 `pickedUpBy`(#1229)는 남기지 않는다(audit는 개인정보 삭제 뒤에도 남는다). 행사 "기록"(DEC-094) 화면에는 아직 나오지 않는다(후속).

## 조 편성

> 작업본(편성판, 조, 배정, 조장)은 [#299](https://github.com/BeomhyunPark/SCENE/issues/299), 공개·공개본 조회·참가자 내 조는 [#300](https://github.com/BeomhyunPark/SCENE/issues/300), 조원 명단·조장 보기·조원 상세·참가자 설정은 [#452](https://github.com/BeomhyunPark/SCENE/issues/452)에서 서버에 열었다(컨트롤러 `event/group/GroupController`·`ParticipantGroupController`, `event/participantsettings/ParticipantSettingsController`, 스키마 `V13__groups.sql`·`V14__group_publications.sql`·`V26__participant_settings_and_privacy_logs.sql`). 정책은 [DEC-072](../../docs/product/PRODUCT_DECISIONS.md)·DEC-083과 DEC-040~048이다.

운영자가 조를 만들고 참가자를 넣는 **작업본**과, 공개할 때 한 번에 찍는 **공개본**(스냅샷)이 따로 있다. 작업본 저장은 참가자에게 보이지 않는다. 참가자와 조장은 가장 최근 공개본만 본다.

대상 참가자("활성 참가자")는 그 행사에 `SUBMITTED` 신청이 있는 참가자다. 신청이 없는 참가자는 작업본 활성 명단·미배정 수·공개본 조회·조장 명단에서 읽을 때마다 빠진다(DEC-044). 배정 행은 지우지 않는다. 신청 철회 경로가 생기면 그 경로가 배정을 지우고 이력에 남긴다.

| 동작 | 권한 |
|---|---|
| 편성판(작업본) 조회 | 유효한 `GROUP_WRITE`, 또는 활성 공간 `OWNER`·`ADMIN` |
| 조 만들기·고치기·지우기·순서, 배정, 조장, 공개 | 유효한 `GROUP_WRITE` |
| 공개본 조회(운영자) | 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN` |

기본 역할 중 `GROUP_WRITE`는 `OWNER`와 `MANAGER`가 갖는다(DEC-079 Follow-up 2026-11-20). STAFF 편성 담당에게는 [권한 개별 설정](#put-apiv1operatoreventseventidoperatorsuseridpermissions)으로 GRANT하고, 특정 MANAGER에게서 막으려면 REVOKE한다. 공간 역할만으로는 쓰지 못한다.

쓰기의 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 본문(`400`) → 행사 상태(`409`) → 대상 찾기(`404`) → 버전·충돌(`409`) → 참가 자격·규칙(`409`) → 결과(`200`)다. 읽기는 행사 상태로 막지 않는다. 쓰기는 행사 행을 잠그고 처리해 같은 행사의 쓰기가 차례로 커밋된다.

| 행사 상태 | 편집·공개 |
|---|---|
| `DRAFT`, `ACTIVE` | 가능 |
| `ENDED` | `409 EVENT_ENDED` |
| `ARCHIVED` | `409 EVENT_ARCHIVED` |

`Idempotency-Key`는 읽지 않는다. 배정은 [이미 목적지면 성공](#post-apiv1operatoreventseventidgroup-assignments), 공개는 [같으면 `ALREADY_PUBLISHED`](#post-apiv1operatoreventseventidgroupspublish)라서 같은 요청을 다시 보내도 두 번 반영되지 않는다. 결과를 모르면 편성판을 다시 읽어 확인한다(DEC-047).

### 버전

- `boardVersion`: 행사당 하나. 작업본이 실제로 바뀔 때마다(조 추가·이름·삭제·순서, 배정, 조원 순서, 조장) 1 오른다. 공개는 올리지 않는다. 처음은 0이다.
- 조 `version`: 조마다. 이름 변경과 조장 변경에 1 오른다. 배정과 조원 순서는 조 `version`을 올리지 않는다.

### `GET /api/v1/operator/events/{eventId}/group-board`

`200`

```json
{
  "eventStatus": "ACTIVE",
  "boardVersion": 42,
  "groups": [
    { "groupId": "…", "name": "1조", "sortOrder": 0, "version": 3 }
  ],
  "participants": [
    {
      "participantId": "…",
      "applicationId": "…",
      "name": "김",
      "cohort": "94",
      "gender": { "optionId": "opt_female", "label": "여" },
      "attendance": "FULL",
      "middleGroup": "청년1부",
      "cell": "다윗셀",
      "newcomer": true,
      "groupId": "…",
      "leader": false,
      "deputy": false,
      "position": 2,
      "publishedGroupId": "…",
      "publishedLeader": false,
      "publishedDeputy": false,
      "slotIds": ["opt_d1_dinner", "opt_d1_worship", "opt_d2_breakfast"],
      "staff": false
    }
  ],
  "withdrawn": [
    { "participantId": "…", "name": "이", "groupId": "…" }
  ],
  "publication": {
    "lastPublishedAt": "2026-12-20T09:00:00Z",
    "lastPublishedByDisplayName": "김OO",
    "lastPublishedBoardVersion": 40,
    "activeCount": 120,
    "assignedCount": 116,
    "unassignedCount": 4,
    "changedParticipantCount": 3,
    "groupChanges": 1,
    "hasUnpublishedChanges": true
  },
  "slots": [
    { "slotId": "opt_d1_dinner", "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)", "meal": "DINNER", "label": "저녁", "sortOrder": 0 },
    { "slotId": "opt_d1_worship", "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)", "meal": "WORSHIP", "label": "집회", "sortOrder": 1 },
    { "slotId": "opt_d2_breakfast", "day": 2, "date": "2027-01-23", "dayLabel": "1월 23일 (토)", "meal": "BREAKFAST", "label": "아침", "sortOrder": 2 }
  ],
  "autoOptions": { "gender": "MIX", "leaderAge": "OFF", "leaderAgeYears": null, "ageSpanYears": null }
}
```

- `autoOptions`([DEC-126](../../docs/product/PRODUCT_DECISIONS.md), 더하기만)는 행사에 저장된 [자동 편성](#조-자동-편성) 옵션이다. 저장한 적이 없으면 위 기본값이다. 모든 운영자에게 같다.
- `participants`는 활성 참가자 전원이고 순서는 이름, 그다음 참가자 id다. 페이지는 없다. 전화·접근 키는 없다. `applicationId`(I6, #348, 더하기만)는 가장 최근 `SUBMITTED` 신청의 id이고 현장 운영 명단의 값과 같다.
- `cohort`는 `SUBMITTED` 신청의 `COHORT` 답 `value.text`(앞뒤 공백 자름)다. `middleGroup`·`cell`은 `MIDDLE_GROUP`·`CELL` 답이 자유 입력이면 `value.text`(앞뒤 공백 자름), 목록 보기면 고른 보기의 지금 문구다(새가족이면 `"새가족 (등반X)"` 또는 운영자가 고친 문구). `gender`는 `GENDER` 답의 보기 id와 지금 보기 문구다. 답이 없거나 질문이 없거나 꺼져 있으면 `null`이다.
- `newcomer`는 새가족 보기(`opt_newcomer`)를 가진 보이는 질문(중그룹이 가지면 중그룹, 아니면 셀)의 답으로 정한다: 그 보기를 골랐으면 `true`, 다른 보기면 `false`, 답이 없거나 그런 질문이 없으면 `null`이고 화면은 "응답 없음"으로 묶는다. 예전 `NEWCOMER` 예/아니오 답은 읽지 않는다. 돌봄 관련 정보라 편성판에만 값으로 있다. 참가자의 내 조 명단과 운영자 공개본 조회에는 없다. 조장은 [조원 상세](#get-apiv1participantgroupmembersparticipantid)의 중그룹·셀 답으로 새가족 보기를 본다(DEC-083 §5). `newcomer` 값은 참가자 응답에 없다.
- `attendance`는 `ATTENDANCE` 답의 `opt_full`·`opt_partial`·`opt_worship`을 `FULL`·`PARTIAL`·`WORSHIP_ONLY`로 바꾼 값이다. 질문이 없거나 꺼져 있으면 `FULL`이다(DEC-070 §3). 질문이 켜진 뒤 들어온 신청이 아니라서 답이 없을 때도 `FULL`이다. `null`이 아니다.
- `groupId`가 `null`이면 미배정이다. `position`([#343](https://github.com/BeomhyunPark/SCENE/issues/343))은 조 안 순서로, 작은 값이 앞이고 같으면 참가자 id 순이다. 값이 0부터 이어진다는 보장은 없다(빠진 번호가 있을 수 있다). 미배정이면 `null`이다. 화면은 조원을 이 순서로 그린다. `publishedGroupId`·`publishedLeader`는 가장 최근 공개본의 값이고, 공개한 적이 없거나 그 공개본에 없으면 `null`·`false`다. `deputy`·`publishedDeputy`는 부조장 표시다([DEC-112](../../docs/product/PRODUCT_DECISIONS.md), 더하기만). 조마다 최대 1명이고 조장과 같은 사람일 수 없다. 부조장도 조를 옮기거나 미배정이 되면 풀린다. DEC-112 전 공개본에는 부조장 값이 없어 `false`로 읽는다. `staff`(DEC-143, 더하기만)는 보이는 `ROLE` 답이 `opt_staff`(교사·스태프)이면 `true`다. 구분을 묻지 않는 신청서는 모두 `false`다. 자동 편성은 `staff`인 미배정 참가자를 넣지 않는다.
- `withdrawn`은 `SUBMITTED` 신청이 없는(취소된) 사람 가운데 이전 조가 있는 사람이다. 이전 조는 남은 배정 행(DEC-084 전에 SQL로 철회된 기록)이거나, 취소가 배정을 지우며 남긴 `group_assignment_logs`의 마지막 `WITHDRAWN` 기록이다. `groupId`는 참고값이고 조가 지워졌을 수 있다. 조별 인원·미배정 수에 넣지 않는다.
- `publication`: 공개한 적이 없으면 `lastPublished…`가 `null`이다. `lastPublishedBoardVersion`은 그 공개 때의 `boardVersion`이다. `changedParticipantCount`는 활성 참가자 중 작업본과 최근 공개본의 조, 조장 표시 또는 부조장 표시가 다른 사람 수다(처음 공개 전에는 배정된 사람 수). `groupChanges`는 작업본과 최근 공개본 사이에 추가·삭제됐거나 이름 또는 `sortOrder` 값이 다른 조, 또는 양쪽에 다 있는 조원끼리의 순서가 다른 조의 수다(처음 공개 전에는 조 수). 순서만 바꿔도 미공개 변경이다(#343). 비교는 내용으로 한다. 옮겼다가 되돌려 내용이 같으면 `boardVersion`이 올라도 변경이 없다. 되돌린 사람은 조의 맨 뒤로 가므로, 원래 맨 뒤가 아니었다면 순서 변경으로 센다. `hasUnpublishedChanges`는 둘 중 하나라도 0이 아니면 `true`다. 화면은 이 값으로 "미공개 변경 있음"을 보여 준다(DEC-040).
- `slots`·`slotIds`([#315](https://github.com/BeomhyunPark/SCENE/issues/315))는 각 사람이 언제 있는지를 막대로 보여 주기 위한 **참석 칸**이다. 칸은 신청서 설정의 일차별 식사·집회 표(DEC-070, 자동 질문 `MEALS`)이고, [신청 집계](#get-apiv1operatoreventseventidapplicationssummary)의 `meals.days[].slots[]`와 같은 칸·같은 순서·같은 규칙이다(서버는 같은 코드 `MealSlots`로 읽는다).
  - `slots`는 칸 정의를 일차 순, 하루 안에서는 아침 → 점심 → 저녁 → 집회 순으로 펼친 목록이다. `slotId`는 집계의 `optionId`(`MEALS` 보기 id, `opt_d<일차>_<칸>`)와 같다. `meal`은 `BREAKFAST`·`LUNCH`·`DINNER`·`WORSHIP`, `label`은 `MEALS` 보기의 지금 문구(질문이 꺼져도 그 문구, 보기가 없으면 기본 문구), `dayLabel`은 `1월 22일 (금)` 꼴, `sortOrder`는 목록 안 0부터의 위치다. 칸이 없는 날은 빠진다.
  - **`slots`가 `null`인 경우:** 신청서가 없거나 설정 카드로 만들지 않은 신청서(`fromSetup: false`), 또는 설정의 일정표에 식사·집회 칸이 하나도 없을 때. 이때 모든 참가자의 `slotIds`도 `null`이다. 빈 배열은 내지 않는다.
  - 하루짜리 행사도 그날의 칸이 있으면 `slots`가 있다(집계의 `meals`와 같다). 숙박(`lodging`)은 하루짜리 행사에서 없지만 칸과는 별개다.
  - 참석 방식 질문이 없어 `MEALS`가 만들어지지 않은 설정(부분·집회만 참석을 끈 설정)도 `slots`가 있고, 모두 전체 참석이라 모든 칸이다.
  - `slotIds`는 그 사람이 있는 칸의 `slotId`를 `slots` 순서로 담는다. **`attendance`가 `FULL`이면 모든 칸**이다. `PARTIAL`·`WORSHIP_ONLY`이면 `MEALS`에서 고른 칸만이고, 칸이 아닌 id는 버린다. 설정이 `RANGE`(DEC-074)이면 `PARTIAL`은 `ARRIVAL_SLOT` 칸부터 `DEPARTURE_SLOT` 칸까지 모든 칸이다(둘 중 하나라도 답이 없으면 `null`). 응답 모양은 같다.
  - **`slotIds: null`은 "모름"이다.** `PARTIAL`·`WORSHIP_ONLY`인데 `MEALS` 답이 없을 때(질문이 꺼졌거나 질문이 생기기 전에 낸 신청)다. 빈 배열 `[]`은 "어느 칸에도 없음"으로 구분된다. 집계의 `meals.unanswered`가 이 사람 수와 같다.
  - **조별 칸 인원은 서버가 따로 주지 않는다.** 화면이 `groupId`와 `slotIds`로 센다. 활성 참가자 전원이 편성판에 있으므로 모든 조의 같은 칸을 더하면(미배정 포함) 집계의 그 칸 `count`와 같다. 200명 × 10칸에서도 사람마다 짧은 id 몇 개라 응답이 수십 KB 안이다.
  - 참가자용 [`GET /api/v1/participant/group`](#get-apiv1participantgroup)은 조장의 `leaderView`에만 같은 `slots`·`slotIds`를 넣는다. 일반 조원 응답에는 칸 값이 없다.

### `GET /api/v1/operator/events/{eventId}/group-board/participants/{participantId}/contact`

조 편성 간단히 보기에서 사람을 눌러 연 인적사항의 연락처([#956](https://github.com/BeomhyunPark/SCENE/issues/956)). 편성판은 전화를 싣지 않으므로, 화면은 창을 열 때 그 한 사람만 묻는다.

`200` 본문은 `{ "phone": "010-1234-5678" }`다. 신청에 전화가 없으면 `"phone": null`이다.

- 권한은 편성판 읽기(`GROUP_WRITE` 또는 활성 공간 `OWNER`·`ADMIN`)와 실효 `PARTICIPANT_CONTACT_READ`(참가 현황 표의 전화 열과 같은 규칙, #308·#332)를 **둘 다** 요구한다. 하나라도 없으면 `403 FORBIDDEN`이다. 화면은 `PARTICIPANT_CONTACT_READ`가 없으면 묻지 않고 연락처 줄을 숨긴다.
- 그 행사의 활성 참가자(`SUBMITTED` 신청이 있는 사람)가 아니면 `404 RESOURCE_NOT_FOUND`다. 취소된 사람도 404다.
- 전화를 보내면 `APPLICANT_CONTACTS_VIEWED` 감사 기록 한 줄(`{"count": 1, "participantId": "…"}`)을 같은 트랜잭션에 쓴다. 전화가 없거나 403·404면 쓰지 않는다. 신청 상세와 달리 신청을 "본 것"으로 표시하지 않는다(참가 현황의 "수정됨"은 신청 상세를 열 때만 사라진다, #844).

#### 조 번호는 자리를 따른다 ([#1098](https://github.com/BeomhyunPark/SCENE/issues/1098), DEC-112 §2 2026-12-11)

- **기본 이름**은 정확히 `N조`(N은 1 이상, 앞자리 0·공백 없음)인 이름이다. 기본 이름 조는 편성판 자리 번호(`sortOrder`, 그다음 id 순으로 1부터)를 이름으로 갖는다. 운영자가 직접 지은 이름(`찬양팀`, `청년1팀`, `01조`)은 그대로 두고 자리만 센다. 예: `1조`, `찬양팀`, `3조`.
- 서버는 조 추가·이름 바꾸기·삭제·순서 변경·조장 임명(조 생성)의 같은 트랜잭션에서 기본 이름 조를 자리 번호로 다시 붙여 저장한다. 1~5조에서 3조를 지우면 4조·5조가 3조·4조가 된다. 2조와 3조 자리를 바꾸면 이름은 자리에 남고 조원·조장이 바뀐다. 2조를 4조 뒤로 옮기면 그 조가 4조가 되고 3조·4조였던 조가 2조·3조가 된다.
- 이름이 바뀐 조는 이름 바꾸기처럼 `version`이 오른다. 이름 중복 키를 피하려고 바뀌는 조는 같은 트랜잭션 안에서 `#<조 id>` 임시 이름을 거친다(응답·편성판에는 보이지 않는다).
- 조 `id`는 그대로라 배정·조장·이력은 조를 따라간다. 공개본은 다시 공개할 때까지 예전 이름이고, 이름이 바뀐 조는 `publication.groupChanges`에 센다(조를 옮긴 사람이 없으면 `changedParticipantCount`는 그대로다).
- 이 규칙 전에 저장된 편성판(예: `1조`, `2조`, `4조`)은 다음 쓰기(위 다섯 가지) 때 맞춰진다. 읽기(`GET …/group-board`)는 쓰지 않는다.

### `POST /api/v1/operator/events/{eventId}/groups`

본문은 `{ "name": "1조" }`다. `name`은 앞뒤 공백을 자르고 1–50자다. 아니면 `400 VALIDATION_FAILED`(필드 `name`). 기본 이름(`N조`)이면 N과 상관없이 맨 뒤 자리 번호로 만든다("조 추가"는 다음 번호를 보낸다). 직접 지은 이름이 같은 행사의 다른 조에 있으면 `409 CONFLICT`다. 조는 맨 뒤에 붙는다. 행사당 조는 100개까지(잠정)이고 넘으면 `409 CONFLICT`다.

`201` 본문은 `{ "group": { 조 객체 }, "boardVersion" }`다.

### `PATCH /api/v1/operator/events/{eventId}/groups/{groupId}`

본문은 `{ "name": "…", "expectedVersion": 3 }`다. `expectedVersion`이 없으면 `400`(필드 `expectedVersion`). 그 행사의 조가 아니면 `404 RESOURCE_NOT_FOUND`. 조 `version`이 다르면 `409 CONCURRENT_MODIFICATION`이고 확장 필드 `version`이 지금 값이다. 기본 이름(`N조`)을 보내면 그 조의 자리 번호가 이름이 된다(`찬양팀`을 `9조`로 고쳐도 둘째 자리면 `2조`). 같은 이름이 다른 조에 있으면 `409 CONFLICT`. 이름이 그대로면 아무것도 바꾸지 않고 `200`이다. 응답 `group.name`이 저장된 이름이다.

`200` 본문은 `{ "group", "boardVersion" }`다.

### `DELETE /api/v1/operator/events/{eventId}/groups/{groupId}?expectedVersion=3`

조원(철회자 포함)은 미배정이 되고 조장 표시가 풀린다. 사람마다 이력을 남긴다. 버전·없음 처리는 `PATCH`와 같다.

`200` 본문은 `{ "unassignedCount": 9, "boardVersion": 44 }`다. `unassignedCount`는 이 삭제로 미배정이 된 사람 수(철회자 포함)다. 편성판 전체의 미배정 수가 아니다. `expectedVersion`이 없거나 0 이상 정수가 아니면 `400`(필드 `expectedVersion`)이다. 뒤의 기본 이름 조는 번호가 하나씩 당겨진다(위 "조 번호는 자리를 따른다"). 지난 공개본은 그대로라, 다시 공개하기 전까지 참가자는 이 조와 예전 번호를 계속 본다.

### `PUT /api/v1/operator/events/{eventId}/groups/order`

본문은 `{ "groupIds": ["…", "…"] }`다. 그 행사의 조 전체를 정확히 한 번씩 담아야 한다. 빠지거나 더하거나 겹치면 `409 CONFLICT`이고, 화면은 편성판을 다시 읽는다. 순서가 그대로면 `boardVersion`을 올리지 않는다. 기본 이름 조는 새 자리 번호로 이름이 바뀐다(이름은 자리에 남고 조원이 바뀌어 보인다). `200` 본문은 `{ "boardVersion" }`다.

### `POST /api/v1/operator/events/{eventId}/group-assignments`

여러 사람을 한 번에 옮긴다. 미배정으로 빼는 것도 같은 경로다.

```json
{
  "changes": [
    { "participantId": "…", "fromGroupId": null, "toGroupId": "…" },
    { "participantId": "…", "fromGroupId": "…", "toGroupId": null }
  ]
}
```

- 선택 키 `beforeParticipantId`(#343): 목적 조에서 이 사람 **앞에** 넣는다. 없거나 `null`이거나 그 사람이 지금 목적 조에 없으면 맨 뒤다. 같은 조로 가는 사람이 여럿이면 `changes` 순서대로 들어간다(같은 `beforeParticipantId`면 그 앞에 차례로). `toGroupId`가 `null`이면 읽지 않는다. 형식이 틀리면 `400`(필드 `changes`). 이미 반영된 사람(지금 = `toGroupId`)은 자리를 바꾸지 않는다. 조 안 순서만 바꿀 때는 [조원 순서](#put-apiv1operatoreventseventidgroupsgroupidmembersorder)를 쓴다.
- `changes`는 1–200개이고 같은 `participantId`가 두 번 나오면 `400 VALIDATION_FAILED`(필드 `changes`)다. `fromGroupId`는 화면이 본 지금 조, `null`은 미배정이다. 둘 다 키가 있어야 한다.
- 그 행사의 참가자나 `toGroupId`의 조가 아니면 `404 RESOURCE_NOT_FOUND`다. `fromGroupId`는 지금 조와 비교만 하므로, 지워진 조나 모르는 id면 충돌이다.
- 사람마다 지금 조를 본다.
  - 지금 = `toGroupId`: 이미 반영됐다. 바꾸지 않는다.
  - 지금 = `fromGroupId`: 옮긴다.
  - 그 밖: 충돌이다.
- 충돌이 하나라도 있으면 **아무것도 저장하지 않고** `409 CONCURRENT_MODIFICATION`이다. 확장 필드는 `conflicts: [{ "participantId", "currentGroupId" }]`와 `boardVersion`이다. 화면은 최신 상태와 내 변경을 비교해 보여 준다(DEC-046).
- 옮기는(이미 반영 아닌) 사람이 활성 참가자가 아니면 `409 INVALID_STATE_TRANSITION`이고 확장 필드 `reason`은 `APPLICATION_NOT_SUBMITTED`, `participantIds`가 그 사람들이다. 철회자를 미배정으로 빼는 것(`toGroupId: null`)은 된다.
- 옮긴 사람은 조장 표시가 풀린다. 떠난 조의 다른 조원 순서는 그대로다.

`200`

```json
{ "changed": 2, "alreadyApplied": 0, "boardVersion": 45 }
```

바뀐 사람이 없으면 `boardVersion`을 올리지 않는다. 바뀐 사람마다 `group_assignment_logs`에 한 줄 남긴다.

### `POST /api/v1/operator/events/{eventId}/groups/leaders`

조장 정하기([DEC-112](../../docs/product/PRODUCT_DECISIONS.md), #929). 여러 사람을 한 요청으로 조장에 임명하고, 사람마다 조를 하나씩 만든다.

```json
{ "participantIds": ["…", "…"], "expectedBoardVersion": 45 }
```

- `participantIds`는 1–100명이고 겹치면 `400 VALIDATION_FAILED`(필드 `participantIds`). `expectedBoardVersion`이 없거나 0 이상 정수가 아니면 `400`(필드 `expectedBoardVersion`).
- 판정 순서: `404`·`403`(`GROUP_WRITE`) → `409 EVENT_ENDED`·`EVENT_ARCHIVED` → `400` → `409 CONCURRENT_MODIFICATION`(`boardVersion`; 편성판이 바뀜) → `404 RESOURCE_NOT_FOUND`(그 행사의 참가자가 아님) → `409 INVALID_STATE_TRANSITION`(`reason: APPLICATION_NOT_SUBMITTED`, `participantIds`) → `409 CONFLICT`(`reason: ALREADY_LEADER`, `participantIds`; 이미 어느 조의 조장) → `409 CONFLICT`(`reason: GROUPS_MAX`; 조가 100개를 넘게 됨). 하나라도 걸리면 아무것도 만들지 않는다.
- 사람마다 조를 맨 뒤에 하나 만들고, 그 사람을 첫 조원(`position` 0)·조장으로 넣는다. 이름은 그 조의 자리 번호 "N조"다(예: "1조"·"청년부"가 있으면 "3조"부터). 요청 순서대로 만든다. 같은 요청에서 기존 기본 이름 조도 자리 번호로 맞춘다.
- 다른 조에 있던 사람은 그 조에서 빠진다(부조장이었으면 표시가 풀리고 그 조 `version`이 오른다). 사람마다 `MOVE`와 `LEADER` 이력을 남긴다.
- `boardVersion`은 요청 하나에 1 오른다. 새 조의 `version`은 1이다.

`201` 본문은 `{ "groups": [{ 조 객체 }, …], "boardVersion" }`다. `groups`는 만든 조를 요청 순서로 담는다.

### `PUT /api/v1/operator/events/{eventId}/groups/{groupId}/leaders`

본문은 `{ "participantIds": ["…"], "deputyIds": ["…"], "expectedVersion": 3 }`다. 그 조의 조장과 부조장을 정한다. **조장은 조당 최대 1명이다**(사용자 결정 2026-11-17, #343). 부조장도 0–1명이다(DEC-112). 화면은 "조장 정하기"에서만 이 요청을 보낸다.

- `participantIds`는 0–1명이고 2명 이상이거나 겹치면 `400 VALIDATION_FAILED`(필드 `participantIds`)다. 빈 배열은 조장 해제다: 조와 조원은 그대로이고 조장 자리만 빈다.
- `deputyIds`는 선택이다. 없으면 부조장을 그대로 둔다(그 부조장을 조장으로 정하면 같은 요청에서 부조장 표시가 풀린다). 있으면 0–1명으로 바꾸고, 2명 이상이거나 조장과 같은 사람이면 `400`(필드 `deputyIds`).
- 버전 처리는 조 `PATCH`와 같다.
- 조장이 그 조의 조원이 아니면 그 조의 **맨 앞**으로 옮겨 온다(`MOVE` 이력, 떠난 조에서 부조장이었으면 표시가 풀린다). 그 행사의 참가자가 아니면 `404`, 신청이 없으면 `409 INVALID_STATE_TRANSITION`(`reason: APPLICATION_NOT_SUBMITTED`), 다른 조의 조장이면 `409 CONFLICT`(`reason: ALREADY_LEADER`)다. 그 조에 남은 철회자를 조장으로 고르면 `409 CONFLICT`(`reason: LEADER_NOT_MEMBER`).
- 부조장은 그 조의 활성 조원이어야 한다. 아니면 `409 CONFLICT`(`reason: DEPUTY_NOT_MEMBER`, `participantIds`).
- 요청한 사람이 `GROUP_SEPARATION_MANAGE`를 가졌고 결과 조장과 부조장이 "같은 조 피하기" 짝이면 `400 VALIDATION_FAILED`(`reason: NOT_ALLOWED_TOGETHER`)이고 아무것도 쓰지 않는다. 키가 없는 사람은 짝이 없을 때와 똑같이 저장된다([DEC-125](../../docs/product/PRODUCT_DECISIONS.md) §2-1, 아래 "같은 조 피하기").
- 다른 사람을 보내면 기존 조장·부조장은 같은 요청에서 풀린다. DB에도 조당 조장 1명·부조장 1명 색인과 "조장이면서 부조장" 금지 제약이 있다. 둘 다 그대로면 아무것도 바꾸지 않는다.

`200` 본문은 `{ "group", "leaderIds": ["…"], "deputyIds": ["…"], "boardVersion" }`다. 두 배열은 0–1개다. 표시가 바뀐 사람마다 이력을 남긴다(풀린 사람 먼저, 원인 `LEADER`·`DEPUTY`).

### `PUT /api/v1/operator/events/{eventId}/groups/{groupId}/members/order`

조 안 순서만 바꾼다(#343). 본문은 `{ "participantIds": ["…", "…"] }`다. 그 조의 **활성 조원 전체**를 정확히 한 번씩, 원하는 순서로 담는다.

- 배열이 아니거나 id 형식이 틀리거나 겹치면 `400 VALIDATION_FAILED`(필드 `participantIds`). 그 행사의 조가 아니면 `404`.
- 지금 조원과 다르면(그새 다른 운영자가 넣거나 뺐다) **아무것도 저장하지 않고** `409 CONCURRENT_MODIFICATION`, 확장 필드는 배정과 같은 `conflicts: [{ "participantId", "currentGroupId" }]`와 `boardVersion`이다. 목록에 있는데 그 조가 아닌 사람은 지금 조(미배정이면 `null`), 그 조인데 목록에 없는 사람은 이 조 id다.
- 철회자 배정 행은 활성 조원 뒤로 간다(편성판에 보이지 않는다).
- 순서가 그대로면 `boardVersion`을 올리지 않는다. 조 `version`은 올리지 않는다. 순서만 바뀐 것은 `group_assignment_logs`에 남기지 않는다.

`200` 본문은 `{ "boardVersion" }`다.

### `POST /api/v1/operator/events/{eventId}/groups/publish`

```json
{ "expectedBoardVersion": 45, "confirmUnassigned": true }
```

`expectedBoardVersion`이 없으면 `400`(필드 `expectedBoardVersion`). `confirmUnassigned`는 생략하면 `false`다. 판정은 행사 상태 다음에 이 순서다.

1. `boardVersion`이 다르면 `409 CONCURRENT_MODIFICATION`, 확장 필드 `boardVersion`. 화면은 최신 편성판을 보여 주고 다시 확인받는다(DEC-046).
2. 공개한 적이 있고 작업본이 가장 최근 공개본과 같으면(`hasUnpublishedChanges: false`) `200`, `result: ALREADY_PUBLISHED`. 아무것도 남기지 않는다. 같은 공개 요청을 다시 보낸 경우가 여기다. 공개한 적이 없으면 이 단계를 건너뛰어 조·배정이 없어도 첫 공개가 된다.
3. 미배정 활성 참가자가 있고 `confirmUnassigned`가 `false`면 `409 CONFIRMATION_REQUIRED`, 확장 필드 `unassignedCount`(DEC-041).
4. 공개한다.

`200`

```json
{
  "result": "PUBLISHED",
  "publicationId": "…",
  "publishedAt": "2026-12-20T09:00:00Z",
  "boardVersion": 45,
  "assignedCount": 116,
  "unassignedCount": 4,
  "changedParticipantCount": 3
}
```

`ALREADY_PUBLISHED`면 `publicationId`·`publishedAt`이 가장 최근 공개 값이고 `changedParticipantCount`는 0이다. `assignedCount`·`unassignedCount`는 지금 활성 참가자 기준이다. `PUBLISHED`의 `changedParticipantCount`는 직전 공개본과 비교한 값이다. `confirmUnassigned`가 불리언이 아니면 `400`(필드 `confirmUnassigned`), `expectedBoardVersion`이 0 이상 정수가 아니면 `400`(필드 `expectedBoardVersion`)이다. 공개는 `group_publications`에 한 행을 더한다. 내용은 조 id·이름·순서와 조마다 조원·조장의 참가자 id다(활성 참가자만). 조원은 작업본의 조 안 순서대로 담는다(#343). 이름·전화는 넣지 않는다. 같은 transaction에 audit `GROUPS_PUBLISHED`를 남기고, 직전 공개본과 비교해 조·조장 표시가 바뀐 활성 참가자(첫 공개는 배정된 전원)에게 참가자 알림 `GROUP_PUBLISHED`를 만든다(B5 #463, DEC-080 §7.2). `target`은 `GROUP`과 그 사람의 조 id(조에서 빠졌으면 `null`), 제목은 "내 조가 정해졌어요"·"내 조가 바뀌었어요"(조장이면 " · 조장"을 붙임)·"조장으로 정해졌어요"·"조장 표시가 바뀌었어요"·"조 배정이 바뀌었어요" 중 하나, 본문은 내 조 이름(빠졌으면 "내 조 화면에서 확인해 주세요")이다. 다른 참가자의 이름은 넣지 않는다. 받는 사람은 내 조를 지금 볼 수 있는 사람뿐이다: 도착 체크인했거나 이 공개본의 조장(DEC-110). 그 밖은 건너뛴다. 운영자 알림은 만들지 않는다. 조가 하나도 없어도 공개할 수 있고, 그러면 모두 미배정으로 보인다.

### `GET /api/v1/operator/events/{eventId}/groups/published`

가장 최근 공개본이다. [#288](https://github.com/BeomhyunPark/SCENE/issues/288) 조별 체크인 현황이 쓴다.

`200`

```json
{
  "publishedAt": "2026-12-20T09:00:00Z",
  "groups": [
    {
      "groupId": "…",
      "name": "1조",
      "leaders": [{ "participantId": "…", "name": "박" }],
      "deputies": [],
      "members": [{ "participantId": "…", "name": "김", "cohort": "94", "leader": false, "deputy": false }]
    }
  ],
  "unassigned": [{ "participantId": "…", "name": "최", "cohort": "01" }]
}
```

공개한 적이 없으면 `{ "publishedAt": null, "groups": [], "unassigned": [] }`다. `404`가 아니다. 철회자는 빠진다. 공개 뒤 새로 신청한 활성 참가자는 `unassigned`에 들어간다. 조 안의 순서는 공개본에 담긴 운영자 순서다(#343. 그 전 공개본은 참가자 id 순으로 담겨 있다). `leaders`·`deputies`는 0–1개다(부조장 DEC-112). 체크인 조별 보기도 이 순서를 쓴다.

### `GET /api/v1/participant/group`

참가자 세션 쿠키가 필요하다. CSRF는 필요 없다. 쿠키가 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`다(운영자 세션 쿠키로는 열리지 않는다). 대상은 세션의 행사·참가자뿐이고 가장 최근 공개본만 읽는다. 행사 상태와 상관없이 같다. 정책은 DEC-072 §6을 넓힌 [DEC-083](../../docs/product/PRODUCT_DECISIONS.md)(#452)이다.

누가 무엇을 보나(공개본과 지금 활성 참가자 기준. 작업본의 변경은 공개 전까지 보이지 않고, 신청을 취소한 사람은 다음 요청부터 빠진다):

| 정보 | 같은 조 조원 | 조장(자기 조원) | 다른 조 사람 |
|---|---|---|---|
| 조 이름, 조장 이름 | ✔ | ✔ | — |
| 조원 이름·또래·성별·조장 표시 | ✔ (스위치가 켜졌을 때) | ✔ (늘) | ✘ |
| 조원 참가자 id, 도착 여부·시각, 참석 방식·구간·칸·숙박 밤, 방, 최근 수정 시각 | ✘ | ✔ (`leaderView`) | ✘ |
| 보이는 질문의 신청 답, 전화번호(신청 전화·전화 형식 답) | ✘ | ✔ ([조원 상세](#get-apiv1participantgroupmembersparticipantid), 열람 기록) | ✘ |
| 운영 메모(DEC-075), 생년월일 해시·카카오 회원번호·옛 6자리 해시, 세션, 숨긴 질문의 답, 동의 답 | ✘ | ✘ | ✘ |

"조장"은 공개본에서 그 조의 조장이고 지금 활성 참가자인 사람이다(조당 최대 1명). 조장이 운영자이기도 해도 두 신원은 연결하지 않는다.

`200` — 일반 조원(스위치 켬)

```json
{
  "status": "ASSIGNED",
  "publishedAt": "2026-12-20T09:00:00Z",
  "group": { "name": "1조", "leaders": [{ "name": "박" }], "deputies": [] },
  "leader": false,
  "rosterVisible": true,
  "members": [
    { "name": "박", "cohort": "95", "gender": "남", "leader": true, "deputy": false, "me": false },
    { "name": "김", "cohort": "94", "gender": "여", "leader": false, "deputy": false, "me": true }
  ],
  "leaderView": null
}
```

`200` — 조장

```json
{
  "status": "ASSIGNED",
  "publishedAt": "2026-12-20T09:00:00Z",
  "group": { "name": "1조", "leaders": [{ "name": "박" }], "deputies": [] },
  "leader": true,
  "rosterVisible": true,
  "members": [{ "name": "박", "cohort": "95", "gender": "남", "leader": true, "deputy": false, "me": true }],
  "leaderView": {
    "activeCount": 9,
    "checkedInCount": 6,
    "slots": [
      { "slotId": "opt_d1_dinner", "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)", "meal": "DINNER", "label": "저녁", "sortOrder": 0 }
    ],
    "members": [
      {
        "participantId": "…",
        "name": "김",
        "cohort": "94",
        "gender": "여",
        "leader": false,
        "deputy": false,
        "checkIn": { "checkedIn": true, "checkedInAt": "2027-01-22T08:12:00Z" },
        "attendance": {
          "type": "PARTIAL",
          "arrivalSlotId": "opt_d1_dinner",
          "departureSlotId": "opt_d2_lunch",
          "slotIds": ["opt_d1_dinner", "opt_d1_worship", "opt_d2_breakfast", "opt_d2_lunch"],
          "lodgingNights": [1]
        },
        "room": { "name": "301호", "locationNote": "본관 3층" },
        "applicationRevisedAt": "2026-12-28T10:00:00Z",
        "me": false
      }
    ]
  }
}
```

| `status` | 경우 | `group` | `members` | `leaderView` |
|---|---|---|---|---|
| `BEFORE_CHECK_IN` | 도착 체크인 전이고 가장 최근 공개본의 조장이 아니다(DEC-110) | `null` | `null` | `null` |
| `NOT_PUBLISHED` | 공개한 적이 없다 | `null` | `null` | `null` |
| `UNASSIGNED` | 공개됐지만 공개본에 내 조가 없다 | `null` | `null` | `null` |
| `ASSIGNED` | 공개본에 내 조가 있다 | 값 | 아래 규칙 | 조장이면 값 |
| `NOT_ELIGIBLE` | `SUBMITTED` 신청이 없다 | `null` | `null` | `null` |

- 신청을 먼저 본다. 신청이 없으면 공개 여부와 상관없이 `NOT_ELIGIBLE`이다. 신청을 취소하면 세션도 끝나므로(DEC-084 §4) 실제로는 `401`이 먼저 온다.
- 그다음 도착 체크인을 본다(DEC-110). 지금 체크인 상태가 `CHECKED_IN`(QR·수동 같음)이 아니면, 가장 최근 공개본의 조장과 부조장(DEC-143)만 아래대로 받고 나머지는 공개 여부와 상관없이 `BEFORE_CHECK_IN`이다. 운영자가 체크인을 취소하면 다시 `BEFORE_CHECK_IN`이다. 체크인 전 조장의 `leaderView.members[].room`은 모두 `null`이다(숙소는 조장도 체크인 뒤).
- `publishedAt`은 가장 최근 공개 시각이다(`NOT_PUBLISHED`·`NOT_ELIGIBLE`·`BEFORE_CHECK_IN`은 `null`). 화면은 "마지막 갱신"으로 보여 준다(DEC-043).
- `group.leaders`는 이름만이고 0–1개다(조장 1명, #343). 철회한 조장은 빠진다. `group.deputies`(DEC-112)는 부조장으로 같은 모양이다.
- `leader`는 공개본에서 내가 그 조의 조장인지다.
- `rosterVisible`은 이 응답을 받는 사람이 조원 명단을 보는지다. 조장·부조장이면 늘 `true`, 일반 조원은 행사 스위치 [`groupRosterVisibleToMembers`](#get-apiv1operatoreventseventidparticipant-settings) 값이다. `ASSIGNED`가 아니면 `false`다.
- `members`는 `rosterVisible`이 `true`일 때 그 조의 활성 조원(나 포함)을 공개본의 운영자 순서로 담고, 아니면 `null`이다. 항목은 **`name`·`cohort`·`gender`·`leader`·`deputy`·`me`만** 있다. 참가자 id·전화·답·도착·칸·방은 없다.
  - `cohort`는 `COHORT` 답(앞뒤 공백 자름)이고, 또래 질문이 꺼졌거나 답이 없으면 `null`이다.
  - `gender`는 `GENDER` 답의 지금 보기 문구다. 성별 질문이 없거나 꺼진 행사, 답이 없는 사람, 고른 보기가 숨겨진 경우(DEC-073 §6)는 `null`이다. 화면은 빈칸으로 둔다.
- `leaderView`는 공개본에서 그 조의 조장이나 부조장(DEC-143)일 때만 있고 그 밖에는 `null`이다.
  - `headcount`: 조 [인원 확인](#인원-확인-dec-176)의 `{ "present", "total" }`(DEC-176).
  - `activeCount`·`checkedInCount`: 조의 활성 조원 수(조장 포함)와 그중 지금 `CHECKED_IN`인 수.
  - `slots`: 편성판 `slots`와 같은 칸 정의(`MealSlots`). 신청서 설정이 없으면 `null`이고 그때 `attendance.slotIds`도 `null`이다.
  - `members[]`: 공개본의 운영자 순서. `deputy`는 부조장 표시다(DEC-112). 부조장도 `leaderView`·조원 상세를 받는다(DEC-143). `me`는 이 응답을 읽는 사람(조장 또는 부조장)이다. `checkIn`은 [체크인](#get-apiv1participantcheck-in)의 `checkedIn`·`checkedInAt`과 같은 뜻이다(취소된 체크인은 `false`·`null`).
  - `attendance.type`은 편성판 `attendance`와 같다(`FULL`·`PARTIAL`·`WORSHIP_ONLY`, 질문이 없으면 `FULL`). `arrivalSlotId`·`departureSlotId`는 `RANGE`(DEC-074)의 `PARTIAL`일 때만 답의 칸 id이고(답이 없으면 그쪽만 `null`) 그 밖에는 `null`이다. `slotIds`는 편성판 `slotIds`와 같은 규칙이다(`null`은 모름).
  - `attendance.lodgingNights`는 그 사람이 자는 밤 번호(1부터, 밤 `n`은 `n`일째 저녁)다. 신청 집계의 숙박 행과 같은 함수(`MealSlots.lodgingNights`, DEC-085 §6)로 계산한다: 전체 참석은 모든 밤, 집회만은 없음, `NO_LODGING`을 고른 사람은 없음, `RANGE`의 부분 참석은 도착·출발 칸 사이의 밤, 그 밖의 부분 참석은 `LODGING` 답(답이 없으면 없음). 신청서에 기간이 없거나, 부분 참석인데 `LODGING` 질문이 꺼졌거나 도착·출발 답이 모자라면 `null`(모름)이다. 숙박하지 않으면 `[]`다.
  - `room`은 **가장 최근 숙소 공개본**에서 그 조원의 방 `{ "name", "locationNote" }`이다(DEC-085 §10, #457). 숙소 공개 전이거나 공개본에 방이 없으면 `null`이다. `roomRosterScope`와 상관없이 보이고, 작업본·방 id·같은 방 사람·정원은 없다. 숙소 공개는 `updates.group`이 아니라 `updates.rooms`를 올리므로 조장 화면은 `updates.rooms`가 바뀌어도 이 응답을 다시 읽는다.
  - `applicationRevisedAt`은 지금 신청 revision이 저장된 시각이고, 처음 제출 그대로(revision 1)면 `null`이다.
  - 운영자가 고친 값(A12)은 운영자가 저장한 revision이라(DEC-088) 저장된 답을 읽으면 그대로 따라온다.
- 이 응답은 **전화번호를 담지 않는다.** 그래서 열람 기록을 남기지 않는다. 전화는 조원 상세에서만 나온다.
- 조회는 audit을 남기지 않는다. 공개(`GROUPS_PUBLISHED`), 공개본에 있던 사람의 철회, 행사 스위치 변경이 `updates.group`을 올린다.

### `GET /api/v1/participant/group/members/{participantId}`

조장이 조원 한 사람을 연다(#452, DEC-083 §3). 참가자 세션 쿠키가 필요하다. 응답 헤더는 `Cache-Control: no-store`다.

**판정:** 요청한 사람이 가장 최근 공개본에서 조장이고 활성 참가자이며, `participantId`가 같은 공개본에서 같은 조의 활성 조원일 때만 `200`이다. 자기 자신도 열린다. 그 밖(조장이 아님, 다른 조, 없는 id, 취소한 조원, 공개 전, 형식이 맞지 않는 id)은 모두 `404 RESOURCE_NOT_FOUND`이고 서로 구분하지 않는다. 세션이 없으면 `401 AUTHENTICATION_REQUIRED`다. 조장은 체크인 전에도 열 수 있지만, 조장이 체크인하기 전에는 `room`이 `null`이다(DEC-110).

`200`

```json
{
  "participantId": "…",
  "name": "김",
  "cohort": "94",
  "gender": "여",
  "leader": false,
  "deputy": false,
  "phone": "010-1234-5678",
  "checkIn": { "checkedIn": true, "checkedInAt": "2027-01-22T08:12:00Z" },
  "attendance": { "type": "FULL", "arrivalSlotId": null, "departureSlotId": null, "slotIds": ["…"], "lodgingNights": [1, 2] },
  "room": null,
  "application": {
    "submittedAt": "2026-12-16T03:00:00Z",
    "revisedAt": "2026-12-28T10:00:00Z",
    "revisedByOperator": false,
    "answers": [
      { "fieldId": "…", "presetKey": "MIDDLE_GROUP", "label": "중그룹", "type": "DROPDOWN", "display": "새가족 (등반X)", "value": { "optionId": "opt_newcomer" }, "operatorEdited": false },
      { "fieldId": "…", "presetKey": null, "label": "보호자 연락처", "type": "SHORT_TEXT", "display": "010-9876-5432", "value": { "text": "010-9876-5432" }, "operatorEdited": false }
    ]
  }
}
```

- `name`·`cohort`·`gender`·`leader`·`deputy`·`checkIn`·`attendance`·`room`은 `leaderView.members[]`와 같다.
- `phone`은 신청 전화(`participants.phone`) 전체다. 비어 있으면 `null`이다.
- `application.submittedAt`은 처음 제출 시각, `revisedAt`은 지금 revision이 저장된 시각(revision 1이면 `null`), `revisedByOperator`는 지금 revision을 운영자가 고쳐 저장했는지다(revision 2 이상. 운영자가 직접 추가한 첫 revision은 `false`, DEC-088 §7).
- `answers`는 지금 `SUBMITTED` 신청의 답을 신청서 질문 순서로 담는다.
  - **빼는 것:** SYSTEM 이름·전화(위 필드에 있다), 숨긴 질문(`hidden`)의 답, 개인정보 동의(`YES_NO`의 `style: CONSENT`). 숨긴 질문 때문에 버려진 답과 생년월일은 애초에 저장된 답이 아니다.
  - **넣는 것:** 그 밖의 보이는 질문 전부(또래 포함). 새가족 보기를 고른 중그룹·셀 답도 그대로 들어간다(DEC-083 §5).
  - `display`는 운영자 참가 현황 표·CSV와 같은 읽기용 글자다(`AnswerText`): 글은 그대로, 선택은 지금 보기 문구(묶음이 있으면 묶음 먼저, 복수는 `, `), 숨긴 보기는 문구 뒤에 ` (숨김)`, 기타는 `기타: …`, 날짜는 `2027. 1. 22.`·`2027. 1. 22. 14:30`, 숫자는 단위와 함께, 예/아니오는 `yesLabel`·`noLabel`(없으면 "예"·"아니오").
  - `value`는 저장된 답 원본 모양(DEC-068 §1)이다.
  - `operatorEdited`는 그 질문을 마지막으로 바꾼 revision을 운영자가 저장했으면 `true`다(revision의 `changes`로 판단).
- 운영 메모(`application_operations`)는 읽지 않는다.

**전화번호 열람 기록.** 응답에 전화 값이 하나라도 담기면(`phone`, 또는 `format: PHONE`인 단답 답에 글자가 있음) 같은 트랜잭션에서 `privacy_logs`에 한 줄 남긴다. 기록이 실패하면 응답도 실패한다(`500`). 같은 조원을 다시 열면 다시 남긴다. 전화 값이 없으면 남기지 않는다. 읽는 경로는 아직 없다(`PRIVACY_LOG_READ`, 범위 밖).

| 열 | 값 |
|---|---|
| `action` | `CONTACT_VIEW` |
| `actor_kind` | `PARTICIPANT` |
| `actor_participant_id` | 요청한 조장 |
| `subject_participant_id` | 조원 |
| `channel` | `PARTICIPANT_GROUP_MEMBER` |
| `detail` | `{ "groupPublicationId", "fields": ["phone", "<fieldId>", …] }`. 번호·이름·답 값은 넣지 않는다 |
| `occurred_at` | 시각 |

`audit_logs.actor_user_id`는 운영자만 받으므로 별도 테이블이다(`V26__participant_settings_and_privacy_logs.sql`). 운영자 연락처 열람의 audit `APPLICANT_CONTACTS_VIEWED`는 그대로 둔다.

### `GET /api/v1/operator/events/{eventId}/participant-settings`

행사 참가자 설정이다(DEC-083 §2, `event/participantsettings/ParticipantSettingsController`). 읽기는 유효한 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 모든 행사 상태에서 읽는다.

`200`

```json
{ "groupRosterVisibleToMembers": true, "roomRosterScope": "ALL", "version": 0, "updatedAt": null, "updatedByDisplayName": null }
```

- `groupRosterVisibleToMembers`: 일반 조원이 같은 조 명단(이름·또래·성별·조장 표시)을 보는지다. 기본 켬. 끄면 일반 조원은 조 이름·조장 이름만 본다. 조장은 상관없이 본다.
- 저장한 적이 없으면 기본값과 `version: 0`, 갱신 필드는 `null`이다.
- `roomRosterScope`: 참가자가 숙소에서 보는 범위다(DEC-085 §8.1, #457). `ALL`(기본: 내 방·같은 방 사람·전체 방 배정표), `ROOMMATES`(내 방과 같은 방 사람까지), `MY_ROOM`(내 방 이름·위치 메모만). [`GET /participant/rooms`](#get-apiv1participantrooms)가 따른다. 조장 보기의 방은 범위와 상관없다.

### `PUT /api/v1/operator/events/{eventId}/participant-settings`

CSRF가 필요하다. 권한은 유효한 `EVENT_UPDATE`(행사 OWNER 기본)다. `Idempotency-Key`는 읽지 않는다.

```json
{ "groupRosterVisibleToMembers": false, "roomRosterScope": "ROOMMATES", "expectedVersion": 0 }
```

- 본문은 바꿀 키와 `expectedVersion`이다. `groupRosterVisibleToMembers`·`roomRosterScope` 중 하나 이상이 있어야 하고 넣지 않은 키는 그대로다.
- 판정 순서는 `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN` → 본문 `400 VALIDATION_FAILED`(두 키가 모두 없음은 필드 `groupRosterVisibleToMembers`, `groupRosterVisibleToMembers`가 불리언이 아님, `roomRosterScope`가 세 값이 아님, `expectedVersion`이 0 이상 정수가 아님) → `ARCHIVED`면 `409 EVENT_ARCHIVED`(그 밖의 상태는 쓴다) → `expectedVersion`이 다르면 `409 CONCURRENT_MODIFICATION`(`version`) → `200`이다.
- 값이 바뀌면 `version`이 1 오르고 audit `EVENT_PARTICIPANT_SETTINGS_UPDATED`(`fields`: 바뀐 키, `version`)를 남긴다. 같은 트랜잭션에서 조원 명단 스위치가 바뀌었으면 `participant_feed_versions.groups`를, 숙소 범위가 바뀌었고 숙소 공개본이 있으면 `participant_feed_versions.rooms`를 올린다(화면이 그 카드를 다시 읽는다).
- 지금 값과 같으면 아무것도 저장하지 않고 지금 설정을 돌려준다(버전·갱신 값·audit 모두 그대로).
- 응답은 `GET`과 같은 모양이다.

### 이력과 감사 로그

`group_assignment_logs`: 참가자, 이전 조, 새 조, 조장 전후, 부조장 전후(DEC-112), 처리자 `users.id`, 시각, 원인(`MOVE`·`LEADER`·`DEPUTY`·`GROUP_DELETED`·`WITHDRAWN`). 1차에 읽는 URL은 없다.

audit `GROUPS_PUBLISHED`: detail은 `publicationId`, `boardVersion`, `assignedCount`, `unassignedCount`, `changedParticipantCount`다. `ALREADY_PUBLISHED`는 남기지 않는다. 조·배정 편집은 audit 대신 위 이력에 남긴다.

## 숙소

> [#457](https://github.com/BeomhyunPark/SCENE/issues/457)(로드맵 G2)에서 서버에 열었다. 컨트롤러 `event/room/RoomController`·`ParticipantRoomController`, 스키마 `V27__rooms.sql`. 정책은 [DEC-085](../../docs/product/PRODUCT_DECISIONS.md)와 그 Follow-up(2026-11-20, 2026-11-24 #457, 2026-11-25 G3·A11·G4·G5)이다. "다시 볼 것"(A11 [#461](https://github.com/BeomhyunPark/SCENE/issues/461))의 `review`와 확인 경로, 운영자 화면(G3 [#458](https://github.com/BeomhyunPark/SCENE/issues/458), `/events/{eventId}/rooms`), 참가자 화면(G4 [#459](https://github.com/BeomhyunPark/SCENE/issues/459), `/participate/{eventId}/rooms`), 참가 현황 표·CSV·현장 명단의 방(G5 [#460](https://github.com/BeomhyunPark/SCENE/issues/460), [참가 현황 표](#get-apiv1operatoreventseventidapplicationstable)·[신청자 CSV](#post-apiv1operatoreventseventidapplicationsexport)·[명단·체크인 결과의 방](#명단체크인-결과의-방))은 3주차 통합으로 main에 들어왔다(#474).

조 편성과 같은 모양이다. 운영자가 방을 만들고 사람을 넣는 **작업본**과, 공개할 때 한 번에 찍는 **공개본**(`room_publications` 스냅샷)이 따로 있다. 작업본 저장은 참가자·조장에게 보이지 않는다. 테이블·버전·공개는 조 편성과 따로다(`participants`에 `room_id`가 없다). 1월에는 **행사 전체에 참가자당 방 하나**다(배정 행 `night = 0`). 밤마다 다른 배정(G6)은 같은 행의 `night`로 더한다. 자동 편성은 없고 서버는 경고만 계산한다.

대상("활성 참가자")은 조 편성과 같다: 그 행사에 `SUBMITTED` 신청이 있는 참가자. 신청을 취소한 사람은 배정판의 활성 명단·인원·경고·미배정 수, 공개본 조회, 참가자 응답, 알림에서 읽을 때마다 빠진다.

| 동작 | 권한 |
|---|---|
| 배정판(작업본) 조회 | 유효한 `ROOM_WRITE`, 또는 활성 공간 `OWNER`·`ADMIN` |
| 방 만들기·고치기·지우기·순서, 배정, 공개 | 유효한 `ROOM_WRITE` |
| 공개본 조회(운영자) | 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN` |
| 방 배정표 공개 범위 `roomRosterScope` | [참가자 설정](#put-apiv1operatoreventseventidparticipant-settings)과 같다(읽기 `EVENT_READ`, 쓰기 `EVENT_UPDATE`) |

기본 역할 중 `ROOM_WRITE`는 `OWNER`와 `MANAGER`가 갖는다(DEC-079 Follow-up 2026-11-20). STAFF 숙소 담당에게는 [권한 개별 설정](#put-apiv1operatoreventseventidoperatorsuseridpermissions)으로 GRANT한다. 공간 역할만으로는 쓰지 못한다. 배정판에는 이름·또래·성별·숙박·참석 칸이 있지만 같은 사람이 신청 원본에서 이미 보는 값이라 새로 열리는 것은 없다.

판정 순서·행사 상태·`Idempotency-Key`는 [조 편성](#조-편성)과 같다: 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 본문(`400`) → 행사 상태(`ENDED` `409 EVENT_ENDED`, `ARCHIVED` `409 EVENT_ARCHIVED`) → 대상 찾기(`404`) → 버전·충돌(`409`) → 참가 자격·규칙(`409`) → 결과. 읽기는 행사 상태로 막지 않고, 참가자는 `ENDED`·`ARCHIVED`에서도 마지막 공개본을 본다. 쓰기는 행사 행을 잠근다. 배정은 "이미 목적지면 성공", 공개는 "같으면 `ALREADY_PUBLISHED`"라 다시 보내도 두 번 반영되지 않는다(DEC-047).

### 버전

- `boardVersion`: 행사당 하나(`room_boards`). 작업본이 실제로 바뀔 때마다(방 추가·고치기·지우기·순서, 배정, 신청 취소로 빠짐) 1 오른다. 공개는 올리지 않는다. 처음은 0이다.
- 방 `version`: 방마다. 이름·위치 메모·정원·성별 구분이 바뀔 때 1 오른다. 배정·순서는 올리지 않는다.

### 숙박 상태 `lodging`

활성 참가자마다 서버가 정한다. 자는 밤은 신청 집계의 숙박 행·조장 보기 `lodgingNights`와 **같은 함수**(`MealSlots.lodgingNights`, DEC-085 §6)다.

| `lodging` | 경우 | 미배정 수에 드나 | 방에 넣을 수 있나 |
|---|---|---|---|
| `LODGING` | 자는 밤이 하나 이상 | 든다 | 된다 |
| `NOT_LODGING` | 자는 밤이 없다(집회만, `NO_LODGING` 체크, `RANGE`에서 같은 날 도착·출발, `LODGING`에서 아무 밤도 안 고름) | 들지 않는다 | **안 된다**(사용자 결정 2026-11-20) |
| `UNKNOWN` | 판단할 수 없다(신청서에 기간이 없음, 부분 참석인데 `LODGING` 질문이 꺼졌거나 도착·출발 답이 모자람) | 든다 | 된다 |

숙박 질문이 없는 행사는 모두 `UNKNOWN`이라 모두 배정할 수 있다. 운영자가 고친 숙박 값(A12)은 새 revision이라(DEC-088) 지금 값으로 계산하고, 배정 때 근거와 다르면 "다시 볼 것"이 뜬다.

### 경고

성별은 **막지 않고** 경고만 계산한다. 정원을 넘는 배정은 막는다(DEC-167). `OVER_CAPACITY`는 사람이 든 뒤 정원을 낮췄을 때만 남는다. 배정판의 방마다, 배정 응답에서는 사람이 드나든 방마다 돌려준다. 활성 참가자만 센다.

| `code` | 뜻 | 함께 주는 값 |
|---|---|---|
| `OVER_CAPACITY` | 활성 배정 인원 > `capacity` | `count`, `capacity` |
| `GENDER_MISMATCH` | 성별 구분이 있는 방에 다른 성별 보기를 고른 사람 | `participantIds` |
| `GENDER_UNKNOWN` | 성별 구분이 있는 방에 성별 답이 없는 사람(질문 꺼짐, 답 없음, 고른 보기가 숨겨짐) | `participantIds` |
| `NOT_LODGING` | 방에 남은 숙박하지 않는 사람. 새로 넣을 수 없으므로 배정한 뒤 신청을 고쳐 숙박을 뺀 사람뿐이다 | `participantIds` |

성별은 `GENDER` 답의 보기 id로 비교한다. 없는 키는 응답에서 빠진다(`OVER_CAPACITY`에 `participantIds` 없음). `participantIds`는 이름, 그다음 id 순이다.

### `GET /api/v1/operator/events/{eventId}/room-board`

`200`

```json
{
  "eventStatus": "ACTIVE",
  "boardVersion": 18,
  "rooms": [
    {
      "roomId": "…", "name": "301호", "locationNote": "본관 3층", "capacity": 6,
      "gender": { "optionId": "opt_male", "label": "남성" }, "sortOrder": 0, "version": 2,
      "memberCount": 7,
      "warnings": [
        { "code": "OVER_CAPACITY", "count": 7, "capacity": 6 },
        { "code": "GENDER_UNKNOWN", "participantIds": ["…"] }
      ]
    }
  ],
  "participants": [
    {
      "participantId": "…", "applicationId": "…", "name": "김", "cohort": "94",
      "gender": { "optionId": "opt_female", "label": "여성" },
      "attendance": "PARTIAL",
      "slotIds": ["opt_d1_dinner", "opt_d1_worship", "opt_d2_breakfast"],
      "lodging": "LODGING",
      "lodgingNights": [1],
      "group": { "groupId": "…", "name": "3조" },
      "draftGroupId": "…",
      "roomId": "…",
      "publishedRoomId": "…",
      "review": null
    }
  ],
  "withdrawn": [{ "participantId": "…", "name": "이", "roomId": "…" }],
  "publication": {
    "lastPublishedAt": "2027-01-10T09:00:00Z",
    "lastPublishedByDisplayName": "김OO",
    "lastPublishedBoardVersion": 16,
    "activeCount": 190,
    "eligibleCount": 182,
    "assignedCount": 178,
    "unassignedCount": 4,
    "notLodgingAssignedCount": 0,
    "changedParticipantCount": 3,
    "roomChanges": 1,
    "hasUnpublishedChanges": true
  },
  "groups": [{ "groupId": "…", "name": "3조", "sortOrder": 2 }],
  "slots": [{ "slotId": "opt_d1_dinner", "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)", "meal": "DINNER", "label": "저녁", "sortOrder": 0 }]
}
```

- `rooms`는 방 순서(`sortOrder`, 그다음 id)다. `gender`는 방의 성별 구분이고 `null`은 구분 없음이다. `label`은 지금 `GENDER` 질문의 보기 문구이고 보기를 찾을 수 없으면 `null`이다. `memberCount`는 활성 배정 인원이다.
- `participants`는 **활성 참가자 전원**을 이름, 그다음 id 순으로 담는다. 페이지는 없다. 전화·접근 키·카카오 회원번호·생년월일·신청 답 원본·운영 메모는 없다. `applicationId`(I6, #348, 더하기만)는 가장 최근 `SUBMITTED` 신청의 id이고 현장 운영 명단·편성판의 값과 같다.
- `cohort`·`gender`·`attendance`·`slotIds`·`slots`는 [편성판](#get-apiv1operatoreventseventidgroup-board)과 같은 값·같은 규칙이다(`gender`는 숨긴 보기도 그대로 보인다. 경고에서는 성별 없음으로 본다).
- `lodging`·`lodgingNights`는 위 표다. `lodgingNights`는 1부터의 밤 번호이고 `null`은 모름이다.
- `group`은 **가장 최근 조 편성 공개본**의 조이고(공개 전이거나 공개본에 없으면 `null`), `groups`는 그 공개본의 조 목록이다. `draftGroupId`는 요청한 운영자에게 유효한 `GROUP_WRITE`가 있을 때만 조 편성 작업본의 조이고, 없으면 늘 `null`이다. 화면의 "조로 거르기"와 "조 단위 일괄 배정"이 쓴다. 서버에는 조를 받는 배정 경로가 없다(화면이 조원으로 `changes`를 만든다).
- `roomId`가 `null`이면 미배정이다. `publishedRoomId`는 가장 최근 숙소 공개본의 방이다.
- `review`는 "다시 볼 것"(A11, #461)이다. 배정된 활성 참가자의 배정 행 근거(`basis`, [이력](#이력과-감사-로그-1))와 지금 값이 다르면 `{ "reasons": [...], "assignedAt" }`, 같거나 미배정이면 `null`이다. `reasons`는 이 순서로 담는다: 자는 밤(`lodgingNights`)이 다르면 지금 `NOT_LODGING`일 때 `NOT_LODGING`, 아니면 `LODGING_CHANGED` / 참석 칸(`slotIds`, 순서 상관없이 집합으로 비교, `null`과 `[]`는 다르다)이 다르면 `ATTENDANCE_CHANGED` / 보이는 성별 보기 id(숨긴 보기는 "성별 없음")가 다르면 `GENDER_CHANGED`. `assignedAt`은 근거를 마지막으로 찍은 때(넣기·옮기기·[확인](#post-apiv1operatoreventseventidroom-assignmentsreview))다. 근거 밖의 답(셀 이름 등)을 고치면 표시가 붙지 않는다. 방은 자동으로 바꾸지 않는다(DEC-045). 참가자 응답에는 없다.
- `withdrawn`은 배정 행이 남았지만 활성 참가자가 아닌 사람이다. 신청 취소 경로가 배정을 지우므로 보통 비어 있다.
- `publication`: `eligibleCount`는 활성 참가자 중 `LODGING`·`UNKNOWN`인 수, `unassignedCount`는 그중 미배정인 수, `assignedCount`는 배정된 활성 참가자 수, `notLodgingAssignedCount`는 배정됐는데 지금 `NOT_LODGING`인 수다. `changedParticipantCount`는 작업본과 최근 공개본의 방이 다른 활성 참가자 수, `roomChanges`는 추가·삭제됐거나 이름·위치 메모·정원·성별·순서가 다른 방 수다(처음 공개 전에는 배정된 수와 방 수). 비교는 내용으로 한다(옮겼다 되돌리면 변경 없음). `hasUnpublishedChanges`는 둘 중 하나라도 0이 아니면 `true`다.

### `POST /api/v1/operator/events/{eventId}/rooms`

```json
{ "name": "301호", "locationNote": "본관 3층", "capacity": 6, "genderOptionId": "opt_male" }
```

| 필드 | 규칙 |
|---|---|
| `name` | 필수. 앞뒤 공백 자름, 1–50자. 같은 행사 안에서 겹치면 `409 CONFLICT` |
| `locationNote` | 선택. 앞뒤 공백 자름, 0–100자. 빈 글은 `null`로 저장한다. **참가자에게 보인다**(운영 메모 칸이 아니다) |
| `capacity` | 선택. 1–50 정수. `null`은 정원 없음이고 정원 경고를 내지 않는다 |
| `genderOptionId` | 선택. 문자열 또는 `null`(구분 없음). 그 행사 신청서 `GENDER` 질문(꺼졌어도)의 보기 id여야 한다. 질문이나 보기가 없으면 `400`(필드 `genderOptionId`) |

형식이 틀리면 `400 VALIDATION_FAILED`(그 필드). 행사당 200개를 넘으면 `409 CONFLICT`, `reason: ROOM_LIMIT`. 새 방은 맨 뒤, `version` 0이다. `201` 본문은 `{ "room": { 배정판의 방 객체 }, "boardVersion" }`다.

### `PATCH /api/v1/operator/events/{eventId}/rooms/{roomId}`

본문은 바꿀 필드와 `expectedVersion`이다(`{ "capacity": 8, "expectedVersion": 2 }`). 넣지 않은 필드는 그대로이고 `null`을 보내면 지운다(`name`은 지울 수 없다). `expectedVersion`이 없으면 `400`(필드 `expectedVersion`), 그 행사의 방이 아니면 `404`, 버전이 다르면 `409 CONCURRENT_MODIFICATION`(확장 필드 `version`). 값이 그대로면 아무것도 바꾸지 않는다. `200` 본문은 `{ "room", "boardVersion" }`이고 `room.warnings`는 바뀐 정원·성별로 다시 계산한 값이다.

### `DELETE /api/v1/operator/events/{eventId}/rooms/{roomId}?expectedVersion=2`

방에 배정된 사람(취소자 포함)은 미배정이 되고 사람마다 `room_assignment_logs`에 `ROOM_DELETED`가 남는다. 막지 않는다. 지난 공개본은 그대로라 다시 공개하기 전까지 참가자는 그 방을 계속 본다. `expectedVersion`이 없거나 숫자가 아니면 `400`. `200` 본문은 `{ "unassignedCount", "boardVersion" }`(이 삭제로 미배정이 된 행 수).

### `PUT /api/v1/operator/events/{eventId}/rooms/order`

`{ "roomIds": ["…", "…"] }`. 그 행사의 방 전체를 정확히 한 번씩 담는다. 빠지거나 더하거나 겹치면 `409 CONFLICT`(화면은 배정판을 다시 읽는다). 그대로면 `boardVersion`을 올리지 않는다. `200` 본문은 `{ "boardVersion" }`.

### `POST /api/v1/operator/events/{eventId}/room-assignments`

여러 사람을 한 번에 넣고 옮기고 뺀다(걸러서 보내기, 끌어 놓기, 조 단위 일괄 배정이 모두 이 요청이다). **한 트랜잭션이다**: 한 요청의 모든 사람이 함께 저장되거나 아무도 저장되지 않는다.

```json
{
  "changes": [
    { "participantId": "…", "fromRoomId": null, "toRoomId": "…" },
    { "participantId": "…", "fromRoomId": "…", "toRoomId": null }
  ]
}
```

- `changes`는 1–200개. 같은 `participantId`가 두 번 나오거나, `fromRoomId`·`toRoomId` 키가 없거나(`null`은 미배정), `night` 키가 있으면(1월에는 받지 않는다) `400 VALIDATION_FAILED`(필드 `changes`).
- 그 행사의 참가자나 `toRoomId`의 방이 아니면 `404 RESOURCE_NOT_FOUND`. `fromRoomId`는 지금 방과 비교만 한다.
- 사람마다: 지금 = `toRoomId`면 이미 반영(바꾸지 않음), 지금 = `fromRoomId`면 옮김, 그 밖은 충돌이다. 충돌이 하나라도 있으면 **아무것도 저장하지 않고** `409 CONCURRENT_MODIFICATION`, 확장 필드 `conflicts: [{ "participantId", "currentRoomId" }]`·`boardVersion`. 서로 다른 사람을 옮기는 두 운영자는 충돌하지 않는다(DEC-046).
- 방에 넣는(이미 반영이 아닌) 사람이 활성 참가자가 아니면 `409 INVALID_STATE_TRANSITION`, `reason: APPLICATION_NOT_SUBMITTED`, `participantIds`. 취소자를 빼는 것(`toRoomId: null`)은 된다.
- **숙박하지 않는 사람은 방에 넣지 못한다.** 방에 넣는 사람 중 `lodging`이 `NOT_LODGING`인 사람이 하나라도 있으면 **아무것도 저장하지 않고** `409 INVALID_STATE_TRANSITION`, `reason: NOT_LODGING`, `participantIds`(그 사람들). 빼는 것은 된다. 이미 그 방에 있는 사람은 이미 반영으로 보고 거절하지 않는다. `UNKNOWN`은 막지 않는다. 배정한 뒤 숙박을 뺀 사람도 다른 방으로는 옮기지 못한다.
- 판정 순서: 형식(`400`) → 행사 상태(`409`) → 없는 방·참가자(`404`) → 충돌 → 활성 아님 → 숙박 안 함 → 정원 초과.
- **정원을 넘는 배정은 저장하지 않는다(DEC-167).** 아무것도 저장하지 않고 `409 CONFLICT`, `reason: OVER_CAPACITY`, `roomId`, `capacity`, `memberCount`(지금 방의 활성 인원). 요청을 모두 반영한 뒤의 인원으로 보므로 같은 요청에서 빠지는 사람의 자리는 비는 자리다. 이미 정원을 넘은 방에서 빼거나 한 명씩 맞바꾸는 요청은 받는다.
- **성별 불일치·성별 답 없음은 막지 않는다.** 저장하고 경고를 돌려준다.
- 옮긴 사람마다 `room_assignment_logs`에 `MOVE` 한 줄, 배정 행에 판단 근거(`basis`)를 지금 값으로 찍는다(그래서 옮기면 "다시 볼 것"도 지워진다).

`200`

```json
{
  "changed": 6,
  "alreadyApplied": 0,
  "boardVersion": 19,
  "rooms": [
    { "roomId": "…", "memberCount": 7, "warnings": [{ "code": "OVER_CAPACITY", "count": 7, "capacity": 6 }] }
  ]
}
```

`rooms`는 이번 요청으로 사람이 들어오거나 나간 방(미배정 제외)의 지금 인원과 경고를 방 순서로 담는다. 바뀐 사람이 없으면 `boardVersion`이 그대로이고 `rooms`는 `[]`다.

### `POST /api/v1/operator/events/{eventId}/room-assignments/review`

"다시 볼 것" 확인(A11, #461). 운영자가 본 사람을 그 방에 그대로 두기로 하고 표시를 지운다. 권한·판정 순서·행사 상태는 배정과 같다(`ROOM_WRITE`, `DRAFT`·`ACTIVE`).

```json
{ "participantIds": ["…", "…"] }
```

- `participantIds`는 1–200개, 겹치지 않는 참가자 id. 아니면 `400 VALIDATION_FAILED`(필드 `participantIds`). 그 행사의 참가자가 아니면 `404 RESOURCE_NOT_FOUND`(아무것도 저장하지 않는다).
- 사람마다: 활성 참가자이고 방이 있으면서 `review`가 있으면 배정 행의 `basis`와 `basis_at`을 지금 값으로 다시 찍는다(`confirmed`). 이미 같으면 그대로(`unchanged`). 미배정이거나 활성 참가자가 아니면 건너뛴다(`notAssigned`, 그사이 다른 운영자가 뺀 경우). 한 트랜잭션이다.
- 방·`boardVersion`·`room_assignment_logs`·공개본·`updates.rooms`는 바뀌지 않는다. audit도 남기지 않는다.
- 확인해도 방 경고 `NOT_LODGING`과 `notLodgingAssignedCount`, 공개 때 `confirmNotLodging` 확인은 지금 값으로 계산하므로 그대로 남는다(표시만 지워진다).

`200`

```json
{ "confirmed": 2, "unchanged": 1, "notAssigned": 0, "boardVersion": 19 }
```

### `POST /api/v1/operator/events/{eventId}/room-assignments/auto`

"자동 배정"(DEC-105, #633). 숙박하는 미배정 참가자를 같은 조·같은 성별끼리 모아 작업본 방에 넣는다. AI가 아니라 서버 코드(`event/room/RoomAutoPlan`) 계산이고 밖으로 아무것도 보내지 않는다. 권한·행사 상태는 배정과 같다(`ROOM_WRITE`, `DRAFT`·`ACTIVE`).

```json
{ "expectedBoardVersion": 18 }
```

- `expectedBoardVersion`이 없거나 음수면 `400 VALIDATION_FAILED`, 지금 값과 다르면 `409 CONCURRENT_MODIFICATION`(`boardVersion`)이고 아무것도 저장하지 않는다.
- 대상: 활성 참가자 중 방이 없고 `lodging`이 `LODGING`·`UNKNOWN`인 사람. 이미 방이 있는 사람은 움직이지 않고, `NOT_LODGING`은 넣지 않는다.
- 방은 무조건 동성: 성별 답이 없는 사람은 넣지 않고 `noGender`로 센다. 성별 구분이 있는 방에는 그 보기를 고른 사람만, 구분 없는 방은 이미 든 사람의 성별(비었으면 처음 넣는 사람의 성별) 하나만 받는다. 이미 성별이 섞였거나, 성별 답 없는 사람이 있거나, 구분과 다른 성별이 든 방은 쓰지 않는다.
- 정원이 있는 방의 빈자리만 쓴다(정원 없는 방은 쓰지 않는다). 그래서 자동 배정은 `OVER_CAPACITY`·`GENDER_MISMATCH`·`GENDER_UNKNOWN` 경고를 새로 만들지 않는다.
- 조: 배정판의 조와 같다. 조 편성 공개본이 있으면 그 조, 없으면 `GROUP_WRITE`가 있는 운영자에게만 조 편성 작업본의 조.
- 묶는 순서: 성별마다(인원 많은 성별 먼저) 큰 조부터. 그 조가 다 들어가는 방 중 빈자리가 가장 적은 방(같은 성별로 이미 쓰는 방 먼저)에 넣는다. 다 들어가는 방이 없으면 빈자리가 가장 많은 방을 채우고 남은 사람으로 다시 고른다. 큰 조각이 먼저라 한 방에 섞이는 조 수가 줄어든다(상한은 없다). 조가 없는 사람은 그 성별의 마지막. 같은 입력이면 같은 결과다(방 순서·조 순서·이름·id로 정함).
- 자리가 모자라면 넣을 수 있는 만큼 넣고 나머지 수를 `noRoom`으로 준다.
- 저장은 배정과 같다: 사람마다 배정 행과 `basis`, `room_assignment_logs` `MOVE` 한 줄, `boardVersion` 한 번. 넣은 사람이 없으면 `boardVersion`이 그대로다. 공개본·`updates.rooms`·알림·audit는 바뀌지 않는다(공개는 기존 흐름).

`200`

```json
{ "assigned": 42, "noRoom": 3, "noGender": 1, "boardVersion": 19 }
```

### `POST /api/v1/operator/events/{eventId}/room-assignments/reset`

"배정 초기화". 작업본을 한 번에 비운다. 권한·행사 상태는 배정과 같다(`ROOM_WRITE`, `DRAFT`·`ACTIVE`).

```json
{ "expectedBoardVersion": 19, "scope": "PEOPLE" }
```

```json
{ "unassigned": 42, "deletedRooms": 0, "boardVersion": 20 }
```

- `scope`: `PEOPLE`(방은 두고 사람만 모두 미배정, 철회자 행 포함), `ALL`(사람을 빼고 방도 모두 삭제). 다른 값이면 `400 VALIDATION_FAILED`(`scope`).
- `expectedBoardVersion`이 없거나 음수면 `400`, 지금 값과 다르면 `409 CONCURRENT_MODIFICATION`(`boardVersion`)이고 아무것도 저장하지 않는다.
- 사람마다 `room_assignment_logs` 한 줄(`PEOPLE`은 `MOVE`, `ALL`은 `ROOM_DELETED`), `boardVersion`은 한 번 오른다. 뺀 사람도 지운 방도 없으면 그대로다.
- 공개본·`updates.rooms`·알림·audit는 바뀌지 않는다(공개는 기존 흐름).

### `POST /api/v1/operator/events/{eventId}/rooms/publish`

```json
{ "expectedBoardVersion": 19, "confirmUnassigned": true, "confirmNotLodging": false, "notify": true }
```

`expectedBoardVersion`은 필수(0 이상 정수). `confirmUnassigned`·`confirmNotLodging`·`notify`는 생략하면 `false`·`false`·`true`이고 불리언이 아니면 `400`(그 필드). 행사 상태 다음 판정은 이 순서다.

1. `boardVersion`이 다르면 `409 CONCURRENT_MODIFICATION`, 확장 필드 `boardVersion`.
2. 공개한 적이 있고 작업본이 최근 공개본과 같으면 `200`, `result: ALREADY_PUBLISHED`. 아무것도 남기지 않는다(공개본·`updates.rooms`·알림·audit 없음). 공개한 적이 없으면 건너뛴다(방이 없어도 첫 공개가 된다).
3. `unassignedCount` > 0인데 `confirmUnassigned`가 `false`이거나, `notLodgingAssignedCount` > 0(배정한 뒤 숙박을 뺀 사람이 방에 남음)인데 `confirmNotLodging`이 `false`면 `409 CONFIRMATION_REQUIRED`, 확장 필드 `unassignedCount`·`notLodgingAssignedCount`(둘 다 늘 담는다). 정원·성별 경고로는 막지 않는다.
4. 공개한다. 같은 트랜잭션에서 `room_publications`에 한 행, `participant_feed_versions.rooms` +1, audit `ROOMS_PUBLISHED`, `notify`면 `ROOM_PUBLISHED` 알림.

`200`

```json
{
  "result": "PUBLISHED",
  "publicationId": "…",
  "publishedAt": "2027-01-10T09:00:00Z",
  "boardVersion": 19,
  "assignedCount": 178,
  "unassignedCount": 4,
  "notLodgingAssignedCount": 0,
  "changedParticipantCount": 3,
  "roomsWithWarnings": 2,
  "notifiedCount": 3
}
```

`ALREADY_PUBLISHED`면 `publicationId`·`publishedAt`이 최근 공개 값이고 `changedParticipantCount`·`notifiedCount`는 0이다.

**스냅샷**: `{ "rooms": [ { "roomId", "name", "locationNote", "capacity", "genderOptionId", "sortOrder", "memberIds": ["…"] } ] }`. 방 이름·위치는 그대로 담고 사람은 **활성 참가자 id만**(이름 순) 담는다. 이름·또래·성별은 읽을 때 지금 값이다. 배정한 뒤 숙박을 뺐고 운영자가 확인(`confirmNotLodging`)한 사람도 다른 사람과 똑같이 담겨 방 명단에 보인다. 미배정은 담지 않는다. 공개 뒤 신청을 취소한 사람은 읽을 때 빠진다(되돌려도 옛 방이 돌아오지 않는다).

**알림 `ROOM_PUBLISHED`**(`target.type: ROOM`, `target.id`: 받는 사람의 방, 빠졌으면 `null`). 다른 참가자 이름은 넣지 않는다. 도착 체크인한 사람에게만 만든다(DEC-110). 체크인 전인 사람은 건너뛰고(내용 없는 알림도 보내지 않는다) 체크인하면 숙소 화면이 열린다. 응답의 `notifiedCount`도 실제로 만든 수다.

| 공개 | 받는 사람 | 제목 / 본문 |
|---|---|---|
| 첫 공개 | 공개본에 방이 있는 활성 참가자 | "숙소가 정해졌어요" / "301호 · 본관 3층"(위치 메모가 없으면 방 이름만) |
| 두 번째 이후 — 방이 생김 | 직전 공개본에 방이 없었는데 이번에 방이 있는 사람(늦게 신청, 되돌린 뒤 다시 배정 포함, #805) | "숙소가 정해졌어요" / "302호 · 본관 3층" |
| 두 번째 이후 — 방이 바뀜 | 직전 공개본과 다른 방에 있는 사람 | "숙소가 바뀌었어요" / "302호 · 본관 3층" |
| 두 번째 이후 — 빠짐 | 직전 공개본에 방이 있었는데 이번에 없는 사람 | "숙소 배정이 바뀌었어요" / "숙소 화면에서 확인해 주세요" |
| 두 번째 이후 — 방 정보 | 같은 방인데 그 방의 이름·위치 메모가 바뀐 사람 | "숙소 정보가 바뀌었어요" / "301호 · 본관 3층" |

같은 방 사람이 들고 난 것, 정원·성별·순서만 바뀐 것은 알림을 만들지 않는다. 읽지 않은 같은 알림(같은 방)은 합친다(DEC-080 §7.3). 운영자 알림은 없다.

### `GET /api/v1/operator/events/{eventId}/rooms/published`

가장 최근 공개본이다(접수대·인쇄용).

```json
{
  "publishedAt": "2027-01-10T09:00:00Z",
  "rooms": [
    {
      "roomId": "…", "name": "301호", "locationNote": "본관 3층", "capacity": 6,
      "gender": { "optionId": "opt_male", "label": "남성" },
      "members": [{ "participantId": "…", "name": "김", "cohort": "94" }]
    }
  ],
  "unassigned": [{ "participantId": "…", "name": "최", "cohort": "01", "lodging": "LODGING" }]
}
```

공개한 적이 없으면 `{ "publishedAt": null, "rooms": [], "unassigned": [] }`다(`404` 아님). 취소자는 빠진다. 공개 뒤 새로 신청했거나 공개본에 방이 없는 활성 참가자 중 `NOT_LODGING`이 아닌 사람이 `unassigned`에 든다.

### `GET /api/v1/participant/rooms`

참가자 세션 쿠키가 필요하다. CSRF는 필요 없다. 쿠키가 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`다(운영자 세션 쿠키로는 열리지 않는다). 응답 헤더 `Cache-Control: no-store`. 대상은 세션의 행사·참가자뿐이고 **가장 최근 숙소 공개본만** 읽는다. 행사 상태와 상관없이 같다. 조회는 audit을 남기지 않는다.

`200` — 배정됨, 범위 `ALL`

```json
{
  "status": "ASSIGNED",
  "publishedAt": "2027-01-10T09:00:00Z",
  "rosterScope": "ALL",
  "notLodging": false,
  "myRoom": {
    "roomId": "…",
    "name": "301호",
    "locationNote": "본관 3층 계단 옆",
    "genderLabel": "남성",
    "members": [
      { "name": "김", "cohort": "94", "gender": "남성", "me": true },
      { "name": "박", "cohort": "95", "gender": "남성", "me": false }
    ]
  },
  "rooms": [
    {
      "roomId": "…", "name": "301호", "locationNote": "본관 3층 계단 옆", "genderLabel": "남성",
      "members": [{ "name": "김", "cohort": "94" }, { "name": "박", "cohort": "95" }]
    }
  ]
}
```

| `status` | 경우 | `myRoom` | `rooms` |
|---|---|---|---|
| `NOT_ELIGIBLE` | `SUBMITTED` 신청이 없다(먼저 본다) | `null` | `null` |
| `BEFORE_CHECK_IN` | 도착 체크인 전이다. 조장도 같다(DEC-110). `publishedAt`도 `null`, `notLodging`은 `false` | `null` | `null` |
| `NOT_PUBLISHED` | 숙소를 공개한 적이 없다 | `null` | `null` |
| `UNASSIGNED` | 공개됐지만 공개본에 내 방이 없다 | `null` | 범위 `ALL`이면 값 |
| `ASSIGNED` | 공개본에 내 방이 있다 | 값 | 범위 `ALL`이면 값 |

- 신청을 취소하면 세션도 끝나므로(DEC-084 §4) 취소한 본인은 `NOT_ELIGIBLE` 전에 `401`을 받는다(조 편성과 같다).
- `rosterScope`는 행사 설정 [`roomRosterScope`](#get-apiv1operatoreventseventidparticipant-settings)다.

| `rosterScope` | `myRoom.members` | `rooms` |
|---|---|---|
| `ALL`(기본) | 같은 방 활성 참가자(나 포함) | 공개본의 모든 방(빈 방 포함) |
| `ROOMMATES` | 같은 방 활성 참가자 | `null` |
| `MY_ROOM` | `null`(방 이름·위치 메모만) | `null` |

- `myRoom.members[]` 키는 **`name`·`cohort`·`gender`·`me`만**이고 또래(없으면 뒤), 이름, id 순이다. 화면이 "95 박"처럼 또래를 앞에 쓰므로 그 순서를 따른다(체크리스트 12-10). `gender`는 `GENDER` 답의 지금 보기 문구이고 질문이 꺼졌거나 답이 없거나 고른 보기가 숨겨졌으면 `null`이다.
- `rooms[]`는 방 순서이고 `members[]` 키는 **`name`·`cohort`만**이며 `myRoom.members[]`와 같은 순서다.
- `genderLabel`은 방의 성별 구분 보기 문구(구분 없음이면 `null`)다. `roomId`는 방의 id라 개인정보가 아니고 화면이 전체 표에서 내 방을 강조하는 데 쓴다.
- `notLodging`은 **나의** `lodging`이 `NOT_LODGING`인지다(`UNASSIGNED`일 때 "숙박하지 않는 것으로 신청했어요"). 배정한 뒤 숙박을 뺐는데 공개본에 방이 남은 사람은 `ASSIGNED`이고 `notLodging: true`다.
- **없는 것:** 다른 참가자의 참가자 id, 전화, 신청 답, 숙박 밤·참석 칸, 정원, 다시 볼 것, 운영 메모, 미배정 명단.
- 이름·또래·성별은 읽을 때 지금 값이고, 신청을 취소한 사람은 다음 요청부터 빠진다.
- 화면은 `updates.rooms`가 바뀔 때만 다시 읽는다. 조장 보기의 방도 숙소 공개로 바뀌므로 조장 화면은 `updates.rooms`가 바뀌면 [`group`](#get-apiv1participantgroup)도 다시 읽는다(`updates.group`은 숙소 공개로 오르지 않는다).

### 갱신 값

`participant_feed_versions.rooms`(`updates.rooms`)는 다음에만 오른다.

- 숙소 공개 `PUBLISHED`(`ALREADY_PUBLISHED`는 아님).
- `roomRosterScope` 변경, **공개본이 있을 때만**(공개 전에는 범위와 상관없이 `NOT_PUBLISHED`라 다시 읽을 것이 없고, `features.rooms`가 "공개본이 있다"는 뜻을 지킨다).
- 가장 최근 공개본에 있던 사람의 신청 취소(같은 방 사람의 명단이 바뀐다).

작업본 저장·방 지우기에는 오르지 않는다. `features.rooms`는 유형 기본값(`RETREAT`·`CAMP`) 또는 이 값이 0보다 크면 켠다.

### 다음 작업이 더하는 것

- **G5(#460)**: 더했다. 참가 현황 표 `rows[].room: { "roomId", "name" }`·`rows[].lodging`과 `roomPublishedAt`, CSV 마지막 `방` 열(숙박하지 않는 사람은 `숙박 안 함`), 현장 명단 항목과 체크인 결과의 `room: { "name", "locationNote" }`·`lodging`. 모두 **가장 최근 공개본** 기준이고, 서버는 `event/room/RoomDesk`가 `PublishedRooms.placements`와 배정판의 숙박 판정을 한 번에 읽는다. 조별 보기(`groups/published`)에는 넣지 않았다.
- **확장 지점**: 밤마다 다른 배정(G6)은 `room_assignments.night`(1월부터 기본 키에 있다)와 요청 `changes[].night`, 스냅샷 `nights[]`로 더한다. 차량 배정은 같은 계약 모양으로 테이블을 따로 둔다. 공지·일정 대상 `ROOM`, 방 안 순서(`position`), 방장 표시, 방 묶음(층·동)은 열을 더하는 방식이다.

### 시험 조건

아래 1~14는 숙소 계약 초안 §15(초안은 G2 #457에서 이 절로 옮기고 지웠다)의 14가지, 15는 A11이다. `event/room/RoomHttpIT`가 갖는다(테스트 이름 위 주석에 번호). 1의 G5 부분(참가 현황 표·CSV·현장 명단·체크인 결과)은 `event/room/RoomDeskHttpIT`가 갖는다.

1. 작업본 저장(방 만들기·배정·지우기)은 `GET /participant/rooms`·`updates.rooms`·조장 `leaderView.members[].room`을 바꾸지 않는다. 공개하면 모두 바뀌고 `updates.rooms`가 정확히 1 오른다. 참가 현황 표·CSV·현장 명단·체크인 결과도 같다(G5, `RoomDeskHttpIT`: 작업본에서 옮기거나 방을 지워도 다음 공개까지 그대로다).
2. 같은 공개를 다시 보내면 `ALREADY_PUBLISHED`이고 `room_publications`·`updates.rooms`·알림·audit이 늘지 않는다.
3. 두 운영자가 같은 사람을 다른 방으로 옮기면 늦은 쪽이 `409 CONCURRENT_MODIFICATION`이고 그 요청의 누구도 저장되지 않는다. 다른 사람이면 둘 다 저장된다.
4. 성별 불일치·성별 답 없음은 `200`과 경고. 정원을 넘는 요청은 `409 CONFLICT`(`reason: OVER_CAPACITY`)이고 누구도 저장되지 않으며, 한 요청 안의 맞바꾸기는 된다. 숙박하지 않는 사람이 하나라도 든 요청은 `409 INVALID_STATE_TRANSITION`(`reason: NOT_LODGING`)이고 누구도 저장되지 않으며 `boardVersion`이 그대로다. 빼는 요청은 `200`. `UNKNOWN`은 모두 배정된다.
5. 집회만·`NO_LODGING`·같은 날 도착 출발은 `NOT_LODGING`이고 `unassignedCount`에 들지 않으며 방에 넣을 수 없다. 신청 집계의 밤별 인원과 배정판 `lodgingNights`로 센 인원이 같다.
6. 배정 뒤 숙박을 빼면 방은 그대로이고 그 방에 `NOT_LODGING` 경고, `notLodgingAssignedCount` 1, `review.reasons` `["NOT_LODGING"]`. `confirmNotLodging` 없이 공개하면 `409 CONFIRMATION_REQUIRED`, 켜면 공개되고 공개본 방 명단에 있다. 다른 방으로 옮기면 거절된다.
7. 신청을 취소하면 취소 경로가 배정 행을 지우고 `WITHDRAWN` 이력을 남기며, 그 사람은 다음 요청부터 참가자 응답·공개본 조회·경고·인원에서 빠진다. 취소한 본인은 세션이 끝나 `401`이다. 되돌려도 방은 돌아오지 않는다.
8. `myRoom.members[]` 키는 정확히 `name`·`cohort`·`gender`·`me`, `rooms[].members[]`는 `name`·`cohort`이고 다른 참가자의 id·전화·답·숙박 밤·참석 칸·운영 메모가 없다. 조장 `room`은 `name`·`locationNote`뿐이다. `ROOM_PUBLISHED` 문구에 다른 참가자 이름이 없다.
9. 범위 `ROOMMATES`면 `rooms`가 `null`, `MY_ROOM`이면 `myRoom.members`도 `null`. 공개본이 있을 때 범위를 바꾸면 `updates.rooms`가 오른다. 조장 보기는 범위와 상관없이 방을 담는다.
10. `ROOM_WRITE`가 없는 운영자는 배정판 `403`. 공간 `OWNER`·`ADMIN`은 읽지만 쓰지 못한다. `GROUP_WRITE`가 없으면 `draftGroupId`가 모두 `null`이다.
11. `ENDED`에서 쓰기 `409 EVENT_ENDED`, `ARCHIVED`에서 `409 EVENT_ARCHIVED`이고 참가자는 마지막 공개본을 본다.
12. 방을 지우면 그 방 사람이 미배정이 되고 사람마다 `ROOM_DELETED` 이력이 남으며, 다시 공개하기 전까지 참가자 응답은 그대로다.
13. 첫 공개의 `ROOM_PUBLISHED`는 배정된 활성 참가자 수만큼, 두 번째는 방이 바뀐 사람과 방 이름·위치가 바뀐 방 사람에게만. `notify: false`면 만들지 않는다.
14. 운영자 세션 쿠키로 `GET /participant/rooms`가 열리지 않는다(`401`).
15. (A11 #461) 자는 밤·참석 칸·보이는 성별이 근거와 달라진 배정자만 `review`가 붙고(근거 밖의 답 수정은 붙지 않음), 옮기거나 확인하면 지워진다. 확인은 방·`boardVersion`·이력을 바꾸지 않고, 다시 보내면 `unchanged`다. 확인해도 `NOT_LODGING` 경고와 공개 확인은 남는다. `RoomHttpIT.reviewMarksFollowTheBasisAndClearOnConfirm`.
16. (DEC-105 #633) 자동 배정은 숙박하는 미배정 참가자만 넣고, 이미 배정된 사람·숙박하지 않는 사람·정원 없는 방은 그대로 두며, 정원을 넘지 않고 방마다 성별이 하나이며 같은 조·같은 성별을 한 방에 모은다. 성별 답이 없는 사람은 `noGender`, 남는 사람은 `noRoom`, 지난 `expectedBoardVersion`은 `409`, `ROOM_WRITE`가 없으면 `403`, 다시 보내면 아무것도 바뀌지 않는다. `RoomHttpIT.autoAssignKeepsGroupsTogetherWithinCapacityAndGender`. 묶는 규칙·결정성은 `RoomAutoPlanTest`.

### 이력과 감사 로그

`room_assignment_logs`: 참가자, 밤(1월은 0), 이전 방, 새 방, 원인(`MOVE`·`ROOM_DELETED`·`WITHDRAWN`), 처리자 `users.id`(참가자 본인 취소만 `null`), 시각. 방이 지워져도 이력이 남도록 방 id에 FK가 없다. 1차에 읽는 URL은 없다(I7).

`room_assignments.basis`: 배정할 때의 판단 근거 `{ "genderOptionId", "lodgingNights", "slotIds" }`(보이는 성별 보기 id, 자는 밤, 참석 칸. 모르면 `null`). 이름·답 원문은 없다. 배정판 `review`가 읽고, 넣기·옮기기·확인이 다시 찍는다(`basis_at`). 확인은 이력을 남기지 않는다.

audit `ROOMS_PUBLISHED`: detail은 `publicationId`, `boardVersion`, `assignedCount`, `unassignedCount`, `changedParticipantCount`, `roomsWithWarnings`, `notify`, `notifiedCount`다. `ALREADY_PUBLISHED`는 남기지 않는다. 방·배정 편집은 audit 대신 위 이력에 남긴다. 이름·전화·답은 audit·이력·로그에 넣지 않는다.

## 차량

> [#958](https://github.com/BeomhyunPark/SCENE/issues/958)(정책 #959, 서버 #961, 화면 #962). 컨트롤러 `event/ride/RideController`·`ParticipantRideController`, 스키마 `V52__rides.sql`, 항공편 `V69__ride_flights.sql`([#1230](https://github.com/BeomhyunPark/SCENE/issues/1230)). 정책은 [DEC-118](../../docs/product/PRODUCT_DECISIONS.md), 항공편은 [DEC-134](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면 `/events/{eventId}/rides`, 참가자는 홈 "내 차량" 카드(항공편이 있으면 "내 항공편"·"내 차량·항공편").

[숙소](#숙소)와 같은 모양이다. 작업본(`rides`, `ride_assignments`)과 공개할 때 찍는 공개본(`ride_publications` 스냅샷)이 따로 있고, 참가자·참가 현황 표·CSV는 가장 최근 공개본만 본다. 성별·숙박·"다시 볼 것"·자동 배정은 없다.

### 구간 (DEC-134)

차량 행마다 `leg`(`OUTBOUND` 갈 때, `RETURN` 올 때)와 `kind`(`VEHICLE` 차량, `FLIGHT` 항공편)가 있다. **구간**은 (`leg`, `kind`) 한 쌍이고 **참가자는 구간마다 하나**에 탄다(`ride_assignments` 기본 키에 `leg`·`kind`). 구간 순서는 갈 때·차량 → 갈 때·항공편 → 올 때·항공편 → 올 때·차량이다. **기본 구간은 갈 때·차량**이고, `leg`·`kind`를 빼면 늘 기본 구간이다. 그래서 항공편을 만들지 않는 행사(수련회)의 요청·응답 값은 V69 전과 같다(키만 늘었다).

- 항공편: `name` = 편명, `meetingPoint` = 출발 공항, `departureDay`·`departureTime` = 출발, `arrivalPoint`·`arrivalDay`·`arrivalTime` = 도착, `capacity` 1–500, `driverNote` = 메모. 시각은 **쓴 그대로**(그 공항의 현지 시각)이고 서버는 시간대를 바꾸지 않는다.
- 차량은 `arrival*`가 늘 `null`이고, 값을 보내면 `400`(`field`: 그 키)이다.
- **쓰는 구간**은 차량이 하나 이상 있는 구간이고, 하나도 없으면 기본 구간 하나다. 공개·공개 전 변경·`publication` 수는 쓰는 구간 전체를 본다.
- 차량 구간의 대상은 `wantsRide`인 사람, 항공편 구간의 대상은 활성 참가자 모두다.
- 이름은 `leg` 안에서 겹칠 수 없다(종류가 달라도). 100대 제한(`RIDE_LIMIT`)은 행사 전체다.

대상("활성 참가자")은 숙소와 같다: `SUBMITTED` 신청이 있는 참가자. 신청을 취소한 사람은 읽을 때마다 빠진다.

| 동작 | 권한 |
|---|---|
| 배정판(작업본) 조회 | 유효한 `RIDE_WRITE`, 또는 활성 공간 `OWNER`·`ADMIN` |
| 차량 만들기·고치기·지우기·순서, 배정, 공개 | 유효한 `RIDE_WRITE` |

`RIDE_WRITE`는 `OWNER`와 `MANAGER`가 기본으로 갖는다. 판정 순서·행사 상태(`ENDED` `409 EVENT_ENDED`, `ARCHIVED` `409 EVENT_ARCHIVED`)·버전·충돌·`ALREADY_PUBLISHED`는 [숙소](#숙소)와 같다. 새 ErrorCode는 없다.

### 이동 수단과 "차량 필요"

배정판의 사람마다 `transport`는 신청서 `TRANSPORT_IN`(수련회 기준 "수련회장에 어떻게 가세요?", DEC-128) 답이다(`{optionId, label}`, 질문이 꺼졌거나 고른 보기가 숨겨졌으면 `null`). `wantsRide`는 답이 `opt_group`(단체 이동 차량)이나 `opt_ride`(카풀, DEC-170)이거나, 행사에 보이는 `TRANSPORT_IN` 질문이 없을 때 `true`다. 차량 구간의 미배정 수·공개 확인은 `wantsRide`인 사람만 센다(항공편 구간은 모두). `wantsRide`가 `false`인 사람도 차량에 넣을 수 있다(거절·경고 없음).

### 경고

| `code` | 뜻 | 함께 주는 값 |
|---|---|---|
| `OVER_CAPACITY` | 활성 배정 인원 > `capacity`. 배정으로는 생기지 않고(DEC-166), 사람이 탄 뒤 정원을 낮췄을 때만 남는다 | `count`, `capacity` |

### `GET /api/v1/operator/events/{eventId}/ride-board`

`?leg=OUTBOUND&kind=FLIGHT`(둘 다 없어도 된다. 빠진 값은 기본 구간 값). 잘못된 값은 `400`(`field`: `leg`·`kind`). `rides`·`participants[].rideId`·`publishedRideId`·`withdrawn`은 고른 구간 것이고, `lanes`·`publication`·`boardVersion`은 행사 전체다.

`200`

```json
{
  "eventStatus": "DRAFT",
  "boardVersion": 7,
  "transportAsked": true,
  "leg": "OUTBOUND", "kind": "VEHICLE",
  "lanes": [
    { "leg": "OUTBOUND", "kind": "VEHICLE", "rideCount": 3, "eligibleCount": 98, "assignedCount": 96, "unassignedCount": 3 }
  ],
  "rides": [
    {
      "rideId": "…", "leg": "OUTBOUND", "kind": "VEHICLE", "name": "1호차", "meetingPoint": "교회 앞 주차장",
      "departureDay": 1, "departureTime": "07:30",
      "arrivalPoint": null, "arrivalDay": null, "arrivalTime": null,
      "capacity": 45, "driverNote": "기사 김○○",
      "sortOrder": 0, "version": 1, "carpool": false, "memberCount": 46,
      "warnings": [{ "code": "OVER_CAPACITY", "count": 46, "capacity": 45 }],
      "leadParticipantId": "…"
    }
  ],
  "participants": [
    {
      "participantId": "…", "applicationId": "…", "name": "김", "cohort": "94",
      "transport": { "optionId": "opt_group", "label": "단체 이동 차량" }, "gender": { "optionId": "opt_male", "label": "남" }, "wantsRide": true, "wantsCarpool": false, "carpoolArea": null,
      "group": { "groupId": "…", "name": "1조" }, "draftGroupId": null,
      "rideId": "…", "publishedRideId": null
    }
  ],
  "withdrawn": [{ "participantId": "…", "name": "박", "rideId": "…" }],
  "publication": {
    "lastPublishedAt": null, "lastPublishedByDisplayName": null, "lastPublishedBoardVersion": null,
    "activeCount": 120, "eligibleCount": 98, "assignedCount": 96, "unassignedCount": 3,
    "changedParticipantCount": 96, "rideChanges": 3, "hasUnpublishedChanges": true
  },
  "groups": [{ "groupId": "…", "name": "1조", "sortOrder": 0 }],
  "draftGroups": [{ "groupId": "…", "name": "1조", "sortOrder": 0 }],
  "days": [{ "day": 1, "date": "2027-01-22" }]
}
```

- `participants`는 활성 참가자를 이름, 그다음 id 순으로. `group`은 조 편성 공개본의 조, `draftGroupId`는 요청자에게 `GROUP_WRITE`가 있을 때만 작업본 조 id다(숙소와 같다). `draftGroups`도 `GROUP_WRITE`가 있을 때만 작업본의 조 목록이고 없으면 빈 목록이다. 화면은 `draftGroups`가 있으면 작업본, 없으면 공개본으로 사람을 조별로 묶는다(DEC-168).
- `gender`는 신청서 성별 질문에서 고른 보기다. 답이 없거나 그 보기가 꺼져 있으면 `null`이다(DEC-168).
- `wantsCarpool`은 `TRANSPORT_IN` 답이 카풀인가, `carpoolArea`는 그 사람이 `CARPOOL_PICKUP`에 적은 동네다(DEC-170).
- `lanes`는 쓰는 구간을 구간 순서로. 수는 그 구간의 대상·배정·미배정이다.
- `publication`의 `eligibleCount`·`assignedCount`·`unassignedCount`는 쓰는 구간의 합이다. 구간 하나에서 `eligibleCount`는 대상 수, `unassignedCount`는 그중 차량이 없는 사람 수, `assignedCount`는 차량이 있는 활성 참가자 수(대상과 상관없음)다.
- `days`는 행사 기간의 일차와 날짜다(기간이 없으면 빈 목록). 출발·도착 일차를 고르는 데 쓴다.
- `driverNote`는 운영자만 본다. 참가자 응답·알림·공개본 조회 어디에도 없다.

### `POST /api/v1/operator/events/{eventId}/rides`

`{ "name": "1호차", "meetingPoint": "교회 앞 주차장", "departureDay": 1, "departureTime": "07:30", "capacity": 45, "driverNote": null }` → `201 { "ride": { 배정판의 차량 객체 }, "boardVersion": 8 }`. `name`만 필수다. 그 구간 끝에 붙는다. `leg`·`kind`를 빼면 기본 구간이다. 항공편은 `{ "leg": "OUTBOUND", "kind": "FLIGHT", "name": "KE689", "meetingPoint": "ICN", "departureDay": 1, "departureTime": "10:30", "arrivalPoint": "PNH", "arrivalDay": 1, "arrivalTime": "13:20", "capacity": 30 }`.

- 형식(`400 VALIDATION_FAILED`, `field`): `name` 1–50자, `meetingPoint` 0–100자(빈 글자는 `null`), `departureDay` 1–행사 일수(기간이 없으면 1–31), `departureTime` `HH:mm`(00:00–23:59), `capacity` 1–100(항공편 1–500), `driverNote` 0–200자, `arrivalPoint` 0–100자, `arrivalTime`은 출발과 같은 규칙, `arrivalDay`는 1–행사 일수+1(밤 비행기로 행사 다음 날 내리는 편, 기간이 없으면 1–32)(둘 다 항공편만). 도착이 출발보다 이른 시각이어도 받는다(시각은 공항마다 현지 시각이라 날짜변경선을 넘으면 그럴 수 있다).
- 같은 `leg`에 같은 이름이 있으면 `409 CONFLICT`, 행사 전체 100대를 넘으면 `409 CONFLICT`(`reason: RIDE_LIMIT`).

### `PATCH /api/v1/operator/events/{eventId}/rides/{rideId}`

`{ "expectedVersion": 1, …바꿀 키 }`. 넣지 않은 키는 그대로, `null`은 비운다(`name` 제외). `leg`·`kind`는 바꿀 수 없다(다른 값이면 `400`, 같은 값은 무시). 버전이 다르면 `409 CONCURRENT_MODIFICATION`(`version`). 같은 값이면 아무것도 바꾸지 않는다. `200 { ride, boardVersion }`.

### `DELETE /api/v1/operator/events/{eventId}/rides/{rideId}?expectedVersion=1`

탄 사람은 모두 미배정이 되고 사람마다 이력(`RIDE_DELETED`)이 남는다. 이미 공개한 명단은 다시 공개하기 전까지 그대로다. `200 { "unassignedCount": 12, "boardVersion": 9 }`.

### `PUT /api/v1/operator/events/{eventId}/rides/order`

`{ "rideIds": [...], "leg": "OUTBOUND", "kind": "VEHICLE" }`(그 구간의 모든 차량을 한 번씩, `leg`·`kind`는 빼면 기본 구간). 다르면 `409 CONFLICT`. `200 { "boardVersion": 10 }`.

### `POST /api/v1/operator/events/{eventId}/ride-assignments`

`{ "leg": "OUTBOUND", "kind": "VEHICLE", "changes": [{ "participantId": "…", "fromRideId": null, "toRideId": "…" }] }`(1–200개, 사람 중복 없음, `toRideId: null`은 미배정으로 빼기). 한 요청은 한 구간이고 `leg`·`kind`를 빼면 기본 구간이다. 다른 구간의 차량 id는 `404`다.

판정: 형식(`400`, `field: changes`) → 행사 상태 → 없는 차량·참가자(`404`) → 충돌(`409 CONCURRENT_MODIFICATION`, `conflicts[{participantId, currentRideId}]`, `boardVersion`) → 활성 아님(`409 INVALID_STATE_TRANSITION`, `reason: APPLICATION_NOT_SUBMITTED`, `participantIds`) → 정원 초과(`409 CONFLICT`, `reason: OVER_CAPACITY`, `rideId`, `capacity`, `memberCount`(지금 탄 활성 인원), DEC-166). 하나라도 걸리면 아무것도 저장하지 않는다. 미배정으로 빼기는 취소한 사람도 된다.

정원은 요청을 모두 반영한 뒤의 인원으로 본다. 같은 요청에서 빠지는 사람의 자리는 비는 자리로 세고, 이미 정원을 넘은 차량에서 빼거나 한 명씩 맞바꾸는 요청은 받는다.

`200 { "changed": 3, "alreadyApplied": 0, "boardVersion": 11, "rides": [{ "rideId": "…", "memberCount": 46, "warnings": [...] }] }` — `rides`는 이번에 사람이 드나든 차량만.

### `POST /api/v1/operator/events/{eventId}/rides/publish`

`{ "expectedBoardVersion": 11, "confirmUnassigned": false, "notify": true }`

- `boardVersion`이 다르면 `409 CONCURRENT_MODIFICATION`(`boardVersion`).
- 마지막 공개본과 같으면 저장하지 않고 `200 { "result": "ALREADY_PUBLISHED", … }`.
- 쓰는 구간 어디든 미배정인 대상이 있고 `confirmUnassigned`가 아니면 `409 CONFIRMATION_REQUIRED`(`unassignedCount`, 구간 합).
- 공개본은 모든 구간을 한 번에 찍는다(구간별 공개 없음).
- 공개하면 같은 트랜잭션에서 `participant_feed_versions.rides`를 올리고, `notify`가 `false`가 아니면 `RIDE_PUBLISHED` 알림을 만들며, audit `RIDES_PUBLISHED`(개수만)를 남긴다.

`200`

```json
{
  "result": "PUBLISHED", "publicationId": "…", "publishedAt": "2027-01-20T09:00:00Z",
  "boardVersion": 11, "assignedCount": 96, "unassignedCount": 2,
  "changedParticipantCount": 96, "ridesWithWarnings": 1, "notifiedCount": 96
}
```

**알림 `RIDE_PUBLISHED`**(대상 `RIDE`, 대상 id는 차량 id 또는 `null`). 체크인과 상관없다. 사람마다 하나다. 아래 "차량"은 항공편 구간이면 "항공편"이다. 바뀐 구간이 둘 이상이면 제목 `{차량|항공편|차량·항공편}이 정해졌어요`(첫 공개) 또는 `… 배정이 바뀌었어요`(다시 공개), 본문 `홈에서 확인해 주세요`, 대상 id `null`이다.

| 경우 | 받는 사람 | 제목 | 본문 |
|---|---|---|---|
| 첫 공개 | 차량이 있는 활성 참가자 | 차량이 정해졌어요 | `1호차 · 교회 앞 주차장 · 1월 22일 (금) 07:30`(없는 칸은 뺀다) |
| 다시 공개, 차량이 바뀜 | 새 차량이 있음 | 차량이 바뀌었어요 | 위와 같다 |
| 다시 공개, 빠짐 | 차량이 없어짐 | 차량 배정이 바뀌었어요 | 홈에서 확인해 주세요 |
| 다시 공개, 같은 차량의 이름·장소·출발이 바뀜 | 그 차량의 사람 | 차량 정보가 바뀌었어요 | 위와 같다 |
| 항공편 | 위와 같다 | 항공편이 정해졌어요 등 | `KE689 · ICN → PNH · 3월 2일 (화) 10:30 · 도착 13:20`(도착 날짜는 출발과 다른 날일 때만, 도착 공항·시각이 바뀌어도 "정보가 바뀌었어요") |

### `GET /api/v1/participant/rides`

참가자 세션. `Cache-Control: no-store`. 행사 상태와 체크인으로 막지 않는다(DEC-118 §9).

```json
{
  "status": "ASSIGNED",
  "publishedAt": "2027-01-20T09:00:00Z",
  "myRide": { 아래 myRides의 첫 항목 },
  "myRides": [
    {
      "leg": "OUTBOUND", "kind": "VEHICLE", "name": "1호차", "meetingPoint": "교회 앞 주차장",
      "departureDay": 1, "departureDate": "2027-01-22", "departureTime": "07:30",
      "arrivalPoint": null, "arrivalDay": null, "arrivalDate": null, "arrivalTime": null,
      "headcount": { "rideId": "…", "present": 38, "total": 40 }
    }
  ]
}
```

- `status`: `NOT_ELIGIBLE`(활성 신청 없음), `NOT_PUBLISHED`, `UNASSIGNED`, `ASSIGNED`. `myRides`는 공개본에서 내가 탄 차량을 구간 순서로(`ASSIGNED`가 아니면 빈 목록), `myRide`는 그 첫 항목이고 `ASSIGNED`일 때만 있다. `arrivalDate`도 같은 규칙이다. `departureDate`는 행사 시작일 + (`departureDay` − 1)이고 시작일이나 일차가 없으면 `null`.
- `headcount`는 [인원 확인](#인원-확인-dec-176)을 할 수 있는 담당·조장·부조장에게만 있고 그 밖에는 `null`이다. 수는 읽는 사람이 세는 범위다.
- 같은 차 사람, 정원, 운행 메모, 다른 차량, 참가자 id는 없다.

### 갱신 값

`participant_feed_versions.rides`(`updates.rides`)는 공개 `PUBLISHED`, 가장 최근 공개본에 있던 사람의 신청 취소, 공개본이 있는 행사의 신청 되돌리기에서 오른다. `features.rides`는 이 값이 0보다 크면 `true`로 응답에 **나타나고**, 그 전에는 키가 없다(행사 유형 기본값으로 켜지 않는다. DEC-118 §15 "쓰지 않으면 흔적 없음"). 화면은 `updates.rides`가 바뀌면 홈도 다시 읽어 카드를 켠다.

### 표·CSV

[참가 현황 표](#get-apiv1operatoreventseventidapplicationstable)의 `rows[].ride`는 공개본 기준 `{rideId, name, segments}` 또는 `null`이다. `segments`는 구간 순서의 `[{rideId, name}]`, `rideId`는 첫 구간 차량, `name`은 이름을 ` · `로 이은 값이다(구간이 하나면 V69 전과 같은 값). 응답 `ridePublishedAt`은 마지막 차량 공개 시각 또는 `null`이다. 화면은 `ridePublishedAt`이 있을 때만 `차량` 열을 만든다. [신청자 CSV](#post-apiv1operatoreventseventidapplicationsexport)는 **차량 공개본이 있을 때만** `방` 뒤에 `차량` 열이 있다(차량이 없는 사람은 빈칸, 여러 구간이면 표의 `name`). 공개본이 없으면 열 구성은 차량 기능 전과 같다.

### 이력과 감사 로그

배정 변경은 `ride_assignment_logs`(`leg`·`kind`, `MOVE`·`RIDE_DELETED`·`WITHDRAWN`·`ANSWER_CHANGED`(V94), 참가자 본인 취소·수정은 `actor_user_id` 없음). 공개는 audit `RIDES_PUBLISHED`(`publicationId`, `boardVersion`, 개수, `notify`). 이름·전화·답은 없다.

### 카풀 (DEC-170)

기본 구간(갈 때 · 차량)의 `rides` 끝에 동승자를 태울 수 있다고 한 운전자(`TRANSPORT_IN`이 `opt_car`, `CARPOOL_OFFER`가 참)의 차가 `carpool: true`로 이름순으로 붙는다. `rideId`는 운전자의 참가자 id, `name`은 "93 박건우 차", `meetingPoint`는 `CARPOOL_AREA`, `capacity`는 `CARPOOL_SEATS`, `driverNote`는 `CARPOOL_NOTE`이고 늘 지금 답이다.

- 태우고 빼기는 `ride-assignments`로 다른 차량과 똑같이 한다. 운전자를 자기 차에 태우면 `400`(`field: changes`)이다.
- 고치기·지우기는 `404`, 순서에는 넣지 않는다. 100대 제한에도 세지 않는다.
- 운전자가 답을 바꾸거나 취소하면 차가 목록에서 빠지고 탄 사람의 `rideId`는 `null`이 된다. 배정 행은 남아 있어 운전자가 되돌리면 그사이 다른 차에 타지 않은 사람은 다시 그 차에 있다.
- 공개본에는 탄 사람이 있는 차만 있고, 이름은 저장하지 않고 읽을 때 붙인다. 알림에는 "카풀"로 쓴다. 참가자를 삭제하면 그 차와 배정 행도 지운다(V95).

### 인원 확인 (DEC-176)

버스 출발 전과 이동 전에 센다. 도착 체크인과 무관하다. 대상은 가장 최근 공개본이고 카풀 차는 없다.

| 경로 | 누가 | 세는 사람 |
| --- | --- | --- |
| `/api/v1/participant/headcounts/rides/{rideId}` | 그 차에 탄 담당 | 그 차 모두 |
| 〃 | 그 차에 탄 조장·부조장 | 그 차에 탄 자기 조원 |
| `/api/v1/participant/headcounts/group` | 조장·부조장 | 조원 모두(귀가한 사람 제외) |
| `/api/v1/operator/events/{eventId}/headcounts/rides/{rideId}` | 배정판을 볼 수 있는 운영자. 쓰기는 `RIDE_WRITE` | 그 차 모두 |

네 경로가 같은 모양이다. 참가자 경로는 가족 구성원 `?participantId=`를 받는다(DEC-130). 담당·조장·부조장이 아니거나, 공개본에 없는 차이거나, 세는 범위 밖의 사람이면 모두 같은 `404 RESOURCE_NOT_FOUND`다.

- `GET` → `200 { "name": "1호차", "present": 38, "total": 40, "sections": [{ "name": "1조", "members": [{ "participantId": "…", "name": "이수진", "cohort": "95", "present": true, "notArrived": false }] }] }`. `sections`는 공개한 조 순서이고 조가 없는 사람은 `name: null`로 맨 뒤다. `notArrived`는 조를 셀 때만, 조원 중 도착 체크인한 사람이 있는데 이 사람은 아직일 때 참이다. 전화번호는 없다.
- `PUT …/members/{participantId}` `{ "present": true }` → 같은 모양. 여러 번 보내도 같다. `present`가 참·거짓이 아니면 `400`.
- `DELETE …/members` → 다시 세기. 읽는 사람이 세는 범위의 표시만 지운다.
- `GET …/members/{participantId}/contact` → `{ "phone": "010-…" }`(없으면 `null`). 온 것으로 표시한 사람은 `404`. 참가자가 읽으면 `privacy_logs`에 `CONTACT_VIEW`·`PARTICIPANT_HEADCOUNT`, 운영자는 `PARTICIPANT_CONTACT_READ`가 필요하고 audit `APPLICANT_CONTACTS_VIEWED`를 남긴다. 번호가 `null`이면 기록하지 않는다.
- `GET /api/v1/operator/events/{eventId}/headcounts/rides` → 공개한 차마다 `[{ "rideId": "…", "present": 38, "total": 40 }]`.
- `PUT /api/v1/operator/events/{eventId}/rides/{rideId}/lead` `{ "participantId": "…" }` 또는 `null` → `{ "rideId", "participantId" }`. `RIDE_WRITE`. 지금 그 차에 배정된 사람이 아니면 `409 CONFLICT`. 배정판 버전을 올리지 않고 공개도 필요 없다. 배정판의 `leadParticipantId`는 담당이 그 차에 있는 동안만 값이 있다.
- 마지막 표시에서 6시간이 지나면 비어 있는 것으로 읽고, 다음 표시부터 새로 센다.
- 종료·보관한 행사에서 쓰기는 `409 EVENT_ENDED`·`EVENT_ARCHIVED`다.

시험은 `HeadcountHttpIT`에 있다.

### 신청을 자차로 고칠 때 (DEC-169)

신청 수정(참가자 본인, 운영자, 다시 신청해 고치기)에서 `TRANSPORT_IN` 답이 자차(`opt_car`)로 바뀌면 같은 트랜잭션에서 작업본의 갈 때·올 때 차량 배정을 지우고 `boardVersion`을 올린다. 전부터 자차였던 사람과 다른 이동 수단으로 바꾼 사람의 배정은 그대로다. 항공편은 남는다. 공개본은 다음 공개까지 그대로다. 답을 되돌려도 차량은 돌아오지 않는다.

### 시험 조건 (`RideHttpIT`)

1. 차량을 만들고 고치고 지우며, 지우면 탄 사람이 미배정이 되고 이력이 남는다.
2. `wantsRide`는 `opt_group`·`opt_ride`와 질문 없는 행사에서 참이다. 미배정 수는 그 사람만 센다.
3. 배정·이동·빼기가 한 트랜잭션이고, `fromRideId`가 다르면 아무것도 저장하지 않는다.
4. 정원을 넘는 배정은 `409`이고 아무것도 저장하지 않는다. 한 요청 안의 맞바꾸기는 되고, 탄 사람보다 정원을 낮추면 경고로 돌아온다.
5. 미배정이 있으면 확인을 받고, 같은 내용은 `ALREADY_PUBLISHED`다.
6. 공개가 `updates.rides`를 올리고 `features.rides`를 나타나게 하며 알림을 만든다. 공개 전에는 `features.rides` 키가 없다. 운행 메모는 참가자 응답에 없다.
7. 참가자는 체크인 전에 내 차량을 본다.
8. `RIDE_WRITE`가 없으면 쓰기가 `403`이다.
9. 신청을 취소하면 배정 행이 빠지고, 표·CSV는 공개본 기준이며 공개 전 CSV에는 `차량` 열이 없다.
10. 항공편 구간(DEC-134): 갈 때·올 때 항공편을 만들고(정원 500, 차량은 도착 값 `400`), 구간마다 한 사람을 배정하며, 기본 구간 판은 그대로고, 공개 수는 구간 합이며, 참가자 `myRides`에 차량·항공편이 구간 순서로 나온다.
11. 이동 수단을 자차로 고치면 차량에서 빠지고 이력이 남는다. 항공편, 전부터 자차인데 태운 사람, 카풀로 바꾼 사람은 그대로다(DEC-169).
12. 카풀 희망자를 운전자 차에 자리만큼 태우고, 운전자가 그만두면 차가 사라지고 탄 사람이 미배정이 된다. 저장한 공개본·차량 행·알림에 운전자 이름이 없다(DEC-170).

## 질문

> 컨트롤러 `event/question/QuestionController`·`ParticipantQuestionController`, 서비스 `QuestionService`·`ParticipantQuestionService`, 스키마 `V88__participant_questions.sql`. 정책은 [DEC-157](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면 `/events/{eventId}/questions`, 참가자는 공지 탭 안 `/participate/{eventId}/notices/questions`.

행사 기능 `questions`(질문)다. 기존 행사와 새 행사 모두 꺼진 채이고 OWNER가 [행사 기능](#행사-기능)에서 켠다. 운영자 경로는 기능이 꺼져 있어도 막지 않는다(DEC-120 §3). 참가자 경로는 꺼져 있으면 `404 RESOURCE_NOT_FOUND`이고, 참가자 홈 `features.questions`는 켜져 있을 때만 `true`로 있다.

| 동작 | 권한 |
|---|---|
| 질문·자주 묻는 질문 조회, 답하기, 자주 묻는 질문 쓰기·고치기·내리기 | 유효한 `PARTICIPANT_READ` |

판정 순서는 행사 없음·멤버 아님 → 권한(`403 FORBIDDEN`) → 형식(`400 VALIDATION_FAILED`) → 행사 상태(쓰기는 `ARCHIVED`에서 `409 EVENT_ARCHIVED`) → 대상(`404`)이다. 새 ErrorCode는 없다. audit detail은 id뿐이고 글은 남기지 않는다.

### `GET /api/v1/operator/events/{eventId}/questions`

`200 { "questions": [ { "questionId", "participantId", "name", "cohort", "body", "answer", "askedAt", "answeredAt", "answeredByName", "faqId", "mayDraft" } ], "faqs": [ { "faqId", "question", "answer", "updatedAt" } ] }`

- `questions`는 새 것부터. 답이 없으면 `answer`·`answeredAt`·`answeredByName`이 `null`이다. `cohort`는 지금 `SUBMITTED` 신청의 기수 답이다.
- `faqs`는 만든 순서다.
- `mayDraft`가 `true`면 화면이 "AI로 답변 쓰기"를 보인다. 서버에 AI 키가 있고, 한국 날짜로 2027-01-07이 되었고, 질문에 건강 낱말이 없을 때다.

### `PUT /api/v1/operator/events/{eventId}/questions/{questionId}/answer`

`{ "answer": "수건은 숙소에 있어요.", "faq": { "question": "수건 챙겨야 하나요?" } }` → `200 { "question": {…}, "faq": {…} | null }`

- `answer` 1–1000자(필수), `faq`는 없거나 `null`이거나 `{ question }`(1–200자, 필드 `faq.question`).
- `faq`가 있으면 그 질문이 만든 자주 묻는 질문을 고치고, 없으면 새로 만든다. `faq`를 빼도 이미 만든 자주 묻는 질문은 그대로다.
- 첫 답이면 그 참가자에게 알림 `QUESTION_ANSWERED`(대상 `QUESTION`, 질문 id, 휴대폰 알림)를 보낸다. 고칠 때는 보내지 않는다. audit `QUESTION_ANSWERED`, 자주 묻는 질문을 만들거나 고치면 `FAQ_SAVED`.

### `POST /api/v1/operator/events/{eventId}/questions/{questionId}/answer-draft`

"AI로 답변 쓰기"([DEC-188](../../docs/product/PRODUCT_DECISIONS.md)). 본문은 없고 CSRF가 필요하다. 서비스 `AnswerDrafts`. 저장·알림·audit은 없다.

`200 { "answer": "네, 수건은 챙겨 오셔야 해요." | null, "sources": [ { "type": "NOTICE", "title": "준비물 안내", "text": "수건, 세면도구" } ] }`

- `type`은 `EVENT`(날짜·장소)·`NOTICE`·`SCHEDULE`·`FAQ`다. 근거에서 답을 찾지 못하면 `answer`는 `null`, `sources`는 `[]`다. 모델이 준 근거 번호가 하나도 맞지 않아도 같다.
- 근거는 참가자 모두가 앱에서 읽는 것뿐이다: 행사 날짜·장소, 게시한 공지 중 `ALL`이 든 것(20개, 하나 1,000자, 모두 8,000자), 마지막 공개본의 `ALL` 일정(80개), 자주 묻는 질문(30개). 조장·운영진·골라 보낸 공지와 공개하지 않은 일정은 쓰지 않는다. 근거가 하나도 없으면 모델을 부르지 않는다.
- 보내는 질문: 명단의 이름은 `[이름]`, 10자리 이상 번호는 `[번호]`, 전화·이메일은 `[연락처1]`로 바꾼다. 질문한 사람은 보내지 않는다. 공지 속 연락처도 바꿔 보내고, 답에 있으면 서버가 되돌린다.
- 2027-01-07(한국 날짜)부터 저절로 켜진다. 처리방침에 7일 먼저 알리려고 둔 날이다(`QuestionService.DRAFTS_FROM`).
- 판정 순서: 키 없음·시작 전 `404` → 답하기와 같은 `404`·`403`·`409 EVENT_ARCHIVED` → 질문 없음·건강 낱말이 있는 질문 `404` → `429 AI_CREDITS_EXHAUSTED`·`AI_DAILY_LIMIT` → `502 AI_FAILED`.
- 하루 상한·크레딧은 공지 다듬기와 같은 설정이고 기능 이름 `ANSWER_DRAFT`로 따로 센다. 로그에는 행사 id·모델·근거 수·토큰 수·걸린 시간만 남는다.

### `POST /api/v1/operator/events/{eventId}/faqs`, `PUT …/faqs/{faqId}`, `DELETE …/faqs/{faqId}`

`{ "question": "버스는 몇 시예요?", "answer": "8시에 출발해요." }` → `200 { faq }`. 둘 다 필수(질문 1–200자, 답 1–1000자). 같은 값이면 저장하지 않는다. `DELETE`는 `204`이고, 그 자주 묻는 질문을 만든 질문은 답한 채로 남는다(`faqId`가 `null`). audit `FAQ_SAVED`·`FAQ_DELETED`.

### `GET /api/v1/participant/questions`

참가자 세션(가족은 `?participantId=`). `Cache-Control: no-store`. `200 { "mine": [ { "questionId", "body", "answer", "askedAt", "answeredAt" } ], "faqs": [ … ] }`. 다른 참가자의 질문은 없다.

### `POST /api/v1/participant/questions`

CSRF. `{ "body": "수건 챙겨야 하나요?" }` → `200 { mine의 항목 }`.

- `body` 1–1000자. 답을 기다리는 질문이 이미 20개면 `400`(필드 `body`).
- 지금 `SUBMITTED`나 `WAITING`(정원 대기) 신청이 없으면 `403 FORBIDDEN`, `ARCHIVED`면 `409 EVENT_ARCHIVED`.
- `PARTICIPANT_READ`가 있는 운영자에게 알림 `QUESTION_ASKED`(대상 `QUESTIONS`, id 없음, 본문 없음)를 보낸다. 안 읽은 줄에 합쳐져 숫자만 오른다. 알림 설정 주제는 `QUESTION`이다.

### 시험 조건

1. 질문은 쓴 사람과 운영자만 본다. `PARTICIPANT_READ`가 없는 STAFF는 `403`이고 알림도 없다.
2. 빈 글·1000자 넘음·답 기다리는 질문 20개·`ARCHIVED`는 막는다.
3. 기능을 끄면 참가자 경로는 `404`, 홈 `features`에 `questions`가 없다.
4. 첫 답만 참가자에게 알린다. 자주 묻는 질문은 한 번 만들고 다음 답에서 고친다. 다른 참가자는 이름 없이 읽는다.
5. 자주 묻는 질문을 쓰고 고치고 내린다.
6. 정원 대기 중인 사람도 묻고, 답 알림을 받는다.
7. 참가자 삭제는 그 사람의 질문을 지우고 자주 묻는 질문은 남긴다.
8. 초안은 참가자 모두에게 공개된 것만 근거로 쓰고, 근거가 없으면 내지 않는다. 이름·연락처·건강 질문은 나가지 않는다.

## 회비

> [#1228](https://github.com/BeomhyunPark/SCENE/issues/1228)(상위 #1223). 컨트롤러 `event/fee/FeeController`·`ParticipantFeeController`, 서비스 `FeeService`·`ParticipantFeeService`, 스키마 `V67__event_fees.sql`. 정책은 [DEC-132](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면 `/events/{eventId}/fees`, 참가자는 홈 "회비" 카드.

행사 기능 `fees`(회비)다. 기존 행사와 새 행사 모두 꺼진 채이고 OWNER가 [행사 기능](#행사-기능)에서 켠다. 운영자 경로는 기능이 꺼져 있어도 막지 않는다(DEC-120 §3, 끄면 숨기기만). 참가자 경로는 꺼져 있으면 `OFF`다.

금액은 원 단위 정수(0–100,000,000)다. 대상은 지금 `SUBMITTED` 신청이 있는 참가자다. 신청을 취소한 사람은 목록·합계에서 빠지고, 되돌리면 그 사람의 확인 행이 그대로 돌아온다.

| 동작 | 권한 |
|---|---|
| 목록·설정 조회 | 유효한 `FINANCE_READ` |
| 설정 저장, 사람별 입금 확인·금액·메모 | 유효한 `FINANCE_WRITE` |

`FINANCE_READ`·`FINANCE_WRITE`는 `OWNER`와 `MANAGER`가 기본으로 갖고 `STAFF`는 사람별 `GRANT`로만 받는다. 행사 역할이 없는 공간 `OWNER`·`ADMIN`도 `403 FORBIDDEN`이다(다른 기능의 "활성 공간 OWNER·ADMIN 조회"와 다르다). 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 형식(`400 VALIDATION_FAILED`) → 행사 상태 → 대상(`404`) → 버전(`409 CONCURRENT_MODIFICATION`, `version`)이다. 쓰기는 `ARCHIVED`에서 `409 EVENT_ARCHIVED`이고, `ENDED`는 막지 않는다(늦은 입금 확인). 새 ErrorCode는 없다.

### `GET /api/v1/operator/events/{eventId}/fees`

`200`

```json
{
  "settings": { "amount": 150000, "guide": "국민은행 123456-01-234567 예금주 사랑의교회", "dueDate": "2027-02-15", "version": 3 },
  "people": [
    {
      "participantId": "…", "applicationId": "…", "name": "김하나", "cohort": "94",
      "amount": 100000, "customAmount": 100000,
      "paid": true, "paidAt": "2027-01-10T03:00:00Z", "confirmedByName": "박운영",
      "memo": "형제 할인", "version": 2
    }
  ]
}
```

- `settings`는 저장 전이면 `{ "amount": null, "guide": null, "dueDate": null, "version": 0 }`이다.
- `people`은 `SUBMITTED` 신청이 있는 참가자를 이름(`COLLATE "C"`) 순으로. `applicationId`는 지금 신청, `cohort`는 신청서 기수 답(없으면 `null`)이다.
- `amount`는 그 사람이 낼 금액이다: `customAmount`가 있으면 그것, 없으면 행사 금액(없으면 `null`). `version` 0은 아직 그 사람의 행이 없다는 뜻이다.
- `paidAt`·`confirmedByName`은 `paid`일 때만 있다. 전화·답 값은 없다. 합계(확인 n/m명, 받은 금액, 남은 금액)는 화면이 `people`로 센다: 받은 금액은 `paid`인 사람의 `amount` 합이다.

### `PUT /api/v1/operator/events/{eventId}/fees/settings`

`{ "amount": 150000, "guide": "국민은행 …", "dueDate": "2027-02-15", "expectedVersion": 0 }` → `200 { settings 객체 }`.

- 세 값을 모두 바꾼다. 빠진 키·`null`·빈 글자는 비운다. `guide`는 앞뒤 공백을 지운다.
- 형식(`400`, 필드): `amount` 0–100,000,000 정수, `guide` 0–300자, `dueDate` 있는 날짜 `YYYY-MM-DD`, `expectedVersion` 0 이상 정수(필수). 본문이 객체가 아니면 필드 `expectedVersion`이다.
- `expectedVersion`이 지금 `version`(저장 전 0)과 다르면 `409 CONCURRENT_MODIFICATION`(`version`).
- 같은 값이면 저장하지 않고 지금 설정을 돌려준다. 바뀌면 `version`이 1 오르고 audit `FEE_SETTINGS_UPDATED`(`{"fields":["amount",…],"version":N}`, 값 없음)를 남긴다. 금액이 생기거나 없어지면 같은 트랜잭션에서 참가자 피드 `home`을 올린다(`features.fees`가 따라 바뀐다).

### `PATCH /api/v1/operator/events/{eventId}/fees/people/{participantId}`

`{ "expectedVersion": 0, "paid": true, "customAmount": 100000, "memo": "형제 할인" }` → `200 { people의 사람 객체 }`.

- 넣지 않은 키는 그대로다. `customAmount: null`은 행사 금액으로 돌아가고 `memo: null`·빈 글자는 메모를 비운다.
- 형식(`400`, 필드): `paid` 불리언, `customAmount` 0–100,000,000 정수, `memo` 0–100자, `expectedVersion` 0 이상 정수(필수).
- 지금 `SUBMITTED` 신청이 없는 참가자(취소·다른 행사·없음)는 `404 RESOURCE_NOT_FOUND`다.
- `expectedVersion`이 그 사람의 `version`(행이 없으면 0)과 다르면 `409 CONCURRENT_MODIFICATION`(`version`).
- 같은 값이면 저장하지 않는다. `paid`를 `true`로 바꾸면 `paidAt`은 지금, 확인한 사람은 요청자다. `false`로 바꾸면 둘 다 비운다. 금액·메모만 바꾸면 확인 시각·확인한 사람은 그대로다.
- audit: `paid`가 바뀌면 `FEE_CONFIRMED` 또는 `FEE_UNCONFIRMED`, `customAmount`가 바뀌면 `FEE_AMOUNT_CHANGED`. detail은 `{"participantId","version"}`뿐이고 금액·메모는 없다. 메모만 바꾸면 audit이 없다.

### `GET /api/v1/participant/fee`

참가자 세션. `Cache-Control: no-store`. 행사 상태로 막지 않는다. audit 없음.

```json
{ "status": "UNPAID", "amount": 150000, "guide": "국민은행 123456-01-234567 예금주 사랑의교회", "dueDate": "2027-02-15", "paidAt": null }
```

- `status`: `OFF`(기능이 꺼졌거나 금액이 없음), `NOT_ELIGIBLE`(`SUBMITTED` 신청 없음), `UNPAID`, `PAID`. 앞의 둘은 다른 값이 모두 `null`이다.
- `amount`는 운영자가 그 사람의 금액을 정했으면 그 금액이다. `paidAt`은 `PAID`일 때만. 메모·확인한 운영자·다른 사람은 없다.

### 갱신 값

참가자 홈 `features.fees`는 기능이 켜져 있고 금액이 정해졌을 때만 `true`로 **나타나고**, 그 밖에는 키가 없다(꺼진 행사의 응답은 전과 같다). `updates.fee`(참가자 범위)는 설정 `version` + 그 사람의 확인 행 `version`이고, 설정이 없으면 키가 없다. 화면은 값이 바뀌면 `/participant/fee`를 다시 읽는다. 알림은 만들지 않는다.

### 표·CSV·기록·복제

- [신청자 CSV](#post-apiv1operatoreventseventidapplicationsexport): 회비가 켜져 있고 내려받는 사람에게 `FINANCE_READ`가 있으면 마지막 열로 `회비 확인`(`확인` 또는 빈칸)이 붙는다. 그 밖에는 열 구성이 전과 같다. 참가 현황 표에는 회비 열이 없다.
- [변경 기록](#변경-기록): `FEE_CONFIRMED`·`FEE_UNCONFIRMED`가 `APPLICATION` 묶음에 `participant`와 함께 나온다. 읽는 사람에게 `FINANCE_READ`가 없으면 이 줄은 빠진다.
- [복제](#post-apiv1operatoreventseventidcopies)는 기능 켬과 `guide`만 가져온다(금액·마감은 `null`, `version` 1). 날짜 옮기기는 마감을 옮기지 않는다.
- [개인정보 삭제](#참가자-개인정보-삭제)는 `event_fee_payments`를 지우고 `event_fee_settings`는 남긴다. 휴지통 영구 삭제는 둘 다 지운다.

### 시험 조건 (`FeeHttpIT`)

1. 설정이 저장되고 `version`이 오르며, 형식·버전 오류가 맞고, 같은 값은 저장도 audit도 없다. 빠진 키는 비운다.
2. 목록은 `SUBMITTED` 신청이 있는 사람만 이름 순으로 담고, 취소한 사람은 빠진다.
3. 입금 확인·취소가 확인한 사람·시각과 audit·변경 기록을 남기고, 사람별 금액·메모가 저장되며 메모 수정은 확인 시각을 바꾸지 않는다. `ENDED`는 쓸 수 있고 `ARCHIVED`는 `409 EVENT_ARCHIVED`다.
4. `FINANCE_READ`·`FINANCE_WRITE`가 없으면 `403`이다. STAFF는 `GRANT`로 받고, 행사 역할 없는 공간 ADMIN은 `403`, `FINANCE_READ`를 `REVOKE`한 MANAGER의 변경 기록에는 회비 줄이 없다.
5. 참가자는 꺼졌거나 금액이 없으면 `OFF`이고 `features.fees`가 없다. 켜고 금액을 정하면 내 금액·입금 안내·상태가 보이고, 확인하면 `updates.fee`가 바뀐다.
6. CSV의 `회비 확인` 열은 기능이 켜져 있고 `FINANCE_READ`가 있을 때만 있다.

## 지출

> [#1422](https://github.com/BeomhyunPark/SCENE/issues/1422). 컨트롤러 `event/expense/ExpenseController`, 서비스 `ExpenseService`, 스키마 `V90__event_expenses.sql`. 정책은 [DEC-159](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면 `/events/{eventId}/expenses`. 참가자 경로는 없다.

행사 기능 `expenses`(지출)다. 기존 행사와 새 행사 모두 꺼진 채이고 OWNER가 [행사 기능](#행사-기능)에서 켠다. 권한과 판정 순서는 [회비](#회비)와 같다: 조회는 `FINANCE_READ`, 영수증 올리기·고치기·지우기·예산과 들어온 돈 저장은 `FINANCE_WRITE`. 쓰기는 `ARCHIVED`에서 `409 EVENT_ARCHIVED`다. 행사 하나에 2,000건까지(`400 VALIDATION_FAILED`, `field: items`).

### `GET /api/v1/operator/events/{eventId}/expenses`

`200`

```json
{
  "settings": { "budget": 6000000, "incomes": [{ "label": "교회 지원", "amount": 1000000 }], "version": 2 },
  "items": [
    {
      "id": "…", "clientId": "…", "spentOn": "2027-02-26", "store": "하나로마트", "amount": 284300,
      "category": "식비", "payer": "김하은", "repaid": false, "memo": null,
      "needsCheck": true, "hasPhoto": true, "version": 1, "createdAt": "2027-02-26T03:10:00Z"
    }
  ],
  "fee": { "paidCount": 86, "received": 5160000 },
  "categories": ["식비", "간식", "교통", "숙소", "물품", "인쇄", "기타"],
  "aiAvailable": true
}
```

- `items`는 쓴 날 최근 순(아직 날짜 없는 행 먼저), 같은 날은 최근에 올린 것 먼저다. `payer`가 `null`이면 행사 돈으로 낸 것, 이름이 있으면 그 사람이 먼저 내서 돌려줄 돈이다.
- `needsCheck`는 AI가 확신하지 못했거나 못 읽은 행이다. 사람이 한 번 고치면 `false`다.
- `fee`는 회비에서 입금 확인된 사람 수와 금액이다(회비 기능을 꺼도 값은 온다. 화면과 정산표는 회비가 켜졌을 때만 쓴다).

### `POST /api/v1/operator/events/{eventId}/expenses`

```json
{ "clientId": "…", "image": { "mediaType": "image/jpeg", "data": "<base64>" } }
```

또는 사진 없이 `spentOn`·`store`·`amount`·`category`·`payer`·`memo`를 직접 보낸다. `clientId`는 기기가 만든 UUID이고, 같은 `clientId`가 다시 오면 새로 만들지 않고 그 행을 `200`으로 돌려준다(약한 연결에서 다시 보내기). 사진은 jpeg·png·webp, 3MB까지이고(화면은 긴 변 1,568px JPEG로 줄여 보낸다) 서버에 저장한다. 저장한 뒤 AI(`RECEIPT_READ`, 행사 하루 제한을 따른다)가 날짜·가게·합계·분류를 읽어 채운다. AI가 없거나 제한을 넘었거나 실패해도 행은 남고 오늘 날짜에 `needsCheck: true`다. nginx는 이 경로만 본문 5MB, 응답 95초까지 기다린다.

### `PATCH /api/v1/operator/events/{eventId}/expenses/{expenseId}`

보낸 칸만 바꾼다: `spentOn`, `store`(60자), `amount`(0–1,000,000,000), `category`(20자), `payer`(30자, `null`은 행사 돈), `repaid`(`payer`가 있을 때만), `memo`(100자). `expectedVersion` 필수, 어긋나면 `409 CONCURRENT_MODIFICATION`(`version`). 고치면 `needsCheck`가 풀린다.

### `DELETE /api/v1/operator/events/{eventId}/expenses/{expenseId}`

`204`. 사진도 함께 지운다.

### `PUT /api/v1/operator/events/{eventId}/expenses/settings`

`{ "budget": 6000000, "incomes": [{ "label": "교회 지원", "amount": 1000000 }], "expectedVersion": 1 }`. 들어온 돈은 10줄까지. `200`은 `settings`.

### 사진과 파일

- `GET …/expenses/{expenseId}/photo`: 저장한 사진 그대로(`Cache-Control: private, max-age=86400`). 사진이 없으면 `404`.
- `GET …/expenses/export`: `정산표.xlsx`. "정산표" 시트(들어온 돈: 회비 기능이 켜졌을 때 회비, 직접 더한 돈 / 나간 돈: 분류별 / 남은 돈 / 돌려줄 돈: 사람별)와 "지출" 시트(한 건 한 줄).
- `GET …/expenses/photos`: `영수증.zip`. 이름은 `2027-02-26_284300원_하나로마트.jpg`.

사진(`event_expense_photos`)은 참가자 개인정보 자동 삭제(DEC-153) 때 함께 지운다. 금액·가게 표는 남는다. 행사를 영구 삭제하면 모두 지운다.

## 비상 연락

> 컨트롤러 `event/emergency/EmergencyContactController`, 서비스 `EmergencyContactService`, 스키마 `V91__event_emergency_contacts.sql`. 정책은 [DEC-160](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면은 행사 설정의 "비상 연락", 참가자는 홈 맨 아래 "비상 연락" 카드.

운영자가 담당자, 숙소, 가까운 병원, 현지 긴급 번호처럼 급할 때 걸 곳을 한 줄씩 넣는다. 서버는 아무것도 찾거나 채우지 않는다. 기능 켜기가 없다: 줄이 하나라도 있으면 참가자 홈에 카드가 생긴다.

| 동작 | 권한 |
|---|---|
| 조회 | `EVENT_READ` |
| 저장 | 유효한 `EVENT_UPDATE` |

판정 순서는 행사 없음·멤버 아님 → 권한(`403 FORBIDDEN`) → 형식(`400 VALIDATION_FAILED`) → 행사 상태(`ARCHIVED`면 `409 EVENT_ARCHIVED`)다. `ENDED`는 막지 않는다. 새 ErrorCode는 없다.

### `GET /api/v1/operator/events/{eventId}/emergency-contacts`

`200 { "contacts": [{ "name": "숙소 한화리조트 산정호수", "phone": "031-534-5500", "address": "경기 포천시 영북면 산정호수로 411번길" }] }`. 없으면 `contacts`가 빈 배열이다.

### `PUT /api/v1/operator/events/{eventId}/emergency-contacts`

`{ "contacts": [{ "name": "…", "phone": "…", "address": "…" }] }` → `200 { GET과 같은 객체 }`.

- 모든 줄을 보낸 순서대로 바꾼다. 빈 배열은 모두 지운다.
- 값은 앞뒤 공백을 지우고 공백 여러 개를 하나로 줄인다. 빠진 키·`null`·빈 글자는 없음이다.
- 형식(`400`, 필드): 본문이 객체가 아니거나 `contacts`가 배열이 아니거나 21줄 이상이면 `contacts`. `name` 필수 1–60자. `phone`·`address` 중 하나는 있어야 하고 둘 다 없으면 `phone`. `phone`은 30자까지, 숫자로 시작하고(앞에 `+` 하나는 됨) 숫자·공백·`-`·`.`·괄호만. `address` 200자까지.
- 같은 줄이면 저장하지 않는다. 바뀌면 audit `EMERGENCY_CONTACTS_UPDATED`(`{"count":N}`, 이름·전화·주소 없음)를 남기고 같은 트랜잭션에서 참가자 피드 `home`을 올린다.
- 참가자 정보 삭제(DEC-113, 보관 기간 자동 삭제 포함)와 행사 영구 삭제 때 함께 지운다. 행사 복사는 옮기지 않는다.

### 시험 조건

1. 저장은 순서대로 바꾸고 다듬으며, audit은 줄 수만 남기고, 같은 줄은 저장하지 않는다.
2. 이름이 없거나, 전화·주소가 다 없거나, 전화 모양이 아니거나, 너무 길거나 많으면 `400`(필드).
3. `STAFF`는 조회만 되고 저장은 `403`. `ARCHIVED`는 `409 EVENT_ARCHIVED`.
4. 참가자 홈 `emergencyContacts`가 줄을 싣고 저장 때 `home`이 오른다. `ENDED`이거나 마지막 날이 지나면 빈 배열이다.

## 링크 미리보기와 포스터

> 컨트롤러 `event/sharecard/ShareCardController`, 서비스 `ShareCardService`, 스키마 `V96__event_posters.sql`. 정책은 [DEC-174](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면은 주소·QR 창의 "링크 미리보기", 참가자는 신청 첫 화면의 포스터.

행사 주소를 메신저에 올리면 뜨는 카드다. 제목은 행사 이름, 설명은 날짜와 장소(신청 화면과 같은 표기), 사진은 포스터이고 포스터가 없으면 SCENE 기본 사진이다.

| 동작 | 권한 |
|---|---|
| 조회 | `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`(참가 주소 조회와 같음) |
| 포스터 넣기·빼기 | 유효한 `EVENT_UPDATE` |

판정 순서는 행사 없음·멤버 아님 → 권한(`403 FORBIDDEN`) → 형식(`400 VALIDATION_FAILED`) → 행사 상태(`ARCHIVED`면 `409 EVENT_ARCHIVED`)다. 새 ErrorCode는 없다.

### `GET /api/v1/operator/events/{eventId}/share-card`

`200 { "title": "2027 청년부 겨울 수련회", "description": "2월 25일 (목) – 27일 (토) · 원주 숲속수련원", "posterId": "…", "canEdit": true }`. 날짜와 장소가 다 없으면 `description`은 `null`, 포스터가 없으면 `posterId`는 `null`. `canEdit`은 지금 포스터를 바꿀 수 있는지다.

### `PUT /api/v1/operator/events/{eventId}/share-card/poster`

`{ "poster": "<base64>", "card": "<base64>" }` → `200 { GET과 같은 객체 }`. 둘 다 JPEG이고 `poster`는 2.5 MB, `card`는 0.8 MB까지다. 두 사진은 운영자 기기에서 만든다: `poster`는 긴 변 1,600px, `card`는 1200×600(카카오톡이 가운데를 잘라 쓰므로 세로 포스터를 통째로 가운데 놓은 것). 저장할 때마다 `posterId`가 새로 생긴다. 메신저와 브라우저가 옛 사진을 붙들고 있어도 새 주소라 새 사진을 받는다. audit `EVENT_POSTER_SAVED`.

### `DELETE /api/v1/operator/events/{eventId}/share-card/poster`

`200 { GET과 같은 객체 }`. 포스터가 없어도 `200`이다. 있었으면 audit `EVENT_POSTER_REMOVED`.

### 공개 읽기

- `GET /api/v1/public/posters/{posterId}/poster.jpg`, `…/card.jpg`: 저장한 JPEG(`Cache-Control: public, max-age=86400`). 바뀌거나 지운 포스터, 휴지통에 있는 행사는 `404`.
- `GET /api/v1/public/link-preview/e/{code}`, `…/apply/{eventId}/**`, `…/participate/{eventId}/**`: `og:` 태그만 든 작은 HTML. 사람이 여는 주소가 아니다. nginx가 `/e/`·`/apply/`·`/participate/`로 온 메신저의 링크 읽는 프로그램(User-Agent `kakaotalk-scrap`, `facebookexternalhit` 등)을 여기로 보내고, 이 요청이 실패하면 `index.html`(SCENE 기본 카드)로 답한다. 신청이 닫혀 있어도 카드는 나온다. 틀린 코드는 참가 주소의 틀린 횟수에 함께 센다.
- 공개 신청서의 `event.posterId`: 신청 첫 화면이 쓴다.

포스터는 참가자 정보가 아니라서 참가자 정보 삭제 때 남고, 행사 영구 삭제 때 지운다. 행사 복사는 옮기지 않는다(지난 날짜가 적혀 있다).

### 시험 조건

1. 카드는 이름·날짜·장소를 싣고, 포스터는 넣을 때마다 새 id가 되고, 빼면 기본 사진으로 돌아간다. 공개 신청서의 `posterId`가 따라간다.
2. `STAFF`는 조회만 된다. JPEG이 아니거나 너무 크면 `400`(필드). `ARCHIVED`는 `409`.
3. 세 주소의 미리보기가 그 행사의 카드를 싣는다. 모르는 코드·행사와 휴지통 행사는 `404`.

## 참석 확인

> 컨트롤러 `event/attendancecheck/AttendanceCheckController`·`ParticipantAttendanceCheckController`, 서비스 `AttendanceCheckService`, 스키마 `V99__attendance_check.sql`. 정책은 [DEC-180](../../docs/product/PRODUCT_DECISIONS.md)이다. 운영자 화면은 참가 현황, 참가자는 홈의 "참석 확인" 카드.

행사 일주일 전쯤 신청자에게 신청 내용에 변경이 있는지 한 번 더 묻는다. 행사마다 한 번 시작하고, 기능 켜기는 없다.

**묻는 사람:** 지금 신청이 `SUBMITTED`이고 처음 신청한 때가 시작보다 앞선 참가자. 자리를 기다리는 사람(`WAITING`), 취소한 사람, 시작한 뒤 새로 신청한 사람은 묻지 않는다. 기다리다 자리를 받으면 그때부터 묻는 사람에 들어간다.

| 상태 | 화면 말 | 뜻 |
|---|---|---|
| `SAME` | 변경 없음 | 변경 없음을 눌렀다 |
| `EDITED` | 수정 완료 | 시작한 뒤 본인이 신청을 고쳤다(버튼을 안 눌러도), 또는 변경 있음을 누른 뒤 운영자가 고쳐 줬다 |
| `CHANGING` | 수정 전 | 변경 있음을 눌렀고 아직 고치지 않았다 |
| `NONE` | 답변 대기 | 답이 없다 |

저장하는 것은 누른 버튼뿐이고, 고쳤는지는 읽을 때마다 신청 revision으로 판정한다.

**마감일까지 신청이 열린다.** `closesOn` 하루가 끝날 때(행사 시간대)까지는 신청서의 `acceptingEdits`가 꺼져 있어도 신청 고치기, 같은 사람의 다시 제출, 본인 취소가 된다. 끝났거나(`ENDED`·`ARCHIVED`) 종료일이 지난 행사는 열리지 않는다. 마감 뒤에는 `acceptingEdits`대로 돌아간다. `GET /participant/application`의 `acceptingEdits`가 이 판정을 싣는다.

| 동작 | 권한 |
|---|---|
| 운영자 조회 | `PARTICIPANT_READ` |
| 시작·마감일 바꾸기·다시 알리기 | 유효한 `PARTICIPANT_WRITE` |
| 참가자 조회·답 | 참가자 세션(가족은 `?participantId=`) |

### `GET /api/v1/operator/events/{eventId}/attendance-check`

`200 { "closesOn": "2027-02-21", "states": { "<participantId>": "SAME" } }`. `states`에는 묻는 사람만 있다. 시작하기 전이면 `closesOn`은 `null`, `states`는 빈 객체다.

### `PUT /api/v1/operator/events/{eventId}/attendance-check`

`{ "closesOn": "2027-02-21" }` → `200 { GET과 같은 객체 }`.

- 처음이면 시작한다: 묻는 사람 모두에게 알림 `ATTENDANCE_CHECK`(대상 `EVENT`, 휴대폰 알림)를 보내고 audit `ATTENDANCE_CHECK_STARTED`를 남긴다.
- 이미 시작했으면 마감일만 바꾼다. 알림은 없고 audit은 `ATTENDANCE_CHECK_CLOSES_ON_CHANGED`다. 같은 날이면 저장하지 않는다.
- `closesOn`은 오늘(행사 시간대)부터 시작일 전날까지다. 아니거나 시작일이 없으면 `400 VALIDATION_FAILED`(`closesOn`).
- `ENDED`는 `409 EDITS_CLOSED`, `ARCHIVED`는 `409 EVENT_ARCHIVED`. 저장하면 참가자 피드 `home`이 오른다.

### `POST /api/v1/operator/events/{eventId}/attendance-check/remind`

`204`. `NONE`인 사람에게만 `ATTENDANCE_CHECK`를 다시 보낸다. 읽지 않은 알림이 있으면 그 줄에 합쳐지고 휴대폰 알림은 다시 간다. audit `ATTENDANCE_CHECK_REMINDED`(`{"count":N}`). 시작하기 전이면 `404 RESOURCE_NOT_FOUND`, 마감 뒤면 `409 EDITS_CLOSED`.

### `GET /api/v1/participant/attendance-check`

`200 { "closesOn": "2027-02-21", "state": "NONE" }`. 지금 묻지 않는 사람이거나, 시작 전이거나, 마감 뒤면 둘 다 `null`이다.

### `PUT /api/v1/participant/attendance-check`

`{ "changed": false }`(변경 없음) 또는 `{ "changed": true }`(변경 있음) → `200 { GET과 같은 객체 }`. 마지막에 누른 것이 남는다. 묻지 않을 때는 `409 EDITS_CLOSED`.

참가자 정보 삭제(DEC-113)와 참가자 한 명 삭제는 답을 함께 지운다. 행사 복사는 옮기지 않는다.

### 시험 조건

1. 시작하면 `SUBMITTED`인 사람에게만 한 번 알린다. 대기자와 시작한 뒤 신청한 사람은 묻지 않는다. 마감일을 바꿀 때는 알리지 않는다.
2. 답과 신청 revision이 네 상태를 만든다. 운영자의 수정은 변경 있음을 누른 사람만 `EDITED`로 만든다.
3. 다시 알리기는 `NONE`에게만 간다. 시작 전 `404`, 마감 뒤 `409`.
4. `acceptingEdits`가 꺼져 있어도 마감일까지 고치기·취소가 되고, 마감 뒤에는 막힌다.
5. `closesOn` 범위, `STAFF` `403`, `ENDED`·`ARCHIVED` `409`.
6. 참가자를 삭제하면 답도 지워진다.

## 일정표

> [#435](https://github.com/BeomhyunPark/SCENE/issues/435)(로드맵 C2·C3)에서 서버에 열었다. 컨트롤러 `event/schedule/ScheduleController`·`ParticipantScheduleController`, 스키마 `V23__schedule.sql`. 정책은 [DEC-081](../../docs/product/PRODUCT_DECISIONS.md)과 그 Follow-up(2026-11-20, #435)이다. 화면 규칙(운영자 편집·참가자 일정 탭)은 [일정표 계약 초안](../../docs/architecture/schedule-contract.md)에 남아 있다.

**식사·집회 칸은 저절로 들어간다([DEC-090](../../docs/product/PRODUCT_DECISIONS.md), 로드맵 C6, 스키마 `V29__schedule_slot_items.sql`).** 신청서 설정을 저장하면(`PUT …/forms/{formId}/setup`) 같은 트랜잭션에서 작업본에 칸마다 항목 하나가 생긴다. 아래 [식사·집회 칸](#식사집회-칸)을 본다.

조 편성과 같은 모양이다. 운영자가 고치는 **작업본**(항목들)과, 공개할 때 작업본 전체를 찍는 **공개본**(스냅샷)이 따로 있다. 작업본 저장은 참가자에게 보이지 않는다. 참가자는 가장 최근 공개본만 본다. 항목 `POST`·`PATCH`·`DELETE`에 `publish: true`를 붙이면 저장과 공개를 한 트랜잭션에서 한다("저장하고 바로 공개").

| 동작 | 권한 |
|---|---|
| 작업본·공개본 조회(운영자) | 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN` |
| 항목 만들기·고치기·지우기, 공개, 저장하고 바로 공개 | 유효한 `SCHEDULE_WRITE` |

기본 역할 중 `SCHEDULE_WRITE`는 `OWNER`와 `MANAGER`가 갖는다(DEC-079 Follow-up 2026-11-20). STAFF는 작업본·공개본을 읽기만 한다. 공간 역할만으로는 쓰지 못한다.

쓰기의 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 본문 모양(`400`) → 행사 상태(`409`) → 행사 기간(`409 EVENT_PERIOD_REQUIRED`, 만들기·공개) → 대상 찾기(`404`) → 버전(`409 CONCURRENT_MODIFICATION`) → 일차 범위·시각·칸 규칙(`400`) → 충돌·한도(`409 CONFLICT`) → 다른 미공개 변경 확인(`409 CONFIRMATION_REQUIRED`) → 결과다. 일차 범위처럼 행사를 봐야 아는 `400`은 행사 상태 뒤에 나온다. 읽기는 행사 상태로 막지 않는다. 쓰기는 행사 행을 잠그고 처리해 같은 행사의 쓰기가 차례로 커밋된다.

| 행사 상태 | 운영자 조회 | 쓰기·공개 | 참가자 일정 |
|---|---|---|---|
| `DRAFT`, `ACTIVE` | 조회 | 가능 | 가장 최근 공개본 |
| `ENDED` | 조회 | `409 EVENT_ENDED` | 마지막 공개본 |
| `ARCHIVED` | 조회 | `409 EVENT_ARCHIVED` | 마지막 공개본 |

`Idempotency-Key`는 읽지 않는다. 같은 고치기를 다시 보내면 `version`이 달라 `409`이고, 화면은 `item`(지금 값)이 내가 보낸 값과 같으면 성공으로 본다. 같은 공개를 다시 보내면 `ALREADY_PUBLISHED`다(DEC-047).

### 항목

운영자 응답의 항목(작업본)이다.

```json
{
  "itemId": "…",
  "day": 2,
  "date": "2027-01-23",
  "startTime": "09:30",
  "endTime": "11:00",
  "endsNextDay": false,
  "startsAt": "2027-01-23T09:30:00+09:00",
  "endsAt": "2027-01-23T11:00:00+09:00",
  "title": "오전 집회",
  "place": "대강당",
  "description": "성경책을 챙겨 주세요",
  "category": "WORSHIP",
  "audience": [{ "type": "ALL" }],
  "leadersOnly": false,
  "slotId": "opt_d2_worship",
  "sortOrder": 0,
  "version": 3,
  "updatedAt": "2027-01-22T12:00:00Z",
  "updatedByDisplayName": "김OO",
  "publishState": "CHANGED",
  "outOfPeriod": false,
  "autoFilled": false,
  "koreaTime": false,
  "cueCount": 0
}
```

| 필드 | 규칙 (쓰기) |
|---|---|
| `day` | 정수. 1 ≤ `day` ≤ 행사 일수(시작일이 1일차, 끝나는 날 포함). 저장 기준은 `day`이고 `date`·`startsAt`·`endsAt`은 읽을 때 행사 시작일로 계산한다 |
| `startTime` | 필수. `HH:mm`(두 자리, `00:00`–`23:59`). 행사 현지 시각 |
| `endTime` | 선택. `HH:mm` 또는 `null`. `startTime`과 같으면 `400`. 더 이르면 다음 날 끝나고 `endsNextDay: true`, `endsAt`이 다음 날이다(예: `22:00`–`00:30`) |
| `title` | 필수. 앞뒤 공백을 자르고 1–100자 |
| `place` | 선택. 자른 뒤 0–100자. 빈 문자열은 `null`로 저장 |
| `description` | 선택. 자른 뒤 0–2,000자. 빈 문자열은 `null`. 일반 글이다(줄바꿈만 살린다) |
| `category` | 필수. `WORSHIP`·`MEAL`·`PROGRAM`·`GROUP`·`FREE`·`MOVE`·`OTHER` |
| `audience` | 필수. `[{ "type": "ALL" }]`처럼 정확히 한 항목, `type`은 `ALL`·`LEADERS`·`STAFF`. 다른 키·`ids`가 있으면 `400`(필드 `audience`) |
| `slotId` | 선택. `opt_d{일차}_{breakfast\|lunch\|dinner\|worship}` 또는 `null`. 앞의 일차가 `day`와 같아야 하고, `breakfast`·`lunch`·`dinner`는 `category: MEAL`, `worship`은 `category: WORSHIP`일 때만 받는다. 한 일정표에 같은 `slotId`는 한 항목뿐이다(`409 SLOT_ALREADY_LINKED`). 신청서 설정에 없는 칸이어도 저장된다 |
| `koreaTime` | 선택, 기본 `false`. 참·거짓. `true`면 `startTime`·`endTime`이 행사 시간대가 아니라 한국(`Asia/Seoul`) 시각이고 `startsAt`·`endsAt`도 `+09:00`이다(#1411). 해외 행사에서 한국에서 하는 일(공항 집합, 인천 출발·도착)에 쓴다. 참가자 응답·공개본에도 같은 이름으로 실린다 |
| `sortOrder` | 같은 일차·같은 시작 시각 안의 순서(작은 값이 앞). 만들 때는 받지 않고 그 시각의 맨 뒤다. `PATCH`로 0–100,000을 준다. `PATCH`로 일차나 시작 시각을 바꾸고 `sortOrder`를 안 보내면 새 시각의 맨 뒤로 간다 |

읽기 전용: `date`(시작일이 없으면 `null`), `startsAt`·`endsAt`(행사 시간대 오프셋이 붙은 시각, 서울이면 `+09:00`, DEC-131. `endTime`이 없거나 시작일이 없으면 `null`), `leadersOnly`(대상이 `LEADERS`), `version`(만들면 1, 내용이 바뀔 때 +1), `updatedAt`·`updatedByDisplayName`, `publishState`, `outOfPeriod`, `autoFilled`(서버가 칸을 채우며 넣은 항목, DEC-090 §1. 고쳐도 `true`로 남는다).

- `publishState`: 가장 최근 공개본과 내용으로 비교한다. `UNCHANGED`, `ADDED`(공개본에 없음. 공개한 적이 없으면 모두), `CHANGED`. 비교하는 필드는 `day`·`startTime`·`endTime`·`title`·`place`·`description`·`category`·`audience`·`slotId`·`sortOrder`·`koreaTime`이다. 고쳤다가 되돌리면 `UNCHANGED`다.
- `outOfPeriod`: 행사 기간이 줄어 `day`가 기간 밖이거나 기간이 없다. 이런 항목이 있으면 공개할 수 없다(아래 공개 3번). `PATCH`로 `day`를 보내 옮기거나 지운다(`day`를 보내지 않는 `PATCH`는 일차 범위를 보지 않는다).
- **순서:** `day` → `startTime` → `sortOrder` → `itemId`. 순서 바꾸기 경로는 따로 없다.
- 항목은 행사당 300개까지다(`409 CONFLICT`, `reason: ITEM_LIMIT`).

### 버전

- `boardVersion`: 행사당 하나. 작업본이 실제로 바뀔 때마다(만들기·내용이 바뀐 고치기·지우기) 1 오른다. 공개는 올리지 않는다. 처음은 0이다.
- 항목 `version`: 고치기·지우기는 `expectedVersion`이 필요하다. 다르면 아무것도 저장하지 않고 `409 CONCURRENT_MODIFICATION`, 확장 필드 `item`(지금 항목 객체 전체)이다. 서로 다른 항목을 고치는 두 운영자는 충돌하지 않는다.
- 공개는 `expectedBoardVersion`이 필요하다. 다르면 `409 CONCURRENT_MODIFICATION`, 확장 필드 `boardVersion`.

### `GET /api/v1/operator/events/{eventId}/schedule`

작업본이다.

`200`

```json
{
  "eventStatus": "ACTIVE",
  "boardVersion": 31,
  "startDate": "2027-01-22",
  "endDate": "2027-01-24",
  "timeZone": "Asia/Seoul",
  "days": [
    { "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)" },
    { "day": 2, "date": "2027-01-23", "dayLabel": "1월 23일 (토)" },
    { "day": 3, "date": "2027-01-24", "dayLabel": "1월 24일 (일)" }
  ],
  "items": [{ "…": "위 항목" }],
  "publication": {
    "lastPublishedAt": "2027-01-22T11:00:00Z",
    "lastPublishedByDisplayName": "김OO",
    "lastPublishedBoardVersion": 29,
    "hasUnpublishedChanges": true,
    "pendingChanges": { "added": 0, "changed": 1, "removed": 1 }
  },
  "slots": [
    {
      "slotId": "opt_d1_dinner", "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)",
      "meal": "DINNER", "label": "저녁", "sortOrder": 0, "linkedItemId": "…"
    }
  ]
}
```

- `items`는 위 순서이고 페이지가 없다.
- `days`는 행사 기간의 모든 날이다. 기간이 없으면 `[]`다. 끝나는 날이 없으면 시작일 하루다.
- `publication`: 공개한 적이 없으면 `last…`가 `null`이고 `hasUnpublishedChanges`는 `true`(첫 공개는 항목이 없어도 된다), `pendingChanges.added`는 항목 수다. 그 뒤에는 작업본이 가장 최근 공개본과 다를 때만 `true`다. `removed`는 공개본에만 있고 작업본에서 지운 항목 수다.
- `slots`는 신청서 설정의 식사·집회 칸이다. 편성판 `slots`와 같은 코드(`MealSlots`)라 id·순서·이름이 같다. `linkedItemId`는 그 칸 id를 가진 항목이고 없으면 `null`이다. 설정이 없으면 `slots: null`이다. 항목의 `slotId`가 이 목록에 없으면 화면은 "신청서에 없는 칸"으로 보인다. 칸은 늘 항목이 있으므로(DEC-090) `linkedItemId: null`은 운영자가 그 항목을 지웠거나 칸 연결을 끊었다는 뜻이다.

### `POST /api/v1/operator/events/{eventId}/schedule/items`

```json
{
  "day": 2, "startTime": "09:30", "endTime": "11:00",
  "title": "오전 집회", "place": "대강당", "description": null,
  "category": "WORSHIP", "audience": [{ "type": "ALL" }], "slotId": "opt_d2_worship",
  "publish": false, "confirmOtherChanges": false, "notify": true
}
```

`day`·`startTime`·`title`·`category`·`audience`는 필수다. 나머지는 생략할 수 있다. `sortOrder`·모르는 키는 무시한다. `publish`·`confirmOtherChanges`(생략하면 `false`)·`notify`(생략하면 `true`)는 [저장하고 바로 공개](#저장하고-바로-공개)다. 불리언이 아니면 `400`(그 키). 행사 기간이 없으면 `409 CONFLICT`, `reason: EVENT_PERIOD_REQUIRED`.

`201`

```json
{ "item": { "…": "만든 항목" }, "boardVersion": 32, "publication": null }
```

`publish: true`였으면 `publication`이 [공개 응답](#post-apiv1operatoreventseventidschedulepublish)이고, `item.publishState`는 공개 뒤 값(`UNCHANGED`)이다.

### `POST /api/v1/operator/events/{eventId}/schedule/items/batch`

일정표 붙여넣기(DEC-104 §4)에서 고른 줄을 한 번에 작업본에 더한다. `SCHEDULE_WRITE`.

```json
{ "items": [ { "day": 1, "startTime": "14:00", "endTime": "15:00", "title": "개회예배", "place": "본당", "category": "WORSHIP", "audience": [{ "type": "ALL" }] } ] }
```

`201`:

```json
{ "added": 1, "boardVersion": 8 }
```

- 항목마다 만들기(`POST …/items`)와 같은 필드·검사를 하고, 더해서 `slotId`는 없어야 하며(`400 slotId`) `endTime`은 `startTime`보다 늦어야 한다(`400 endTime`). 한 줄이라도 틀리면 아무것도 만들지 않고 `400`에 `index`(0부터)를 붙인다.
- 1–100건. 작업본이 300건을 넘으면 `409 CONFLICT`(`reason: ITEM_LIMIT`). 행사 상태·기간 오류는 만들기와 같다.
- 공개하지 않는다(`publish` 없음). 기존 항목은 건드리지 않는다. `boardVersion`은 한 번 오른다.

### `PATCH /api/v1/operator/events/{eventId}/schedule/items/{itemId}`

```json
{ "expectedVersion": 3, "startTime": "10:00", "place": null, "publish": true }
```

`expectedVersion`(1 이상 정수)은 필수다. 보낸 필드만 바꾼다. `endTime`·`place`·`description`·`slotId`는 `null`을 보내면 지운다. `day`·`startTime`·`title`·`category`·`audience`는 `null`이면 `400`이다. 합친 결과로 시각·칸 규칙을 다시 본다(예: `day`만 바꾸면 기존 `slotId`의 일차와 달라 `400 slotId`). 값이 그대로면 아무것도 바꾸지 않고 `200`이며 `version`·`boardVersion`이 그대로다. 그 행사의 항목이 아니면 `404 RESOURCE_NOT_FOUND`.

`200` 본문은 `POST`와 같다.

**`following`(선택, DEC-171).** 이 일정 뒤의 다른 일정 시각을 같은 트랜잭션에서 함께 바꾼다.

```json
{ "expectedVersion": 3, "endTime": "12:30", "following": [{ "itemId": "…", "expectedVersion": 1, "startTime": "12:30", "endTime": "13:30" }] }
```

- 줄마다 네 필드가 모두 필수다(`endTime`은 `null`을 받는다). 새 시각은 화면이 계산해 보내고 서버는 시각 규칙만 본다. 일차·제목 등 다른 필드는 바꾸지 않는다. 300건까지. 같은 항목을 두 번 넣거나 고치는 항목 자신을 넣으면 `400`(필드 `itemId`)이고 `index`가 붙는다.
- 한 줄이라도 그사이 바뀌었거나 지워졌으면 아무것도 저장하지 않고 `409 CONCURRENT_MODIFICATION`에 `followingItemId`를 준다(`item`은 없다).
- `boardVersion`은 한 번 오르고, `publish: true`면 공개와 알림도 한 번이다. 함께 옮긴 항목은 전부터 공개하지 않은 변경이 있던 것만 `otherChanges`에 나온다.

### `DELETE /api/v1/operator/events/{eventId}/schedule/items/{itemId}?expectedVersion=3`

작업본에서 지운다. 지난 공개본은 그대로라 다시 공개하기 전까지 참가자는 그 항목을 계속 본다. 쿼리 `publish=true`(와 `confirmOtherChanges=true`, `notify=false`)로 저장하고 바로 공개한다. 값은 `true`·`false`만 받는다(그 밖은 `400`, 그 키). `expectedVersion`이 없거나 1 이상 정수가 아니면 `400`(필드 `expectedVersion`).

`200`

```json
{ "boardVersion": 33, "publication": null }
```

### 큐시트

[DEC-177](../../docs/product/PRODUCT_DECISIONS.md), [#1498](https://github.com/BeomhyunPark/SCENE/issues/1498). 일정 하나 안의 순서·담당·길이·메모다. 컨트롤러 `event/schedule/CueSheetController`, 표 `schedule_cue_sheets`(V98, 일정과 함께 지워진다). 작업본·공개와 별개다: 저장해도 `boardVersion`·항목 `version`·공개 상태가 바뀌지 않고, 알림이 없고, 참가자 응답과 공개본에 들어가지 않는다. 운영자 일정표 항목의 `cueCount`가 순서 수다(없으면 0).

| 요청 | 권한 |
| --- | --- |
| `GET …/schedule/items/{itemId}/cues` | 일정표 보기와 같다. 팀 Staff는 자기 팀이 공개 대상인 일정만(그 밖은 `404`) |
| `PUT …/schedule/items/{itemId}/cues` | `SCHEDULE_WRITE`, 행사 `DRAFT`·`ACTIVE`. 팀 Staff는 `403` |
| `POST …/schedule/items/{itemId}/cues/current` | 위와 같다 |

세 요청 모두 같은 본문을 `200`으로 준다. 저장한 적이 없으면 `version: 0`, `cues: []`다.

```json
{
  "itemId": "…",
  "version": 3,
  "cues": [{ "cueId": "…", "title": "찬양", "person": "찬양팀", "minutes": 25, "note": null, "startedAt": "2027-02-25T10:32:00Z" }],
  "serverTime": "2027-02-25T10:40:00Z"
}
```

- 순서마다의 계획 시각은 저장하지도 주지도 않는다. 화면이 일정의 `startsAt`과 `minutes`로 계산하고, `startedAt`이 있으면 그 뒤를 실제 시작에서 다시 계산한다. 화면의 "지금"은 `serverTime`을 따른다.
- `PUT` 본문은 `{ "expectedVersion": 3, "cues": [{ "cueId", "title", "person", "minutes", "note" }] }`이고 목록 전체를 순서대로 바꾼다. `cueId`는 화면이 만든 UUID다. 비운 `person`·`note`는 `null`로 준다. 60개까지, `title` 1–60자, `person` 40자, `note` 200자, `minutes` 0–300. 틀리면 `400`이고 `index`가 붙는다. 그사이 바뀌었으면 `409 CONCURRENT_MODIFICATION`. 남아 있는 순서의 `startedAt`은 그대로다.
- `current` 본문은 `{ "from": "…", "to": "…" }`다. `from`은 누른 화면이 보던 지금 순서, `to`는 시작할 순서이고 둘 다 `null`일 수 있다(시작 전·처음으로 되돌리기). 앞으로 가면 `to`가 지금 시작하고, 이미 시작했던 순서로 돌아가면 그 뒤에 적힌 시각이 지워진다. 이미 `to`가 지금 순서면 그대로 `200`이고, 다른 사람이 먼저 옮겼으면 `409 CONCURRENT_MODIFICATION`이다. `version`은 오르지 않는다.
- `startedAt`은 일정 시작 앞뒤 12시간 안에 눌린 것만 센다. 전날 연습하며 누른 시각은 집회 때 남지 않는다.
- 행사 복사는 큐시트를 가져오되 `person`과 시작 시각은 비운다. 개인정보 정리는 큐시트를 지운다.

### 집회장 큰 화면

`GET /api/v1/operator/events/{eventId}/schedule/items/{itemId}/hall-screen` (DEC-186). 큐시트를 읽을 수 있는 사람이 읽는다. 팀원은 공개 대상인 일정만 읽고, 아니면 `404`다.

```json
{
  "itemId": "…",
  "title": "저녁 집회",
  "startTime": "19:30",
  "endTime": "21:30",
  "startsAt": "2027-02-25T10:30:00Z",
  "eventName": "겨울 수련회",
  "spaceName": "새봄교회",
  "designVersion": 0,
  "serverTime": "2027-02-25T10:17:26Z"
}
```

- `startsAt`은 행사 기간이 없으면 `null`이다. 담당과 메모는 주지 않는다.
- `designVersion`은 저장한 디자인의 버전이고 없으면 `0`이다. 열어 둔 화면은 이 값이 커지면 디자인을 다시 읽는다.

### 행사 디자인 저장

행사와 종류(`kind`)마다 디자인 하나를 저장한다(DEC-186, V105 `event_designs`). 문서의 모양과 권한은 종류가 정한다.

| 종류 | 문서 | 읽기 | 쓰기 |
|---|---|---|---|
| `hall-screen` | [명찰 템플릿](#명찰-템플릿)과 같다. 카드는 160×90mm, 변수는 `집회 이름`·`남은 시간`·`시작 시각`·`행사 이름`·`조직 이름` | `EVENT_READ` | `SCHEDULE_WRITE` |

- `GET /api/v1/operator/events/{eventId}/designs/{kind}` → `{ "document": …, "version": 1 }`. 저장한 적이 없으면 `{ "document": null, "version": 0 }`.
- `PUT` 같은 주소, 본문 `{ "document": …, "expectedVersion": 0 }` → 저장한 문서와 새 버전.
- 모르는 종류는 `404`, 모양이 틀리면 `400 VALIDATION_FAILED`(`errors[0].field`는 `document.front.elements[0].text` 같은 경로), 보관한 행사는 `409 EVENT_ARCHIVED`, 버전이 다르면 `409 CONCURRENT_MODIFICATION`과 지금 `version`.
- 행사 복사는 디자인을 가져오지 않는다. 행사를 완전히 지우면 함께 지운다. 개인정보 정리는 그대로 둔다.

### AI 디자인

[DEC-190](../../docs/product/PRODUCT_DECISIONS.md), #1528. 컨트롤러 `event/design/ai/EventDesignAiController`, 서비스 `EventDesignAi`, 스키마 `V104__event_design_drafts.sql`·`V107__event_design_banner.sql`·`V108__event_design_sign.sql`·`V109__event_design_cover.sql`. 공통 AI 규칙(DEC-099 키·하루 횟수, #857 크레딧)을 따른다. 운영자가 적은 한 줄로 행사마다 포스터를 새로 만들고, 고른 시안을 카드·명찰·안내 표지·현수막까지 잇는다. 이 주소들은 시안만 저장한다. 포스터·명찰·큰 화면·안내 표지로 바꾸는 저장은 화면이 각각의 주소(`share-card/poster`, `name-tag-template`, `designs/hall-screen`, `designs/sign-frame`, `designs/signs`, `designs/booklet-cover`)로 한다.

`GET /api/v1/operator/design-ai` → `{ "available": true }`. Claude 키(`ANTHROPIC_API_KEY`)와 그림 키(`OPENAI_API_KEY`)가 모두 있어야 `true`다. `false`면 화면에 메뉴가 없고 아래 주소는 모두 `404`다.

나머지 주소는 `/api/v1/operator/events/{eventId}/design-ai/drafts` 아래이고 유효한 `EVENT_UPDATE`가 필요하다.

| 주소 | 하는 일 |
|---|---|
| `GET /` | 이 행사의 글(`facts`)과 시안(`drafts`, 새것부터) |
| `POST /` `{ "wish", "theme", "verse" }` | 모두 선택(300·40·60자). 시안 세 개를 새로 짠다. 그림은 아직 없다 |
| `POST /` `{ "from": "<draftId>", "wish": "날짜를 더 크게" }` | 고치기. 고친 시안 하나를 더한다. 글자만 바뀌는 말이면 그림을 그대로 이어받는다. 글자까지 끝나지 않은 시안은 `409 CONFLICT` |
| `POST /{draftId}/next` `{ "wide": false }` | 한 걸음 나아간 시안. 그림 → 글자, `wide`면 이어서 가로·현수막·안내 표지 테두리·펼친 책자 표지 그림을 한꺼번에 → 가로 글자. 남은 걸음이 없으면 그대로 답한다 |
| `POST /{draftId}/letters` `{ "wide", "picture", "notes" }` | 화면이 진짜 글꼴로 재어 보니 겹치거나 묻힐 때 글자를 다시 놓는다. `picture`는 그린 결과(JPEG base64, 2MB), `notes`는 문제 1~12줄(160자). 모양마다 두 번까지이고 그 뒤에는 그대로 답한다 |
| `PUT /{draftId}/letters` `{ "poster", "card", "tag", "banner" }` | 운영자가 직접 옮긴 글자 자리를 저장하고 시안 목록을 답한다. 모델을 부르지 않고 크레딧도 들지 않는다. 뒤의 셋은 가로 글자가 있는 시안에서만, 함께 보낸다. 글꼴·색·좌표는 아래 범위로 맞추고 제목 글은 주제 그대로 둔다. 저장된 `letters`·`wideLetters`에는 `own: true`가 붙고, 화면은 고른 색을 바꾸지 않는다. 글자가 없는 시안은 `409 CONFLICT`, 제목이 없으면 `400` |
| `PUT /{draftId}/chosen` | 쓰는 시안으로 표시 |
| `GET /{draftId}/portrait.jpg`, `landscape.jpg`, `banner.jpg`, `sign.jpg`, `cover.jpg` | 글자 없는 그림(1088×1536, 1824×1024, 3072×1024, 1536×1088, 2176×1536). 바뀌지 않으므로 하루 캐시(`private`) |

```json
{ "facts": { "event": "2027 성탄 발표회", "dates": "12.24", "days": "금", "place": "본당", "church": "한빛교회" },
  "drafts": [ { "draftId": "…", "title": "첫 소리", "verse": "", "wish": "…", "portrait": true, "landscape": false, "banner": false, "sign": false, "cover": false,
    "letters": { "font": "hahm", "palette": { "paper": "#f7efe1", "ink": "#132019", "color": "#c8622f", "onArt": "#f4dcb4" },
      "poster": [ { "slot": "title", "text": "첫 소리", "x": 80, "y": 300, "size": 172, "font": "hahm", "weight": 700, "color": "#f4dcb4", "align": "left", "tracking": 0, "rotate": 0, "vertical": false } ] },
    "wideLetters": null, "working": false, "chosen": false, "createdAt": "…" } ] }
```

- **한 걸음은 모델 호출 한 번이다**(최대 85초). 가로 그림들만 한 걸음에 나란히 그린다. 모두 끝난 뒤 그려진 것은 저장하고, 하나라도 실패하면 `502`이며 다시 부르면 빠진 것만 그린다. 만든 것은 답하기 전에 저장하므로 화면을 닫았다 열어도 `next`로 이어 간다. 다른 걸음이 진행 중이면 `409 CONCURRENT_MODIFICATION`(100초 뒤에는 멈춘 것으로 보고 새 요청이 이어받는다). 걸음이 실패하면 `502 AI_FAILED`이고 시안은 그 앞까지 남는다.
- **글은 앱에 있는 값이다.** 장소가 행사 이름에 이미 들어 있으면 `facts.place`는 빈 문자열이고, 건물 이름 앞에 도로명·지번 주소가 적혀 있으면 지역만 남긴다("경기도 가평군 설악면 유명산길 61-43 푸른숲수련원" → "가평 푸른숲수련원"). 교회 이름이 행사 이름이나 장소에 이미 들어 있으면 `facts.church`도 빈 문자열이다. `slot`은 `title`·`event`·`dates`·`days`·`place`·`church`·`verse`이다. `title`의 `text`는 그 줄의 글이고, 모두 이으면 언제나 시안의 주제와 같다. 나머지의 `text`는 줄을 나눈 자리(`\n`)만 알려 준다: 줄바꿈이 없거나 300자를 넘으면 빈 문자열로 저장하고, 화면은 빈칸을 뺀 글이 지금 행사 정보와 같을 때만 그 줄을 쓴다. 좌표는 모양의 짧은 변을 1000으로 본다(포스터 1000×1414, `card` 2000×1000, `tag` 1590×1000, `banner` 5556×1000). `y`는 글자 아랫선(여러 줄이면 첫 줄), 세로쓰기는 첫 글자의 윗선이다.
- **OpenAI로 가는 것은 영어로 쓴 장면 설명과 앞서 그린 그림뿐이다.** 한글, 긴 숫자, 연락처는 보내기 전에 지운다. Claude로는 행사 이름·종류·대상·날짜·장소·조직 이름, 운영자가 적은 말, 그린 그림이 간다. 참가자 정보는 어디에도 가지 않는다. 로그에는 단계·토큰·시간만 남는다.
- **현수막은 제 그림을 폭에 꽉 채운다.** 그림은 3:1이라 높이의 54%만 보이고, `wideLetters.bannerY`(0~1)가 어느 높이를 보일지다. `banner`가 `false`인데 `wideLetters`가 있는 시안은 현수막 그림이 생기기 전 것이다: 가로 그림을 오른쪽에 두고 왼쪽을 `bannerColor`로 잇던 그대로 보이고, 더 만들지 않는다.
- **안내 표지 그림은 네 가장자리에만 있다.** 가운데는 한 가지 잔잔한 색이고 화면이 그 밝기를 재어 글자색을 고른다. `sign`이 `false`인데 `wideLetters`가 있는 시안은 이 그림이 생기기 전 것이다: 표지는 포스터를 왼쪽에 두던 그대로이고, 더 만들지 않는다.
- **펼친 책자 표지는 오른쪽 절반이 포스터 그림 그대로이고 왼쪽 절반이 뒤표지다.** 서버가 오른쪽에 포스터 그림, 왼쪽에 그 색만 흐리게 깐 그림을 만들어 이어 그리게 한다. 화면은 왼쪽 절반만 쓰고, 오른쪽 절반이 포스터와 다르면 쓰지 않는다. 이 그림만 실패하면 `502`가 아니고 `cover`가 `false`인 채로 나아가며 다시 그리지 않는다. `cover`가 `false`면 화면이 포스터 그림을 뒤집어 잇는다.
- 시안은 새것부터 12개와 쓰는 시안만 남긴다. 행사를 완전히 지우면 함께 지운다. 행사 복사는 가져오지 않는다.
- 하루 상한은 `DESIGN_BRIEF`(구상·고치기)·`DESIGN_PICTURE`·`DESIGN_LETTERS`로 따로 센다. 디자인 하나에 그림이 다섯 장이라 `DESIGN_PICTURE`는 다른 것의 두 배까지다. 크레딧은 그림도 같은 단위로 깎는다.

판정 순서: 키 없음 `404` → 404/403 → `409 EVENT_ARCHIVED` → `400` → `429 AI_CREDITS_EXHAUSTED`·`AI_DAILY_LIMIT` → `502 AI_FAILED` → `200`.

### 선택 특강

[DEC-189](../../docs/product/PRODUCT_DECISIONS.md), [#1519](https://github.com/BeomhyunPark/SCENE/issues/1519). 일정 하나 안에서 참가자가 고르는 특강과 자리다. 컨트롤러 `event/schedule/ScheduleChoiceController`·`ParticipantScheduleChoiceController`, 표 `schedule_choices`·`schedule_choice_picks`(V102, 일정과 함께 지워진다). 작업본·공개와 별개다: 저장하면 바로 보이고 `boardVersion`·항목 `version`·공개 상태가 바뀌지 않는다. 운영자 일정표 항목의 `choiceCount`가 특강 수다(없으면 0). 시각은 일정의 것이고, 공개된 일정에서만 고를 수 있다.

| 요청 | 권한 |
| --- | --- |
| `GET …/schedule/items/{itemId}/choices` | `EVENT_READ` |
| `PUT …/schedule/items/{itemId}/choices` | `SCHEDULE_WRITE`, 행사 `DRAFT`·`ACTIVE` |
| `POST …/schedule/items/{itemId}/choices/open` | 위와 같다 |
| `POST …/schedule/items/{itemId}/choices/remind` | 위와 같다 |
| `GET …/schedule/items/{itemId}/choices/people` | `PARTICIPANT_READ` |
| `PUT …/schedule/items/{itemId}/choices/people/{participantId}` | `SCHEDULE_WRITE`, 행사 `DRAFT`·`ACTIVE` |
| `GET /api/v1/participant/schedule/items/{itemId}/choices` | 참가자 |
| `PUT /api/v1/participant/schedule/items/{itemId}/choices/mine` | 참가자 |

팀 Staff는 운영자 요청이 모두 `403`이다. `remind`와 `people` 읽기를 뺀 운영자 요청은 같은 본문을 `200`으로 준다. 저장한 적이 없으면 `version: 0`, `choices: []`다.

```json
{
  "itemId": "…",
  "version": 2,
  "open": true,
  "started": false,
  "published": true,
  "choices": [{ "choiceId": "…", "title": "기도의 기초", "speaker": "김은혜", "place": "본당", "capacity": 30, "picked": 12 }],
  "unpicked": 41
}
```

- `open`은 지금 고를 수 있는지다. 일정이 시작하면(`started`) 열어 두었어도 `false`다. `unpicked`는 일정의 공개 대상이고 그날 오는 사람 가운데 고르지 않은 수다.
- `PUT` 본문은 `{ "expectedVersion": 2, "choices": [{ "choiceId", "title", "speaker", "place", "capacity" }], "dropPicks": false }`이고 목록 전체를 순서대로 바꾼다. `choiceId`는 화면이 만든 UUID다. 30개까지, `title` 1–60자, `speaker`·`place` 40자(비우면 `null`), `capacity` 1–9999. 틀리면 `400`이고 `index`가 붙는다. 그사이 바뀌었으면 `409 CONCURRENT_MODIFICATION`. 고른 사람이 있는 특강을 빼면 `409 CONFIRMATION_REQUIRED`(`pickedCount`)이고, `dropPicks: true`로 다시 보내면 그 사람들은 고르지 않은 상태가 된다. `capacity`는 이미 고른 수보다 작아도 되고 아무도 빠지지 않는다.
- `open` 본문은 `{ "open": true, "notify": true }`다. 특강이 없거나 일정이 시작했으면 `409 INVALID_STATE_TRANSITION`(`reason`: `NO_CHOICES`·`ITEM_STARTED`). `notify`는 켤 때만 뜻이 있다. `remind`는 `{ "notifiedCount": 41 }`을 주고, 닫혀 있으면 `409 CHOICE_CLOSED`다. 둘 다 `unpicked`로 센 사람에게 `SCHEDULE_CHOICE` 알림(대상 종류 `SCHEDULE_CHOICE`, id는 `itemId`)을 보내고, 일정이 공개되지 않았으면 아무에게도 보내지 않는다.
- `people`은 `{ "people": [{ "participantId", "name", "cohort", "choiceId" }] }`다. 고르지 않은 사람은 `choiceId: null`. `PUT …/people/{participantId}` 본문은 `{ "choiceId": "…" }`이고 `null`이면 뺀다. 닫혔거나 일정이 시작한 뒤에도 되지만 자리가 없으면 `409 CHOICE_FULL`이다. 이때는 참가자에게 알림이 가지 않는다.

참가자 요청은 `?participantId=`로 같은 가족의 아이를 볼 수 있다. 두 요청 모두 같은 본문이다.

```json
{ "itemId": "…", "open": true, "pickedId": null, "choices": [{ "choiceId": "…", "title": "기도의 기초", "speaker": "김은혜", "place": "본당", "left": 18 }] }
```

- 닫혀 있으면 `choices`에는 그 사람이 고른 것만 있다. 공개되지 않았거나 그 사람에게 보이지 않는 일정이면 `404`.
- `mine` 본문은 `{ "choiceId": "…" }`다. 다른 특강을 고르면 새 자리를 얻은 다음에 옮기므로 자리가 없으면 전에 고른 것이 그대로다. 자리가 없으면 `409 CHOICE_FULL`, 닫혔으면 `409 CHOICE_CLOSED`, 지워진 특강이거나 신청이 `SUBMITTED`가 아니면(자리를 기다리는 사람, DEC-158) `404`. 이미 고른 것을 다시 보내면 그대로 `200`이다.
- 자리를 받거나 비우는 요청은 모두 참가자 행, 그다음 일정의 `schedule_choices` 행을 잠그고 센다. 신청 취소도 같은 순서로 자리를 비운다.
- `GET /api/v1/participant/schedule` 항목의 `choice`는 `{ "open": true, "asked": true, "picked": null }`이고, 고를 것도 고른 것도 없으면 `null`이다. `picked`는 `{ "title", "speaker", "place" }`다. `asked`는 열려 있고, 고르지 않았고, 그날 오는 사람일 때 `true`다.
- 행사 복사는 특강을 가져오되 `speaker`를 비우고 닫힌 채로 둔다. 개인정보 정리는 특강과 고른 기록을 모두 지운다.

### 식사·집회 칸

[DEC-090](../../docs/product/PRODUCT_DECISIONS.md)(로드맵 C6). 코드는 `event/schedule/ScheduleSlotFill`.

1. **설정 저장이 채운다.** 신청서 설정 저장(`PUT …/forms/{formId}/setup`, `FORM_WRITE`)이 끝나면 같은 트랜잭션에서 행사 행을 잠그고, 설정의 칸(`slots`와 같은 `MealSlots`) 중 항목이 없고 운영자가 빼지 않은 칸마다 항목을 만든다: `day`는 칸의 일차, `startTime`은 기본 시각(아침 `08:00`·점심 `12:00`·저녁 `18:00`·집회 `19:30`), `endTime`·`place`·`description`은 `null`, `title`은 칸 이름(`MEALS` 보기 이름, 없으면 `아침`·`점심`·`저녁`·`집회`), `category`는 식사 `MEAL`·집회 `WORSHIP`, `audience`는 `[{ "type": "ALL" }]`, `slotId`는 칸 id, `autoFilled: true`, 만든 사람은 설정을 저장한 운영자다. `SCHEDULE_WRITE`는 보지 않는다(설정 저장의 일부다). 행사 기간 밖 일차의 칸, `ENDED`·`ARCHIVED` 행사, 기간이 없는 행사는 채우지 않는다. 항목 한도(300)를 넘기지 않는다. 무엇이든 바뀌면 `boardVersion`이 한 번 오른다. 다시 저장해도 이미 항목이 있는 칸은 건드리지 않는다(운영자가 고친 시각·제목·장소가 그대로다).
2. **작업본뿐이다.** 공개·참가자 피드 버전·알림·audit가 없다. 참가자는 운영자가 공개한 뒤에 본다(`publishState: ADDED`로 "공개하지 않은 변경"에 센다).
3. **지우거나 연결을 끊으면 다시 생기지 않는다.** `slotId`가 있는 항목을 `DELETE`하거나 `PATCH`로 `slotId`를 바꾸거나 `null`로 하면 그 칸을 기억한다(`schedule_slot_dismissals`). 설정을 다시 저장해도 그 칸은 채우지 않는다. 다시 넣으려면 항목을 만들거나 고쳐 그 `slotId`를 붙인다(`POST`·`PATCH …/items`). 그러면 기억을 지운다. 따로 "다시 넣기" 경로는 없다.
4. **설정에서 칸이 빠지면** 서버가 넣고 아무도 고치지 않은 항목(`autoFilled`이고 `version` 1)만 작업본에서 뺀다(기억하지 않는다). 고친 항목은 일반 항목으로 남는다.
5. **이미 있던 행사**는 `V29`가 한 번 채웠다: `DRAFT`·`ACTIVE`이고 기간과 설정이 있는 행사에 1번과 같은 규칙으로(만든 사람은 그 행사의 `OWNER`), 칸을 가진 항목이 이미 있으면 그대로 두고, 채운 행사의 `boardVersion`을 한 번 올렸다.

### `POST /api/v1/operator/events/{eventId}/schedule/publish`

```json
{ "expectedBoardVersion": 33, "notify": true }
```

`expectedBoardVersion`(0 이상 정수)은 필수다(`400`, 필드 `expectedBoardVersion`). `notify`는 생략하면 `true`, 불리언이 아니면 `400`. 판정은 행사 상태 다음에 이 순서다.

1. `boardVersion`이 다르면 `409 CONCURRENT_MODIFICATION`, 확장 필드 `boardVersion`. 화면은 최신 작업본과 바뀐 항목 요약을 다시 보여 주고 확인받는다.
2. 공개한 적이 있고 작업본이 가장 최근 공개본과 같으면 `200`, `result: ALREADY_PUBLISHED`. 아무것도 남기지 않는다(공개 행·갱신 값·알림·audit 모두 없음). 공개한 적이 없으면 이 단계를 건너뛴다(항목이 없어도 첫 공개가 된다).
3. 행사 기간이 없으면 `409 CONFLICT`, `reason: EVENT_PERIOD_REQUIRED`.
4. `outOfPeriod` 항목이 있으면 `409 CONFLICT`, 확장 필드 `reason: ITEMS_OUT_OF_PERIOD`, `itemIds`(항목 id 목록).
5. 공개한다.

`200`

```json
{
  "result": "PUBLISHED",
  "publicationId": "…",
  "publishedAt": "2027-01-22T12:05:00Z",
  "boardVersion": 33,
  "changes": {
    "added": [{ "itemId": "…", "title": "레크리에이션" }],
    "changed": [{ "itemId": "…", "title": "오전 집회", "fields": ["startTime", "place"] }],
    "removed": [{ "itemId": "…", "title": "산책" }]
  },
  "notifiedCount": 187
}
```

- `changes`는 직전 공개본과 비교한 것이다. 첫 공개는 모든 항목이 `added`다. `fields`는 위 비교 필드 순서다.
- `ALREADY_PUBLISHED`면 `publicationId`·`publishedAt`이 가장 최근 공개 값이고 `changes`의 세 목록은 비어 있으며 `notifiedCount`는 0이다.
- `notifiedCount`는 이번 공개로 만든 참가자 알림 행 수다(합쳐진 행 포함).
- 공개는 `schedule_publications`에 한 행을 더하고, **같은 트랜잭션**에서 `participant_feed_versions.schedule`을 정확히 1 올리고([`updates.schedule`](#get-apiv1participantupdates)), 알림을 만들고(아래), audit `SCHEDULE_PUBLISHED`를 남긴다. 어느 하나가 실패하면 모두 되돌린다.
- `notify: false`면 알림을 만들지 않는다(첫 공개도 같다). 그래도 참가자 화면은 다음 `updates` 확인에서 바뀌고 "변경됨" 표시도 붙는다.

**알림**(`target`은 `{ "type": "SCHEDULE", "id": null }`, `important: false`):

| 때 | `kind` | 받는 사람 | `title` / `body` |
|---|---|---|---|
| 첫 공개 | `SCHEDULE_PUBLISHED` | 공개본의 항목을 하나라도 볼 수 있는 활성 참가자(`ALL` 항목이 있으면 전원, `LEADERS`만 있으면 조장). `STAFF` 항목만 있으면 없음 | "일정표가 올라왔어요" / `null` |
| 그 뒤 공개 | `SCHEDULE_CHANGED` | 추가·변경·삭제된 항목을 바뀌기 전이나 뒤에 볼 수 있던 활성 참가자. `STAFF` 항목만 바뀌었으면 없음 | "일정이 바뀌었어요" / 바뀐 항목 제목 최대 셋과 "외 N건"(예: "오전 집회, 레크리에이션, 산책 외 2건"). 조장의 본문에는 `LEADERS` 항목 제목도 들어간다 |

- 받는 사람은 공개하는 순간 [`ParticipantAudience`](#참가자-홈갱신-확인알림)로 정한다. 신청이 없는(취소된) 참가자는 빠진다. 운영자 알림은 만들지 않는다.
- 같은 참가자에게 읽지 않은 같은 `kind`의 일정 알림이 있으면 한 줄로 합친다(`count` + 1, 문구는 새 값). 알림 문구에는 일정 제목만 넣는다.
- 참가자가 일정 탭을 열 때 `POST /participant/notifications/read`에 `{ "target": { "type": "SCHEDULE", "id": null } }`로 일정 알림을 읽음으로 할 수 있다.

### 저장하고 바로 공개

항목 `POST`·`PATCH`·`DELETE`에 `publish: true`(`DELETE`는 쿼리)를 붙이면 그 저장과 공개를 **한 트랜잭션**에서 한다. 휴대폰 화면의 "저장하고 바로 공개" 버튼이 이 요청 하나다.

- 저장 판정(버전·규칙·충돌)이 먼저다. 저장이 실패하면 공개도 하지 않는다.
- **다른 미공개 변경이 있으면 확인을 받는다.** 이 항목을 뺀 작업본이 가장 최근 공개본과 다르면(공개한 적이 없으면 다른 항목이 하나라도 있으면) `confirmOtherChanges: true`가 없을 때 `409 CONFIRMATION_REQUIRED`이고 아무것도 저장하지 않는다.

```json
{
  "type": "urn:scene:problem:confirmation-required",
  "status": 409,
  "code": "CONFIRMATION_REQUIRED",
  "otherChanges": {
    "added": [{ "itemId": "…", "title": "레크리에이션" }],
    "changed": [{ "itemId": "…", "title": "점심", "fields": ["place"] }],
    "removed": []
  }
}
```

  화면은 "다른 미공개 변경 N건도 함께 공개돼요"를 보이고, 운영자가 확인하면 같은 요청에 `confirmOtherChanges: true`를 붙여 다시 보낸다. 항목 하나만 공개하는 길은 없다.
- 공개의 `expectedBoardVersion`은 서버가 이 저장 직후 값으로 채운다. 같은 트랜잭션이라 다른 쓰기가 끼어들지 않는다.
- 공개 단계가 실패하면(예: 다른 항목이 기간 밖이라 `409 ITEMS_OUT_OF_PERIOD`) 저장도 되돌린다. 갱신 값·알림도 남지 않는다.
- 응답의 `publication`이 위 공개 응답이다. 저장 결과 작업본이 공개본과 같아지면(되돌리기) `ALREADY_PUBLISHED`다.

### `GET /api/v1/operator/events/{eventId}/schedule/published`

가장 최근 공개본을 대상 필터 없이 모두 준다.

`200`

```json
{
  "status": "PUBLISHED",
  "publishedAt": "2027-01-22T12:05:00Z",
  "publishedByDisplayName": "김OO",
  "boardVersion": 33,
  "timeZone": "Asia/Seoul",
  "serverTime": "2027-01-22T12:06:00Z",
  "days": [{ "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)" }],
  "items": [{ "…": "참가자 항목과 같고 audience가 더 있다" }],
  "removedItems": [{ "…": "참가자 removedItems와 같고 audience가 더 있다" }]
}
```

공개한 적이 없으면 `status: NOT_PUBLISHED`, `publishedAt`·`publishedByDisplayName`·`boardVersion`이 `null`, `items`·`removedItems`가 `[]`다. `404`가 아니다.

### `GET /api/v1/participant/schedule`

참가자 세션 쿠키가 필요하다. CSRF는 필요 없다. 쿠키가 없거나 저장된 세션이 아니면 `401 AUTHENTICATION_REQUIRED`. 운영자 세션 쿠키로는 열리지 않는다(`401`). 대상은 세션의 행사·참가자뿐이고 가장 최근 공개본 하나만 읽는다. 행사 상태와 상관없이 같다. 응답은 `Cache-Control: no-store`이고 audit을 남기지 않는다. IP 제한이 없다.

200명이 공개 직후 한꺼번에 부르므로 한 요청이 SQL 세 문장(세션 확인, 활성·조장 판정, 행사 기간과 가장 최근 공개본 한 행)만 읽는다. 작업본 테이블은 읽지 않는다(`ParticipantScheduleCostIT`).

`200`

```json
{
  "status": "PUBLISHED",
  "publishedAt": "2027-01-22T12:05:00Z",
  "timeZone": "Asia/Seoul",
  "serverTime": "2027-01-22T12:06:00Z",
  "days": [{ "day": 1, "date": "2027-01-22", "dayLabel": "1월 22일 (금)" }],
  "items": [
    {
      "itemId": "…",
      "day": 2,
      "date": "2027-01-23",
      "startTime": "09:30",
      "endTime": "11:00",
      "endsNextDay": false,
      "startsAt": "2027-01-23T09:30:00+09:00",
      "endsAt": "2027-01-23T11:00:00+09:00",
      "title": "오전 집회",
      "place": "대강당",
      "description": "성경책을 챙겨 주세요",
      "category": "WORSHIP",
      "slotId": "opt_d2_worship",
      "sortOrder": 0,
      "leadersOnly": false,
      "change": {
        "kind": "CHANGED",
        "changedAt": "2027-01-22T12:05:00Z",
        "fields": ["startTime", "place"],
        "previous": { "startTime": "09:00", "place": "소강당" }
      }
    }
  ],
  "removedItems": [
    {
      "itemId": "…", "day": 2, "date": "2027-01-23", "title": "산책", "startTime": "15:00",
      "removedAt": "2027-01-22T12:05:00Z"
    }
  ]
}
```

| `status` | 경우 | `items` |
|---|---|---|
| `NOT_ELIGIBLE` | 지금 `SUBMITTED` 신청이 없다. 신청이 취소되면 세션 자체가 끊겨 `401`이 먼저이므로(DEC-084 §4) 보통은 나오지 않는 안전장치다 | `[]` |
| `NOT_PUBLISHED` | 공개한 적이 없다 | `[]` |
| `PUBLISHED` | 공개본이 있다 | 볼 수 있는 항목 |

- 신청을 먼저 본다. `NOT_ELIGIBLE`·`NOT_PUBLISHED`도 `days`·`timeZone`·`serverTime`은 있고 `publishedAt`은 `null`이다.
- `timeZone`은 행사 시간대(DEC-131)다. 화면은 이 시간대와 `serverTime`으로 "지금"과 오늘 일차를 고른다. 운영자 일정표(`GET …/schedule`)와 공개본(`GET …/schedule/published`)도 같은 값이다.
- `items`는 일정 순서(`day` → `startTime` → `sortOrder` → `itemId`)다.
- **대상 필터:** `ALL`은 활성 참가자 모두, `LEADERS`는 가장 최근 조 편성 공개본의 활성 조장에게만 보인다(조장이 풀린 조 공개 뒤 다음 읽기에서 사라진다). `STAFF`는 아무 참가자에게도 보이지 않는다. 조장에게 보이는 `LEADERS` 항목은 `leadersOnly: true`다. 응답에 `audience` 원본은 없다.
- **`change`:** 공개 때 직전 공개본과 비교해 항목마다 저장한 표시다. 첫 공개의 항목, 바뀌지 않은 항목, 24시간이 지난 표시는 `null`이다.
  - `kind`는 `ADDED`(새로 생김, `fields: []`, `previous: null`) 또는 `CHANGED`.
  - `changedAt`은 그 변경이 공개된 시각이다. 다음 공개에서 바뀌지 않으면 그대로 이어진다.
  - `fields`는 바뀐 필드 이름(비교 필드 순서)이다. `previous`는 그중 `day`·`startTime`·`endTime`·`place`의 이전 값만 담는다(값이 없었으면 `null`). 제목·설명의 이전 값은 없다.
  - 24시간 안에 다시 바뀌면 합친다. `fields`는 합집합이고 `previous`는 처음 값을 지킨다("09:00 → 10:00"). 처음 값으로 되돌아간 필드는 빠지고, 남는 것이 없으면 `null`이다. `ADDED` 항목을 24시간 안에 고치면 `ADDED`로 남고 `changedAt`이 새 공개 시각이 된다.
  - **화면 규칙:** `change`가 있으면 `kind`에 따라 "변경됨"·"새 일정"과 `previous`("09:00 → 09:30")를 보인다. 서버가 24시간이 지난 표시를 빼므로 화면은 따로 계산하지 않아도 된다(계산한다면 기준은 `serverTime`).
- **`removedItems`:** 최근 공개들에서 지워진 항목 중 지워진 지 24시간 안인 것이다. 대상 필터는 `items`와 같다. 화면은 그날 목록에 "취소됨"으로 줄을 그어 보인다.
- `slotId`는 식사 순서(H4)가 "우리 조 순서"를 붙일 자리다.
- 갱신: 화면은 [`updates.schedule`](#get-apiv1participantupdates)이 바뀌면 이 경로를 다시 읽는다.

### 기록과 저장

- audit `SCHEDULE_PUBLISHED`: detail은 `publicationId`, `boardVersion`, `added`·`changed`·`removed`(개수), `notify`, `notifiedCount`다. 제목·장소는 넣지 않는다. `ALREADY_PUBLISHED`는 남기지 않는다. 항목 만들기·고치기·지우기는 audit·이력을 남기지 않는다. 공개본 스냅샷이 공개 기록이다.
- `V23__schedule.sql`: `schedule_boards`(행사당 `version`), `schedule_items`(작업본. `day`·`start_time`·`end_time time`·`audience jsonb`·`slot_id`는 `(space_id, event_id, slot_id)` 유일), `schedule_publications`(공개마다 한 행. `snapshot`에 항목 내용 전체·항목별 `change`·`removedItems`(대상 포함), `changes`에 공개 요약). 개인정보는 없다. 모두 DB에만 있고 서버 메모리에 두는 값은 없다.
- 운영자 화면의 주기 확인(`GET …/events/{eventId}/updates`의 `schedule`, I3)은 `ScheduleBoards.boardVersion`(작업본 `boardVersion`)을 쓴다.

## 인쇄본

[DEC-114](../../docs/product/PRODUCT_DECISIONS.md), [#960](https://github.com/BeomhyunPark/SCENE/issues/960)(로드맵 J11). 운영자 세션 쿠키. 새 테이블이 없고 쓰는 것도 없다. 컨트롤러는 `event/printout/PrintoutController`다. 일정표는 이 경로가 아니라 기존 [`GET …/schedule/published`](#일정표)를 쓴다.

### GET /api/v1/operator/events/{eventId}/printout

가장 최근 **조 편성 공개본**, **숙소 공개본**, **차량 공개본**을 종이에 맞게 한 번에 읽는다. 작업본은 읽지 않는다. 신청을 취소한 사람은 읽을 때마다 빠진다. 행사 상태로 막지 않는다. 감사·개인정보 기록은 없다.

- 권한: 유효한 `PARTICIPANT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`. 없으면 `403 FORBIDDEN`. 전화 끝 4자리(`phoneLast4`)는 유효한 `PARTICIPANT_CONTACT_READ`(또는 공간 `OWNER`·`ADMIN`)가 있을 때만 채워지고, 없으면 모든 `null`이며 `contactIncluded`가 `false`다. 전화 전체는 어느 경우에도 나가지 않는다.

```json
{
  "groups": {
    "publishedAt": "2027-01-20T12:00:00Z",
    "contactIncluded": true,
    "groups": [
      {
        "groupId": "…", "name": "1조",
        "members": [
          { "participantId": "…", "name": "가조장", "cohort": "94", "gender": "여", "room": "301호",
            "phoneLast4": "2001", "leader": true, "deputy": false }
        ]
      }
    ]
  },
  "rooms": {
    "publishedAt": "2027-01-20T12:10:00Z",
    "rooms": [
      { "roomId": "…", "name": "301호", "locationNote": "본관 3층",
        "members": [ { "participantId": "…", "name": "가조장", "group": "1조" } ] }
    ]
  },
  "rides": {
    "publishedAt": "2027-01-20T12:20:00Z",
    "rides": [
      { "rideId": "…", "leg": "OUTBOUND", "name": "1호차", "meetingPoint": "교회 앞",
        "departureDay": 1, "departureTime": "08:00",
        "members": [ { "participantId": "…", "name": "가조장", "group": "1조" } ] }
    ]
  }
}
```

- `rides`는 [안내 표지](../../docs/product/PRODUCT_DECISIONS.md)(DEC-187)가 쓴다. 갈 때 차량, 올 때 차량 순이고 항공편과 참가자의 차(카풀)는 없다. 기사 메모도 없다.
- 공개한 적이 없으면 `publishedAt: null`과 빈 목록이다(404가 아니다).
- 조·방·조원 순서는 공개본 그대로다. `gender`는 성별 질문의 현재 선택지 이름, 없으면 `null`. `room`·`group`은 상대 공개본의 이름이고 없으면 `null`.
- 조에 못 든 사람(미배정)과 숙박하지 않아 방이 없는 사람은 목록에 없다.

### 책자 표지

[DEC-190](../../docs/product/PRODUCT_DECISIONS.md) §15. [AI 디자인](#ai-디자인)을 쓸 때 앞표지의 그림을 이어 그린 뒤표지다. 디자인을 바꿀 때 화면이 포스터를 저장한 뒤 `PUT …/designs/booklet-cover`로 함께 저장한다([행사 디자인 저장](#행사-디자인-저장)과 같은 규칙, 읽기와 쓰기 모두 `PARTICIPANT_READ`).

```json
{ "poster": "<posterId>", "design": "<draftId>.1x9k2f", "back": "data:image/jpeg;base64,…" }
```

- `poster`가 지금 쓰는 포스터와 같을 때만 책자가 `back`을 쓴다. 다르거나 없으면 포스터의 가장자리 색을 잇는다. `back`은 명찰 템플릿의 그림과 같은 규칙이다.
- `design`은 지금 쓰는 디자인을 글자까지 가리키는 이름(80자까지)이다. 디자인 화면이 보고 있는 것과 쓰고 있는 것이 같은지 이것으로 안다.

### 안내 표지

방문·차량·식탁·장소에 붙이는 종이(DEC-187)의 디자인이다. 이름과 명단은 저장하지 않고 화면이 인쇄본(위)과 공개한 일정표에서 읽는다. 저장은 `GET·PUT /api/v1/operator/events/{eventId}/designs/{kind}`(행사 디자인 저장, V105)를 쓰고 버전·충돌·보관한 행사 규칙도 같다. 읽기와 쓰기 모두 유효한 `PARTICIPANT_READ`가 필요하다. 활성 공간 `OWNER`·`ADMIN`은 읽기만 된다.

`signs`는 고른 것이다.

```json
{ "design": "night", "color": "#0e6a7a", "each": false,
  "kinds": {
    "room":  { "roster": true,  "size": "a4",   "custom": false },
    "ride":  { "roster": false, "size": "a4",   "custom": false },
    "group": { "roster": false, "size": "tent", "custom": true },
    "place": { "roster": false, "size": "a4",   "custom": false } },
  "places": [ { "name": "화장실", "way": "left", "added": true } ] }
```

- `design`: `photo`·`tag`·`sunrise`·`night`·`leaf`·`rainbow`·`ridge`, 고르기 전에는 `null`. `color`는 `#rrggbb` 또는 `null`(포스터에서 뽑은 색). `each`는 하나씩 다른 색.
- `size`: `a4`·`a5`·`tent`(접어 세우기). `custom`이 `true`면 아래의 직접 꾸민 것을 쓴다.
- `places`: 화살표를 바꿨거나 직접 더한 곳. 60개까지, 이름은 100자까지이고 겹치지 않는다. `way`는 `left`·`up`·`right`·`down`·`none`, `added`는 일정표에 없어 직접 적은 곳.

`sign-frame`은 [AI 디자인](#ai-디자인)이 그린 테두리다. 디자인을 바꿀 때 화면이 포스터를 저장한 뒤 함께 저장한다.

```json
{ "poster": "<posterId>", "art": "data:image/jpeg;base64,…", "name": "#1c51ad", "text": "#5a2c0c", "panel": null }
```

- `design`이 `photo`이고 `poster`가 지금 쓰는 포스터와 같을 때만 쓴다. 다른 포스터를 올리면 표지는 그 포스터를 따른다.
- `art`는 명찰 템플릿의 그림과 같은 규칙(JPEG·PNG·WebP data URL, 크기 제한)이다. `name`은 이름과 화살표, `text`는 나머지 글자의 색, `panel`은 가운데가 고요하지 않을 때 글자 뒤에 대는 종이의 색이고 없으면 `null`.

`sign-room`·`sign-ride`·`sign-group`·`sign-place`는 직접 꾸민 표지다. [명찰 템플릿](#명찰-템플릿)과 같은 모양이고 카드는 297×210으로 고정이다. 넣을 수 있는 값은 `{이름}`·`{설명}`·`{행사 이름}`·`{조직 이름}`이고 요소가 셋 더 있다.

- `roster`(명단): `font`, `weight`, `size`(가장 큰 글씨, pt), `color`, `align`, `group`(조 이름도 쓸지)
- `arrow`(화살표): `color`. 방향은 장소마다 `places`의 값을 따른다.
- `art`(앱이 그리는 배경): `art`(`sunrise`·`night`·`leaf`·`rainbow`·`ridge`), `color`

## 일정표 붙여넣기

[DEC-104](../../docs/product/PRODUCT_DECISIONS.md), #623. 운영자 세션 쿠키. `POST`는 CSRF가 필요하다. 읽기(`schedule-paste`)는 저장하는 것이 없고, 저장은 아래 [`POST …/schedule/items/batch`](#post-apiv1operatoreventseventidscheduleitemsbatch)다. 감사 기록은 없다. 컨트롤러는 `event/schedule/paste/SchedulePasteController`다.

### `GET /api/v1/operator/schedule-paste`

```json
{ "available": true }
```

- 서버에 `ANTHROPIC_API_KEY`가 없으면 `false`다. 화면은 이때 "AI로 만들기"를 보이지 않는다("새로 짜기"도 같은 값을 본다). 응답은 `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/schedule-paste`

```json
{ "text": "1일차(1/22 금)\n오후 2시~3시 개회예배 본당\n4일차 9:00 해산" }
```

```json
{
  "items": [
    { "day": 1, "startTime": "14:00", "endTime": "15:00", "title": "개회예배", "place": "본당", "category": "WORSHIP",
      "problems": [], "original": { "day": "1", "startTime": "14:00", "endTime": "15:00" } },
    { "day": null, "startTime": "09:00", "endTime": null, "title": "해산", "place": null, "category": "MOVE",
      "problems": ["DAY_OUT_OF_PERIOD"], "original": { "day": "4일차", "startTime": "09:00", "endTime": "" } }
  ]
}
```

사진으로 받은 일정표(DEC-104 Follow-up 2026-12-09, #884):

```json
{ "text": "", "images": [ { "mediaType": "image/jpeg", "data": "/9j/4AAQSkZJRg…" } ] }
```

- `text` 0–6,000자(앞뒤 공백은 자른다), `images` 0–5장. **둘 중 하나는 있어야 한다**(둘 다 없으면 `400`, `field: text`). 함께 보내도 된다. 결과는 앞에서 100줄까지. 0줄일 수 있다.
- `images[]`: `mediaType`은 `image/jpeg`·`image/png`·`image/webp`, `data`는 base64(앞에 `data:` 없음). 한 장 디코딩 뒤 3MB까지, 첫 바이트가 `mediaType`과 맞아야 한다. 어긋나면 `400 VALIDATION_FAILED`(`errors[0].field: images`)이고 모델을 부르지 않으며 하루 상한도 세지 않는다. 화면은 긴 변 1,568px JPEG로 줄여 보낸다. nginx는 이 주소만 본문 21MB·대기 120초다.
- 화면은 사진 속 전화번호·이메일을 기기에서 검은 상자로 칠한 사본만 보낸다(원본은 보내지 않음). 서버는 사진이 있는 요청에서 모델이 쓴 제목·장소의 전화번호·이메일 모양을 지운다(글에서 온 연락처는 자리표시라 §2대로 되돌아온다).
- 사진은 저장하지 않는다. 이 요청 동안만 메모리에 있고 Messages API image 블록으로 한 번 보낸 뒤 버린다.
- 밖으로 가는 것: 행사 이름, 행사 기간(일차마다 `N일차 YYYY-MM-DD M월 D일 (요일)`), 붙여 넣은 글, 연락처를 칠한 사진. 글의 전화번호·이메일은 `[연락처N]`으로 바꿔 보내고 결과의 제목·장소에서 되돌린다. 사진 속 번호를 화면의 읽기 도구가 놓치고 운영자도 칠하지 않으면 그 번호는 사진에 남아 나간다(DEC-104 Follow-up 5의 한계).
- `day`·`startTime`·`endTime`은 서버 코드가 모델의 글자를 읽어 정한 값이다(DEC-104 §3). 읽지 못했거나 기간 밖이면 `null`이고 `problems`에 이유가 있다. `original`은 모델이 쓴 글자 그대로다.
- `problems`: `DAY_UNKNOWN`, `DAY_OUT_OF_PERIOD`, `START_UNKNOWN`, `END_UNKNOWN`, `END_NOT_AFTER_START`(끝이 시작과 같거나 빠름), `TITLE_REQUIRED`, `TITLE_TOO_LONG`(100자), `PLACE_TOO_LONG`(100자). `category`는 일곱 분류 중 하나(모르면 `OTHER`).
- `koreaTime`: 해외 행사에서 모델이 한국 시각으로 적은 일정(공항 집합, 인천 출발·도착)이면 `true`(#1411). 한국 행사는 늘 `false`. 해외 행사면 모델에게 현지 시간대와 한국과의 시차를 함께 보낸다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 일정 쓰기와 같은 `404`·`403 FORBIDDEN`(`SCHEDULE_WRITE`)·`409 EVENT_ENDED`·`409 EVENT_ARCHIVED`·`409 CONFLICT`(`reason: EVENT_PERIOD_REQUIRED`) → `400 VALIDATION_FAILED`(`errors[0].field: text`) → `429 AI_DAILY_LIMIT`(`scope`) → `502 AI_FAILED`.
- 하루 상한은 공지 다듬기와 같은 설정값(행사 30·공간 100번)을 기능 `SCHEDULE_PASTE`로 따로 센다. 모델을 부르기 전에 센다(실패도 센다). 사진 장수와 관계없이 한 번이 1회다.
- `502 AI_FAILED`: 시간 초과(90초), API 오류, 거절·출력 잘림, 읽을 수 없는 출력.
- 로그에는 행사 id·모델·사진 장수와 바이트 수·결과·줄 수·문제 줄 수·토큰 수·걸린 시간만 남는다. 글과 사진은 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/schedule-draft/stream`

"새로 짜기"([DEC-149](../../docs/product/PRODUCT_DECISIONS.md), #1376). 행사 정보로 일정표 초안을 짜서 한 줄씩 보낸다. 저장하는 것이 없다. 권한·행사 상태·기간·입력 검사는 `schedule-paste`와 같고, 본문은 모두 없어도 된다.

```json
{
  "text": "작년 일정표나 이번 행사 메모",
  "images": [ { "mediaType": "image/jpeg", "data": "/9j/4AAQSkZJRg…" } ],
  "answers": { "startTime": "05:00", "endTime": "14:00", "include": ["봉사", "바비큐"], "pace": "RELAXED" }
}
```

`answers`(#1414)는 화면에서 눌러 고른 답이고 칸마다 없어도 된다. `startTime`·`endTime`은 `HH:mm`이다. 행사 시간대가 `Asia/Seoul`이면 모이는 시각과 마치는 시각이고, 아니면 첫날 한국을 떠나는 비행기(한국 시간)와 마지막 날 현지를 떠나는 비행기(현지 시각)다. 서버가 다른 쪽 시각을 계산해 둘 다 AI에 보낸다. `include`는 30자까지 20개, `pace`는 `RELAXED`·`NORMAL`·`FULL`. 모양이 다르면 `400`(`field: answers`).

`200 text/event-stream`:

```
event: item
data: {"day":1,"startTime":"14:00","endTime":"15:00","title":"도착","place":null,"category":"MOVE","problems":[],"original":{"day":"1","startTime":"14:00","endTime":"15:00"}}

event: done
data: {}
```

- DEC-163부터 있을 때만 업무 제목(30개까지)과 같은 종류로 가장 최근에 끝난 행사의 이름·회고(`task-suggest`와 같은 규칙, 800자까지)도 AI에 보낸다.
- `item`은 `schedule-paste`의 한 줄과 같다(같은 코드 검사). 100줄까지.
- 첫 줄 앞의 실패는 보통의 오류 응답이다(`404`·`403`·`409`·`400`·`429`·`502 AI_FAILED`). 첫 줄 뒤에 끊기면 `event: failed`, `data: {"code":"AI_FAILED"}`로 끝나고 받은 줄은 그대로 쓸 수 있다.
- 크레딧은 끝까지 받았을 때만 차감한다. 하루 상한은 `SCHEDULE_DRAFT`로 따로 센다.

## 회고

컨트롤러는 `event/retrospective/RetrospectiveController`다. 행사당 글 하나다(DEC-067 Follow-up 2026-11-16). `Idempotency-Key`는 읽지 않는다.

판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 본문(`400`) → 행사 상태(`409`) → version(`409`)이다.

### `GET /api/v1/operator/events/{eventId}/retrospective`

읽기는 effective `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`이다. 모든 행사 상태에서 읽는다.

`200`

```json
{ "text": "…", "version": 2, "updatedAt": "2026-11-16T03:00:00Z", "updatedByDisplayName": "Local owner" }
```

아직 저장한 적이 없으면 `{ "text": "", "version": 0, "updatedAt": null, "updatedByDisplayName": null }`다. `404`가 아니다.

### `PUT /api/v1/operator/events/{eventId}/retrospective`

```json
{ "text": "…", "expectedVersion": 0 }
```

쓰기는 effective `EVENT_UPDATE`다(행사 OWNER·MANAGER 기본, STAFF는 개인별 GRANT 가능). `text`는 문자열이고 0~10,000자(잠정)다. 없거나 길면 `400 VALIDATION_FAILED`이고 필드는 `text`다. `expectedVersion`은 0 이상의 정수다. 없으면 필드는 `expectedVersion`이다.

행사가 `ENDED`일 때만 저장한다. `ARCHIVED`는 `409 EVENT_ARCHIVED`, `DRAFT`·`ACTIVE`는 `409 INVALID_STATE_TRANSITION`(`eventStatus`)이다. 저장된 version이 `expectedVersion`과 다르면 `409 CONCURRENT_MODIFICATION`이고 확장 필드 `version`이 지금 version이다. 처음 저장은 `expectedVersion: 0`이다.

`200` 본문은 읽기와 같다. version이 1 오른다. 저장마다 audit `EVENT_RETROSPECTIVE_UPDATED` 한 줄을 남기고 details는 `{ "version" }`뿐이다. 본문은 audit·로그·오류 응답에 넣지 않는다.

## 결과 보고서

[DEC-183](../../docs/product/PRODUCT_DECISIONS.md), #1507. 컨트롤러는 `event/report/EventReportController`다. 화면이 쓰는 나머지(행사·개요·신청 요약·정산표·설문 결과·회고)는 각자의 API로 읽고 권한도 각자의 것이다.

### `GET /api/v1/operator/events/{eventId}/report`

권한과 판정 순서는 [회고](#회고) 읽기와 같다. 모든 행사 상태에서 읽는다.

`200`

```json
{ "applied": 128, "attended": 121, "peopleCleared": false }
```

`applied`는 지금 `SUBMITTED`인 신청 수, `attended`는 도착으로 기록된 사람 수다(날마다 체크인하는 행사는 날짜와 상관없이 한 사람을 한 번 센다). 둘 다 [참가자 개인정보 삭제](#참가자-개인정보-삭제)가 남긴 `kept`를 모두 더한다. 삭제를 한 번이라도 했으면 `peopleCleared`가 `true`다.

## 참가자 개인정보 삭제

끝난 행사의 참가자 개인정보를 한 번에 지운다([DEC-113](../../docs/product/PRODUCT_DECISIONS.md), #12 J12, #970). 컨트롤러는 `event/privacycleanup/PrivacyCleanupController`, 서비스는 `PrivacyCleanupService`다. 스키마는 `V49__event_privacy_cleanups.sql`. `Idempotency-Key`는 읽지 않는다.

권한은 그 행사의 `OWNER`(인계가 끝나지 않은)이거나 활성 공간 `OWNER`다. 권한 키를 보지 않는다. `MANAGER`·`STAFF`·행사 역할 없는 공간 `ADMIN`은 `403 FORBIDDEN`이다. 판정 순서는 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403`) → 행사 상태(`409`) → 본문(`400`)이다.

### `GET /api/v1/operator/events/{eventId}/privacy-cleanup`

모든 행사 상태에서 읽는다(미리보기).

`200`

```json
{
  "eventStatus": "ENDED",
  "participants": 0,
  "lastRun": {
    "executedAt": "2027-03-02T01:00:00Z",
    "executedByDisplayName": "Local owner",
    "deletedParticipants": 120,
    "deletedRows": 2140,
    "kept": {
      "submitted": 118, "withdrawn": 2, "checkedIn": 112, "groups": 12, "rooms": 20,
      "meals": [ { "day": 1, "date": "2027-01-22", "slotId": "d1-dinner", "meal": "DINNER", "planned": 110, "arrived": 104 } ]
    }
  }
}
```

`participants`는 지금 행사에 남은 참가자 행 수다. 한 번도 실행하지 않았으면 `lastRun`은 `null`이다. `kept`는 실행 순간의 익명 숫자이고 이름·전화·답·참가자 id는 없다. `meals`는 [식수 현황](#식수-현황)과 같은 계산이고 신청서에 끼니 칸이 없으면 빈 배열이다.

### `POST /api/v1/operator/events/{eventId}/privacy-cleanup`

```json
{ "eventName": "2027 겨울 수련회" }
```

CSRF가 필요하다. 행사가 `ENDED`·`ARCHIVED`일 때만 실행한다. 아니면 `409 INVALID_STATE_TRANSITION`(`eventStatus`)이다. `eventName`이 없거나 행사 이름과 다르면(앞뒤 공백만 무시) `400 VALIDATION_FAILED`, 필드 `eventName`이고 아무것도 지우지 않는다.

한 트랜잭션에서 익명 숫자를 센 뒤 그 행사의 `answers`, `application_operations`, `application_status_logs`, `application_seen_revisions`, `privacy_logs`, `notifications`, `checkin_logs`, `checkins`, `group_assignment_logs`, `group_assignments`, `group_publications`, `room_assignment_logs`, `room_assignments`, `room_publications`, `participant_push_subscriptions`, `participant_sessions`, `participant_access`, `applications`, `participants`, `event_roster_sheets`, `notice_photos`, `event_survey_responses`, `departure_logs`, `departures`(데려간 사람 `picked_up_by` 포함, #1229), `ride_assignment_logs`, `ride_assignments`, `ride_publications` 행을 모두 지운다. 행사·질문·조·방(조원 없이)·차량(탄 사람 없이)·설문 문항(응답 없이)·일정·공지·업무·운영자·회고·audit는 남는다. 목록은 `PrivacyCleanupTables`이고, `event_id`가 있는 테이블이 둘 중 어디에도 없으면 `PrivacyCleanupHttpIT`가 실패한다.

`200` 본문은 읽기와 같다(`participants: 0`). 실행마다 `event_privacy_cleanups` 한 줄과 audit `EVENT_PRIVACY_CLEANED` 한 줄을 남기고, audit details는 `{ "participants", "rows" }`뿐이다. 되돌릴 수 없다. 다시 실행해도 된다(남은 사람이 없으면 0건을 지우고 기록만 남는다). 지운 뒤 조 편성·숙소·체크인·식수 현황·회고 초안·변경 기록은 사람이 없는 상태로 읽힌다.

## 설문

행사 뒤 참가자 만족도 설문이다([DEC-116](../../docs/product/PRODUCT_DECISIONS.md)). 행사당 하나다. 컨트롤러는 `event/survey/SurveyController`(운영자)와 `ParticipantSurveyController`(참가자)다. 문항 하나의 모양은 신청서 필드([필드 객체](#post-apiv1operatoreventseventidformsformidfields))와 같고 `kind`는 늘 `CUSTOM`, `hidden`은 늘 `false`다. 검사도 신청서와 같다(`FieldRules`, `AnswerEvaluator`).

운영자 판정 순서는 회고와 같다: 행사 없음·멤버 아님(`404`·`403 NOT_A_MEMBER`) → 권한(`403 FORBIDDEN`) → 본문(`400`) → 행사 상태(`409`) → version·잠금(`409`). 읽기·결과·CSV는 유효 `EVENT_READ` 또는 활성 공간 `OWNER`·`ADMIN`, 문항 저장·열기·닫기는 유효 `EVENT_UPDATE`다.

### 설문 객체 (운영자)

```json
{
  "status": "OPEN",
  "open": true,
  "questions": [{ "fieldId": "…", "kind": "CUSTOM", "label": "전체 만족도", "answerType": "SINGLE_CHOICE", "required": true, "config": { "options": [{ "optionId": "opt_score1", "label": "1" }], "display": "BUTTONS" }, "showWhen": null, "hidden": false }],
  "version": 3,
  "openedAt": "2027-01-24T09:00:00Z",
  "closedAt": null,
  "updatedAt": "2027-01-24T09:00:00Z",
  "updatedByDisplayName": "김OO",
  "responseCount": 12,
  "participantCount": 45,
  "locked": true
}
```

- `status`는 저장된 상태 `DRAFT`·`OPEN`·`CLOSED`다. `open`은 지금 참가자가 답할 수 있는지(`OPEN`이고 행사가 `ENDED`)다.
- 저장한 적이 없으면 `version` 0, `status` `DRAFT`, 추천 문항 4개(전체 만족도 1–5 버튼·좋았던 프로그램·아쉬운 점·다음에도 참여할까요?)다. 추천 문항의 `fieldId`는 행사마다 고정이라 처음 저장할 때 그대로 보낸다.
- `participantCount`는 지금 `SUBMITTED` 신청이 있는 참가자 수, `locked`는 응답이 하나라도 있는지다.

### `GET /api/v1/operator/events/{eventId}/survey`

`200` 설문 객체. 모든 행사 상태에서 읽는다.

### `PUT /api/v1/operator/events/{eventId}/survey/questions`

CSRF가 필요하다.

```json
{ "questions": [{ "fieldId": "…", "label": "…", "answerType": "LONG_TEXT", "required": false, "description": null, "config": {}, "showWhen": null }], "expectedVersion": 3 }
```

- 목록 전체를 바꾼다. 1–20개. `fieldId`가 있으면 지금 목록(저장 전이면 추천 문항)에 있는 문항이어야 하고, 없으면 새 문항이다. 보기 `optionId`도 신청서처럼 있던 것이거나 없어야 한다. 아니면 `400 VALIDATION_FAILED`(필드 `questions`·`config` 등 신청서와 같은 이름).
- 처음 저장은 `expectedVersion: 0`. 다르면 `409 CONCURRENT_MODIFICATION`(확장 필드 `version`).
- 응답이 있으면(`locked`) 유형 변경·있던 보기 삭제·표시 조건 변경·문항 삭제는 `409 FIELD_LOCKED`다.
- 보관된 행사는 `409 EVENT_ARCHIVED`. 그 밖의 상태에서는 저장된다(미리 준비).
- `200` 설문 객체. 감사 `EVENT_SURVEY_UPDATED`(`{"version"}`).

### `POST /api/v1/operator/events/{eventId}/survey/open`

CSRF가 필요하다. 본문 없음. 행사가 `ENDED`일 때만(`ARCHIVED`는 `409 EVENT_ARCHIVED`, 그 밖은 `409 INVALID_STATE_TRANSITION`과 `eventStatus`). 저장한 적이 없으면 추천 문항을 저장하고 연다. 이미 열려 있으면 그대로 `200`.
참가자 세션 창(종료일+1+`sessionDaysAfterEnd`일)이 지났으면 아무도 답할 수 없으므로 열지 않고 알림도 보내지 않는다: `409 EVENT_ENDED`(`reason` `SESSION_WINDOW_PASSED`). 이미 열려 있으면 이 검사 없이 그대로 `200`.

- **처음 열 때만** 지금 `SUBMITTED` 참가자 모두에게 알림 `SURVEY_OPENED`(`target` `{ "type": "SURVEY", "id": 행사 id }`, 제목 "설문이 열렸어요", 본문 없음)를 넣는다. 다시 열어도 넣지 않는다. 웹 푸시는 없다.
- 참가자 `updates.home`이 오른다. 감사 `EVENT_SURVEY_OPENED`.

### `POST /api/v1/operator/events/{eventId}/survey/close`

CSRF가 필요하다. 열려 있지 않으면 그대로 `200`. 응답은 남는다. 보관된 행사는 `409 EVENT_ARCHIVED`. `updates.home`이 오른다. 감사 `EVENT_SURVEY_CLOSED`.

### `GET /api/v1/operator/events/{eventId}/survey/results`

```json
{
  "responseCount": 12,
  "participantCount": 45,
  "questions": [
    { "fieldId": "…", "label": "전체 만족도", "answerType": "SINGLE_CHOICE", "answered": 12,
      "options": [{ "optionId": "opt_score5", "label": "5", "count": 7 }], "yes": null, "no": null, "texts": [] },
    { "fieldId": "…", "label": "다음에도 참여할까요?", "answerType": "YES_NO", "answered": 12,
      "options": null, "yes": 10, "no": 2, "texts": [] },
    { "fieldId": "…", "label": "아쉬운 점", "answerType": "LONG_TEXT", "answered": 5,
      "options": null, "yes": null, "no": null, "texts": ["…"] }
  ]
}
```

- **이름·전화·응답 시각·참가자 id는 없다.** `texts`는 서술형·숫자·날짜 답과 객관식의 기타 글이고 응답 id(무작위) 순이다. `Cache-Control: no-store`. 감사 없음.

### `POST /api/v1/operator/events/{eventId}/survey/export`

CSRF가 필요하다. 본문은 신청자 명단과 같은 `{ "purpose", "password" }`다(#1406). `200`은 암호 걸린 .xlsx(`survey.xlsx`)다. 첫 줄은 문항 제목, 한 줄에 응답 하나, 이름·시각 열은 없다. 예/아니요는 문항의 `yesLabel`·`noLabel` 또는 "예"·"아니요", 객관식은 보기 이름을 ", "로 잇는다. 헤더 `X-Export-Count`. 감사 `EVENT_SURVEY_EXPORTED`(`{"count", "protected": true}`), 처리 기록 `DOWNLOAD`(용도, 사람 없음).

### `GET /api/v1/participant/survey`

참가자 세션 쿠키(없으면 `401`). 한 번이라도 열린 설문(`OPEN`·`CLOSED`)이고 행사가 `ENDED`·`ARCHIVED`일 때만 `200`, 아니면 `404 RESOURCE_NOT_FOUND`다. `Cache-Control: no-store`.

```json
{ "open": true, "questions": [ "…공개 필드 모양…" ], "response": { "answers": [{ "fieldId": "…", "value": { "optionId": "opt_score5" } }], "submittedAt": "…", "updatedAt": "…" } }
```

`response`는 아직 내지 않았으면 `null`이다. 내 답만 있다.

### `PUT /api/v1/participant/survey/response`

CSRF가 필요하다. 본문은 공개 신청과 같은 `{ "answers": [{ "fieldId", "value" }] }`다. `open`이 아니면 `409 SURVEY_CLOSED`. 답은 신청서와 같이 검사하고(숨겨진 문항의 답은 버린다) 틀리면 `400 APPLICATION_VALIDATION_FAILED`다. 한 사람 한 응답이고 다시 내면 바꾼다. `200`은 `GET`과 같은 본문이다. 감사 없음.

### 저장과 삭제

`V50__event_surveys.sql`. `event_surveys`(행사당 한 행, `questions` jsonb, `status`, `version`, `opened_at`·`closed_at`·`notified_at`), `event_survey_responses`(`(event_id, participant_id)` 유일, `answers` jsonb). 참가자 행이 지워지면 응답도 지워진다(`ON DELETE CASCADE`). 행사 영구 삭제(`EventPurge`)는 둘 다 지운다. 개인정보 일괄 삭제는 응답을 모두 지운다(DEC-116 §6).

## 식수 현황

끼니마다 신청 기준 예정 식수와 도착을 반영한 식수를 나란히 준다([#454](https://github.com/BeomhyunPark/SCENE/issues/454), [DEC-089](../../docs/product/PRODUCT_DECISIONS.md)). 끼니마다 세지 않는다(로드맵 결정 1). 숫자는 신청 답과 [도착 체크인](#체크인)만으로 계산한다. 컨트롤러는 `event/application/MealCountController`, 서비스는 `MealCountService`, 계산 규칙은 `MealTally`다.

### `GET /api/v1/operator/events/{eventId}/meal-counts`

**권한과 기본 동작**
- 권한은 [신청 집계](#get-apiv1operatoreventseventidapplicationssummary)·체크인 현황과 같다. 유효한 `EVENT_READ`, 또는 활성 공간 `OWNER`·`ADMIN`이다. 판정 순서는 `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN`이다.
- 행사 상태로 막지 않는다. audit는 남기지 않는다. 저장하지 않고 요청마다 센다. 화면은 10초마다 다시 읽는다.
- **숫자만 있다.** 이름·전화·참가자 id·신청 id는 없다.

`200`

```json
{
  "eventStatus": "ACTIVE",
  "asOf": "2027-01-22T05:05:00Z",
  "nextSlotId": "opt_d1_dinner",
  "submitted": 62,
  "checkedIn": 41,
  "allergy": 3,
  "unknown": { "count": 2, "arrived": 1 },
  "days": [
    {
      "day": 1, "date": "2027-01-22", "label": "1월 22일 (금)",
      "slots": [
        {
          "slotId": "opt_d1_dinner", "meal": "DINNER", "label": "저녁",
          "startTime": "17:30", "timeFromSchedule": true, "passed": false,
          "planned": 60, "arrived": 41, "coming": 11, "missing": 8, "reflected": 52
        }
      ]
    }
  ]
}
```

- **세는 사람:** `SUBMITTED` 신청(`submitted`). 참가자가 고친 신청(A4)은 현재 답으로, 취소된 신청(A7)은 빠진 채로 센다. 참석 칸은 신청 집계 `meals`와 같은 규칙(`MealSlots.attended`)이라 `planned`는 집계의 `count`와 같다.
- **칸:** 식사(아침·점심·저녁)만 준다. 집회 칸은 `days`에 없지만 아래 "지금 칸" 계산에는 들어간다. 설정이 없거나 식사 칸이 없으면 `days: []`, `nextSlotId: null`이다.
- **도착:** 현재 `CHECKED_IN`인 체크인(`checkedIn`). 취소한 체크인은 안 온 사람이다.
- **시각:** `startTime`은 일정표 작업본에서 그 `slotId`를 가진 항목의 시작 시각이고(`timeFromSchedule: true`), 없으면 기본 시각(아침 `08:00`, 점심 `12:00`, 저녁 `18:00`, 집회 `19:30`)이다. 시각의 출처는 일정표 하나다(DEC-090 §3): 설정을 저장하면 칸마다 항목이 저절로 생기므로([식사·집회 칸](#식사집회-칸)) 보통 `timeFromSchedule: true`이고, 운영자가 일정표에서 저녁을 `18:30`으로 고치면 여기도 `18:30`이다. `false`(기본 시각)는 운영자가 그 칸의 항목을 지웠거나 연결을 끊었을 때다. 응답 모양은 같다. 행사 시간대(`timeZone`, 기본 Asia/Seoul, DEC-131) 기준이다. 칸은 시작 1시간 뒤에 `passed: true`가 된다. 지나지 않은 첫 칸(집회 포함)이 지금 칸이고, `nextSlotId`는 지금 칸이거나 그 뒤인 첫 식사 칸이다. 모두 지났으면 `null`이다. `asOf`는 서버가 계산한 시각이다.
- **칸의 숫자:** 그 칸에 참석하는 사람(`planned`)을 나눈다. 도착했으면 `arrived`. 안 왔고 그 칸의 도착 예정 칸(그 칸을 포함하는 연속 참석 칸 묶음의 첫 칸, `ArrivalSlots.dueSlot`)이 지금 칸이거나 그 뒤면 `coming`, 이미 지났으면 `missing`. `reflected` = `arrived` + `coming`(도착 반영 식수), `planned` = `arrived` + `coming` + `missing`이다.
- **떠남 (#964, DEC-117 §7, 2026-12-10 사용자 결정).** 도착한 사람에게 [떠남](#떠남) 기록이 있으면, **떠남 기록 시각 이후에 시작하는 칸**(시작 시각 ≥ 떠남 시각, 시작 시각은 위와 같이 일정표 작업본 또는 기본 시각)에서 그 사람을 `arrived`에서 뺀다. `planned`는 그대로(신청 기준)라서 그 칸은 `planned` = `arrived` + `coming` + `missing` + (떠난 사람)이다. 떠난 사람 수는 따로 주지 않는다(화면에 새 숫자 없음). 떠남을 취소하면 다시 `arrived`에 든다. 체크인 명단의 도착 상태(`arrival`)는 바뀌지 않는다(떠난 사람은 `ARRIVED`).
- **`allergy`**(더하기만): 알레르기 답이 있는 신청 수다. 라벨에 `알레르기`가 든, 켜 둔 글 질문(짧은 글·긴 글)의 답을 보고, 비었거나 "없음"·"해당 없음"·"X"·"-" 같은 답은 세지 않는다. 신청서에 그런 질문이 없으면 `0`이고, 설정이 없거나 식사 칸이 없어도 센다. 사람은 알려 주지 않고 수만 준다. 누구인지는 체크인 명단 `allergy`에 있다.
- **`unknown`:** 참석 칸을 모르는 신청(답 없음·꺼진 질문·거꾸로 된 범위). 어느 칸에도 세지 않는다(신청 집계 `meals.unanswered`와 같은 수). `arrived`는 그중 도착한 수다.
- 주방에 보낼 글을 복사하는 기능(DEC-089 §9)은 만들었다가 사용자 결정으로 뺐다(2026-11-25). 응답은 바뀌지 않았다.
- 화면(2026-11-25부터)은 식사마다 `planned`(예정)·`arrived`(도착)와 `passed`(지난 식사에만 "식사 완료"), 그리고 `nextSlotId`·`label`·`startTime`만 쓴다. `coming`·`missing`·`reflected`·`timeFromSchedule`·`unknown`·`submitted`·`checkedIn`은 응답에 남아 있고 E4(`missing`과 "왔어야 함"이 같은 수)와 시험이 쓴다.

## 변경 기록

행사 안에서 누가 언제 무엇을 바꿨는지 최신부터 한 목록으로 준다([#280](https://github.com/BeomhyunPark/SCENE/issues/280), [DEC-094](../../docs/product/PRODUCT_DECISIONS.md)). 새로 저장하지 않고 이미 쌓이는 기록(`checkin_logs`, `group_assignment_logs`, `room_assignment_logs`, `applications` revision, `application_status_logs`, `audit_logs`)을 읽기만 한다. 컨트롤러는 `event/history/HistoryController`, 서비스는 `HistoryService`, 쿼리는 `HistoryQueryMapper.xml`이다.

### `GET /api/v1/operator/events/{eventId}/history?category=&cursor=&limit=`

**권한과 기본 동작**
- 행사 운영자(`event_users`)이면서 유효한 `AUDIT_LOG_READ`가 있어야 한다. OWNER·MANAGER는 기본으로 갖고 STAFF는 없다(DEC-079). 판정 순서는 `404`·`403 NOT_A_MEMBER` → `403 FORBIDDEN`이다. 행사 운영자가 아닌 공간 OWNER·ADMIN도 `403 FORBIDDEN`이다.
- 행사 상태로 막지 않는다. audit는 남기지 않는다. `Cache-Control: no-store`.
- `category`: `CHECKIN`·`GROUP`·`ROOM`·`PUBLICATION`·`APPLICATION` 중 하나, 없으면 전체. 그 밖의 값은 `400 VALIDATION_FAILED`(필드 `category`).
- `limit`: 1–100, 없으면 50. 그 밖은 `400 VALIDATION_FAILED`(필드 `limit`).
- `cursor`: 앞 응답의 `nextCursor`를 그대로 넘긴다. 읽을 수 없는 값은 `400 VALIDATION_FAILED`(필드 `cursor`). 순서는 (`occurredAt`, `entryId`) 내림차순이고 cursor는 그 키셋이다. 앞 페이지를 읽은 뒤 새 줄이 생겨도 다음 페이지가 밀리거나 겹치지 않는다.

`200`

```json
{
  "items": [
    {
      "entryId": "1b2c…",
      "kind": "CHECKIN_CANCELLED",
      "category": "CHECKIN",
      "occurredAt": "2027-01-22T05:05:00.123456Z",
      "actor": { "type": "OPERATOR", "name": "박운영" },
      "participant": { "participantId": "…", "applicationId": "…", "name": "김하나" },
      "from": null,
      "to": null,
      "notice": null,
      "changedFields": [],
      "changes": []
    }
  ],
  "nextCursor": "MjAyNy0wMS0yMlQwNTowNTowMC4xMjM0NTZaXzFiMmM…"
}
```

| `category` | `kind` | 출처 | 채워지는 값 |
| --- | --- | --- | --- |
| `CHECKIN` | `CHECKED_IN`, `CHECKIN_CANCELLED` | `checkin_logs` | `participant` |
| `GROUP` | `GROUP_MOVED` | `group_assignment_logs` `MOVE` | `participant`, `from`·`to`(조 이름, `null`은 미배정) |
| | `GROUP_LEADER_SET`, `GROUP_LEADER_CLEARED` | 〃 `LEADER` | `participant`, `to`(지정) 또는 `from`(해제) |
| | `GROUP_DEPUTY_SET`, `GROUP_DEPUTY_CLEARED` | 〃 `DEPUTY`(DEC-112) | `participant`, `to`(지정) 또는 `from`(해제) |
| | `GROUP_DELETED` | 〃 `GROUP_DELETED` | `participant`(조가 지워져 미배정이 된 사람) |
| `ROOM` | `ROOM_MOVED` | `room_assignment_logs` `MOVE` | `participant`, `from`·`to`(방 이름) |
| | `ROOM_DELETED` | 〃 `ROOM_DELETED` | `participant` |
| `PUBLICATION` | `GROUPS_PUBLISHED`, `ROOMS_PUBLISHED`, `SCHEDULE_PUBLISHED` | `audit_logs` | — |
| | `NOTICE_PUBLISHED`, `NOTICE_UPDATED`, `NOTICE_REMINDED`, `NOTICE_ARCHIVED`, `NOTICE_UNARCHIVED` | `audit_logs` | `notice`(`noticeId`, 지금 `title`; 지운 초안이면 `title: null`) |
| | `EVENT_RETURNED_TO_DRAFT`(준비 중으로 돌아감, DEC-111) | `audit_logs` | — |
| | `EVENT_DATES_SHIFTED` | `audit_logs` | `changedFields`(옮기기 전·뒤 기간 `YYYY-MM-DD~YYYY-MM-DD` 두 개, #916) |
| `APPLICATION` | `APPLICATION_REVISED` | `applications` revision 2 이상 | `participant`, `changedFields`(바뀐 질문 제목, 저장 당시 제목), `changes`(아래) |
| | `PARTICIPANT_ADDED` | `applications` revision 1 `OPERATOR` | `participant` |
| | `APPLICATION_WITHDRAWN`, `APPLICATION_RESTORED` | `application_status_logs` | `participant` |
| | `FEE_CONFIRMED`, `FEE_UNCONFIRMED`(입금 확인·취소, DEC-132) | `audit_logs` | `participant`. 읽는 사람에게 `FINANCE_READ`가 있을 때만 |

- `actor.type`은 `OPERATOR`(운영자, `name`은 표시 이름) 또는 `PARTICIPANT`(참가자 본인, `name`은 그 참가자 이름)다.
- `participant.applicationId`는 그 참가자의 **지금** 신청(가장 높은 revision)이라 줄을 누르면 지금 신청 상세가 열린다. 이름도 지금 이름이다.
- 조·방 이름은 지금 이름이고, 지운 조·방은 `null`이다.
- `changes`([#1279](https://github.com/BeomhyunPark/SCENE/issues/1279), DEC-094 Follow-up 2026-12-18): 모든 줄에 있는 배열이고 `APPLICATION_REVISED`에서만 채운다. 읽는 사람에게 유효한 `PARTICIPANT_READ`가 있을 때 바뀐 질문마다 `{ "label", "from", "to" }`를 `changedFields`와 같은 순서로 준다. `from`·`to`는 그 revision과 바로 앞 revision의 답을 운영자가 읽는 글로 바꾼 값이다(CSV와 같은 규칙, `AnswerText`). 답이 없던 쪽은 `""`다. 전화 질문은 `from`·`to`가 둘 다 `null`이다. `PARTICIPANT_READ`가 없으면 `[]`이고 `changedFields`는 그대로다. 값은 따로 저장하지 않고 두 revision의 답에서 읽는다(DEC-078 §4).
- 담지 않는 것: 전화, 신청 수정 밖의 답 값, 취소 사유, 운영 메모. 취소에 딸려 조·방에서 빠지는 줄(`WITHDRAWN`), 참가자 본인의 처음 신청, 같은 사실이 전용 기록에도 있는 `audit_logs`(`CHECKIN_*`, `APPLICATION_REVISED_BY_OPERATOR`, `PARTICIPANT_ADDED`, `APPLICATION_WITHDRAWN`·`RESTORED`)는 담지 않는다.
- 읽기 비용: 출처마다 (행사, 시각, id) 인덱스(V31)로 `limit + 1`줄까지만 읽고 합친 뒤 자른다.

## 응답에 안 나오는 기록

일부 성공은 응답 밖에 행을 남긴다. 그중 행사 안 변경은 [변경 기록](#변경-기록)이 읽고, 나머지 행을 읽는 URL은 없다.

### `audit_logs`

값이 실제로 바뀔 때만 남긴다. 저장하지 않은 같은 값, `NO_CHANGE`, `ALREADY_IN_STATE`, `ALREADY_DONE`, `ALREADY_OPEN`, `ALREADY_ACCEPTED`는 남기지 않는다. 권한 override가 요청과 같으면 남기지 않는다. 운영자 역할 변경은 역할이 같아도 override를 지우고 한 줄 남긴다.

| `action` | 언제 |
| --- | --- |
| `EVENT_ACTIVATE`, `EVENT_END`, `EVENT_REOPEN`, `EVENT_ARCHIVE`, `EVENT_UNARCHIVE` | 행사 상태가 실제로 옮겨질 때 |
| `EVENT_RETURNED_TO_DRAFT` | 상태 명령 없이 `ACTIVE`가 `DRAFT`로 돌아갈 때([DEC-111](../../docs/product/PRODUCT_DECISIONS.md)). 시작일을 오늘 뒤로 옮긴 저장은 detail `{"cause":"START_DATE_MOVED","startDate":{"from","to"},"cancelledCheckIns":N}`, 저장한 운영자. #917 마이그레이션(`V48`)은 `{"cause":"MIGRATION_917","from":"ACTIVE","to":"DRAFT"}`, 마지막 `ACTIVATE`(없으면 `REOPEN`) 실행자, 없으면 그 행사 Owner. `event_lifecycle_transitions`에는 쓰지 않는다 |
| `EVENT_USER_ROLE_CHANGED` | 운영자 역할을 다시 쓸 때 |
| `EVENT_USER_PERMISSIONS_REPLACED` | 권한 override 내용이 바뀔 때 |
| `CHECKIN_CREATED`, `CHECKIN_CANCELLED` | 체크인·취소가 기록을 만들 때. `ALREADY_…`와 같은 키 재전송은 남기지 않는다([체크인 감사 로그](#감사-로그)) |
| `ROOMS_PUBLISHED` | 숙소 배정을 공개할 때. `ALREADY_PUBLISHED`는 남기지 않는다 |
| `GROUPS_PUBLISHED` | 조 편성을 공개할 때. `ALREADY_PUBLISHED`는 남기지 않는다. detail은 [이력과 감사 로그](#이력과-감사-로그) |
| `SCHEDULE_PUBLISHED` | 일정표를 공개할 때(저장하고 바로 공개 포함). `ALREADY_PUBLISHED`는 남기지 않는다. detail은 [일정표 기록과 저장](#기록과-저장) |
| `APPLICATIONS_EXPORTED` | 신청자 CSV를 내려받을 때마다. detail은 `count`뿐이다([신청자 CSV](#post-apiv1operatoreventseventidapplicationsexport)) |
| `OWNER_TRANSFER_ACCEPTED` | 소유권 이전을 처음 수락할 때. 다시 수락하면 더 쓰지 않는다 |
| `EVENT_ACCESS_REVOKED` | 운영자 제거 또는 공간 탈퇴로 그 행사 접근이 끊길 때. 탈퇴에서 유지한 행사는 끊지 않는다 |
| `TASK_ASSIGNEE_CLEARED` | 그 제거 또는 탈퇴가 그 사람을 업무 담당자에서 뺄 때. `DONE`과 `CANCELLED`를 포함해 담당인 업무마다 한 줄. 다른 담당자는 그대로다 |
| `TASK_ITEM_CHECKED`, `TASK_ITEM_UNCHECKED` | 체크 값이 바뀔 때 |
| `TASK_COMPLETED` | 업무가 `DONE`이 될 때 |
| `APPLICATION_OPERATION_UPDATED` | 신청의 운영 정보(운영 메모)를 저장할 때마다. details는 `applicationId`·`version`·`fields`뿐이고 메모 본문은 없다(#335) |
| `TASK_REOPENED` | `DONE` 업무가 다시 열릴 때 |
| `PARTICIPANT_SIGN_IN_RESET` | 운영자가 "생년월일로 들어오게 하기"를 할 때마다. detail은 `participantId`·`kakaoUnlinked`(카카오 연결을 풀었는지)이고 생년월일은 없다(DEC-121). 예전 기록의 `PARTICIPANT_PIN_RESET`(6자리 초기화)은 그대로 남는다 |
| `APPLICATION_WITHDRAWN` | 운영자가 신청을 취소할 때. detail은 `applicationId`·`participantId`·`groupRemoved`·`reasonGiven`·`blockReapply`이고 사유 본문은 없다(DEC-084) |
| `APPLICATION_RESTORED` | 운영자가 취소한 신청을 되돌릴 때. detail은 `applicationId`·`participantId`(DEC-084). 참가자의 재신청 복귀는 audit 없이 `application_status_logs`에만 남는다 |
| `APPLICATION_REVISED_BY_OPERATOR` | 운영자가 참가자 대신 신청을 고쳐 새 revision이 생길 때. detail은 `applicationId`·`previousApplicationId`·`participantId`·`revision`·`fieldIds`이고 답 값은 없다(DEC-088) |
| `PARTICIPANT_ADDED` | 운영자가 참가자를 직접 추가할 때. detail은 `participantId`·`applicationId`이고 임시 번호는 없다(DEC-088) |
| `NOTICE_PUBLISHED` | 공지를 발행할 때(만들며 발행 포함, `ALREADY_PUBLISHED` 제외). detail은 `noticeId`·`version`·`audienceTypes`·`important`·`notifiedCount` |
| `NOTICE_UPDATED` | **발행된** 공지의 제목·본문·중요·대상을 고칠 때. detail은 `noticeId`·`version`·`fields`(바뀐 필드 이름, 고정을 같이 바꿨으면 `pinned` 포함)·`notify`·`notifiedCount` |
| `NOTICE_REMINDED` | 안 읽은 사람에게 다시 알려 한 명 이상에게 보냈을 때(DEC-178). detail은 `noticeId`·`notifiedCount` |
| `NOTICE_ARCHIVED`, `NOTICE_UNARCHIVED` | 보관·보관 해제가 실제로 일어날 때. detail은 `noticeId`·`version` |
| `FEE_SETTINGS_UPDATED` | 회비 설정 값이 바뀔 때. detail은 `fields`·`version`이고 값은 없다([회비](#회비)) |
| `EMERGENCY_CONTACTS_UPDATED` | 비상 연락 줄이 바뀔 때. detail은 `count`뿐이고 이름·전화·주소는 없다([비상 연락](#비상-연락)) |
| `EVENT_POSTER_SAVED`, `EVENT_POSTER_REMOVED` | 포스터를 넣거나 바꿀 때, 뺄 때. detail은 비어 있다([링크 미리보기와 포스터](#링크-미리보기와-포스터)) |

| `ATTENDANCE_CHECK_STARTED`, `ATTENDANCE_CHECK_CLOSES_ON_CHANGED`, `ATTENDANCE_CHECK_REMINDED` | [참석 확인](#참석-확인) 시작, 마감일 변경, 다시 알리기. detail은 `closesOn`, 다시 알리기는 `count`뿐이다 |
| `FEE_CONFIRMED`, `FEE_UNCONFIRMED`, `FEE_AMOUNT_CHANGED` | 사람별 입금 확인·취소, 사람별 금액 변경. detail은 `participantId`·`version`이고 금액·메모는 없다 |

이름 상수는 `common/audit/AuditActions`에 있다. 업무 진행의 네 이름은 그 클래스 밖에 있고, `TaskProgressService`가 문자열로 넣는다. `OWNER_TRANSFER_ACCEPTED`도 그 클래스 밖에 있고, `OwnerTransferService`가 문자열로 넣는다. detail은 `transferId`, `toUserId`, `recipientPriorRole`, `deletedOverrides`다. actor는 받는 사람이다.

남기지 않는 명령: 공지 `DRAFT` 만들기·고치기·지우기와 고정만 바꾸기(공지 제목·본문은 어느 detail에도 없다), 로그인과 로그아웃, 초대 생성·재발송·취소·미리보기·수락, 업무 생성·수정·삭제(업무 `description` 본문은 어느 detail에도 없다), 탈퇴 미리보기, 막힌 탈퇴, 소유권 이전의 요청·거절·취소와 다시 수락. 업무 수정으로 `CANCELLED`가 되거나 담당이 바뀌어도 감사 로그는 없다.

담당이 비워지며 로그가 남는 경우는 운영자 제거와 공간 탈퇴다. `TASK_ASSIGNEE_CLEARED`의 detail은 `taskId`, `previousAssigneeUserId`, `primary`(주 담당자였는지, #834), `reason`, `version`이다. `version`은 비운 뒤의 값이다. `reason`은 제거면 `운영자 제거`, 탈퇴면 `이탈`이다. `EVENT_ACCESS_REVOKED`의 detail은 대상 `userId`와 지워진 override인 `deletedOverrides`다. 탈퇴의 actor는 떠나는 사람이고, 운영자 제거의 actor는 그 제거를 호출한 사람이다. 유지한 행사에는 두 `action`이 없다.

### `operator_notices`

공간 소유자가 활성화, 종료, 다시 열기를 대신해서 `actedAs`가 `SPACE_OWNER_OVERRIDE`일 때만 행이 생긴다. `kind`는 `LIFECYCLE_OVERRIDE`다. 받는 사람은 그 행사의 `OWNER` 중 인수인계로 권한이 끝나지 않은 사람이다. 보관과 보관 해제는 공간 소유자의 자신의 권한이라 이 행을 만들지 않는다. 읽는 URL은 없다.

## 아직 없는 경로

다음을 이 서버에서 호출하면 제품 동작이 없다.

- 비밀번호 로그인
- SMTP. 초대 링크는 생성·다시 보내기 응답에 한 번 나오고, 메일 포트는 프로세스 메모리에만 담는다
- 참가자 조회(`GET /api/v1/participant/me`·`application`·`check-in`·`group`·`home`·`updates`·`notifications`·`notices`·`schedule` 밖)
- 신청 취소(#338)
- 방, 차량
- 신청자 CSV([신청자 CSV](#post-apiv1operatoreventseventidapplicationsexport)) 밖의 Export, 공간 설정
- 행사 유형을 바꾸는 `PATCH`. 이름·기간·장소만 바꾼다(DEC-092)
- 공간 소유권 이전의 전용 URL

`Permission` enum에 키가 있는 것은 그 업무의 API가 열렸다는 뜻이 아니다.

## 계약 초안 (아직 서버에 없다)

2주차(11/26~) 이후에 만들 경로의 계약 초안은 `docs/architecture`에 따로 둔다([docs/README](../../docs/README.md)의 "계약 초안"). 서버가 경로를 열면 그 절을 이 문서로 옮기고 초안에서 지운다. 그 전까지 이 문서의 다른 절과 초안이 다르면 이 문서(지금 서버)를 따른다. 내 조 초안(DEC-083)은 #452에서 위 [조 편성](#get-apiv1participantgroup)으로 옮기고 지웠다.

## 결정 문서와 다른 점

- [DEC-078](../../docs/product/PRODUCT_DECISIONS.md)이 DEC-064의 링크 접근 키를 이름·전화번호·숫자 6자리로 바꿨고, [DEC-121](../../docs/product/PRODUCT_DECISIONS.md)이 그것을 카카오 로그인(예외는 이름·전화번호·생년월일)으로 바꿨다. 이 서버와 맞는다. [API Architecture](../../docs/architecture/api-architecture-v0.1.md)의 DEC-064 절은 옛 계약이다.
- [DEC-064](../../docs/product/PRODUCT_DECISIONS.md) Follow-up (2026-10-21)은 참가자 세션 발급, `GET /api/v1/participant/me`, `POST /api/v1/participant/auth/logout`를 Phase 3보다 앞서 MVP에 넣었다. 이 서버와 맞는다. [API Architecture](../../docs/architecture/api-architecture-v0.1.md)와 [Security](../../docs/architecture/security-privacy-v0.1.md)는 아직 Phase 3로 적는다.
- [DEC-068](../../docs/product/PRODUCT_DECISIONS.md)의 질문 유형 9종, 질문·보기 표시 조건, 신청 접수 후 잠금, 숨겨진 답 버리기는 이 서버와 맞는다(#225). 운영자 빌더(#226)와 참가자 입력 화면(#227)도 이 계약을 쓴다. 서버는 예전 `{label}`·`{fieldId, text}` 요청도 그대로 받는다.
- [DEC-067](../../docs/product/PRODUCT_DECISIONS.md)의 개발용 로그인 profile gate, 로그인 body `email`, `SCENE_SESSION`·`SCENE_PSESSION`, 로그인 시 `changeSessionId()`는 이 서버와 맞는다. `local`·`test` 밖에서는 로그인 경로가 404다. 세션에 검증된 이메일이 없으면 초대 미리보기·수락은 `403 EMAIL_NOT_VERIFIED`다.
- DEC-064는 public 세션 POST의 CSRF를 구현 때 정할 메모로 둔다. 이 서버의 public 체인은 다른 변경 요청과 같이 CSRF 쿠키 `XSRF-TOKEN`과 헤더 `X-XSRF-TOKEN`을 요구한다.

## 시트 AI 채팅

#856(상위 #854). 참가 현황 스프레드시트를 연 운영자가 [AI에게 묻기](#ai에게-묻기)에서 말로 부탁하면 수식 제안을 돌려준다. 묻기의 답이 `SHEET`이면 화면이 시트를 요약해 이 주소를 부른다(DEC-193). 운영자 세션 쿠키. `POST`는 CSRF가 필요하다. 저장하는 것이 없다: "시트에 넣기"는 화면이 [운영 시트](#운영-시트-참가-현황-스프레드시트) `roster-sheet/ops`로 쓴다(거기서 감사 기록). 컨트롤러는 `event/rostersheet/chat/SheetChatController`다.

### `GET /api/v1/operator/sheet-chat`

```json
{ "available": true }
```

- 서버에 `ANTHROPIC_API_KEY`가 없으면 `false`다. `Cache-Control: no-store`. DEC-193부터 앱은 부르지 않는다(예전에 열어 둔 화면을 위해 남긴다).

### `POST /api/v1/operator/events/{eventId}/roster-sheet/chat`

```json
{
  "message": "도착 예정 중 셔틀 타는 사람 수",
  "sheet": {
    "participantRows": 40, "operatorRows": 0,
    "columns": [
      { "letter": "A", "label": "참가자", "type": "person", "values": null, "blank": 0, "distinct": 40 },
      { "letter": "E", "label": "현재 상태", "type": "status", "values": [{ "value": "도착 예정", "count": 27 }, { "value": "도착", "count": 13 }], "blank": 0, "distinct": 2 }
    ],
    "samples": [["참가자1", "…", "도착 예정"]]
  },
  "retry": null
}
```

```json
{ "kind": "CELLS", "summary": "도착 예정이면서 셔틀을 타는 사람을 셉니다.", "columnLabel": null, "formula": null,
  "cells": [["셔틀 타는 도착 예정", "=COUNTIFS(E:E,\"도착 예정\",S:S,\"<>\")"]] }
```

- `message` 1–500자. `retry`(선택, 2,000자까지)는 화면이 앞 제안을 formula.ts로 읽지 못했을 때 그 이유를 붙여 한 번 더 물을 때 쓴다.
- `kind`: `CELLS`(시트 아래 새 운영자 행에 A열부터 넣을 작은 표, 60행·10열·시트 열 수까지), `COLUMN`(새 운영자 열, `formula`는 1행 수식이고 화면이 참가자 행마다 행 번호를 옮겨 채운다), `TAB`(#855 새 자유 탭: `tabName`(50자, `! ' [ ]` 없이)과 A1부터 채울 `cells`, 100행·26열까지. 참가자 시트는 `참가자!C:C`로 가리킨다), `NONE`(`summary`에 이유). 응답에는 `tabName`도 있다(`TAB`이 아니면 `null`).
- `sheet.tabs`(선택): 기존 자유 탭 이름 목록(20개, 50자까지). 새 탭이 다른 이름을 갖게 모델에 알려 준다. 화면은 그래도 겹치면 " 2"를 붙이고, '적용'은 `addTab`+`setCell`(`tab`) 한 번으로 쓴다.
- 밖으로 가는 것: 부탁 글과 `sheet`를 서버가 다시 거른 글(열 글자·이름·종류, 값 요약, 가명 샘플 5줄). 서버도 같은 규칙을 다시 건다: `person`·`text`·`memo` 열과 라벨이 이름·연락처·주소·생년월일·메모·fieldPrivacy 키워드에 걸리는 열은 값을 보내지 않는다. 또래·중그룹·셀은 화면이 `category`로 보내 요약을 허용한다. `sheet`(운영자 열)는 서로 다른 값 10개까지만, 다른 열은 30개·40자까지만 값을 보낸다. 선택 답의 "기타: …"는 "기타"로만 간다. 샘플 칸은 보낸 요약에 있는 값만 남고 나머지는 `(비공개)`, 이름은 `참가자N`.
- 부탁 글과 앞 대화, 시트 요약에 적힌 명단·운영진 이름은 `[사람1]`, 연락처는 `[연락처1]`로 바꿔 보내고, 돌아온 제안의 그 글자를 원래대로 되돌린다(DEC-193).
- 수식은 모델이 쓰고 계산은 화면이 실제 값으로 한다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 운영 시트 변경과 같은 `404`·`403 FORBIDDEN`(`PARTICIPANT_WRITE`)·`409 EVENT_ENDED`·`409 EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`message`·`retry`·`sheet`) → `429 AI_CREDITS_EXHAUSTED` → `429 AI_DAILY_LIMIT` → `502 AI_FAILED`.
- 하루 상한은 공지 다듬기와 같은 설정값을 기능 `SHEET_CHAT`으로 따로 센다. 모델을 부르기 전에 공간의 이번 달 [AI 크레딧](#ai-크레딧)을 확인하고(`429 AI_CREDITS_EXHAUSTED`), 답을 받으면 그 토큰을 `SHEET_CHAT`으로 차감한다(답을 쓰지 못해도 차감).
- `502 AI_FAILED`: API 오류·시간 초과, 거절·출력 잘림, 알 수 없는 `kind`, 너무 큰 표, `=`로 시작하지 않는 열 수식, 쓸 수 없는 탭 이름.
- 로그에는 행사 id·모델·`kind`·재시도 여부·토큰 수·걸린 시간만 남는다. 부탁 글과 시트는 남기지 않는다.

## 참가자 빠른 수정

[AI에게 묻기](#ai에게-묻기)에 "하늘이 내일 저녁에 온대"처럼 적으면 그 사람의 참석·차량·방에서 무엇이 바뀌는지 보여 주고, 확인한 것만 한 번에 저장한다(DEC-179, #1494). 운영자 세션, `POST`는 CSRF가 필요하다. DB 변경은 없다. 저장은 신청 고치기·차량 배정·방 배정과 같은 서비스를 거치므로 권한·정원·숙박·기록·알림이 그 화면들과 같다. 공개는 하지 않는다.

### `GET /api/v1/operator/events/{eventId}/one-line`

`{ "available": true }`. 서버에 AI 키가 있고 이 기능이 켜져 있고(`SCENE_ONELINE_ENABLED`, 기본 켜짐), 조회한 운영자에게 `PARTICIPANT_WRITE`가 있고, 행사가 `DRAFT`·`ACTIVE`이고, 신청한 사람이 있을 때 `true`다. DEC-193부터 앱은 부르지 않고 AI에게 묻기의 `mayChange`를 읽는다(예전에 열어 둔 화면을 위해 남긴다).

### `POST /api/v1/operator/events/{eventId}/one-line`

무엇이 바뀌는지만 답한다. 저장하는 것은 없다.

```json
{ "text": "하늘이 내일 저녁에 온대", "picks": [{ "word": "하늘", "participantId": "…" }] }
```

```json
{
  "message": null,
  "question": null,
  "people": [
    {
      "participantId": "…", "applicationId": "…", "name": "김하늘", "cohort": "88", "group": "1조",
      "withdraw": false, "note": null,
      "rows": [
        { "kind": "ATTENDANCE", "label": "참석", "before": "전체 참석", "after": "23일(토) 저녁부터", "blocked": null, "warning": null, "changes": ["…"] },
        { "kind": "RIDE", "label": "갈 때 차량", "before": "1호차", "after": "미배정", "blocked": null, "warning": null, "changes": ["…"] },
        { "kind": "ROOM", "label": "방", "before": "은혜관 203호", "after": null, "blocked": null, "warning": null, "changes": [] }
      ]
    }
  ]
}
```

- 처음 한 줄은 AI에게 묻기의 `POST …/ask`가 읽어 같은 모양을 `answer.change`로 준다. 화면은 보기를 고를 때 이 주소를 부른다.
- 본문은 `text`(1–500자)와 `picks`(어느 말이 누구인지, 선택), 또는 `wants`(이미 읽은 내용) 하나다. `wants`가 있으면 모델을 부르지 않는다. 화면은 `picks`·`wants`를 만들지 않고 `question.choices[].next`를 받은 그대로 다음 본문으로 보낸다.
- `question`: 누구인지, 언제부터·언제까지인지, 어느 차량·방인지 한 가지로 정해지지 않을 때 `{ "text", "choices": [{ "label", "next" }] }`(보기 12개까지). 이때 `people`은 비어 있다. 짐작해서 고르지 않는다.
- `message`: 읽지 못한 것을 말하는 문장이거나 `null`. 명단에서 이름을 하나도 찾지 못하면 모델을 부르지 않고 이 문장만 답한다. `people`과 함께 올 수도 있다. 한 번에 10명까지다.
- `rows[].after`가 `null`이면 그대로인 것, `blocked`는 바꿀 수 없는 이유(정원, 숙박하는 밤 없음, 신청서가 받지 않는 답), `warning`은 알리기만 하는 것(방의 성별)이다. `changes`는 저장할 때 그대로 돌려보낼 값이고 `blocked`면 비어 있다.
- 새 참석과 맞지 않게 된 차량(처음 참석하는 때보다 먼저 떠나는 차, 떠난 뒤의 차)과 숙박이 없어진 방은 서버 규칙으로 찾아 `미배정`으로 바꾸는 줄을 붙인다. 원래부터 맞지 않던 배정은 건드리지 않는다. 자차로 온다고 하면 이동 수단 답을 자차로 바꾸고 양쪽 차량에서 내리는 한 줄이 된다(DEC-169).
- `withdraw`가 `true`면 못 온다는 말이다. `note`는 함께 빠지는 조·차량·방이고, 화면이 [신청 취소](#신청-취소와-되돌리기) API를 부른다. `apply`로는 취소하지 않는다.
- 참석 방식이 날짜와 시각(`SLOTS`)이거나 부분 참석이 없는 신청서는 참석 줄이 `blocked`이고 차량·방은 그대로 고칠 수 있다. 차량·방은 기능이 켜져 있고 `RIDE_WRITE`·`ROOM_WRITE`가 있을 때만, 조 이름은 `GROUP_WRITE`가 있을 때만 나온다.
- 밖으로 가는 것: 명단의 이름을 `[사람1]`로, 연락처를 `[연락처1]`로 바꾼 한 줄, 행사 시간대의 지금 날짜와 시각, 행사 날짜와 때(끼니·집회)와 시작 시각, 이름이 적힌 사람의 지금 참석 구간. 행사 이름·차량·방·조 목록은 나가지 않는다. 명단에 없는 이름은 적힌 그대로 나간다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음·꺼짐) → 신청 고치기와 같은 `404`·`403 FORBIDDEN`·`409 EVENT_ENDED`·`409 EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`text`·`picks`·`wants`) → `429 AI_CREDITS_EXHAUSTED` → `429 AI_DAILY_LIMIT` → `502 AI_FAILED`.
- 하루 상한과 크레딧은 기능 `ONE_LINE`으로 센다. 로그에는 행사 id·모델·사람 수·토큰 수·걸린 시간만 남고 적은 글은 남기지 않는다.

### `POST /api/v1/operator/events/{eventId}/one-line/apply`

```json
{ "changes": ["…체크한 줄들의 changes를 이어 붙인 것(60개까지)…"] }
```

```json
{ "undo": ["…"], "ridesUnpublished": true, "roomsUnpublished": false }
```

- 전부 저장하거나 하나도 저장하지 않는다. 차량에서 내리기 → 신청 답 → 차량에 타기 → 방 순서라 두 사람이 자리를 바꿀 수 있다. 화면에서 새 참석과 방을 함께 보고 확인했으므로, 이 변경 때문에 생길 방의 "다시 볼 것" 표시는 남기지 않는다. 전부터 있던 표시는 그대로 둔다.
- `undo`를 같은 주소로 보내면 되돌린다. 그사이 누가 고쳤으면 `409`다.
- `ridesUnpublished`·`roomsUnpublished`: 공개한 적 있는 배정판을 이번에 바꿨다. 화면이 "차량 공개"·"숙소 공개"로 가는 버튼을 보인다.
- 오류: 미리 보기와 같은 `404`·`403`·`409` → `400 VALIDATION_FAILED`(`changes`) → `409 CONCURRENT_MODIFICATION`(미리 본 뒤 신청이나 배정이 바뀜) → `409 CONFLICT`(`reason: OVER_CAPACITY`) → `409 INVALID_STATE_TRANSITION`(취소한 신청, 숙박 없음). 이 요청은 모델을 부르지 않는다.

## AI에게 묻기

운영자가 어느 화면에서나 행사 전체에 대해 묻고 답을 받는다(DEC-193, #1524). "아직 안 온 사람 누구야?"처럼 묻거나, "하늘이 내일 저녁에 온대"처럼 고칠 것을 적거나([참가자 빠른 수정](#참가자-빠른-수정)), "또래별 인원 표 만들어 줘"처럼 시트에 부탁한다([시트 AI 채팅](#시트-ai-채팅)). 운영자 세션이고, `GET` 말고는 CSRF가 필요하다. 대화는 `event_ask_turns`(V106)에 운영자·행사마다 저장하고 물은 사람에게만 보인다. 컨트롤러는 `event/ask/AskController`다.

AI는 물음에서 **무엇을 찾을지만** 읽는다. 찾고 세고 이름을 붙이는 것은 서버가 묻는 사람의 권한으로 그 화면들과 같은 읽기 서비스를 불러서 한다. 그래서 답에는 그 사람의 화면에 없는 것이 들어가지 않고, 숫자는 화면의 숫자와 같다.

### `GET /api/v1/operator/events/{eventId}/ask`

```json
{
  "available": true,
  "mayChange": true,
  "starts": ["아직 안 온 사람 누구야?", "아직 안 끝난 할 일 뭐야?"],
  "turns": [
    { "turnId": "…", "text": "아직 안 온 사람 누구야?", "answer": { "kind": "FOUND", "…": "…" }, "outcome": null, "askedAt": "2027-02-25T04:20:00Z" }
  ]
}
```

- `available`: AI 키가 있고 행사가 보관되지 않았을 때 `true`. `false`면 화면에 아이콘이 없다.
- `mayChange`: 여기서 참가자를 고칠 수 있는지. 참가자 빠른 수정의 `available`과 같은 기준이다.
- `starts`: 행사 상태와 묻는 사람의 권한에 맞는 첫 질문 최대 4개. 이 문장 그대로 물으면 모델을 부르지 않는다("지금 뭐부터 하면 돼?"는 행사 OWNER면 다음 할 일의 AI를 부른다).
- `turns`: 오래된 것부터 최대 100개. 그 뒤로 권한이 바뀌어 더는 볼 수 없는 것이 든 답은 `TOLD`("지금은 볼 수 있는 권한이 없어요.")로 바뀌고 `outcome`은 `null`이다.
- 오류: 행사 읽기와 같은 `404`·`403`. 응답은 `Cache-Control: no-store`.

### `POST /api/v1/operator/events/{eventId}/ask`

```json
{ "text": "아직 안 온 사람 누구야?", "sheetOpen": false }
```

```json
{
  "turnId": "…", "text": "아직 안 온 사람 누구야?", "outcome": null, "askedAt": "…",
  "answer": {
    "kind": "FOUND",
    "say": "아직 안 온 사람은 14명이에요.",
    "rows": [{ "title": "88 김하늘", "meta": "1조 · 3호차", "late": false, "to": { "screen": "PARTICIPANT", "id": "…" } }],
    "to": { "screen": "FIELD" }
  }
}
```

- `text` 1–500자. `sheetOpen`(선택)은 참가 현황 시트가 열려 있는지로, 시트 이야기인지 읽는 데만 쓴다.
- `answer.kind`마다 있는 것만 온다.

| `kind` | 뜻 | 함께 오는 것 |
|---|---|---|
| `FOUND` | 찾았다 | `say`와 `fact`(`value`·`label`·`meta`) 또는 `cards`(`title`·`lines`·`to`) 또는 `rows`(`title`·`meta`·`late`·`to`, 모두 온다) 또는 `table`(`head`·`rows`). `to`는 같은 것이 보이는 화면 |
| `TOLD` | 말로만 답한다: 없음, 권한 없음, 답하지 않는 것(연락처·건강), 알아듣지 못함 | `say` |
| `CHANGE` | 고칠 것을 보여 준다 | `change`(참가자 빠른 수정의 응답과 같은 모양) |
| `SHEET` | 시트에 부탁한다. 화면이 `roster-sheet/chat`을 부른다 | 없음 |
| `NEXT` | 지금 할 일 | `steps`(다음 할 일의 항목과 같은 모양, AI가 정한 순서면 `reason`) |

- `to.screen`: `PARTICIPANT`·`TASK`·`NOTICE`(이 셋은 `id`), `PARTICIPANTS`·`FIELD`·`GROUPS`·`ROOMS`·`RIDES`·`FEES`·`EXPENSES`·`TASKS`·`SCHEDULE`·`NOTICES`·`QUESTIONS`·`SETTINGS`. 묻는 사람이 그 화면을 열 수 없으면 없다.
- **권한**은 화면과 같다. 회비·지출은 `FINANCE_READ`, 참가자·신청 답은 `PARTICIPANT_READ`, 조·숙소·차량의 공개 전 배정은 그 판의 쓰기 권한이 있을 때만 읽고, 없으면 공개한 배정만 읽는다. 팀 STAFF는 자기 팀의 할 일과 일정, 공지만 묻는다. 볼 수 없는 것을 물으면 "회비를 볼 수 있는 권한이 없어요."처럼 `TOLD`로 답한다.
- **숫자의 기준**도 화면과 같다. "안 온 사람"은 현장 운영의 미도착이고, 도착 예정인 사람은 빼고 `say`에서 따로 말한다.
- 연락처, 건강·보호자·여권처럼 민감한 제목의 답(`PrivateLabels`), 직접 쓴 답은 답하지 않는다.
- 같은 대화의 뒤 물음("그중에 2조는?")을 읽으려고 6시간 안의 앞 물음 3개와 그것을 어떻게 읽었는지를 함께 보낸다.
- 밖으로 가는 것: 물음과 앞 물음, 행사 시간대의 지금, 행사 날짜와 때(끼니·집회), 묻는 사람이 볼 수 있는 일정 제목과 할 일 제목, 신청서의 선택형 질문과 보기. 명단과 운영진의 이름은 `[사람1]`, 연락처는 `[연락처1]`로 바꾼다. 명단에 없는 이름은 적힌 그대로 나간다. 신청 답, 인원, 배정, 찾은 답은 나가지 않는다.
- 답을 받지 못한 물음은 저장하지 않는다.
- 판정 순서: `404 RESOURCE_NOT_FOUND`(키 없음) → 행사 `404`·`403` → `409 EVENT_ARCHIVED` → `400 VALIDATION_FAILED`(`text`·`sheetOpen`) → `429 AI_CREDITS_EXHAUSTED` → `429 AI_DAILY_LIMIT`(`scope`) → `502 AI_FAILED`.
- 하루 상한과 크레딧은 기능 `ASK`로 센다. 짧은 물음이 이어지므로 하루 상한은 다른 기능의 5배다(기본 행사 150번, 공간 500번). `CHANGE`·`NEXT`·`SHEET`이 부르는 AI는 그 기능의 이름으로 한 번 더 센다. 로그에는 행사 id·모델·읽은 종류·토큰 수·걸린 시간만 남는다.

### `PUT /api/v1/operator/events/{eventId}/ask/{turnId}`

`{ "outcome": { … } }` 또는 `{ "outcome": null }`. 답으로 화면이 한 일(고친 결과와 되돌릴 값, 시트 제안과 넣었는지)을 그 물음에 붙인다. 모양은 화면이 정하고 서버는 그대로 돌려준다. 객체 하나, 64,000자까지. `204`. 자기 대화에 없는 `turnId`는 `404`. 안에 든 `participantId`도 그 물음에 나온 사람으로 센다.

### `DELETE /api/v1/operator/events/{eventId}/ask`

"새 대화". 이 행사의 자기 대화를 모두 지운다. `204`.

### 지워지는 때

- 물음과 답에 나온 참가자를 삭제하면 그 물음(글·답·결과)을 지운다.
- 행사의 개인정보를 지우거나(손으로, 보관 기간이 지나서) 휴지통의 행사를 지우면 그 행사의 대화를 모두 지운다.
- 행사 운영진에서 빠지면 그 사람의 그 행사 대화를, 조직을 나가거나 탈퇴하면 그 사람의 대화를 지운다.
