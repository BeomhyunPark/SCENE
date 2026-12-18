package app.scene.event.permission;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Operator list item when {@code include=permissions} is explicit. */
public record OperatorListItem(
    UUID userId,
    String displayName,
    String role,
    Instant lastActiveAt,
    List<String> effectivePermissions,
    UUID teamId,
    boolean unassigned) {

  public OperatorListItem {
    effectivePermissions = List.copyOf(effectivePermissions);
  }
}
