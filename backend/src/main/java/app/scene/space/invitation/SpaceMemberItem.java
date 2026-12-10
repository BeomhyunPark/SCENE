package app.scene.space.invitation;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.UUID;

/**
 * One active member. {@code email} is present only when the viewer is an active space {@code OWNER}
 * or {@code ADMIN} and the member has a verified Google address (DEC-076). {@code lastActiveAt} is
 * shown to every member and is null when the account has no recorded activity (#955).
 */
public record SpaceMemberItem(
    UUID userId,
    String displayName,
    String role,
    @JsonInclude(JsonInclude.Include.NON_NULL) String email,
    Instant lastActiveAt) {}
