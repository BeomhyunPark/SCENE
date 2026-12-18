package app.scene.space;

import java.time.Instant;
import java.util.UUID;

/**
 * One operator on an event list or detail. Name, role and last activity (#955) only. Contact,
 * tokens, sessions, and permission rows are not part of this shape. {@code lastActiveAt} is null
 * when the account has no recorded activity. {@code teamId} is the STAFF's team (#1273), null for
 * the 준비팀. {@code unassigned} is a STAFF the OWNER has not placed yet (미배정).
 */
public record ListedEventOperator(
    UUID userId,
    String displayName,
    String role,
    Instant lastActiveAt,
    UUID teamId,
    boolean unassigned) {}
