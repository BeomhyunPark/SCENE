package app.scene.event.feature;

import app.scene.event.feature.mapper.EventFeatureMapper;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * One row per feature that is on in {@code event_features}; no row means off. Turning a feature off
 * deletes only this row, never the feature's own data.
 */
@Component
public class EventFeatureRepository {

  private final EventFeatureMapper features;

  public EventFeatureRepository(EventFeatureMapper features) {
    this.features = features;
  }

  /** The features that are on. Unknown stored keys cannot exist (table check). */
  public Set<EventFeature> find(UUID spaceId, UUID eventId) {
    Set<EventFeature> on = EnumSet.noneOf(EventFeature.class);
    for (String key : features.findKeys(spaceId, eventId)) {
      EventFeature.find(key).ifPresent(on::add);
    }
    return on;
  }

  /** Turns the given features on for a new event. */
  public void enableAll(
      UUID spaceId, UUID eventId, Collection<EventFeature> on, UUID actorId, Instant now) {
    for (EventFeature feature : on) {
      features.insert(spaceId, eventId, feature.key(), actorId, now);
    }
  }

  /** True when the feature was off and is now on. */
  boolean enable(UUID spaceId, UUID eventId, EventFeature feature, UUID actorId, Instant now) {
    return features.insert(spaceId, eventId, feature.key(), actorId, now) == 1;
  }

  /** True when the feature was on and is now off. */
  boolean disable(UUID spaceId, UUID eventId, EventFeature feature) {
    return features.delete(spaceId, eventId, feature.key()) == 1;
  }

  /** A copied event starts with the source event's features (DEC-115). */
  public void copy(UUID spaceId, UUID sourceEventId, UUID eventId, UUID actorId, Instant now) {
    features.copy(spaceId, sourceEventId, eventId, actorId, now);
  }

  /** Keys in {@link EventFeature} order, for response bodies. */
  public static List<String> keys(Set<EventFeature> on) {
    return Arrays.stream(EventFeature.values())
        .filter(on::contains)
        .map(EventFeature::key)
        .toList();
  }
}
