package app.scene.event.ask;

import app.scene.event.ask.AskFacet.Place;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * One condition people are found by: any of {@code ids} of the facet, or in need of a place without
 * one ({@code none}). {@code not} turns it around.
 */
record AskClause(AskFacet facet, Set<String> ids, boolean none, boolean not) {

  boolean matches(UUID person) {
    boolean in = facet.of(person).stream().anyMatch(ids::contains);
    boolean missing = none && facet.of(person).isEmpty() && facet.none().contains(person);
    return (in || missing) != not;
  }

  /** The one place this asks for, or null when it asks for something else. */
  Place only() {
    return not || none || ids.size() != 1 ? null : facet.place(ids.iterator().next());
  }

  /** Whether it is about a place people are put in. */
  boolean place() {
    return switch (facet.key()) {
      case AskFacets.GROUP, AskFacets.ROOM, AskFacets.RIDE_OUT, AskFacets.RIDE_BACK -> true;
      default -> false;
    };
  }

  /**
   * The condition as it stands before 사람: {@code 아직 안 온}, or before another condition when {@code
   * more}: {@code 아직 안 왔고}.
   */
  String phrase(boolean more) {
    String named = names();
    return switch (facet.key()) {
      case AskFacets.ARRIVAL -> arrival(more);
      case AskFacets.FEE ->
          ids.contains(AskFacets.PAID) != not
              ? (more ? "회비를 냈고" : "회비를 낸")
              : (more ? "회비를 안 냈고" : "회비를 안 낸");
      case AskFacets.ROOM, AskFacets.RIDE_OUT, AskFacets.RIDE_BACK -> put(more, named);
      case AskFacets.MOMENT -> named + "에 " + (not ? (more ? "없고" : "없는") : (more ? "있고" : "있는"));
      case AskFacets.GROUP, AskFacets.LEADER, AskFacets.COHORT ->
          none ? without(more, facet.word()) : is(more, named);
      default ->
          "‘"
              + facet.word()
              + "’에 "
              + AskWords.object(named)
              + (not ? (more ? " 고르지 않고" : " 고르지 않은") : (more ? " 골랐고" : " 고른"));
    };
  }

  String names() {
    List<String> names =
        facet.places().stream().filter(place -> ids.contains(place.id())).map(Place::name).toList();
    return AskWords.names(names);
  }

  private String is(boolean more, String named) {
    return not ? AskWords.subject(named) + (more ? " 아니고" : " 아닌") : named + (more ? "이고" : "인");
  }

  private String put(boolean more, String named) {
    boolean room = AskFacets.ROOM.equals(facet.key());
    if (none) {
      return without(more, facet.word());
    }
    String verb = room ? (more ? "쓰고" : "쓰는") : (more ? "타고" : "타는");
    return AskWords.object(named) + (not ? " 안 " : " ") + verb;
  }

  private String without(boolean more, String word) {
    return AskWords.subject(word) + (not ? (more ? " 있고" : " 있는") : (more ? " 없고" : " 없는"));
  }

  private String arrival(boolean more) {
    // 왔는지로 나눈 말이 먼저다: 귀가한 사람도 온 사람이다.
    boolean came = ids.contains(AskFacets.ARRIVED);
    boolean yet = ids.contains(AskFacets.NOT_YET);
    if (came) {
      return not ? (more ? "아직 안 왔고" : "아직 안 온") : (more ? "도착했고" : "도착한");
    }
    if (yet) {
      return not ? (more ? "왔거나 올 예정이고" : "왔거나 올 예정인") : (more ? "아직 안 왔고" : "아직 안 온");
    }
    if (ids.contains(AskFacets.LEFT)) {
      return not ? (more ? "귀가하지 않았고" : "귀가하지 않은") : (more ? "귀가했고" : "귀가한");
    }
    return not ? (more ? "도착 예정이 아니고" : "도착 예정이 아닌") : (more ? "도착 예정이고" : "도착 예정인");
  }
}
