package app.scene.event.ask;

import app.scene.event.aicontext.HiddenNames;
import app.scene.event.application.ApplicationTable;
import app.scene.event.ask.AskFacet.Place;
import app.scene.event.ask.AskModel.Filter;
import app.scene.event.ask.AskModel.Plan;
import app.scene.event.ask.AskViews.Answer;
import app.scene.event.ask.AskViews.Card;
import app.scene.event.ask.AskViews.Fact;
import app.scene.event.ask.AskViews.Line;
import app.scene.event.ask.AskViews.Row;
import app.scene.event.ask.AskViews.Table;
import app.scene.event.ask.AskViews.To;
import app.scene.event.capacity.CapacityViews;
import app.scene.event.checkin.CheckInService.Standing;
import app.scene.event.oneline.WrittenNames;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Finds and counts participants for one ask. The sentence is written from the conditions that were
 * really used, so it never says more than the list behind it.
 */
final class AskPeople {

  private static final String WAITING = "WAITING";
  private static final String WITHDRAWN = "WITHDRAWN";

  /** What a card of one person says when the ask names nothing. */
  private static final List<String> CARD =
      List.of(
          AskFacets.ARRIVAL,
          AskFacets.GROUP,
          AskFacets.ROOM,
          AskFacets.RIDE_OUT,
          AskFacets.RIDE_BACK);

  /** The place a statement starts with: "2조에서 …". */
  private static final List<String> LEAD =
      List.of(AskFacets.GROUP, AskFacets.ROOM, AskFacets.RIDE_OUT, AskFacets.RIDE_BACK);

  private final AskScene scene;
  private final HiddenNames names;
  private final AskFacets facets;

  AskPeople(AskScene scene, HiddenNames names) {
    this.scene = scene;
    this.names = names;
    this.facets = new AskFacets(scene);
  }

  AskFound answer(Plan plan) {
    for (Filter filter : plan.filters()) {
      if ("STATE".equals(filter.by())) {
        return aside(filter.value());
      }
    }
    List<Filter> who = plan.filters().stream().filter(f -> "WHO".equals(f.by())).toList();
    List<Filter> rest = plan.filters().stream().filter(f -> !"WHO".equals(f.by())).toList();
    if (!who.isEmpty()) {
      return cards(who, rest, plan.show());
    }
    List<AskClause> clauses = clauses(rest);
    if ("BY".equals(plan.want())) {
      return by(plan.by(), clauses);
    }
    if ("COUNT".equals(plan.want()) && clauses.size() == 1 && clauses.getFirst().place()) {
      Place place = clauses.getFirst().only();
      if (place != null) {
        return fact(clauses.getFirst().facet(), place);
      }
    }
    return list(clauses, plan.show());
  }

  // ---- conditions ----

  /** The same facet twice is either of the two; different facets are all of them. */
  private List<AskClause> clauses(List<Filter> filters) {
    Map<String, AskClause> out = new LinkedHashMap<>();
    for (Filter filter : filters) {
      AskClause next = clause(filter);
      if (next == null) {
        continue;
      }
      out.merge(
          next.facet().key() + next.not(),
          next,
          (a, b) -> {
            Set<String> ids = new LinkedHashSet<>(a.ids());
            ids.addAll(b.ids());
            return new AskClause(a.facet(), ids, a.none() || b.none(), a.not());
          });
    }
    return List.copyOf(out.values());
  }

  private AskClause clause(Filter filter) {
    String by = filter.by() == null ? "" : filter.by().strip();
    String value = filter.value() == null ? "" : names.unmask(filter.value().strip());
    if (AskFacets.RIDE.equals(by)) {
      return ride(value, filter.not());
    }
    AskFacet facet = facets.get(by);
    if (facet == null || value.isEmpty()) {
      return null;
    }
    if (AskFacets.ARRIVAL.equals(by)) {
      if (AskFacets.ARRIVED.equals(value)) {
        // 귀가한 사람도 왔던 사람이고, "안 온 사람"은 도착 예정을 뺀 사람이다.
        return filter.not()
            ? new AskClause(facet, Set.of(AskFacets.NOT_YET), false, false)
            : new AskClause(facet, Set.of(value, AskFacets.LEFT), false, false);
      }
      return facet.place(value) == null
          ? null
          : new AskClause(facet, Set.of(value), false, filter.not());
    }
    if (AskFacets.NONE.equals(value)) {
      return new AskClause(facet, Set.of(), true, filter.not());
    }
    if (facet.place(value) != null) {
      return new AskClause(facet, Set.of(value), false, filter.not());
    }
    if (AskFacets.LEADER.equals(by) || AskFacets.FEE.equals(by) || AskFacets.MOMENT.equals(by)) {
      return null;
    }
    List<Place> found = WrittenNames.match(value, facet.places(), Place::name);
    if (found.isEmpty()) {
      throw missing(value);
    }
    Set<String> ids = new LinkedHashSet<>();
    found.forEach(place -> ids.add(place.id()));
    return new AskClause(facet, ids, false, filter.not());
  }

  static AskTold missing(String written) {
    return new AskTold(AskWords.quoted(written, "을") + " 찾지 못했어요.");
  }

  /** A vehicle of either way: the way home once the last day has come, else the way there. */
  private AskClause ride(String value, boolean not) {
    boolean home = !scene.access.today().isBefore(scene.access.event().endDate());
    List<String> order =
        home
            ? List.of(AskFacets.RIDE_BACK, AskFacets.RIDE_OUT)
            : List.of(AskFacets.RIDE_OUT, AskFacets.RIDE_BACK);
    for (String key : order) {
      AskFacet facet = facets.get(key);
      if (AskFacets.NONE.equals(value)) {
        if (!facet.places().isEmpty()) {
          return new AskClause(facet, Set.of(), true, not);
        }
        continue;
      }
      Set<String> ids = new LinkedHashSet<>();
      WrittenNames.match(value, facet.places(), Place::name).forEach(place -> ids.add(place.id()));
      if (!ids.isEmpty()) {
        return new AskClause(facet, ids, false, not);
      }
    }
    throw AskFacets.NONE.equals(value) ? new AskTold("아직 만든 차량이 없어요.") : missing(value);
  }

  private List<Standing> matching(List<AskClause> clauses) {
    return scene.people().stream()
        .filter(person -> clauses.stream().allMatch(c -> c.matches(person.participantId())))
        .toList();
  }

  // ---- answers ----

  private AskFound list(List<AskClause> clauses, List<String> show) {
    List<Standing> found = matching(clauses);
    List<Standing> coming = coming(clauses);
    String say = say(clauses, found.size());
    if (found.isEmpty() && !coming.isEmpty()) {
      say = phrases(clauses) + " " + coming.size() + "명은 모두 도착 예정이에요.";
      found = coming;
    } else if (!coming.isEmpty()) {
      say += "\n도착 예정인 " + coming.size() + "명은 뺐어요.";
    }
    List<String> shown = shown(clauses, show);
    List<Row> rows = new ArrayList<>();
    for (Standing person : found) {
      rows.add(
          new Row(title(person.cohort(), person.name()), meta(person, shown), false, to(person)));
    }
    return AskFound.of(Answer.rows(say, rows.isEmpty() ? null : rows, null), ids(found));
  }

  private AskFound fact(AskFacet facet, Place place) {
    int count =
        (int)
            scene.people().stream()
                .filter(person -> facet.of(person.participantId()).contains(place.id()))
                .count();
    String label = place.name();
    if (facet.key().startsWith(AskFacets.RIDE) && twoWays(place.name())) {
      label = (AskFacets.RIDE_OUT.equals(facet.key()) ? "갈 때 " : "올 때 ") + label;
    }
    return AskFound.of(
        Answer.fact(null, new Fact(count + "명", label, place.meta()), screen(facet.key())));
  }

  /** Whether both ways have a vehicle of this name, so the answer has to say which. */
  private boolean twoWays(String name) {
    AskFacet out = facets.optional(AskFacets.RIDE_OUT);
    AskFacet back = facets.optional(AskFacets.RIDE_BACK);
    return scene.access.sees(AskArea.RIDES)
        && out != null
        && back != null
        && out.places().stream().anyMatch(place -> place.name().equals(name))
        && back.places().stream().anyMatch(place -> place.name().equals(name));
  }

  private AskFound by(String by, List<AskClause> clauses) {
    String key = AskFacets.RIDE.equals(by) ? AskFacets.RIDE_OUT : by == null ? "" : by.strip();
    AskFacet facet = facets.get(key);
    if (facet == null) {
      return list(clauses, List.of());
    }
    List<Standing> found = matching(clauses);
    List<List<String>> rows = new ArrayList<>();
    for (Place place : facet.places()) {
      long count =
          found.stream()
              .filter(person -> facet.of(person.participantId()).contains(place.id()))
              .count();
      if (count > 0 || clauses.isEmpty()) {
        rows.add(List.of(place.name(), String.valueOf(count)));
      }
    }
    long none =
        found.stream()
            .filter(
                person ->
                    facet.of(person.participantId()).isEmpty()
                        && facet.none().contains(person.participantId()))
            .count();
    if (none > 0) {
      rows.add(List.of("미배정", String.valueOf(none)));
    }
    if (rows.isEmpty()) {
      return AskFound.of(Answer.told(say(clauses, 0)));
    }
    String who = clauses.isEmpty() ? "" : phrases(clauses) + " 사람의 ";
    return AskFound.of(
        Answer.table(
            who + facet.word() + "별 인원이에요.", new Table(List.of(facet.word(), "인원"), rows), null));
  }

  private AskFound cards(List<Filter> who, List<Filter> rest, List<String> show) {
    Set<UUID> wanted = new LinkedHashSet<>();
    List<String> words = new ArrayList<>();
    for (Filter filter : who) {
      HiddenNames.Named named = names.named(filter.value());
      if (named == null) {
        throw new AskTold(notOnRoster(names.unmask(filter.value() == null ? "" : filter.value())));
      }
      words.add(named.word());
      wanted.addAll(named.participants());
    }
    Map<UUID, Standing> people = new LinkedHashMap<>();
    scene.people().stream()
        .filter(person -> wanted.contains(person.participantId()))
        .forEach(person -> people.put(person.participantId(), person));
    if (people.isEmpty()) {
      throw new AskTold(notOnRoster(words.getFirst()));
    }
    Set<String> keys = new LinkedHashSet<>();
    rest.forEach(filter -> keys.add(filter.by() == null ? "" : filter.by()));
    keys.addAll(show);
    List<AskFacet> shown = cardFacets(keys);
    List<Card> cards = new ArrayList<>();
    for (Standing person : people.values()) {
      List<Line> lines = new ArrayList<>();
      for (AskFacet facet : shown) {
        String value =
            AskFacets.MOMENT.equals(facet.key())
                ? span(facet, person.participantId())
                : facet.value(person.participantId());
        if (value != null) {
          lines.add(new Line(facet.word(), value));
        }
      }
      cards.add(new Card(title(person.cohort(), person.name()), lines, to(person)));
    }
    return AskFound.of(Answer.cards(null, cards), people.keySet());
  }

  private List<AskFacet> cardFacets(Set<String> asked) {
    Set<String> keys = new LinkedHashSet<>();
    for (String key : asked) {
      if (AskFacets.RIDE.equals(key)) {
        keys.add(AskFacets.RIDE_OUT);
        keys.add(AskFacets.RIDE_BACK);
      } else if (!key.isEmpty()) {
        keys.add(key);
      }
    }
    List<AskFacet> out = new ArrayList<>();
    if (keys.isEmpty()) {
      for (String key : CARD) {
        AskFacet facet = facets.optional(key);
        if (facet != null && !facet.places().isEmpty()) {
          out.add(facet);
        }
      }
      return oneRide(out);
    }
    for (String key : keys) {
      AskFacet facet = facets.get(key);
      if (facet != null && (keys.size() == 1 || !facet.places().isEmpty())) {
        out.add(facet);
      }
    }
    return oneRide(out);
  }

  /** What was published does not tell the ways apart: once is enough. */
  private List<AskFacet> oneRide(List<AskFacet> facets) {
    return scene.access.sees(AskArea.RIDES)
        ? facets
        : facets.stream().filter(facet -> !AskFacets.RIDE_BACK.equals(facet.key())).toList();
  }

  /** {@code 1월 22일 (금) 저녁 ~ 1월 24일 (일) 점심}. */
  private static String span(AskFacet moments, UUID person) {
    Set<String> ids = moments.of(person);
    List<Place> at =
        moments.places().stream()
            .filter(place -> place.id().startsWith("m") && ids.contains(place.id()))
            .toList();
    if (at.isEmpty()) {
      return "참석하는 때 없음";
    }
    return at.size() == 1
        ? at.getFirst().name()
        : at.getFirst().name() + " ~ " + at.getLast().name();
  }

  private static String notOnRoster(String word) {
    return word.isBlank() ? "명단에서 이름을 찾지 못했어요." : AskWords.quoted(word, "은") + " 명단에서 찾지 못했어요.";
  }

  /** People who are not on the roster: 대기 중, or 신청 취소. */
  private AskFound aside(String state) {
    ApplicationTable table = scene.table();
    List<Row> rows = new ArrayList<>();
    Set<UUID> ids = new HashSet<>();
    String what;
    if (WAITING.equals(state)) {
      what = "대기 중인 사람";
      List<CapacityViews.Waiting> waiting = table.waiting() == null ? List.of() : table.waiting();
      for (CapacityViews.Waiting person : waiting) {
        ids.add(person.participantId());
        rows.add(
            new Row(
                person.name(),
                person.position() == null ? null : person.position() + "번째",
                false,
                new To("PARTICIPANT", person.applicationId())));
      }
    } else if (WITHDRAWN.equals(state)) {
      what = "신청을 취소한 사람";
      for (ApplicationTable.Withdrawn person : table.withdrawn()) {
        ids.add(person.participantId());
        rows.add(
            new Row(person.name(), null, false, new To("PARTICIPANT", person.applicationId())));
      }
    } else {
      return list(List.of(), List.of());
    }
    String say = rows.isEmpty() ? what + "은 없어요." : what + "은 " + rows.size() + "명이에요.";
    return AskFound.of(Answer.rows(say, rows.isEmpty() ? null : rows, null), ids);
  }

  // ---- words ----

  private String say(List<AskClause> clauses, int count) {
    if (clauses.isEmpty()) {
      return count == 0 ? "아직 참가자가 없어요." : "참가자는 모두 " + count + "명이에요.";
    }
    Place only = clauses.size() == 1 ? clauses.getFirst().only() : null;
    if (only != null && clauses.getFirst().place()) {
      return count == 0
          ? only.name() + "에는 아무도 없어요."
          : AskWords.topic(only.name()) + " " + count + "명이에요.";
    }
    return phrases(clauses) + " 사람은 " + (count == 0 ? "없어요." : count + "명이에요.");
  }

  /** {@code 2조에서 3호차를 타고 아직 안 온}. */
  private static String phrases(List<AskClause> clauses) {
    AskClause lead = null;
    if (clauses.size() > 1) {
      for (String key : LEAD) {
        for (AskClause clause : clauses) {
          if (lead == null && key.equals(clause.facet().key()) && clause.only() != null) {
            lead = clause;
          }
        }
      }
    }
    List<AskClause> rest = new ArrayList<>(clauses);
    rest.remove(lead);
    // 도착은 끝에 둔다: "3호차를 타고 아직 안 온".
    rest.sort(
        (a, b) ->
            Boolean.compare(
                AskFacets.ARRIVAL.equals(a.facet().key()),
                AskFacets.ARRIVAL.equals(b.facet().key())));
    StringBuilder out = new StringBuilder(lead == null ? "" : lead.names() + "에서 ");
    for (int i = 0; i < rest.size(); i++) {
      boolean more = i < rest.size() - 1;
      out.append(rest.get(i).phrase(more)).append(more ? " " : "");
    }
    return out.toString();
  }

  /** The people "아직 안 온" leaves out though someone may expect them: 도착 예정. */
  private List<Standing> coming(List<AskClause> clauses) {
    AskClause late =
        clauses.stream()
            .filter(clause -> AskFacets.ARRIVAL.equals(clause.facet().key()))
            .filter(clause -> !clause.not() && clause.ids().equals(Set.of(AskFacets.NOT_YET)))
            .findFirst()
            .orElse(null);
    if (late == null) {
      return List.of();
    }
    AskClause coming = new AskClause(late.facet(), Set.of(AskFacets.COMING), false, false);
    return matching(clauses.stream().map(clause -> clause == late ? coming : clause).toList());
  }

  /** What stands next to a name: what was asked for, else the group. */
  private List<String> shown(List<AskClause> clauses, List<String> show) {
    Set<String> keys = new LinkedHashSet<>();
    for (String key : show) {
      if (AskFacets.RIDE.equals(key)) {
        keys.add(AskFacets.RIDE_OUT);
      } else {
        keys.add(key);
      }
    }
    if (keys.isEmpty()) {
      keys.add(AskFacets.GROUP);
    }
    clauses.stream()
        .filter(clause -> clause.only() != null || clause.none())
        .forEach(clause -> keys.remove(clause.facet().key()));
    keys.remove(AskFacets.MOMENT);
    return List.copyOf(keys);
  }

  private String meta(Standing person, List<String> keys) {
    List<String> out = new ArrayList<>();
    for (String key : keys) {
      AskFacet facet = facets.optional(key);
      String value = facet == null ? null : facet.value(person.participantId());
      if (value != null) {
        boolean bare = "미배정".equals(value) && !AskFacets.GROUP.equals(key);
        out.add(bare ? facet.word() + " " + value : value);
      }
    }
    return out.isEmpty() ? null : String.join(" · ", out);
  }

  static String title(String cohort, String name) {
    return cohort == null || cohort.isBlank() ? name : cohort + " " + name;
  }

  private To to(Standing person) {
    return scene.access.sees(AskArea.PEOPLE) && person.applicationId() != null
        ? new To("PARTICIPANT", person.applicationId())
        : null;
  }

  private To screen(String key) {
    return switch (key) {
      case AskFacets.GROUP -> scene.access.sees(AskArea.GROUPS) ? To.of("GROUPS") : null;
      case AskFacets.ROOM -> scene.access.sees(AskArea.ROOMS) ? To.of("ROOMS") : null;
      default -> scene.access.sees(AskArea.RIDES) ? To.of("RIDES") : null;
    };
  }

  private static List<UUID> ids(List<Standing> people) {
    return people.stream().map(Standing::participantId).toList();
  }
}
