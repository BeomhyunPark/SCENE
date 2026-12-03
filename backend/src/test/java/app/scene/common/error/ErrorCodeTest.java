package app.scene.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The registry is the confirmed API code list, with the task example text. */
class ErrorCodeTest {

  @Test
  void confirmedCodesKeepTheirHttpStatus() {
    assertThat(ErrorCode.AUTHENTICATION_REQUIRED.httpStatus()).isEqualTo(401);
    assertThat(ErrorCode.PARTICIPANT_LOGIN_FAILED.httpStatus()).isEqualTo(401);
    assertThat(ErrorCode.PARTICIPANT_LOGIN_FAILED.type())
        .hasToString("urn:scene:problem:participant-login-failed");
    assertThat(ErrorCode.PARTICIPANT_LOGIN_LOCKED.httpStatus()).isEqualTo(429);
    assertThat(ErrorCode.PARTICIPANT_PIN_WEAK.httpStatus()).isEqualTo(400);
    assertThat(ErrorCode.PARTICIPANT_PIN_CHANGE_REQUIRED.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.APPLICATION_ALREADY_EXISTS.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.EDITS_CLOSED.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.VALIDATION_FAILED.httpStatus()).isEqualTo(400);
    assertThat(ErrorCode.PAGE_SIZE_EXCEEDED.httpStatus()).isEqualTo(400);
    assertThat(ErrorCode.FORBIDDEN.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.NOT_A_MEMBER.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.OVERRIDE_REQUIRED.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.RESOURCE_NOT_FOUND.httpStatus()).isEqualTo(404);
    assertThat(ErrorCode.CONFLICT.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.EVENT_ARCHIVED.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.EVENT_ENDED.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.TASK_VERSION_CONFLICT.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.INVALID_TASK_STATE.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.INVITATION_REVOKED.httpStatus()).isEqualTo(410);
    assertThat(ErrorCode.EMAIL_NOT_VERIFIED.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.INVITATION_EMAIL_MISMATCH.httpStatus()).isEqualTo(403);
    assertThat(ErrorCode.INVITATION_EXPIRED.httpStatus()).isEqualTo(410);
    assertThat(ErrorCode.INVITATION_SUPERSEDED.httpStatus()).isEqualTo(410);
    assertThat(ErrorCode.INVITATION_ALREADY_ACCEPTED.httpStatus()).isEqualTo(409);
    assertThat(ErrorCode.INVITATION_NOT_FOUND.httpStatus()).isEqualTo(404);
    assertThat(ErrorCode.MAIL_SEND_FAILED.httpStatus()).isEqualTo(502);
    assertThat(ErrorCode.AI_DAILY_LIMIT.httpStatus()).isEqualTo(429);
    assertThat(ErrorCode.AI_FAILED.httpStatus()).isEqualTo(502);
    assertThat(ErrorCode.PERMISSION_OWNER_NOT_OVERRIDABLE.httpStatus()).isEqualTo(422);
    assertThat(ErrorCode.PERMISSION_OWNER_ONLY.httpStatus()).isEqualTo(422);
    assertThat(ErrorCode.PERMISSION_NOT_OVERRIDABLE.httpStatus()).isEqualTo(422);
  }

  @Test
  void typeIsAStableUrnAndTaskConflictUsesTheContractSentence() {
    assertThat(ErrorCode.TASK_VERSION_CONFLICT.type())
        .hasToString("urn:scene:problem:task-version-conflict");
    assertThat(ErrorCode.TASK_VERSION_CONFLICT.title()).isEqualTo("Task version conflict");
    assertThat(ErrorCode.TASK_VERSION_CONFLICT.detail()).isEqualTo("다른 사람이 먼저 이 업무를 바꿨습니다.");
    assertThat(ErrorCode.PAGE_SIZE_EXCEEDED.type())
        .hasToString("urn:scene:problem:page-size-exceeded");
    assertThat(ErrorCode.VALIDATION_FAILED.type())
        .hasToString("urn:scene:problem:validation-failed");
    assertThat(ErrorCode.VALIDATION_FAILED.detail()).isEqualTo("요청 값이 올바르지 않습니다.");
  }
}
