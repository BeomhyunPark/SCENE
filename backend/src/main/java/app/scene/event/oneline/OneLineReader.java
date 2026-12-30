package app.scene.event.oneline;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestBodies;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.oneline.AttendanceForm.Moment;
import app.scene.event.oneline.AttendanceForm.State;
import app.scene.event.oneline.OneLineNames.Found;
import app.scene.event.oneline.OneLineNames.Person;
import app.scene.event.oneline.OneLineViews.Choice;
import app.scene.event.oneline.OneLineViews.Next;
import app.scene.event.oneline.OneLineViews.Pick;
import app.scene.event.oneline.OneLineViews.Preview;
import app.scene.event.oneline.OneLineViews.Question;
import app.scene.event.oneline.OneLineViews.RideWant;
import app.scene.event.oneline.OneLineViews.RoomWant;
import app.scene.event.oneline.OneLineViews.Want;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideRow;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 참가자 빠른 수정 (DEC-179): the operator writes "하늘이 내일 저녁에 온대" and gets back what would change. The
 * server finds the people on the roster first, so the model gets {@code [사람1]} and never a roster
 * name; a line that names nobody on the roster is answered without a call. The model only says what
 * the line asks; {@link OneLinePlanner} works out the rows. Nothing is saved here. Logs carry the
 * event, the outcome, tokens and time, never the line.
 */
@Service
@EnableConfigurationProperties(OneLineProperties.class)
public class OneLineReader {

  static final String FEATURE = "ONE_LINE";
  static final int TEXT_MAX = 500;
  static final int PEOPLE_MAX = 10;
  static final int RIDES_MAX = 4;
  static final int NAME_MAX = 60;

  static final String NOBODY = "명단에서 이름을 찾지 못했어요.";
  static final String NOTHING = "무엇을 고칠지 알 수 없어요. 다시 적어 주세요.";
  static final String ONLY = "참석, 차량, 방만 고칠 수 있어요.";
  static final String TOO_MANY = "한 번에 " + PEOPLE_MAX + "명까지 고칠 수 있어요.";

  private static final Logger log = LoggerFactory.getLogger(OneLineReader.class);
  private static final String WEEKDAYS = "월화수목금토일";

  private final AiProperties ai;
  private final OneLineProperties properties;
  private final OneLineModel model;
  private final OneLineScenes scenes;
  private final OneLinePlanner planner;
  private final AiDailyCalls daily;
  private final Clock clock;
  private final JsonMapper json;

  OneLineReader(
      AiProperties ai,
      OneLineProperties properties,
      OneLineModel model,
      OneLineScenes scenes,
      OneLinePlanner planner,
      AiDailyCalls daily,
      Clock clock,
      JsonMapper json) {
    this.ai = ai;
    this.properties = properties;
    this.model = model;
    this.scenes = scenes;
    this.planner = planner;
    this.daily = daily;
    this.clock = clock;
    this.json = json;
  }

  /** Off without the AI key or with its own switch ({@link OneLineProperties}). */
  public boolean on() {
    return ai.enabled() && properties.enabled();
  }

  void requireOn() {
    if (!on()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  /** Whether the home shows the card: on, and usable by this operator on this event now. */
  public boolean available(UUID actorId, UUID eventId) {
    return on() && scenes.usable(actorId, eventId);
  }

  /**
   * 404 off → 404/403/409 as an edit of an application → 400 → 429 credits or daily limit → 502
   * model → what would change. A body with {@code wants} (an answered question) does not call the
   * model.
   */
  public Preview preview(UUID actorId, UUID eventId, JsonNode body) {
    requireOn();
    OneLineScene scene = scenes.load(actorId, eventId);
    JsonNode wants = RequestBodies.field(body, "wants");
    if (wants != null && !wants.isNull()) {
      return planner.preview(scene, wants(wants), List.of());
    }
    String text = text(body);
    List<Pick> picks = picks(RequestBodies.field(body, "picks"));

    OneLineNames.Result names =
        OneLineNames.find(
            text,
            scene.members().stream()
                .map(m -> new Person(m.participantId(), m.name(), m.cohort(), m.group()))
                .toList());
    if (names.names().isEmpty()) {
      return told(NOBODY);
    }
    Map<String, UUID> who = new LinkedHashMap<>();
    for (Found found : names.names()) {
      UUID picked = picked(found, picks);
      if (picked == null) {
        return new Preview(null, who(scene, names, found, text, picks), List.of());
      }
      who.put(found.word(), picked);
    }
    Set<UUID> people = new LinkedHashSet<>(who.values());
    if (people.size() > PEOPLE_MAX) {
      return told(TOO_MANY);
    }
    return read(actorId, eventId, scene, text, names, who, new ArrayList<>(people));
  }

  private Preview read(
      UUID actorId,
      UUID eventId,
      OneLineScene scene,
      String text,
      OneLineNames.Result names,
      Map<String, UUID> who,
      List<UUID> people) {
    Map<String, UUID> byToken = new LinkedHashMap<>();
    Map<UUID, String> tokens = new HashMap<>();
    for (UUID id : people) {
      String token = "[사람" + (byToken.size() + 1) + "]";
      byToken.put(token, id);
      tokens.put(id, token);
    }
    Map<String, String> byWord = new HashMap<>();
    who.forEach((word, id) -> byWord.put(word, tokens.get(id)));
    String line = new ContactMask().mask(OneLineNames.replace(text, names, byWord));
    OneLineModel.Request request = request(scene, line, people, tokens);

    daily.take(FEATURE, scene.spaceId(), eventId);
    long started = System.nanoTime();
    OneLineModel.Reply reply;
    try {
      reply = model.read(request);
    } catch (OneLineModel.Failure e) {
      log.warn(
          "one line failed event={} model={} reason={} ms={}",
          eventId,
          ai.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
    daily.used(
        FEATURE, scene.spaceId(), eventId, actorId, reply.inputTokens(), reply.outputTokens());
    List<Want> wants = wants(scene, reply.asks(), byToken);
    log.info(
        "one line ok event={} model={} people={} asks={} inputTokens={} outputTokens={} ms={}",
        eventId,
        ai.model(FEATURE),
        people.size(),
        wants.size(),
        reply.inputTokens(),
        reply.outputTokens(),
        millis(started));

    List<String> messages = new ArrayList<>();
    unknown(reply.unknownNames(), text).ifPresent(messages::add);
    if (reply.otherAsked()) {
      messages.add(ONLY);
    }
    if (wants.isEmpty()) {
      return told(messages.isEmpty() ? NOTHING : String.join(" ", messages));
    }
    return planner.preview(scene, wants, messages);
  }

  private static Preview told(String message) {
    return new Preview(message, null, List.of());
  }

  // ---- who ----

  private static UUID picked(Found found, List<Pick> picks) {
    if (found.people().size() == 1) {
      return found.people().getFirst().participantId();
    }
    for (Pick pick : picks) {
      if (found.word().equals(pick.word())
          && found.people().stream()
              .anyMatch(person -> person.participantId().equals(pick.participantId()))) {
        return pick.participantId();
      }
    }
    return null;
  }

  private static Question who(
      OneLineScene scene, OneLineNames.Result names, Found found, String text, List<Pick> picks) {
    List<Choice> choices = new ArrayList<>();
    for (Person person : found.people()) {
      List<Pick> next = new ArrayList<>(picks);
      next.add(new Pick(found.word(), person.participantId()));
      choices.add(
          new Choice(scene.member(person.participantId()).title(), new Next(text, next, null)));
    }
    return new Question(
        names.names().size() == 1 ? "누구인가요?" : OneLineQuestions.who(found.word()), choices);
  }

  /** The names the model says are not on the roster, if the line really has them. */
  private static Optional<String> unknown(List<String> names, String text) {
    List<String> out =
        names.stream()
            .filter(name -> name != null && !name.isBlank() && name.length() <= NAME_MAX)
            .map(String::strip)
            .filter(name -> !name.contains("[") && text.contains(name))
            .distinct()
            .limit(PEOPLE_MAX)
            .toList();
    if (out.isEmpty()) {
      return Optional.empty();
    }
    String last = out.getLast();
    String josa = EventWords.josa(last, "은").substring(last.length());
    return Optional.of("‘" + String.join("’, ‘", out) + "’" + josa + " 명단에서 찾지 못했어요.");
  }

  // ---- what goes out ----

  private OneLineModel.Request request(
      OneLineScene scene, String line, List<UUID> people, Map<UUID, String> tokens) {
    AttendanceForm form = scene.form();
    Map<Integer, OneLineModel.Day> days = new LinkedHashMap<>();
    for (Moment moment : form.moments()) {
      OneLineModel.Day day =
          days.computeIfAbsent(
              moment.day(),
              d -> new OneLineModel.Day("d" + d, date(moment.date()), new ArrayList<>()));
      if (!moment.word().isEmpty()) {
        day.slots()
            .add(new OneLineModel.Slot(moment.id(), moment.word() + " (" + moment.start() + ")"));
      }
    }
    Map<UUID, State> states = planner.states(scene, people);
    List<OneLineModel.Someone> someone = new ArrayList<>();
    for (UUID id : people) {
      State state = states.get(id);
      someone.add(
          new OneLineModel.Someone(
              tokens.get(id), id(form, state.first()), id(form, state.last())));
    }
    LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), scene.event().zone());
    return new OneLineModel.Request(
        line,
        now.getYear()
            + "년 "
            + date(now.toLocalDate())
            + " "
            + now.format(DateTimeFormatter.ofPattern("HH:mm")),
        List.copyOf(days.values()),
        someone);
  }

  private static String id(AttendanceForm form, Integer at) {
    return at == null ? null : form.moments().get(at).id();
  }

  private static String date(LocalDate date) {
    return date.getMonthValue()
        + "월 "
        + date.getDayOfMonth()
        + "일 ("
        + WEEKDAYS.charAt(date.getDayOfWeek().getValue() - 1)
        + ")";
  }

  // ---- what comes back ----

  /** The usable asks, one per person: an unknown person or an empty ask is dropped. */
  static List<Want> wants(
      OneLineScene scene, List<OneLineModel.Ask> asks, Map<String, UUID> byToken) {
    Map<UUID, Want> wants = new LinkedHashMap<>();
    for (OneLineModel.Ask ask : asks) {
      UUID id = ask == null ? null : byToken.get(clean(ask.who()));
      if (id == null || wants.containsKey(id)) {
        continue;
      }
      if (ask.notComing()) {
        wants.put(id, new Want(id, true, false, null, false, null, false, List.of(), null));
        continue;
      }
      List<RideWant> rides = new ArrayList<>();
      for (OneLineModel.Ride ride :
          ask.rides() == null ? List.<OneLineModel.Ride>of() : ask.rides()) {
        RideWant want = ride(scene, ride, byToken);
        if (want != null && rides.size() < RIDES_MAX) {
          rides.add(want);
        }
      }
      String from = ask.whole() ? null : clean(ask.from());
      String to = ask.whole() ? null : clean(ask.to());
      String room = clean(ask.room());
      Want want =
          new Want(
              id,
              false,
              ask.whole(),
              known(scene, from) ? from : null,
              !ask.whole() && !known(scene, from) && (from != null || ask.fromUnclear()),
              known(scene, to) ? to : null,
              !ask.whole() && !known(scene, to) && (to != null || ask.toUnclear()),
              rides,
              ask.roomOff()
                  ? new RoomWant(true, null, null)
                  : room == null ? null : new RoomWant(false, room, null));
      if (asksAnything(want)) {
        wants.put(id, want);
      }
    }
    return List.copyOf(wants.values());
  }

  private static RideWant ride(
      OneLineScene scene, OneLineModel.Ride ride, Map<String, UUID> byToken) {
    if (ride == null) {
      return null;
    }
    String way = clean(ride.way());
    String leg = "갈 때".equals(way) ? RideLane.OUTBOUND : "올 때".equals(way) ? RideLane.RETURN : null;
    if (ride.ownCar()) {
      // The form asks about the way there only; someone who drives back alone leaves that ride.
      return RideLane.RETURN.equals(leg)
          ? new RideWant(OneLineQuestions.NONE, leg, null, null)
          : new RideWant(OneLineQuestions.OWN_CAR, null, null, null);
    }
    if (ride.off()) {
      return new RideWant(OneLineQuestions.NONE, leg, null, null);
    }
    String name = clean(ride.name());
    if (name == null) {
      return null;
    }
    // "[사람2] 차": the car of someone on the roster, whose ride has their id (DEC-170).
    for (Map.Entry<String, UUID> person : byToken.entrySet()) {
      if (name.contains(person.getKey())) {
        RideRow car = scene.ride(person.getValue());
        if (car != null && car.carpool()) {
          return new RideWant(OneLineQuestions.RIDE, car.leg(), car.name(), car.rideId());
        }
        name = name.replace(person.getKey(), scene.member(person.getValue()).name());
      }
    }
    return new RideWant(OneLineQuestions.RIDE, leg, name, null);
  }

  /** A moment of the form, or a day that has some. */
  private static boolean known(OneLineScene scene, String id) {
    return id != null
        && scene.form().moments().stream()
            .anyMatch(moment -> id.equals(moment.id()) || id.equals("d" + moment.day()));
  }

  private static boolean asksAnything(Want want) {
    return want.whole()
        || want.from() != null
        || want.askFrom()
        || want.to() != null
        || want.askTo()
        || !want.rides().isEmpty()
        || want.room() != null;
  }

  private static String clean(String text) {
    String out = text == null ? "" : text.strip();
    return out.isEmpty() || out.length() > NAME_MAX ? null : out;
  }

  // ---- the body ----

  private static String text(JsonNode body) {
    JsonNode node = RequestBodies.field(body, "text");
    String text = node != null && node.isString() ? node.asString().strip() : "";
    if (text.isEmpty() || text.length() > TEXT_MAX) {
      throw RequestBodies.invalid("text");
    }
    return text;
  }

  private List<Pick> picks(JsonNode node) {
    if (node == null || node.isNull()) {
      return List.of();
    }
    Pick[] picks = read(node, Pick[].class, "picks");
    if (Arrays.stream(picks).anyMatch(p -> p.word() == null || p.participantId() == null)) {
      throw RequestBodies.invalid("picks");
    }
    return List.of(picks);
  }

  /** Wants the screen sends back from a choice, checked like any body: it can be anything. */
  private List<Want> wants(JsonNode node) {
    List<Want> out = new ArrayList<>();
    Set<UUID> seen = new LinkedHashSet<>();
    for (Want want : read(node, Want[].class, "wants")) {
      if (want.participantId() == null || !seen.add(want.participantId())) {
        throw RequestBodies.invalid("wants");
      }
      List<RideWant> rides = want.rides() == null ? List.of() : want.rides();
      for (RideWant ride : rides) {
        boolean kind =
            ride != null
                && (OneLineQuestions.OWN_CAR.equals(ride.to())
                    || OneLineQuestions.NONE.equals(ride.to())
                    || (OneLineQuestions.RIDE.equals(ride.to()) && clean(ride.name()) != null));
        if (!kind || (ride.leg() != null && !RideLane.validLeg(ride.leg()))) {
          throw RequestBodies.invalid("wants");
        }
      }
      RoomWant room = want.room();
      if (rides.size() > RIDES_MAX * 2
          || (room != null && !room.off() && clean(room.name()) == null)) {
        throw RequestBodies.invalid("wants");
      }
      out.add(
          new Want(
              want.participantId(),
              want.notComing(),
              want.whole(),
              clean(want.from()),
              want.askFrom(),
              clean(want.to()),
              want.askTo(),
              rides,
              room));
    }
    if (out.isEmpty()) {
      throw RequestBodies.invalid("wants");
    }
    return out;
  }

  private <T> T[] read(JsonNode node, Class<T[]> type, String field) {
    if (!node.isArray() || node.size() > PEOPLE_MAX * 2) {
      throw RequestBodies.invalid(field);
    }
    try {
      T[] out = json.treeToValue(node, type);
      if (Arrays.stream(out).anyMatch(item -> item == null)) {
        throw RequestBodies.invalid(field);
      }
      return out;
    } catch (JacksonException malformed) {
      throw RequestBodies.invalid(field);
    }
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
