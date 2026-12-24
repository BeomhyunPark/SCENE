package app.scene.event.application;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.ApplicationSummary.Attendance;
import app.scene.event.application.ApplicationSummary.Carpool;
import app.scene.event.application.ApplicationSummary.Choice;
import app.scene.event.application.ApplicationSummary.CohortCount;
import app.scene.event.application.ApplicationSummary.Cohorts;
import app.scene.event.application.ApplicationSummary.Lodging;
import app.scene.event.application.ApplicationSummary.MealDay;
import app.scene.event.application.ApplicationSummary.Meals;
import app.scene.event.application.ApplicationSummary.Mobility;
import app.scene.event.application.ApplicationSummary.Night;
import app.scene.event.application.ApplicationSummary.Offer;
import app.scene.event.application.ApplicationSummary.OptionCount;
import app.scene.event.application.ApplicationSummary.Request;
import app.scene.event.application.ApplicationSummary.Shuttle;
import app.scene.event.application.ApplicationSummary.Slot;
import app.scene.event.application.ApplicationSummary.Transport;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormPreset;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Operator summary of the event's {@code SUBMITTED} applications (#251, DEC-073). Read access is
 * effective {@code EVENT_READ}, or an active space owner or admin. The carpool offers and mobility
 * requests name people, so their lists are filled only for the applicant reads' {@code
 * PARTICIPANT_READ} (#1033); the counts are for every reader. Every lifecycle state reads. No audit
 * row is written, as for the other reads.
 *
 * <p>Answers are found by the fixed preset keys and option ids (DEC-070). A turned-off question
 * ({@code hidden}) reads as no answer, as on the group board (DEC-072). Missing answers count as
 * DEC-070 §3 says: a full attendee eats every meal and sleeps every night, a worship-only attendee
 * sleeps none, and a driver there drives back. Days, meals and nights follow the stored setup.
 */
@Service
public class ApplicationSummaryService {

  static final String FULL = "FULL";
  static final String PARTIAL = "PARTIAL";
  static final String WORSHIP_ONLY = "WORSHIP_ONLY";
  static final String CAR = "opt_car";
  static final String RIDE = "opt_ride";

  /** 따로 (#1384): what someone does who is not asked because no church vehicle runs for them. */
  static final String OWN = "opt_own";

  static final String SHUTTLE = "opt_shuttle";

  private static final Map<String, String> ATTENDANCE =
      Map.of("opt_full", FULL, "opt_partial", PARTIAL, "opt_worship", WORSHIP_ONLY);

  private static final Comparator<String> NAMES = Comparator.nullsLast(Comparator.naturalOrder());

  private final EventAccessGate gate;
  private final EventRepository events;
  private final FormRepository forms;
  private final ApplicationRepository applications;
  private final OperatorApplicationService reads;
  private final EventFeatureRepository features;
  private final JsonMapper json;

  public ApplicationSummaryService(
      EventAccessGate gate,
      EventRepository events,
      FormRepository forms,
      ApplicationRepository applications,
      OperatorApplicationService reads,
      EventFeatureRepository features,
      JsonMapper json) {
    this.gate = gate;
    this.events = events;
    this.forms = forms;
    this.applications = applications;
    this.reads = reads;
    this.features = features;
    this.json = json;
  }

  @Transactional(readOnly = true)
  public ApplicationSummary summary(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!reads.mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    boolean peopleVisible = reads.mayReadApplicants(opened, actorId);
    UUID spaceId = opened.location().spaceId();
    String eventStatus = events.find(spaceId, eventId).map(EventRow::lifecycleStatus).orElse(null);
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null) {
      return new ApplicationSummary(
          eventStatus,
          null,
          false,
          peopleVisible,
          0,
          new Attendance(false, 0, 0, 0),
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null);
    }

    Map<String, Question> byKey = new HashMap<>();
    Question name = null;
    Question cohort = null;
    for (FormFieldRow field : forms.findFields(spaceId, eventId, form.id())) {
      Question question = new Question(field, read(field.config()), read(field.showWhen()));
      if (field.presetKey() != null) {
        byKey.put(field.presetKey(), question);
      } else if ("NAME".equals(field.systemKey())) {
        name = question;
      } else if ("COHORT".equals(field.systemKey())) {
        cohort = question;
      }
    }
    Map<UUID, Map<UUID, JsonNode>> stored = new HashMap<>();
    for (ExportAnswerRow answer : applications.listSubmittedAnswers(spaceId, eventId)) {
      stored
          .computeIfAbsent(answer.applicationId(), id -> new HashMap<>())
          .put(answer.fieldId(), read(answer.value()));
    }
    List<Applicant> people = new ArrayList<>();
    for (ApplicationRow row : applications.listSubmitted(spaceId, eventId)) {
      people.add(
          new Applicant(row.applicationId(), stored.getOrDefault(row.applicationId(), Map.of())));
    }

    Answers answers = new Answers(byKey);
    Question attendanceQuestion = answers.visible("ATTENDANCE");
    Map<String, List<Applicant>> byAttendance = new LinkedHashMap<>();
    byAttendance.put(FULL, new ArrayList<>());
    byAttendance.put(PARTIAL, new ArrayList<>());
    byAttendance.put(WORSHIP_ONLY, new ArrayList<>());
    for (Applicant person : people) {
      String kind = FULL;
      String optionId = optionId(person.answer(attendanceQuestion));
      if (optionId != null) {
        kind = ATTENDANCE.getOrDefault(optionId, FULL);
      }
      byAttendance.get(kind).add(person);
    }
    Attendance attendance =
        new Attendance(
            attendanceQuestion != null,
            byAttendance.get(FULL).size(),
            byAttendance.get(PARTIAL).size(),
            byAttendance.get(WORSHIP_ONLY).size());

    JsonNode setup = form.setup() == null ? null : read(form.setup());
    Directory directory = new Directory(visible(name), visible(cohort));
    Transport transport = transport(answers, people);
    return new ApplicationSummary(
        eventStatus,
        form.id(),
        setup != null,
        peopleVisible,
        people.size(),
        attendance,
        single(answers.visible("GENDER"), people),
        cohorts(visible(cohort), people),
        setup == null
            ? null
            : meals(
                setup, answers, byAttendance, events.findWords(spaceId, eventId).meeting().word),
        setup == null || !asksLodging(answers, features.find(spaceId, eventId))
            ? null
            : lodging(setup, answers, byAttendance),
        transport,
        shuttle(answers, people),
        carpool(answers, people, directory, peopleVisible),
        mobility(answers, people, directory, peopleVisible));
  }

  private static Choice single(Question question, List<Applicant> people) {
    if (question == null) {
      return null;
    }
    Map<String, Long> counts = new HashMap<>();
    long none = 0;
    for (Applicant person : people) {
      String id = optionId(person.answer(question));
      if (id == null || question.option(id) == null) {
        none++;
      } else {
        counts.merge(id, 1L, Long::sum);
      }
    }
    return new Choice(question.counts(counts), none);
  }

  private static Cohorts cohorts(Question question, List<Applicant> people) {
    if (question == null) {
      return null;
    }
    Map<String, Long> counts = new TreeMap<>();
    long none = 0;
    for (Applicant person : people) {
      String text = text(person.answer(question));
      if (text == null) {
        none++;
      } else {
        counts.merge(text, 1L, Long::sum);
      }
    }
    List<CohortCount> items = new ArrayList<>();
    counts.forEach((key, count) -> items.add(new CohortCount(key, count)));
    return new Cohorts(items, none);
  }

  /**
   * One row per setup meal, by day. Full attendees count in every cell. Partial and worship-only
   * attendees count in the cells they chose; with no answer they count in {@code unanswered}. Slots
   * and this rule are {@link MealSlots}, shared with the group board.
   */
  private static Meals meals(
      JsonNode setup, Answers answers, Map<String, List<Applicant>> byAttendance, String meeting) {
    Question labels = answers.any("MEALS");
    List<MealSlots.Day> days =
        MealSlots.days(setup, MealSlots.labels(labels == null ? null : labels.config()), meeting);
    if (days.isEmpty()) {
      return null;
    }
    Map<String, Long> counts = new HashMap<>();
    long unanswered = 0;
    for (Map.Entry<String, List<Applicant>> kind : byAttendance.entrySet()) {
      for (Applicant person : kind.getValue()) {
        List<String> ids =
            MealSlots.attended(setup, days, kind.getKey(), slotAnswers(answers, person));
        if (ids == null) {
          unanswered++;
        } else {
          ids.forEach(id -> counts.merge(id, 1L, Long::sum));
        }
      }
    }
    List<MealDay> out = new ArrayList<>();
    for (MealSlots.Day day : days) {
      List<Slot> slots = new ArrayList<>();
      for (MealSlots.Slot slot : day.slots()) {
        slots.add(
            new Slot(
                slot.optionId(),
                slot.meal(),
                slot.label(),
                counts.getOrDefault(slot.optionId(), 0L)));
      }
      out.add(new MealDay(day.day(), day.date().toString(), day.label(), slots));
    }
    return new Meals(out, unanswered);
  }

  /**
   * The event sleeps there (full audit 12/22, 4): 숙소 is on, or the form asks who sleeps which
   * night, who does not sleep there, or an arrival and departure slot (RANGE mode, whose nights
   * follow the range). A 성경학교 of three days with none of them goes home every night.
   */
  private static boolean asksLodging(Answers answers, Set<EventFeature> on) {
    return on.contains(EventFeature.ROOMS)
        || answers.visible("LODGING") != null
        || answers.visible("NO_LODGING") != null
        || answers.visible("ARRIVAL_SLOT") != null;
  }

  /**
   * One row per night of the setup period. Each applicant's nights are {@link
   * MealSlots#lodgingNights}, the rule the group leader view and rooms share (DEC-085 §6): full
   * attendees sleep every night, worship-only none, partial attendees the nights they chose (RANGE
   * mode: the nights of their arrival and departure slots), and anyone who checked {@code
   * NO_LODGING} none. A partial attendee whose nights are unknown (no visible question, or no
   * usable range) counts in {@code unanswered}.
   */
  private static Lodging lodging(
      JsonNode setup, Answers answers, Map<String, List<Applicant>> byAttendance) {
    EventDays period = MealSlots.period(setup);
    int count = MealSlots.nightCount(setup);
    if (period.isEmpty() || count == 0) {
      return null;
    }
    Question labels = answers.any("LODGING");
    Map<Integer, Long> counts = new HashMap<>();
    long unanswered = 0;
    for (Map.Entry<String, List<Applicant>> kind : byAttendance.entrySet()) {
      for (Applicant person : kind.getValue()) {
        List<Integer> nights =
            MealSlots.lodgingNights(
                setup,
                kind.getKey(),
                slotAnswers(answers, person),
                lodgingAnswers(answers, person));
        if (nights == null) {
          unanswered++;
        } else {
          nights.forEach(night -> counts.merge(night, 1L, Long::sum));
        }
      }
    }
    List<Night> nights = new ArrayList<>();
    for (int night = 1; night <= count; night++) {
      if (!period.nightAfter(night)) {
        // #1324: on days apart nobody sleeps at the event before a gap.
        continue;
      }
      String id = "opt_n" + night;
      LocalDate date = period.date(night);
      String label = labels == null ? null : labels.label(id);
      nights.add(
          new Night(
              id,
              night,
              date.toString(),
              label == null ? FormPreset.nightLabel(night, date) : label,
              counts.getOrDefault(night, 0L)));
    }
    return new Lodging(nights, unanswered);
  }

  private static MealSlots.LodgingAnswers lodgingAnswers(Answers answers, Applicant person) {
    Question lodging = answers.visible("LODGING");
    return new MealSlots.LodgingAnswers(
        lodging != null, person.answer(lodging), person.answer(answers.visible("NO_LODGING")));
  }

  private static MealSlots.Answers slotAnswers(Answers answers, Applicant person) {
    return new MealSlots.Answers(
        person.answer(answers.visible("MEALS")),
        person.answer(answers.visible("ARRIVAL_SLOT")),
        person.answer(answers.visible("DEPARTURE_SLOT")));
  }

  /**
   * Ways there and back, in the way-there option order. The way back of a driver is the same,
   * because the way-back question is not asked of them (DEC-070 §3), and so is a car rider's on a
   * form whose way-back question has no 카풀 (before #1384).
   */
  private static Transport transport(Answers answers, List<Applicant> people) {
    Question in = answers.visible("TRANSPORT_IN");
    if (in == null) {
      return null;
    }
    Question out = answers.visible("TRANSPORT_OUT");
    Map<String, Long> there = new HashMap<>();
    Map<String, Long> back = new HashMap<>();
    long thereNone = 0;
    long backNone = 0;
    for (Applicant person : people) {
      String way = way(person, in);
      if (way == null) {
        thereNone++;
      } else {
        there.merge(way, 1L, Long::sum);
      }
      boolean sameBack =
          CAR.equals(way) || (RIDE.equals(way) && (out == null || out.option(RIDE) == null));
      String wayBack = sameBack ? way : way(person, out);
      if (wayBack == null) {
        backNone++;
      } else {
        back.merge(wayBack, 1L, Long::sum);
      }
    }
    List<OptionCount> backRows = new ArrayList<>();
    Set<String> listed = new HashSet<>();
    for (JsonNode option : in.options()) {
      String id = option.path("optionId").asString();
      listed.add(id);
      JsonNode source = out == null ? null : out.option(id);
      JsonNode shown = source == null ? option : source;
      backRows.add(new OptionCount(id, label(shown), hidden(shown), back.getOrDefault(id, 0L)));
    }
    if (out != null) {
      for (JsonNode option : out.options()) {
        String id = option.path("optionId").asString();
        if (listed.add(id)) {
          backRows.add(
              new OptionCount(id, label(option), hidden(option), back.getOrDefault(id, 0L)));
        }
      }
    }
    return new Transport(new Choice(in.counts(there), thereNone), new Choice(backRows, backNone));
  }

  /** The chosen way, {@link #OWN} for someone the question was not asked of, or null. */
  private static String way(Applicant person, Question question) {
    if (question == null) {
      return null;
    }
    String chosen = optionId(person.answer(question));
    if (chosen == null && question.option(OWN) != null && !question.askedOf(person)) {
      return OWN;
    }
    return chosen == null || question.option(chosen) == null ? null : chosen;
  }

  private static Shuttle shuttle(Answers answers, List<Applicant> people) {
    Choice in = rounds(answers.visible("SHUTTLE_IN"), answers.visible("TRANSPORT_IN"), people);
    Choice out = rounds(answers.visible("SHUTTLE_OUT"), answers.visible("TRANSPORT_OUT"), people);
    return in == null && out == null ? null : new Shuttle(in, out);
  }

  /** Riders per round. {@code noAnswer} is shuttle riders with no round answer. */
  private static Choice rounds(Question question, Question way, List<Applicant> people) {
    if (question == null) {
      return null;
    }
    Map<String, Long> counts = new HashMap<>();
    long none = 0;
    for (Applicant person : people) {
      Set<String> ids = optionIds(person.answer(question));
      if (ids == null) {
        if (SHUTTLE.equals(optionId(person.answer(way)))) {
          none++;
        }
        continue;
      }
      for (String id : ids) {
        counts.merge(id, 1L, Long::sum);
      }
    }
    return new Choice(question.counts(counts), none);
  }

  /**
   * Drivers who said yes, by name. Seats, area and note read null when not answered or off. Without
   * {@code named} the offers are left out and the counts stay.
   */
  private static Carpool carpool(
      Answers answers, List<Applicant> people, Directory directory, boolean named) {
    Question offer = answers.visible("CARPOOL_OFFER");
    if (offer == null) {
      return null;
    }
    Question seats = answers.visible("CARPOOL_SEATS");
    Question area = answers.visible("CARPOOL_AREA");
    Question note = answers.visible("CARPOOL_NOTE");
    List<Offer> offers = new ArrayList<>();
    long seatTotal = 0;
    for (Applicant person : people) {
      JsonNode yes = person.answer(offer);
      if (yes == null || !yes.path("value").booleanValue()) {
        continue;
      }
      JsonNode number = person.answer(seats) == null ? null : person.answer(seats).get("number");
      Long count = number != null && number.isIntegralNumber() ? number.longValue() : null;
      if (count != null) {
        seatTotal += count;
      }
      offers.add(
          new Offer(
              person.applicationId(),
              directory.name(person),
              directory.cohort(person),
              count,
              text(person.answer(area)),
              text(person.answer(note))));
    }
    offers.sort(Comparator.comparing(Offer::name, NAMES).thenComparing(Offer::applicationId));
    return new Carpool(offers.size(), seatTotal, named ? offers : List.of());
  }

  /** Without {@code named} each asked side is an empty list: the requests are all names. */
  private static Mobility mobility(
      Answers answers, List<Applicant> people, Directory directory, boolean named) {
    List<Request> in = requests(answers.visible("MOBILITY_IN"), people, directory);
    List<Request> out = requests(answers.visible("MOBILITY_OUT"), people, directory);
    if (in == null && out == null) {
      return null;
    }
    return named
        ? new Mobility(in, out)
        : new Mobility(in == null ? null : List.of(), out == null ? null : List.of());
  }

  private static List<Request> requests(
      Question question, List<Applicant> people, Directory directory) {
    if (question == null) {
      return null;
    }
    List<Request> out = new ArrayList<>();
    for (Applicant person : people) {
      String area = text(person.answer(question));
      if (area != null) {
        out.add(
            new Request(
                person.applicationId(), directory.name(person), directory.cohort(person), area));
      }
    }
    out.sort(Comparator.comparing(Request::name, NAMES).thenComparing(Request::applicationId));
    return out;
  }

  // ---- reading stored JSON ----

  private JsonNode read(String text) {
    return text == null ? null : json.readTree(text);
  }

  private static Question visible(Question question) {
    return question == null || question.row().hidden() ? null : question;
  }

  private static LocalDate start(JsonNode setup) {
    return date(setup.path("generatedFor").path("startDate"));
  }

  private static LocalDate date(JsonNode node) {
    return node.isString() ? LocalDate.parse(node.asString()) : null;
  }

  private static String optionId(JsonNode value) {
    return value != null && value.path("optionId").isString()
        ? value.get("optionId").asString()
        : null;
  }

  /** Null when there is no answer. */
  private static Set<String> optionIds(JsonNode value) {
    if (value == null || !value.path("optionIds").isArray()) {
      return null;
    }
    Set<String> ids = new HashSet<>();
    for (JsonNode id : value.get("optionIds")) {
      if (id.isString()) {
        ids.add(id.asString());
      }
    }
    return ids;
  }

  /** Trimmed text, or null when blank or missing. */
  private static String text(JsonNode value) {
    if (value == null || !value.path("text").isString()) {
      return null;
    }
    String text = value.get("text").asString().strip();
    return text.isEmpty() ? null : text;
  }

  private static String label(JsonNode option) {
    return option.path("label").isString() ? option.get("label").asString() : "";
  }

  private static boolean hidden(JsonNode option) {
    return option.path("hidden").isBoolean() && option.get("hidden").booleanValue();
  }

  /** One field with its parsed config. */
  private record Question(FormFieldRow row, JsonNode config, JsonNode showWhen) {

    List<JsonNode> options() {
      List<JsonNode> out = new ArrayList<>();
      JsonNode list = config == null ? null : config.get("options");
      if (list != null && list.isArray()) {
        list.forEach(out::add);
      }
      return out;
    }

    JsonNode option(String optionId) {
      for (JsonNode option : options()) {
        if (optionId.equals(option.path("optionId").asString())) {
          return option;
        }
      }
      return null;
    }

    /** True when the question's condition holds for the person's answers. */
    boolean askedOf(Applicant person) {
      Map<UUID, ObjectNode> given = new HashMap<>();
      person
          .answers()
          .forEach(
              (id, value) -> {
                if (value instanceof ObjectNode answer) {
                  given.put(id, answer);
                }
              });
      return AnswerEvaluator.holds(showWhen, given);
    }

    String label(String optionId) {
      JsonNode option = option(optionId);
      return option == null ? null : ApplicationSummaryService.label(option);
    }

    List<OptionCount> counts(Map<String, Long> counts) {
      List<OptionCount> out = new ArrayList<>();
      for (JsonNode option : options()) {
        String id = option.path("optionId").asString();
        out.add(
            new OptionCount(
                id,
                ApplicationSummaryService.label(option),
                hidden(option),
                counts.getOrDefault(id, 0L)));
      }
      return out;
    }
  }

  /** Generated questions by preset key. */
  private record Answers(Map<String, Question> byKey) {

    Question visible(String key) {
      return ApplicationSummaryService.visible(byKey.get(key));
    }

    Question any(String key) {
      return byKey.get(key);
    }
  }

  private record Applicant(UUID applicationId, Map<UUID, JsonNode> answers) {

    /** Null for no answer, or when the question is missing or turned off. */
    JsonNode answer(Question question) {
      return question == null ? null : answers.get(question.row().fieldId());
    }
  }

  /** Name and cohort shown next to a carpool or mobility answer. */
  private record Directory(Question name, Question cohort) {

    String name(Applicant person) {
      return text(person.answer(name));
    }

    String cohort(Applicant person) {
      return text(person.answer(cohort));
    }
  }
}
