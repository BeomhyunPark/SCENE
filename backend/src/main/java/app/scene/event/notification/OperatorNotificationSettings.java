package app.scene.event.notification;

import app.scene.event.notification.mapper.OperatorNotificationMuteMapper;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Which topics an operator turned off in one event (#1212). Off means no row is made for them, so
 * nothing shows in the list or the unread count. Turning a topic back on does not bring back what
 * was skipped.
 */
@Component
public class OperatorNotificationSettings {

  private final OperatorNotificationMuteMapper mutes;
  private final Clock clock;

  public OperatorNotificationSettings(OperatorNotificationMuteMapper mutes, Clock clock) {
    this.mutes = mutes;
    this.clock = clock;
  }

  /** Topics that are off, in {@link OperatorNotificationTopic} order. */
  public List<String> off(NotificationRecipient recipient) {
    Set<String> stored =
        new HashSet<>(mutes.findTopics(recipient.spaceId(), recipient.eventId(), recipient.id()));
    List<String> out = new ArrayList<>();
    for (OperatorNotificationTopic topic : OperatorNotificationTopic.values()) {
      if (stored.contains(topic.name())) {
        out.add(topic.name());
      }
    }
    return out;
  }

  public void set(NotificationRecipient recipient, OperatorNotificationTopic topic, boolean on) {
    if (on) {
      mutes.delete(recipient.spaceId(), recipient.eventId(), recipient.id(), topic.name());
    } else {
      mutes.insert(
          recipient.spaceId(), recipient.eventId(), recipient.id(), topic.name(), clock.instant());
    }
  }

  /**
   * {@code userIds} minus those who turned off the topic of {@code kind}. One statement at most.
   */
  public List<UUID> receiving(UUID spaceId, UUID eventId, Collection<UUID> userIds, String kind) {
    List<UUID> out = new ArrayList<>(userIds);
    Optional<OperatorNotificationTopic> topic = OperatorNotificationTopic.ofKind(kind);
    if (topic.isEmpty() || out.isEmpty()) {
      return out;
    }
    Set<UUID> ids = new HashSet<>(out);
    ids.remove(null);
    if (ids.isEmpty()) {
      return out;
    }
    out.removeAll(new HashSet<>(mutes.findMuted(spaceId, eventId, topic.get().name(), ids)));
    return out;
  }
}
