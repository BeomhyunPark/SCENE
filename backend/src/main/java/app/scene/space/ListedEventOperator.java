package app.scene.space;

import java.time.Instant;
import java.util.UUID;

/**
 * One operator on an event list or detail. Name, role and last activity (#955) only. Contact,
 * tokens, sessions, and permission rows are not part of this shape. {@code lastActiveAt} is null
 * when the account has no recorded activity.
 */
public record ListedEventOperator(
    UUID userId, String displayName, String role, Instant lastActiveAt) {}
