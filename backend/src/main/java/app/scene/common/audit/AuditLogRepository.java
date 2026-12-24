package app.scene.common.audit;

import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Insert-only audit log. The detail string is stored unchanged. The insert joins the caller
 * transaction, so a failed command rolls it back. A row written while serving a request keeps the
 * request's address (#1396, 접속기록의 접속지); a scheduled job's row has none.
 */
@Component
public class AuditLogRepository {

  private final AuditLogMapper logs;

  public AuditLogRepository(AuditLogMapper logs) {
    this.logs = logs;
  }

  @Transactional(propagation = Propagation.REQUIRED)
  public void save(
      UUID spaceId,
      UUID eventId,
      UUID actorUserId,
      String action,
      String detail,
      Instant occurredAt) {
    logs.save(
        AuditLog.of(
            UUID.randomUUID(),
            spaceId,
            eventId,
            actorUserId,
            action,
            detail,
            occurredAt,
            requestIp()));
  }

  private static String requestIp() {
    if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes request) {
      return request.getRequest().getRemoteAddr();
    }
    return null;
  }
}
