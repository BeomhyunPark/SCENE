package app.scene.event.group.auto;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.group.AutoOptions;
import app.scene.event.group.BoardParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.GroupResults.Assigned;
import app.scene.event.group.GroupService;
import app.scene.event.group.auto.AssignModel.Person;
import app.scene.event.group.auto.AssignModel.Team;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.group.together.GroupTogetherService;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * "자동 편성" on the group board (DEC-103). Every group needs its leader first. Unassigned people get
 * numbers made up for this request ({@code P1}…), cohorts get codes ({@code Y1}…), and only those
 * with gender, newcomer and attendance go to the model, with each group's number and its leader's
 * same attributes. The mapping back stays in this method. The answer is checked and evened out by
 * code, or the rule distribution is used, and the result is written to the working copy as one
 * board change. Logs carry the event, the method, counts, tokens and time, never people.
 *
 * <p>Pairs kept apart (DEC-125) apply whoever runs it: two unassigned people of a pair go out as
 * two numbers that must not share a group, and an unassigned person whose pair is already in a
 * group goes out with that group's number to avoid. Code moves people out of a clash the answer
 * still has, and the rule distribution and the size balance avoid clashes too. When a clash cannot
 * be avoided it stays. Only an operator with {@code GROUP_SEPARATION_MANAGE} gets {@code
 * apartTogether}, the pairs left in one group; for everyone else the response, the method and the
 * log are what they would be without pairs.
 *
 * <p>Options (DEC-126, {@link AutoOptions}) are hard rules: men and women apart, the leader's 또래 as
 * a bound, and the widest 또래 gap inside a group. Nobody is ever placed against them; whoever has no
 * group left stays unassigned and is counted in {@code conditionLeft}, which every operator gets.
 * Someone left only because of a pair is counted in {@code apartLeft} instead, so the count of
 * everyone else never hints at a pair.
 */
@Service
public class GroupAutoAssign {

  static final String FEATURE = "GROUP_AUTO";

  /** Above this many unassigned people the rule distribution is used without asking the model. */
  static final int MODEL_MAX = 400;

  private static final Logger log = LoggerFactory.getLogger(GroupAutoAssign.class);
  private static final Random RANDOM = new SecureRandom();

  /**
   * {@code method}: {@code AI}, {@code RULE}, or {@code NONE} when nobody was unassigned. {@code
   * apartTogether}: pairs kept apart that this run left in one group, only for a holder of {@code
   * GROUP_SEPARATION_MANAGE}; absent from the JSON for everyone else. {@code apartLeft}: people
   * left unassigned because every group is led or deputy-led by their pair (DEC-125 §2-1), only for
   * the same holders. {@code conditionLeft}: people left unassigned because no group meets the
   * options (DEC-126); present for everyone when an option is on, absent otherwise. {@code
   * togetherLeft}: people of a 꼭 같은 조 bundle left unassigned because the bundle fits no group or is
   * already split over two groups; {@code togetherExceptions}: 꼭 같은 조 pairs placed against the
   * options. Both present for everyone when the event has such pairs.
   */
  public record Result(
      int placed,
      String method,
      long boardVersion,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer apartTogether,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer apartLeft,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer conditionLeft,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer togetherLeft,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer togetherExceptions) {

    Result(int placed, String method, long boardVersion) {
      this(placed, method, boardVersion, null, null, null, null, null);
    }

    Result(int placed, String method, long boardVersion, Integer apartTogether, Integer apartLeft) {
      this(placed, method, boardVersion, apartTogether, apartLeft, null, null, null);
    }
  }

  private static final Pattern TWO_DIGITS = Pattern.compile("\\d{2}");
  private static final Pattern FOUR_DIGITS = Pattern.compile("\\d{4}");

  private final GroupService groups;
  private final AiProperties properties;
  private final AssignModel model;
  private final AiDailyCalls daily;
  private final GroupSeparationService separations;
  private final GroupTogetherService togethers;
  private final EventRepository events;
  private final Clock clock;

  public GroupAutoAssign(
      GroupService groups,
      AiProperties properties,
      AssignModel model,
      AiDailyCalls daily,
      GroupSeparationService separations,
      GroupTogetherService togethers,
      EventRepository events,
      Clock clock) {
    this.groups = groups;
    this.properties = properties;
    this.model = model;
    this.daily = daily;
    this.separations = separations;
    this.togethers = togethers;
    this.events = events;
    this.clock = clock;
  }

  /**
   * 404/403 → 409 event state → 400 → 409 stale board → 409 leader missing → model or rule → 409
   * stale board again at write time. {@code options} in the body (DEC-126) are saved for the event
   * once the leader check passes; without them the saved options are used.
   */
  public Result assign(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = groups.openForAutoAssign(actorId, eventId);
    long expected = expectedBoardVersion(body);
    JsonNode optionsNode = body.get("options");
    AutoOptions given =
        optionsNode == null || optionsNode.isNull() ? null : AutoOptions.parse(optionsNode);
    GroupBoard board = groups.board(actorId, eventId);
    if (board.boardVersion() != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", board.boardVersion()));
    }
    List<Group> list = board.groups();
    Map<UUID, Integer> index = new HashMap<>();
    for (int i = 0; i < list.size(); i++) {
      index.put(list.get(i).groupId(), i);
    }
    Map<UUID, BoardParticipant> leaders = new HashMap<>();
    List<BoardParticipant> unassigned = new ArrayList<>();
    for (BoardParticipant person : board.participants()) {
      if (person.groupId() == null) {
        // #1303: 교사·스태프 lead or join a group by hand, never by a run.
        if (!person.staff()) {
          unassigned.add(person);
        }
      } else if (person.leader()) {
        leaders.put(person.groupId(), person);
      }
    }
    if (list.isEmpty() || leaders.size() < list.size()) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "GROUP_LEADER_MISSING"));
    }
    AutoOptions options = given;
    if (given != null) {
      groups.saveAutoOptions(actorId, eventId, given);
    } else {
      options = board.autoOptions() == null ? AutoOptions.DEFAULT : board.autoOptions();
    }
    Integer conditionTold = options.conditional() ? 0 : null;
    Integer told = separations.mayManage(actorId, eventId) ? 0 : null;
    List<GroupTogetherService.Link> links = togethers.links(spaceId, eventId);
    Integer togetherTold = links.isEmpty() ? null : 0;
    if (unassigned.isEmpty()) {
      return new Result(
          0, "NONE", board.boardVersion(), told, told, conditionTold, togetherTold, togetherTold);
    }
    ZoneId zone = events.findLocation(eventId).map(EventLocation::zone).orElse(EventZone.DEFAULT);
    int thisYear = LocalDate.ofInstant(clock.instant(), zone).getYear();
    Map<UUID, Integer> yearOf = new HashMap<>();
    for (BoardParticipant person : board.participants()) {
      Integer year = year(person.cohort(), thisYear);
      if (year != null) {
        yearOf.put(person.participantId(), year);
      }
    }

    // DEC-125 §2-1: someone whose pair leads (or is deputy of) a group never goes there; with no
    // other group left they stay unassigned. Everyone else's pairs are avoided where possible.
    Map<UUID, Integer> fixedAt = new HashMap<>();
    Map<UUID, Integer> leadsAt = new HashMap<>();
    for (BoardParticipant person : board.participants()) {
      if (person.groupId() != null) {
        fixedAt.put(person.participantId(), index.get(person.groupId()));
        if (person.leader() || person.deputy()) {
          leadsAt.put(person.participantId(), index.get(person.groupId()));
        }
      }
    }
    List<GroupSeparationService.Apart> stored = separations.pairs(spaceId, eventId);
    Map<UUID, Set<Integer>> neverAt = new HashMap<>();
    for (GroupSeparationService.Apart pair : stored) {
      if (leadsAt.containsKey(pair.second())) {
        neverAt
            .computeIfAbsent(pair.first(), key -> new HashSet<>())
            .add(leadsAt.get(pair.second()));
      }
      if (leadsAt.containsKey(pair.first())) {
        neverAt
            .computeIfAbsent(pair.second(), key -> new HashSet<>())
            .add(leadsAt.get(pair.first()));
      }
    }
    // DEC-126: whoever no group allows under the options stays unassigned (conditionLeft); whoever
    // the options allow only into groups their pair leads stays too, as a pair case (apartLeft).
    Distribution.Rules filter =
        options.conditional()
            ? rules(options, list, board.participants(), index, leaders, yearOf, byUuid(unassigned))
            : Distribution.Rules.NONE;
    int left = 0;
    int conditionLeft = 0;

    // DEC-126 §11 꼭 같은 조: each bundle (pairs joined through shared people) goes into one group,
    // placed here by code before anyone else, above the options and the size balance. A pair kept
    // apart inside the bundle, or a group led by someone's pair, wins: then the bundle's waiting
    // people stay unassigned as a pair case (apartLeft, holders only).
    Map<UUID, Integer> bundleAt = new LinkedHashMap<>();
    Set<UUID> excepted = new HashSet<>();
    int togetherLeft = 0;
    int togetherExceptions = 0;
    if (!links.isEmpty()) {
      Map<UUID, BoardParticipant> byId = new HashMap<>();
      for (BoardParticipant person : board.participants()) {
        byId.put(person.participantId(), person);
      }
      Map<UUID, UUID> root = new HashMap<>();
      for (GroupTogetherService.Link link : links) {
        if (byId.containsKey(link.first()) && byId.containsKey(link.second())) {
          root.put(find(root, link.first()), find(root, link.second()));
        }
      }
      Map<UUID, List<UUID>> bundles = new LinkedHashMap<>();
      for (BoardParticipant person : board.participants()) {
        if (root.containsKey(person.participantId())) {
          bundles
              .computeIfAbsent(find(root, person.participantId()), key -> new ArrayList<>())
              .add(person.participantId());
        }
      }
      int[] sizes = new int[list.size()];
      int total = board.participants().size();
      for (BoardParticipant person : board.participants()) {
        if (person.groupId() != null) {
          sizes[index.get(person.groupId())]++;
        }
      }
      int target = (total + list.size() - 1) / list.size();
      Set<UUID> waitingIds = new HashSet<>();
      for (BoardParticipant person : unassigned) {
        waitingIds.add(person.participantId());
      }
      List<List<UUID>> order = new ArrayList<>(bundles.values());
      order.sort((a, b) -> b.size() - a.size());
      for (List<UUID> bundle : order) {
        List<UUID> waiting = bundle.stream().filter(waitingIds::contains).toList();
        if (waiting.isEmpty()) {
          continue;
        }
        unassigned.removeIf(person -> waiting.contains(person.participantId()));
        Set<UUID> members = new HashSet<>(bundle);
        boolean apartInside =
            stored.stream()
                .anyMatch(p -> members.contains(p.first()) && members.contains(p.second()));
        Set<Integer> fixedGroups = new HashSet<>();
        for (UUID id : bundle) {
          if (byId.get(id).groupId() != null) {
            fixedGroups.add(index.get(byId.get(id).groupId()));
          }
        }
        if (apartInside) {
          left += waiting.size();
          continue;
        }
        if (fixedGroups.size() > 1 || (fixedGroups.isEmpty() && waiting.size() > target)) {
          togetherLeft += waiting.size();
          continue;
        }
        int best = -1;
        long bestScore = Long.MAX_VALUE;
        int bestBroken = 0;
        for (int i = 0; i < list.size(); i++) {
          if (!fixedGroups.isEmpty() && !fixedGroups.contains(i)) {
            continue;
          }
          final int at = i;
          if (waiting.stream().anyMatch(id -> neverAt.getOrDefault(id, Set.of()).contains(at))) {
            continue;
          }
          int broken = 0;
          for (UUID id : waiting) {
            if (!filter.allows(person(id.toString(), byId.get(id), Map.of()), i, Map.of())) {
              broken++;
            }
          }
          long score = broken * 1_000_000L + sizes[i];
          if (score < bestScore) {
            best = i;
            bestScore = score;
            bestBroken = broken;
          }
        }
        if (best < 0) {
          left += waiting.size();
          continue;
        }
        for (UUID id : waiting) {
          bundleAt.put(id, best);
          fixedAt.put(id, best);
          if (bestBroken > 0) {
            excepted.add(id);
          }
        }
        sizes[best] += waiting.size();
        if (bestBroken > 0) {
          for (GroupTogetherService.Link link : links) {
            if (members.contains(link.first())) {
              togetherExceptions++;
            }
          }
        }
      }
    }
    // The board as the rest of the run sees it: bundle people are in their group.
    List<BoardParticipant> seen = new ArrayList<>();
    List<BoardParticipant> ranged = new ArrayList<>();
    for (BoardParticipant person : board.participants()) {
      Integer at = bundleAt.get(person.participantId());
      BoardParticipant now = at == null ? person : in(person, list.get(at).groupId());
      seen.add(now);
      if (!excepted.contains(person.participantId())) {
        ranged.add(now);
      }
    }
    for (Iterator<BoardParticipant> it = unassigned.iterator(); it.hasNext(); ) {
      BoardParticipant next = it.next();
      Set<Integer> never = neverAt.getOrDefault(next.participantId(), Set.of());
      Person probe = person(next.participantId().toString(), next, Map.of());
      boolean allowed = false;
      boolean open = false;
      for (int i = 0; i < list.size(); i++) {
        if (filter.allows(probe, i, Map.of())) {
          allowed = true;
          open = open || !never.contains(i);
        }
      }
      if (!allowed) {
        it.remove();
        conditionLeft++;
      } else if (!open) {
        it.remove();
        left++;
      }
    }
    Integer leftTold = told == null ? null : left;
    if (unassigned.isEmpty() && bundleAt.isEmpty()) {
      return new Result(
          0,
          "RULE",
          board.boardVersion(),
          told,
          leftTold,
          conditionTold == null ? null : conditionLeft,
          togetherTold == null ? null : togetherLeft,
          togetherTold == null ? null : togetherExceptions);
    }

    // Pseudonyms for this request only.
    Collections.shuffle(unassigned, RANDOM);
    Map<String, String> cohortCodes =
        options.ageSpanYears() != null
            ? orderedCohortCodes(board.participants(), thisYear)
            : cohortCodes(board.participants());
    Map<String, UUID> ids = new HashMap<>();
    Map<UUID, String> numbers = new HashMap<>();
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < unassigned.size(); i++) {
      String id = "P" + (i + 1);
      ids.put(id, unassigned.get(i).participantId());
      numbers.put(unassigned.get(i).participantId(), id);
      people.add(person(id, unassigned.get(i), cohortCodes));
    }
    List<AssignModel.Apart> apartPairs = new ArrayList<>();
    List<AssignModel.Away> away = new ArrayList<>();
    for (GroupSeparationService.Apart pair : stored) {
      String first = numbers.get(pair.first());
      String second = numbers.get(pair.second());
      if (first != null && second != null) {
        apartPairs.add(new AssignModel.Apart(first, second));
      } else if (first != null && fixedAt.containsKey(pair.second())) {
        away.add(new AssignModel.Away(first, fixedAt.get(pair.second()) + 1));
      } else if (second != null && fixedAt.containsKey(pair.first())) {
        away.add(new AssignModel.Away(second, fixedAt.get(pair.first()) + 1));
      }
    }
    Map<String, Set<Integer>> never = new HashMap<>();
    for (Map.Entry<UUID, Set<Integer>> entry : neverAt.entrySet()) {
      String number = numbers.get(entry.getKey());
      if (number != null) {
        never.put(number, entry.getValue());
      }
    }
    Distribution.Apart apart = Distribution.Apart.of(apartPairs, away, never);
    Map<String, BoardParticipant> byNumber = new HashMap<>();
    for (BoardParticipant person : unassigned) {
      byNumber.put(numbers.get(person.participantId()), person);
    }
    Distribution.Rules rules =
        options.conditional()
            ? rules(options, list, ranged, index, leaders, yearOf, byNumber)
            : Distribution.Rules.NONE;
    List<AssignModel.Only> only = new ArrayList<>();
    List<String> ruleWords = new ArrayList<>();
    if (rules.active()) {
      for (Person person : people) {
        List<Integer> open = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) {
          if (rules.allows(person, i, Map.of())) {
            open.add(i + 1);
          }
        }
        if (open.size() < list.size()) {
          only.add(new AssignModel.Only(person.id(), open));
        }
      }
      if (options.separateGender()) {
        ruleWords.add("남녀 나눔");
      }
      if (options.ageSpanYears() != null) {
        ruleWords.add("나이 폭 " + options.ageSpanYears());
      }
    }
    List<Distribution.Slot> slots = new ArrayList<>();
    List<Team> teams = new ArrayList<>();
    for (int i = 0; i < list.size(); i++) {
      slots.add(new Distribution.Slot(new ArrayList<>()));
      teams.add(new Team(i + 1, person(null, leaders.get(list.get(i).groupId()), cohortCodes)));
    }
    for (BoardParticipant person : seen) {
      if (person.groupId() != null) {
        slots.get(index.get(person.groupId())).fixed().add(person(null, person, cohortCodes));
      }
    }

    long started = System.nanoTime();
    String method = "AI";
    String reason = null;
    long inputTokens = 0;
    long outputTokens = 0;
    Map<String, Integer> plan = null;
    if (people.isEmpty()) {
      reason = "none";
    } else if (!properties.enabled()) {
      reason = "no key";
    } else if (people.size() > MODEL_MAX) {
      reason = "too many";
    } else {
      try {
        daily.take(FEATURE, spaceId, eventId);
        AssignModel.Reply reply =
            model.assign(new AssignModel.Request(teams, people, apartPairs, away, only, ruleWords));
        daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
        inputTokens = reply.inputTokens();
        outputTokens = reply.outputTokens();
        plan = Distribution.check(reply.groups(), Distribution.ids(people), list.size());
        plan = Distribution.repair(slots, people, plan, apart, rules);
        if (Distribution.broken(people, plan, Distribution.Apart.NONE, rules) > 0) {
          // An answer against the options is not used (DEC-126 §6); the options are no secret.
          reason = "rules";
          plan = null;
        } else if (rules.active()) {
          // Someone the span rule left with only a group their pair leads stays unassigned.
          for (Person person : people) {
            Integer at = plan.get(person.id());
            if (at != null && never.getOrDefault(person.id(), Set.of()).contains(at)) {
              plan.remove(person.id());
            }
          }
        }
      } catch (SceneException e) {
        if (e.code() == ErrorCode.AI_DAILY_LIMIT) {
          reason = "daily limit";
        } else if (e.code() == ErrorCode.AI_CREDITS_EXHAUSTED) {
          reason = "no credits";
        } else {
          throw e;
        }
      } catch (AssignModel.Failure e) {
        reason = e.getMessage();
      }
    }
    if (plan == null) {
      method = "RULE";
      plan = Distribution.rule(slots, people, apart, rules);
    }
    plan = Distribution.balance(slots, people, plan, apart, rules);
    for (Person person : people) {
      if (plan.containsKey(person.id())) {
        continue;
      }
      boolean somewhere = false;
      for (int i = 0; i < list.size() && !somewhere; i++) {
        somewhere = rules.allows(person, i, plan);
      }
      if (somewhere) {
        left++;
      } else {
        conditionLeft++;
      }
    }

    Map<UUID, UUID> placements = new LinkedHashMap<>();
    for (Map.Entry<UUID, Integer> entry : bundleAt.entrySet()) {
      placements.put(entry.getKey(), list.get(entry.getValue()).groupId());
    }
    for (int i = 0; i < list.size(); i++) {
      for (Map.Entry<String, Integer> entry : plan.entrySet()) {
        if (entry.getValue() == i) {
          placements.put(ids.get(entry.getKey()), list.get(i).groupId());
        }
      }
    }
    Assigned written = groups.placeUnassigned(actorId, eventId, expected, placements);
    log.info(
        "group auto event={} method={} reason={} placed={} groups={} options={} model={}"
            + " inputTokens={} outputTokens={} ms={}",
        eventId,
        method,
        reason,
        written.changed(),
        list.size(),
        options.conditional(),
        properties.model(FEATURE),
        inputTokens,
        outputTokens,
        (System.nanoTime() - started) / 1_000_000);
    return new Result(
        written.changed(),
        method,
        written.boardVersion(),
        told == null ? null : apart.together(plan),
        told == null ? null : left,
        conditionTold == null ? null : conditionLeft,
        togetherTold == null ? null : togetherLeft,
        togetherTold == null ? null : togetherExceptions);
  }

  /** Union-find root, with path halving. */
  private static UUID find(Map<UUID, UUID> root, UUID id) {
    root.putIfAbsent(id, id);
    UUID at = id;
    while (!root.get(at).equals(at)) {
      root.put(at, root.get(root.get(at)));
      at = root.get(at);
    }
    return at;
  }

  /** The person as if already in {@code groupId}, as a plain member. */
  private static BoardParticipant in(BoardParticipant person, UUID groupId) {
    return new BoardParticipant(
        person.participantId(),
        person.applicationId(),
        person.name(),
        person.cohort(),
        person.gender(),
        person.attendance(),
        person.middleGroup(),
        person.cell(),
        person.newcomer(),
        groupId,
        false,
        false,
        null,
        person.publishedGroupId(),
        person.publishedLeader(),
        person.publishedDeputy(),
        person.slotIds(),
        person.staff());
  }

  /**
   * The options as rules over the board's groups (DEC-126). {@code byId} maps the ids the rules
   * will be asked about to the people placed in this run, for their birth years.
   */
  static Distribution.Rules rules(
      AutoOptions options,
      List<Group> list,
      List<BoardParticipant> participants,
      Map<UUID, Integer> index,
      Map<UUID, BoardParticipant> leaders,
      Map<UUID, Integer> yearOf,
      Map<String, BoardParticipant> byId) {
    List<String> genders = new ArrayList<>();
    List<Integer> earliest = new ArrayList<>();
    List<Integer> low = new ArrayList<>();
    List<Integer> high = new ArrayList<>();
    for (Group group : list) {
      BoardParticipant leader = leaders.get(group.groupId());
      String gender = person(null, leader, Map.of()).gender();
      genders.add(options.separateGender() && !"모름".equals(gender) ? gender : null);
      Integer leaderYear = yearOf.get(leader.participantId());
      Integer first = null;
      if (leaderYear != null && "YOUNGER".equals(options.leaderAge())) {
        first = leaderYear + 1;
      } else if (leaderYear != null && "UP_TO".equals(options.leaderAge())) {
        first = leaderYear - options.leaderAgeYears();
      }
      earliest.add(first);
      low.add(null);
      high.add(null);
    }
    if (options.ageSpanYears() != null) {
      for (BoardParticipant person : participants) {
        Integer year = yearOf.get(person.participantId());
        if (person.groupId() == null || year == null) {
          continue;
        }
        int at = index.get(person.groupId());
        low.set(at, low.get(at) == null ? year : Math.min(low.get(at), year));
        high.set(at, high.get(at) == null ? year : Math.max(high.get(at), year));
      }
    }
    Map<String, Integer> years = new HashMap<>();
    for (Map.Entry<String, BoardParticipant> entry : byId.entrySet()) {
      Integer year = yearOf.get(entry.getValue().participantId());
      if (year != null) {
        years.put(entry.getKey(), year);
      }
    }
    return new Distribution.Rules(genders, earliest, low, high, options.ageSpanYears(), years);
  }

  private static Map<String, BoardParticipant> byUuid(List<BoardParticipant> people) {
    Map<String, BoardParticipant> out = new HashMap<>();
    for (BoardParticipant person : people) {
      out.put(person.participantId().toString(), person);
    }
    return out;
  }

  /**
   * The birth year a 또래 answer stands for, as the screen reads it ({@code cohort.ts}): four digits
   * as written; two digits as 19xx when above this year's last two digits, else 20xx (2026: 97 →
   * 1997, 01 → 2001). Anything else, or no answer, is unknown.
   */
  static Integer year(String cohort, int thisYear) {
    if (cohort == null) {
      return null;
    }
    String text = cohort.strip();
    if (FOUR_DIGITS.matcher(text).matches()) {
      return Integer.parseInt(text);
    }
    if (!TWO_DIGITS.matcher(text).matches()) {
      return null;
    }
    int two = Integer.parseInt(text);
    return two > thisYear % 100 ? 1900 + two : 2000 + two;
  }

  /**
   * Cohort codes that carry order for the span rule (DEC-126): {@code Y} + years after the earliest
   * known birth year ({@code Y0} oldest), and {@code Z1}… in text order for answers that are no
   * year. The real labels still never go out.
   */
  static Map<String, String> orderedCohortCodes(List<BoardParticipant> participants, int thisYear) {
    Integer earliest = null;
    TreeSet<String> other = new TreeSet<>();
    for (BoardParticipant person : participants) {
      String cohort = cohort(person);
      if (cohort == null) {
        continue;
      }
      Integer year = year(cohort, thisYear);
      if (year == null) {
        other.add(cohort);
      } else {
        earliest = earliest == null ? year : Math.min(earliest, year);
      }
    }
    Map<String, String> out = new HashMap<>();
    for (BoardParticipant person : participants) {
      String cohort = cohort(person);
      Integer year = cohort == null ? null : year(cohort, thisYear);
      if (year != null) {
        out.put(cohort, "Y" + (year - earliest));
      }
    }
    int next = 1;
    for (String label : other) {
      out.put(label, "Z" + next++);
    }
    return out;
  }

  /** Cohort text → {@code Y1}… in text order, so the real cohort labels never go out. */
  static Map<String, String> cohortCodes(List<BoardParticipant> participants) {
    TreeSet<String> labels = new TreeSet<>();
    for (BoardParticipant person : participants) {
      String cohort = cohort(person);
      if (cohort != null) {
        labels.add(cohort);
      }
    }
    Map<String, String> out = new HashMap<>();
    int next = 1;
    for (String label : labels) {
      out.put(label, "Y" + next++);
    }
    return out;
  }

  static Person person(String id, BoardParticipant person, Map<String, String> cohortCodes) {
    String gender = "모름";
    if (person.gender() != null && "opt_male".equals(person.gender().optionId())) {
      gender = "남";
    } else if (person.gender() != null && "opt_female".equals(person.gender().optionId())) {
      gender = "여";
    }
    String cohort = cohort(person);
    return new Person(
        id,
        gender,
        cohort == null ? null : cohortCodes.get(cohort),
        person.newcomer(),
        person.attendance() == null ? "FULL" : person.attendance());
  }

  private static String cohort(BoardParticipant person) {
    return person.cohort() == null || person.cohort().isBlank() ? null : person.cohort().strip();
  }

  private static long expectedBoardVersion(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("expectedBoardVersion");
    if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) {
      throw new SceneException(
          ErrorCode.VALIDATION_FAILED, Map.of("field", "expectedBoardVersion"));
    }
    return node.asLong();
  }
}
