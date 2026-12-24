package app.scene.identity.access;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;

/**
 * Writes one {@code operator_access_logs} row (#1396). The address is the request's, which in
 * production is the visitor's own through {@code server.forward-headers-strategy}. A failed write
 * is logged and never stops a sign-in or a sign-out.
 */
@Component
public class AccessLog {

  /** 제8조 ①, with 민감정보 (health answers) processed. */
  public static final int KEPT_YEARS = 2;

  static final int USER_AGENT_MAX = 200;

  private static final Logger log = LoggerFactory.getLogger(AccessLog.class);

  private final AccessLogMapper rows;
  private final Clock clock;

  AccessLog(AccessLogMapper rows, Clock clock) {
    this.rows = rows;
    this.clock = clock;
  }

  public void signedIn(UUID userId, HttpServletRequest request) {
    write(userId, AccessAction.SIGN_IN, null, request);
  }

  /** {@code reason} is a short code such as {@code GOOGLE_ERROR}; {@code userId} may be null. */
  public void signInFailed(UUID userId, String reason, HttpServletRequest request) {
    write(userId, AccessAction.SIGN_IN_FAILED, reason, request);
  }

  public void signedOut(UUID userId, HttpServletRequest request) {
    write(userId, AccessAction.SIGN_OUT, null, request);
  }

  /** The user signed every other browser out (DEC-161). */
  public void signedOutOthers(UUID userId, HttpServletRequest request) {
    write(userId, AccessAction.SIGN_OUT, "OTHER_DEVICES", request);
  }

  /** Deletes the rows whose time is over. Returns how many. */
  int deleteExpired() {
    Instant before = clock.instant().atOffset(ZoneOffset.UTC).minusYears(KEPT_YEARS).toInstant();
    return rows.deleteBefore(before);
  }

  private void write(UUID userId, AccessAction action, String reason, HttpServletRequest request) {
    try {
      rows.save(
          UUID.randomUUID(),
          userId,
          action.name(),
          reason,
          request.getRemoteAddr(),
          shorten(request.getHeader(HttpHeaders.USER_AGENT)),
          clock.instant());
    } catch (RuntimeException e) {
      log.warn("access log write failed: {}", action, e);
    }
  }

  static String shorten(String userAgent) {
    if (userAgent == null || userAgent.isBlank()) {
      return null;
    }
    String trimmed = userAgent.strip();
    return trimmed.length() <= USER_AGENT_MAX ? trimmed : trimmed.substring(0, USER_AGENT_MAX);
  }
}
