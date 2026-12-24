package app.scene.event.notification;

import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/**
 * What an operator can turn off in their own notification list (#1212). Each topic is a set of
 * {@code kind} values. {@link #ALL} has none of its own: off, it stops every other topic and leaves
 * their own switches as they are. A kind in no topic, such as {@code LIFECYCLE_OVERRIDE}, always
 * arrives.
 */
public enum OperatorNotificationTopic {
  ALL(Set.of()),
  APPLICATION_CHANGE(Set.of("APPLICATION_REVISED", "APPLICATION_RESUBMITTED", "APPLICATION_ADDED")),
  APPLICATION_CANCEL(Set.of("APPLICATION_CANCELLED", "APPLICATION_RESTORED")),
  TASK(Set.of("TASK_ASSIGNED")),
  STAFF_NOTICE(Set.of("STAFF_NOTICE_PUBLISHED", "STAFF_NOTICE_UPDATED")),
  /** 질문 (DEC-157): a participant asked. */
  QUESTION(Set.of("QUESTION_ASKED"));

  private final Set<String> kinds;

  OperatorNotificationTopic(Set<String> kinds) {
    this.kinds = kinds;
  }

  public Set<String> kinds() {
    return kinds;
  }

  public static Optional<OperatorNotificationTopic> ofKind(String kind) {
    return Arrays.stream(values()).filter(t -> t.kinds.contains(kind)).findFirst();
  }

  public static Optional<OperatorNotificationTopic> parse(String name) {
    return Arrays.stream(values()).filter(t -> t.name().equals(name)).findFirst();
  }
}
