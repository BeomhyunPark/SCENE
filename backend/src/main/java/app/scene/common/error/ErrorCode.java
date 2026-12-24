package app.scene.common.error;

import java.net.URI;
import java.util.Locale;

/**
 * Single registry for confirmed API error codes. HTTP status, title, and detail travel with the
 * code. Clients branch on {@code code}, not on the sentence.
 */
public enum ErrorCode {
  AUTHENTICATION_REQUIRED(401, "Authentication required", "로그인이 필요해요."),
  PARTICIPANT_LOGIN_FAILED(401, "Participant login failed", "이름, 전화번호, 생년월일을 다시 확인해 주세요."),
  PARTICIPANT_LOGIN_LOCKED(429, "Participant login locked", "여러 번 틀려서 잠시 들어올 수 없어요."),
  APPLICATION_ALREADY_EXISTS(409, "Application already exists", "이 전화번호로 이미 신청했어요."),
  EDITS_CLOSED(409, "Edits closed", "지금은 신청을 고칠 수 없어요."),
  FORBIDDEN(403, "Forbidden", "이 작업은 할 수 없어요."),
  NOT_A_MEMBER(403, "Not a member", "이 조직이나 행사에 들어갈 수 없어요."),
  OVERRIDE_REQUIRED(403, "Override required", "대신 실행하려면 이유를 적어 주세요."),
  RESOURCE_NOT_FOUND(404, "Resource not found", "대상을 찾을 수 없어요."),
  VALIDATION_FAILED(400, "Validation failed", "입력한 내용이 맞지 않아요."),
  PAGE_SIZE_EXCEEDED(400, "Page size exceeded", "한 번에 볼 수 있는 개수를 넘었어요."),
  CONFLICT(409, "Conflict", "이미 있어서 저장할 수 없어요."),
  CONCURRENT_MODIFICATION(409, "Concurrent modification", "다른 사람이 먼저 바꿨어요. 새로고침하고 다시 반영해 주세요."),
  INVALID_STATE_TRANSITION(409, "Invalid state transition", "지금 상태에서는 이 단계로 넘어갈 수 없어요."),
  CONFIRMATION_REQUIRED(409, "Confirmation required", "경고를 확인해야 계속할 수 있어요."),
  EVENT_ARCHIVED(409, "Event archived", "보관한 행사에서는 바꿀 수 없어요."),
  EVENT_ENDED(409, "Event ended", "끝난 행사에서는 할 수 없어요."),
  FORM_NOT_FOUND(404, "Form not found", "신청서를 찾을 수 없어요."),
  FORM_CLOSED(409, "Form closed", "신청을 받지 않는 폼입니다."),
  APPLICATION_VALIDATION_FAILED(400, "Application validation failed", "답변이 맞지 않아요."),
  FIELD_LOCKED(409, "Field locked", "신청이 들어온 신청서에서는 질문 유형, 보기 삭제, 표시 조건을 바꿀 수 없어요."),
  SURVEY_CLOSED(409, "Survey closed", "지금은 설문에 답할 수 없어요."),
  EVENT_PERIOD_LOCKED(409, "Event period locked", "신청을 받은 행사는 기간을 바꿀 수 없어요."),
  INVITATION_REVOKED(410, "Invitation revoked", "초대가 취소되었어요."),
  EMAIL_NOT_VERIFIED(403, "Email not verified", "인증한 이메일이 없어요."),
  INVITATION_EMAIL_MISMATCH(403, "Invitation email mismatch", "초대한 이메일과 다른 계정입니다."),
  INVITATION_EXPIRED(410, "Invitation expired", "초대 기간이 지났어요."),
  INVITATION_SUPERSEDED(410, "Invitation superseded", "초대를 다시 보내서 예전 링크는 쓸 수 없어요."),
  INVITATION_ALREADY_ACCEPTED(409, "Invitation already accepted", "다른 사람이 이미 이 초대를 수락했어요."),
  INVITATION_NOT_FOUND(404, "Invitation not found", "초대를 찾을 수 없습니다."),
  RATE_LIMITED(429, "Rate limited", "잠시 뒤에 다시 해 주세요."),
  MAIL_SEND_FAILED(502, "Mail send failed", "초대 메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요."),
  AI_DAILY_LIMIT(429, "AI daily limit", "오늘 쓸 수 있는 횟수를 다 썼어요."),
  AI_CREDITS_EXHAUSTED(429, "AI credits exhausted", "이번 달 AI 크레딧을 다 썼어요. 다음 달 결제일에 다시 채워져요."),
  PLAN_LIMIT_REACHED(409, "Plan limit reached", "지금 플랜에서는 진행 중인 행사를 더 만들 수 없어요."),
  AI_FAILED(502, "AI failed", "AI가 답하지 못했어요. 잠시 뒤 다시 해 주세요."),
  TRANSFER_NOT_PENDING(409, "Transfer not pending", "수락할 수 있는 이전이 아닙니다."),
  TRANSFER_COMPLETED(409, "Transfer completed", "끝난 인수인계는 바꿀 수 없어요."),
  HANDOVER_NOT_ACCEPTED(409, "Handover not accepted", "아직 받지 않은 인수인계가 있어요."),
  LAST_OWNER(409, "Last owner", "마지막 Owner는 나갈 수 없어요."),
  OWNER_ROLE_HELD(409, "Owner role held", "Owner 역할은 넘겨주지 않고는 내려놓을 수 없어요."),
  RESPONSIBILITY(409, "Responsibility", "맡은 일이 남아 있어서 나갈 수 없어요."),
  ACTIVE_EVENT(409, "Active event", "진행 중인 행사가 있어서 조직을 지울 수 없어요."),
  TASK_VERSION_CONFLICT(409, "Task version conflict", "다른 사람이 먼저 이 할 일을 바꿨어요."),
  INVALID_TASK_STATE(409, "Invalid task state", "할 일 상태가 달라서 바꿀 수 없어요."),
  PERMISSION_OWNER_NOT_OVERRIDABLE(
      422, "Owner permissions are not overridable", "Owner 권한은 따로 정할 수 없어요."),
  PERMISSION_OWNER_ONLY(422, "Owner only permission", "소유자만 가질 수 있는 권한입니다."),
  PERMISSION_NOT_OVERRIDABLE(422, "Permission not overridable", "이 권한은 따로 뺄 수 없어요."),
  /** #1406: the session has not confirmed a passkey, or 30 minutes passed without input. */
  PASSKEY_REQUIRED(403, "Passkey required", "패스키로 확인해 주세요."),
  PASSKEY_FAILED(400, "Passkey failed", "확인하지 못했어요. 다시 시도해 주세요.");

  private final int httpStatus;
  private final String title;
  private final String detail;

  ErrorCode(int httpStatus, String title, String detail) {
    this.httpStatus = httpStatus;
    this.title = title;
    this.detail = detail;
  }

  public int httpStatus() {
    return httpStatus;
  }

  public String title() {
    return title;
  }

  public String detail() {
    return detail;
  }

  public URI type() {
    String slug = name().toLowerCase(Locale.ROOT).replace('_', '-');
    return URI.create("urn:scene:problem:" + slug);
  }
}
