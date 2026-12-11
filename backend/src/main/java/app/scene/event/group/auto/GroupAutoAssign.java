package app.scene.event.group.auto;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.group.BoardParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.GroupResults.Assigned;
import app.scene.event.group.GroupService;
import app.scene.event.group.auto.AssignModel.Person;
import app.scene.event.group.auto.AssignModel.Team;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.security.SecureRandom;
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
   * the same holders.
   */
  public record Result(
      int placed,
      String method,
      long boardVersion,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer apartTogether,
      @JsonInclude(JsonInclude.Include.NON_NULL) Integer apartLeft) {

    Result(int placed, String method, long boardVersion) {
      this(placed, method, boardVersion, null, null);
    }
  }

  private final GroupService groups;
  private final AiProperties properties;
  private final AssignModel model;
  private final AiDailyCalls daily;
  private final GroupSeparationService separations;

  public GroupAutoAssign(
      GroupService groups,
      AiProperties properties,
      AssignModel model,
      AiDailyCalls daily,
      GroupSeparationService separations) {
    this.groups = groups;
    this.properties = properties;
    this.model = model;
    this.daily = daily;
    this.separations = separations;
  }

  /**
   * 404/403 → 409 event state → 400 → 409 stale board → 409 leader missing → model or rule → 409
   * stale board again at write time.
   */
  public Result assign(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = groups.openForAutoAssign(actorId, eventId);
    long expected = expectedBoardVersion(body);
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
        unassigned.add(person);
      } else if (person.leader()) {
        leaders.put(person.groupId(), person);
      }
    }
    if (list.isEmpty() || leaders.size() < list.size()) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "GROUP_LEADER_MISSING"));
    }
    Integer told = separations.mayManage(actorId, eventId) ? 0 : null;
    if (unassigned.isEmpty()) {
      return new Result(0, "NONE", board.boardVersion(), told, told);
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
    int left = 0;
    for (Iterator<BoardParticipant> it = unassigned.iterator(); it.hasNext(); ) {
      Set<Integer> never = neverAt.get(it.next().participantId());
      if (never != null && never.size() >= list.size()) {
        it.remove();
        left++;
      }
    }
    Integer leftTold = told == null ? null : left;
    if (unassigned.isEmpty()) {
      return new Result(0, "RULE", board.boardVersion(), told, leftTold);
    }

    // Pseudonyms for this request only.
    Collections.shuffle(unassigned, RANDOM);
    Map<String, String> cohortCodes = cohortCodes(board.participants());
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
    List<Distribution.Slot> slots = new ArrayList<>();
    List<Team> teams = new ArrayList<>();
    for (int i = 0; i < list.size(); i++) {
      slots.add(new Distribution.Slot(new ArrayList<>()));
      teams.add(new Team(i + 1, person(null, leaders.get(list.get(i).groupId()), cohortCodes)));
    }
    for (BoardParticipant person : board.participants()) {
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
    if (!properties.enabled()) {
      reason = "no key";
    } else if (people.size() > MODEL_MAX) {
      reason = "too many";
    } else {
      try {
        daily.take(FEATURE, spaceId, eventId);
        AssignModel.Reply reply =
            model.assign(new AssignModel.Request(teams, people, apartPairs, away));
        daily.used(FEATURE, spaceId, eventId, reply.inputTokens(), reply.outputTokens());
        inputTokens = reply.inputTokens();
        outputTokens = reply.outputTokens();
        plan = Distribution.check(reply.groups(), Distribution.ids(people), list.size());
        plan = Distribution.repair(slots, people, plan, apart);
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
      plan = Distribution.rule(slots, people, apart);
    }
    plan = Distribution.balance(slots, people, plan, apart);

    Map<UUID, UUID> placements = new LinkedHashMap<>();
    for (int i = 0; i < list.size(); i++) {
      for (Map.Entry<String, Integer> entry : plan.entrySet()) {
        if (entry.getValue() == i) {
          placements.put(ids.get(entry.getKey()), list.get(i).groupId());
        }
      }
    }
    Assigned written = groups.placeUnassigned(actorId, eventId, expected, placements);
    log.info(
        "group auto event={} method={} reason={} placed={} groups={} model={} inputTokens={}"
            + " outputTokens={} ms={}",
        eventId,
        method,
        reason,
        written.changed(),
        list.size(),
        properties.model(),
        inputTokens,
        outputTokens,
        (System.nanoTime() - started) / 1_000_000);
    return new Result(
        written.changed(),
        method,
        written.boardVersion(),
        told == null ? null : apart.together(plan),
        leftTold);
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
