package app.scene.watch;

import app.scene.event.notification.push.ParticipantPush;
import app.scene.space.organization.SpaceCreated;
import java.util.List;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Tells the app owner's phone that a new organization was made (#1392), on the devices where that
 * account turned "이 기기에서 받기" on. The organization's name only, never a person's. Tapping it opens
 * the overview; the address travels in the encrypted payload to the owner's own subscription.
 */
@Component
class WatchNewSpace {

  private final WatchProperties properties;
  private final WatchMapper mapper;
  private final ParticipantPush push;

  WatchNewSpace(WatchProperties properties, WatchMapper mapper, ParticipantPush push) {
    this.properties = properties;
    this.mapper = mapper;
    this.push = push;
  }

  /** Runs in the creating transaction; the push itself waits for the commit. */
  @EventListener
  void created(SpaceCreated space) {
    if (!properties.open()) {
      return;
    }
    push.operatorsTold(
        () -> List.copyOf(mapper.findUserByEmail(properties.email())),
        "새 조직",
        space.name(),
        "/x/" + properties.key(),
        "space-created-" + space.spaceId());
  }
}
