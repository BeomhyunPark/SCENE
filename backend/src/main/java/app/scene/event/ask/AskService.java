package app.scene.event.ask;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.PageRequest;
import app.scene.common.web.RequestBodies;
import app.scene.event.ask.AskModel.Before;
import app.scene.event.ask.AskModel.Filter;
import app.scene.event.ask.AskModel.Item;
import app.scene.event.ask.AskModel.Plan;
import app.scene.event.ask.AskModel.Question;
import app.scene.event.ask.AskViews.Answer;
import app.scene.event.ask.AskViews.Conversation;
import app.scene.event.ask.AskViews.Turn;
import app.scene.event.nextstep.NextStepAsk;
import app.scene.event.nextstep.NextStepAsk.AskedStep;
import app.scene.event.nextstep.NextSteps;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.oneline.OneLineNames.Person;
import app.scene.event.oneline.OneLineReader;
import app.scene.event.oneline.OneLineViews.Preview;
import app.scene.event.room.PersonRow;
import app.scene.identity.access.PersonalDataLog;
import app.scene.space.ListedEventOperator;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * AI에게 묻기 (DEC-193): an operator asks about the whole event from any screen. The model only reads
 * what is asked; {@link AskPeople} and {@link AskThings} find it with the asker's own permissions,
 * so an answer never holds what their screens would not show. A change of a participant goes on to
 * 참가자 빠른 수정, 지금 할 일 to its own ask.
 */
@Service
public class AskService {

  /** The feature's name in the daily count, the credits and the model settings. */
  static final String FEATURE = "ASK";

  static final int TEXT_MAX = 500;

  /** Short asks one after another: more a day than the other features' one-off calls. */
  static final int TIMES = 5;

  /** A turn's outcome: a few proposals of the sheet at most. */
  static final int OUTCOME_MAX = 64_000;

  static final String UNCLEAR = "무엇을 찾을지 알 수 없어요. 다시 적어 주세요.";
  static final String CANNOT = "아직 할 수 없는 일이에요. 행사에 대해 묻거나 참가자를 고쳐 달라고 해 보세요.";
  static final String PRIVATE = "연락처나 건강 정보는 여기서 답하지 않아요.";
  static final String NO_CHANGE = "참가자를 고칠 수 있는 권한이 없어요.";

  private static final int BEFORE = 3;
  private static final Duration SAME_TALK = Duration.ofHours(6);
  private static final int READ_AS_MAX = 500;
  private static final int STARTS_MAX = 4;
  private static final int OPERATOR_PAGES = 5;

  private static final String LATE_PEOPLE = "아직 안 온 사람 누구야?";
  private static final String OPEN_TASKS = "아직 안 끝난 할 일 뭐야?";
  private static final String NEXT = "지금 뭐부터 하면 돼?";
  private static final String UNPAID = "회비 안 낸 사람 누구야?";
  private static final String UNANSWERED = "답 안 한 질문 있어?";
  private static final String TODAY = "오늘 일정 뭐야?";
  private static final String BY_RIDE = "차량별로 몇 명이야?";

  private static final Logger log = LoggerFactory.getLogger(AskService.class);

  private final AiProperties ai;
  private final AskAccesses accesses;
  private final AskReads reads;
  private final AskModel model;
  private final AskTurns turns;
  private final AiDailyCalls daily;
  private final OneLineReader changes;
  private final NextStepAsk nextAsk;
  private final NextSteps nextRules;
  private final JsonMapper json;
  private final Clock clock;

  AskService(
      AiProperties ai,
      AskAccesses accesses,
      AskReads reads,
      AskModel model,
      AskTurns turns,
      AiDailyCalls daily,
      OneLineReader changes,
      NextStepAsk nextAsk,
      NextSteps nextRules,
      JsonMapper json,
      Clock clock) {
    this.ai = ai;
    this.accesses = accesses;
    this.reads = reads;
    this.model = model;
    this.turns = turns;
    this.daily = daily;
    this.changes = changes;
    this.nextAsk = nextAsk;
    this.nextRules = nextRules;
    this.json = json;
    this.clock = clock;
  }

  /** What the window shows when it opens. Off without the AI key and on an archived event. */
  Conversation read(UUID actorId, UUID eventId) {
    AskAccess access = accesses.open(actorId, eventId);
    if (!ai.enabled() || archived(access)) {
      return new Conversation(false, false, List.of(), List.of());
    }
    return new Conversation(
        true, mayChange(access), starts(access).stream().toList(), turns.read(access));
  }

  /** 404 off → 404/403 → 409 archived → 400 → 429 credits or daily limit → 502 model → the turn. */
  Turn ask(UUID actorId, UUID eventId, JsonNode body) {
    AskAccess access = writable(actorId, eventId);
    String text = text(body);
    boolean sheetOpen =
        RequestBodies.flag(RequestBodies.field(body, "sheetOpen"), "sheetOpen", false);

    AskScene scene = new AskScene(access, reads);
    AskNames names = names(access);
    Plan plan = fixed(access, text);
    if (plan == null) {
      plan = readBy(access, scene, names, text, sheetOpen);
    }
    AskFound found = find(scene, names, plan, text);
    Set<UUID> people = new LinkedHashSet<>(found.participants());
    people.addAll(names.participantsIn(text));
    PersonalDataLog.subjects(people);
    return turns.save(access, text, found.answer(), readAs(scene, names, plan), scene.used, people);
  }

  /** Keeps what the screen did with a turn, e.g. the changes it applied. */
  void keep(UUID actorId, UUID eventId, UUID turnId, JsonNode body) {
    AskAccess access = writable(actorId, eventId);
    JsonNode outcome = RequestBodies.field(body, "outcome");
    if (outcome == null || !(outcome.isNull() || outcome.isObject())) {
      throw RequestBodies.invalid("outcome");
    }
    String stored = outcome.isNull() ? null : json.writeValueAsString(outcome);
    if (stored != null && stored.length() > OUTCOME_MAX) {
      throw RequestBodies.invalid("outcome");
    }
    if (!turns.keep(access, turnId, stored, participantsIn(outcome))) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  /** Everyone the screen kept with the turn, e.g. the person chosen among two of one name. */
  private static Set<UUID> participantsIn(JsonNode outcome) {
    Set<UUID> people = new LinkedHashSet<>();
    for (JsonNode id : outcome.findValues("participantId")) {
      try {
        people.add(UUID.fromString(id.asString()));
      } catch (RuntimeException ignored) {
        throw RequestBodies.invalid("outcome");
      }
    }
    return people;
  }

  /** 새 대화. */
  void clear(UUID actorId, UUID eventId) {
    turns.clear(accesses.open(actorId, eventId));
  }

  private AskAccess writable(UUID actorId, UUID eventId) {
    if (!ai.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    AskAccess access = accesses.open(actorId, eventId);
    if (archived(access)) {
      throw new SceneException(
          ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", access.event().lifecycleStatus()));
    }
    return access;
  }

  private static boolean archived(AskAccess access) {
    return "ARCHIVED".equals(access.event().lifecycleStatus());
  }

  private boolean mayChange(AskAccess access) {
    return access.team() == null && changes.available(access.actorId(), access.eventId());
  }

  private static String text(JsonNode body) {
    JsonNode node = RequestBodies.field(body, "text");
    String text = node == null || !node.isString() ? "" : node.asString().strip();
    if (text.isEmpty() || text.codePointCount(0, text.length()) > TEXT_MAX) {
      throw RequestBodies.invalid("text");
    }
    return text;
  }

  private AskNames names(AskAccess access) {
    List<Person> people = new ArrayList<>();
    for (PersonRow row : reads.roster().people(access.spaceId(), access.eventId())) {
      people.add(new Person(row.participantId(), row.name(), row.cohort(), null));
    }
    Map<UUID, String> operators = new LinkedHashMap<>();
    for (int page = 0; page < OPERATOR_PAGES; page++) {
      List<ListedEventOperator> read =
          reads
              .operators()
              .findOperators(
                  access.spaceId(),
                  access.eventId(),
                  PageRequest.of(page, PageRequest.MAX_SIZE),
                  "eu.user_id ASC");
      read.forEach(operator -> operators.put(operator.userId(), operator.displayName()));
      if (read.size() < PageRequest.MAX_SIZE) {
        break;
      }
    }
    return new AskNames(people, operators);
  }

  // ---- asks the start screen offers ----

  /** What fits the event now, most useful first. Read without the model. */
  private Collection<String> starts(AskAccess access) {
    boolean here = access.event().days().contains(access.today());
    String group = access.event().words().group().word;
    Set<String> out = new LinkedHashSet<>();
    if (here && access.sees(AskArea.DESK)) {
      out.add(LATE_PEOPLE);
    }
    if (here && access.sees(AskArea.SCHEDULE)) {
      out.add(TODAY);
    }
    if (access.sees(AskArea.TASKS)) {
      out.add(OPEN_TASKS);
    }
    if (access.team() == null) {
      out.add(NEXT);
    }
    if (access.sees(AskArea.GROUPS)) {
      out.add(noGroup(group));
    }
    if (access.sees(AskArea.FEES)) {
      out.add(UNPAID);
    }
    if (access.sees(AskArea.QUESTIONS)) {
      out.add(UNANSWERED);
    }
    if (access.sees(AskArea.RIDES)) {
      out.add(BY_RIDE);
    }
    return out.stream().limit(STARTS_MAX).toList();
  }

  private static String noGroup(String word) {
    return word + " 없는 사람 누구야?";
  }

  /** The plan of an ask the start screen offers, typed or pressed, else null. */
  private static Plan fixed(AskAccess access, String text) {
    if (text.equals(noGroup(access.event().words().group().word))) {
      return Plan.find("PEOPLE", "LIST", new Filter(AskFacets.GROUP, AskFacets.NONE, false));
    }
    int day = access.event().days().dayOf(access.today());
    return switch (text) {
      case LATE_PEOPLE ->
          Plan.find("PEOPLE", "LIST", new Filter(AskFacets.ARRIVAL, AskFacets.NOT_YET, false));
      case OPEN_TASKS -> Plan.find("TASKS", "LIST");
      case NEXT -> Plan.of("NEXT");
      case UNPAID ->
          Plan.find("PEOPLE", "LIST", new Filter(AskFacets.FEE, AskFacets.UNPAID, false));
      case UNANSWERED -> Plan.find("QUESTIONS", "LIST", new Filter("STATE", "OPEN", false));
      case BY_RIDE ->
          new Plan("FIND", "PEOPLE", "BY", AskFacets.RIDE_OUT, List.of(), List.of(), List.of());
      case TODAY ->
          day > 0 ? Plan.find("SCHEDULE", "LIST", new Filter("DAY", "d" + day, false)) : null;
      default -> null;
    };
  }

  // ---- the model ----

  private Plan readBy(
      AskAccess access, AskScene scene, AskNames names, String text, boolean sheetOpen) {
    AskModel.Request request = request(access, scene, names, text, sheetOpen);
    daily.takeOften(FEATURE, access.spaceId(), access.eventId(), TIMES);
    long started = System.nanoTime();
    AskModel.Reply reply;
    try {
      reply = model.read(request);
    } catch (AskModel.Failure e) {
      log.warn(
          "ask failed event={} model={} reason={} ms={}",
          access.eventId(),
          ai.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
    daily.used(
        FEATURE,
        access.spaceId(),
        access.eventId(),
        access.actorId(),
        reply.inputTokens(),
        reply.outputTokens());
    Plan plan = reply.plan();
    log.info(
        "ask ok event={} model={} kind={} about={} inputTokens={} outputTokens={} ms={}",
        access.eventId(),
        ai.model(FEATURE),
        known(plan.kind()),
        known(plan.about()),
        reply.inputTokens(),
        reply.outputTokens(),
        millis(started));
    return plan;
  }

  /** A word of the reply for the log: only one the prompt has, never free text. */
  private static String known(String word) {
    return word != null && word.matches("[A-Z_]{2,12}") ? word : "-";
  }

  /** What goes out: the names of the roster and of the operators are tokens in all of it. */
  AskModel.Request request(
      AskAccess access, AskScene scene, AskNames names, String text, boolean sheetOpen) {
    List<String> titles = new ArrayList<>();
    scene.schedule.forEach(item -> titles.add(item.text()));
    scene.tasks.forEach(item -> titles.add(item.text()));
    String ask = names.mask(text, titles);
    List<Before> before = new ArrayList<>();
    Instant since = clock.instant().minus(SAME_TALK);
    for (AskTurnRow row : turns.last(access, BEFORE, since)) {
      before.add(
          new Before(
              names.mask(row.text(), titles),
              row.readAs() == null ? "" : names.mask(row.readAs(), titles)));
    }
    List<Question> questions = new ArrayList<>();
    for (Question question : scene.questions()) {
      questions.add(
          new Question(
              question.id(), names.plain(question.text()), plain(names, question.options())));
    }
    String now =
        access.now().getYear()
            + "년 "
            + AskWords.date(access.today())
            + " "
            + access.now().format(DateTimeFormatter.ofPattern("HH:mm"));
    return new AskModel.Request(
        ask,
        now,
        scene.days(),
        scene.moments(),
        plain(names, scene.schedule),
        plain(names, scene.tasks),
        questions,
        before,
        sheetOpen);
  }

  private static List<Item> plain(AskNames names, List<Item> items) {
    return items.stream().map(item -> new Item(item.id(), names.plain(item.text()))).toList();
  }

  // ---- the answer ----

  private AskFound find(AskScene scene, AskNames names, Plan plan, String text) {
    try {
      return switch (plan.kind() == null ? "" : plan.kind()) {
        case "FIND" ->
            "PEOPLE".equals(plan.about())
                ? new AskPeople(scene, names).answer(plan)
                : new AskThings(scene, names).answer(plan);
        case "CHANGE" -> change(scene, text);
        case "SHEET" -> sheet(scene);
        case "NEXT" -> next(scene.access);
        case "PRIVATE" -> throw new AskTold(PRIVATE);
        case "CANNOT" -> throw new AskTold(CANNOT);
        default -> throw new AskTold(UNCLEAR);
      };
    } catch (AskTold told) {
      return AskFound.of(Answer.told(told.say()));
    }
  }

  private AskFound change(AskScene scene, String text) {
    AskAccess access = scene.access;
    if (access.team() != null || !changes.on()) {
      throw new AskTold(NO_CHANGE);
    }
    try {
      Preview preview =
          changes.preview(
              access.actorId(),
              access.eventId(),
              JsonNodeFactory.instance.objectNode().put("text", text));
      scene.used.add(AskArea.CHANGE);
      if (preview.people().isEmpty() && preview.question() == null) {
        throw new AskTold(preview.message() == null ? UNCLEAR : preview.message());
      }
      return AskFound.of(
          Answer.change(preview),
          preview.people().stream().map(person -> person.participantId()).toList());
    } catch (SceneException e) {
      if (e.code() == ErrorCode.FORBIDDEN) {
        throw new AskTold(NO_CHANGE);
      }
      if (e.code() == ErrorCode.EVENT_ENDED) {
        throw new AskTold("끝난 행사의 참가자는 고칠 수 없어요.");
      }
      throw e;
    }
  }

  private static final String ENDED_SHEET = "끝난 행사의 시트는 고칠 수 없어요.";
  private static final String NO_SHEET = "참가 현황 시트를 고칠 수 있는 권한이 없어요.";

  /** The sheet's own AI makes tables and columns; the screen asks it with the sheet it shows. */
  private static AskFound sheet(AskScene scene) {
    if (!scene.access.sees(AskArea.PEOPLE) || !scene.access.may(AskArea.CHANGE)) {
      throw new AskTold(NO_SHEET);
    }
    if ("ENDED".equals(scene.access.event().lifecycleStatus())) {
      throw new AskTold(ENDED_SHEET);
    }
    scene.require(AskArea.PEOPLE);
    return AskFound.of(Answer.sheet());
  }

  private AskFound next(AskAccess access) {
    if (access.team() != null) {
      throw new AskTold(CANNOT);
    }
    NextSteps.Steps rules = nextRules.read(access.actorId(), access.eventId());
    List<AskedStep> steps =
        rules.askAllowed()
            ? nextAsk.ask(access.actorId(), access.eventId()).steps()
            : rules.steps().stream()
                .map(step -> new AskedStep(step.action(), step.count(), step.feature(), null))
                .toList();
    if (steps.isEmpty()) {
      throw new AskTold("지금 급하게 할 일은 없어요.");
    }
    return AskFound.of(Answer.next(null, steps));
  }

  /** How the ask was read, in words that still hold for the next ask of the conversation. */
  static String readAs(AskScene scene, AskNames names, Plan plan) {
    if (!"FIND".equals(plan.kind())) {
      return plan.kind();
    }
    List<String> out = new ArrayList<>();
    out.add(plan.about() + " " + plan.want() + (blank(plan.by()) ? "" : " " + plan.by()));
    Map<String, String> words = words(scene);
    for (Filter filter : plan.filters()) {
      String value = filter.value() == null ? "" : filter.value();
      String by = filter.by() == null ? "" : filter.by();
      out.add(
          words.getOrDefault(by, by)
              + (filter.not() ? "≠" : "=")
              + words.getOrDefault(by + value, words.getOrDefault(value, value)));
    }
    for (String pick : plan.picks()) {
      out.add(words.getOrDefault(pick, ""));
    }
    if (!plan.show().isEmpty()) {
      out.add("show " + String.join(" ", plan.show()));
    }
    out.removeIf(String::isBlank);
    return AskWords.clip(names.unmask(String.join("; ", out)), READ_AS_MAX - 1);
  }

  private static Map<String, String> words(AskScene scene) {
    Map<String, String> out = new LinkedHashMap<>();
    for (List<Item> items : List.of(scene.days(), scene.moments(), scene.schedule, scene.tasks)) {
      items.forEach(item -> out.put(item.id(), item.text()));
    }
    for (Question question : scene.questions()) {
      out.put(question.id(), question.text());
      question.options().forEach(option -> out.put(question.id() + option.id(), option.text()));
    }
    return out;
  }

  private static boolean blank(String text) {
    return text == null || text.isBlank();
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
