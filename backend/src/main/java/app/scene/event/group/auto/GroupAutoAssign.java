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
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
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
 */
@Service
public class GroupAutoAssign {

  static final String FEATURE = "GROUP_AUTO";

  /** Above this many unassigned people the rule distribution is used without asking the model. */
  static final int MODEL_MAX = 400;

  private static final Logger log = LoggerFactory.getLogger(GroupAutoAssign.class);
  private static final Random RANDOM = new SecureRandom();

  /** {@code method}: {@code AI}, {@code RULE}, or {@code NONE} when nobody was unassigned. */
  public record Result(int placed, String method, long boardVersion) {}

  private final GroupService groups;
  private final AiProperties properties;
  private final AssignModel model;
  private final AiDailyCalls daily;

  public GroupAutoAssign(
      GroupService groups, AiProperties properties, AssignModel model, AiDailyCalls daily) {
    this.groups = groups;
    this.properties = properties;
    this.model = model;
    this.daily = daily;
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
    if (unassigned.isEmpty()) {
      return new Result(0, "NONE", board.boardVersion());
    }

    // Pseudonyms for this request only.
    Collections.shuffle(unassigned, RANDOM);
    Map<String, String> cohortCodes = cohortCodes(board.participants());
    Map<String, UUID> ids = new HashMap<>();
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < unassigned.size(); i++) {
      String id = "P" + (i + 1);
      ids.put(id, unassigned.get(i).participantId());
      people.add(person(id, unassigned.get(i), cohortCodes));
    }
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
        AssignModel.Reply reply = model.assign(new AssignModel.Request(teams, people));
        daily.used(FEATURE, spaceId, eventId, reply.inputTokens(), reply.outputTokens());
        inputTokens = reply.inputTokens();
        outputTokens = reply.outputTokens();
        plan = Distribution.check(reply.groups(), Distribution.ids(people), list.size());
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
      plan = Distribution.rule(slots, people);
    }
    plan = Distribution.balance(slots, people, plan);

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
    return new Result(written.changed(), method, written.boardVersion());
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
