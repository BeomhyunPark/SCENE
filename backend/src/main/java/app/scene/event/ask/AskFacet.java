package app.scene.event.ask;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * One thing people are divided by, such as 조 or 도착: the places in order and who is in which. {@code
 * none} are the people who need a place and have none, as the board of it counts 미배정.
 */
record AskFacet(
    String key, String word, List<Place> places, Map<UUID, Set<String>> in, Set<UUID> none) {

  /** {@code meta} says the rest of a place in short: {@code 20인승 · 6자리 남음}. */
  record Place(String id, String name, String meta, State state) {

    Place(String id, String name) {
      this(id, name, null, State.OPEN);
    }
  }

  /** FREE: seats left; OVER: more people than seats; EMPTY: nobody. OPEN: none of them. */
  enum State {
    FREE,
    OVER,
    EMPTY,
    OPEN
  }

  Set<String> of(UUID person) {
    return in.getOrDefault(person, Set.of());
  }

  /** The names of the person's places, {@code 미배정} for one who needs a place, or null. */
  String value(UUID person) {
    Set<String> ids = of(person);
    if (ids.isEmpty()) {
      return none.contains(person) ? "미배정" : null;
    }
    return String.join(
        ", ", places.stream().filter(place -> ids.contains(place.id())).map(Place::name).toList());
  }

  Place place(String id) {
    return places.stream().filter(place -> place.id().equals(id)).findFirst().orElse(null);
  }

  long count(String placeId) {
    return in.values().stream().filter(ids -> ids.contains(placeId)).count();
  }
}
