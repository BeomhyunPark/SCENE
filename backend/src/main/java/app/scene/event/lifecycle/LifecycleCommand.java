package app.scene.event.lifecycle;

import java.util.Set;

/**
 * DEC-063 transitions as amended by DEC-111: END starts from DRAFT or ACTIVE (§4), and REOPEN goes
 * to ACTIVE or DRAFT by the event date (§5), so its {@link #toStatus()} is only the usual target.
 */
enum LifecycleCommand {
  ACTIVATE(Set.of("DRAFT"), "ACTIVE"),
  END(Set.of("DRAFT", "ACTIVE"), "ENDED"),
  REOPEN(Set.of("ENDED"), "ACTIVE"),
  ARCHIVE(Set.of("ENDED"), "ARCHIVED"),
  UNARCHIVE(Set.of("ARCHIVED"), "ENDED");

  private final Set<String> from;
  private final String to;

  LifecycleCommand(Set<String> from, String to) {
    this.from = from;
    this.to = to;
  }

  boolean startsFrom(String status) {
    return from.contains(status);
  }

  String toStatus() {
    return to;
  }

  boolean needsWarningAck() {
    return this == END || this == ARCHIVE;
  }

  boolean spaceOwnerDirect() {
    return this == ARCHIVE || this == UNARCHIVE;
  }
}
