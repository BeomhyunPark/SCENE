package app.scene.event.form;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventWords;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Builds the generated questions for one {@link FormSetup} and event period (DEC-070). Every
 * question has a fixed key, and every option a fixed id computed from its meaning (attendance kind,
 * day number, meal), so later counts find an answer after the operator rewords it. The output uses
 * only the nine DEC-068 types, options, and {@code showWhen}.
 *
 * <p>The attendance and transport questions always list every option and hide the ones the setup
 * turned off. Conditions that point at them stay the same when a switch changes, so the change
 * still works after applications arrive.
 */
public final class FormPreset {

  /** Every preset key in the order the questions are asked. */
  public static final List<String> ORDER =
      List.of(
          "ROLE",
          "GENDER",
          "MIDDLE_GROUP",
          "CELL",
          // No longer generated. Kept so a question stored from the former newcomer switch keeps a
          // place until the next setup save removes or hides it.
          "NEWCOMER",
          "ATTENDANCE",
          "ARRIVAL_AT",
          "DEPARTURE_AT",
          "ARRIVAL_SLOT",
          "DEPARTURE_SLOT",
          "LODGING",
          "NO_LODGING",
          "MEALS",
          "PARTIAL_NOTE",
          "TRANSPORT_IN",
          "SHUTTLE_IN",
          "CARPOOL_OFFER",
          "CARPOOL_SEATS",
          "CARPOOL_AREA",
          "CARPOOL_NOTE",
          "CARPOOL_PICKUP",
          "MOBILITY_IN",
          "TRANSPORT_OUT",
          "SHUTTLE_OUT",
          "MOBILITY_OUT",
          "CONSENT");

  static final String FULL = "opt_full";
  static final String PARTIAL = "opt_partial";
  static final String WORSHIP = "opt_worship";
  static final String GROUP_BUS = "opt_group";
  static final String SHUTTLE = "opt_shuttle";
  static final String CAR = "opt_car";
  static final String RIDE = "opt_ride";
  static final String PUBLIC = "opt_public";
  static final String SUPPORT = "opt_support";

  /**
   * 따로 (#1384): offered when the church's vehicles are the only other way, so they stay a choice.
   */
  static final String OWN = "opt_own";

  /** The one option of {@code NO_LODGING}: the participant sleeps at home (DEC-074 Follow-up). */
  public static final String NO_LODGING = "opt_no_lodging";

  /**
   * The option that marks a newcomer in the middle group or cell question (DEC-070 Follow-up
   * 2026-11-17). A newcomer has no middle group or cell yet. The id stays when the operator rewords
   * it.
   */
  public static final String NEWCOMER = "opt_newcomer";

  /**
   * The two options of {@code ROLE} (#1303): someone the event is for, or a 교사·스태프 who runs it.
   * Hand-made questions for the first (보호자, 학년) point at {@link #ROLE_PARTICIPANT}. The ids stay
   * when the operator rewords them.
   */
  public static final String ROLE_PARTICIPANT = "opt_participant";

  public static final String ROLE_STAFF = "opt_staff";

  static final String NEWCOMER_LABEL = "새가족";

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;
  private static final String[] WEEKDAYS = {"월", "화", "수", "목", "금", "토", "일"};
  private static final String[] ORDINALS = {
    "첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째", "일곱째", "여덟째", "아홉째"
  };
  private static final String SUPPORT_NOTICE = "이동 지원은 꼭 맞춰 드리지 못할 수 있어요. 탑승 위치가 원하는 곳과 다를 수 있어요.";

  private FormPreset() {}

  /** One generated question with its final settings. {@code showWhen} is null when always shown. */
  public record Question(
      String key,
      String label,
      String description,
      AnswerType type,
      boolean required,
      ObjectNode config,
      JsonNode showWhen) {

    /** The generated wording. A later setup change keeps any text that differs from this. */
    public ObjectNode defaults() {
      ObjectNode out = NODES.objectNode();
      out.put("active", true);
      out.put("label", label);
      if (description == null) {
        out.putNull("description");
      } else {
        out.put("description", description);
      }
      out.put("required", required);
      JsonNode placeholder = config.get("placeholder");
      if (placeholder == null) {
        out.putNull("placeholder");
      } else {
        out.set("placeholder", placeholder);
      }
      ObjectNode options = out.putObject("options");
      JsonNode list = config.get("options");
      if (list != null) {
        for (JsonNode option : list) {
          options.put(option.get("optionId").asString(), option.get("label").asString());
        }
      }
      return out;
    }
  }

  /**
   * The questions for {@code setup}, in {@link #ORDER}. {@code wording} names the place by event
   * type (DEC-128). {@code ids} gives the field id for a preset key, for existing and new questions
   * alike. The 집회 slot and what names it (집회만 참석, 집회 차량) say {@code meeting}, the event's word for
   * it (#1302).
   */
  public static List<Question> generate(
      FormSetup setup,
      LocalDate start,
      LocalDate end,
      PresetWording wording,
      Function<String, UUID> ids) {
    return generate(setup, start, end, wording, EventWords.Meeting.GATHERING.word, ids);
  }

  public static List<Question> generate(
      FormSetup setup,
      LocalDate start,
      LocalDate end,
      PresetWording wording,
      String meeting,
      Function<String, UUID> ids) {
    return generate(setup, EventDays.range(start, end), wording, meeting, ids);
  }

  /**
   * True when every generated question holds at most {@link FieldRules#OPTIONS_MAX} options
   * (#1336). The day table has no day limit of its own: its slots, days and worship days become
   * options only where a question lists them.
   */
  public static boolean optionsFit(List<Question> questions) {
    for (Question question : questions) {
      JsonNode options = question.config().get("options");
      if (options != null && options.size() > FieldRules.OPTIONS_MAX) {
        return false;
      }
    }
    return true;
  }

  /**
   * The questions for an event's days (#1324): on days apart, day {@code n} is the {@code n}th date
   * and no night is offered before a gap.
   */
  public static List<Question> generate(
      FormSetup setup,
      EventDays period,
      PresetWording wording,
      String meeting,
      Function<String, UUID> ids) {
    return generate(setup, period, wording, meeting, ConsentWording.RETREAT, ids);
  }

  /** As above, with what the 개인정보 동의 question says the answers are for (DEC-146). */
  public static List<Question> generate(
      FormSetup setup,
      EventDays period,
      PresetWording wording,
      String meeting,
      String consentUse,
      Function<String, UUID> ids) {
    List<Question> out = new ArrayList<>();
    LocalDate start = period.start();
    LocalDate end = period.end();
    int days = period.count();
    boolean attendance = setup.asksAttendance();

    if (setup.roles()) {
      ArrayNode options = NODES.arrayNode();
      options.add(option(ROLE_PARTICIPANT, "참가자", null, false, null));
      options.add(option(ROLE_STAFF, "교사·스태프", null, false, null));
      out.add(
          new Question(
              "ROLE", "구분", null, AnswerType.SINGLE_CHOICE, true, single(options, true), null));
    }
    if (setup.gender()) {
      ArrayNode options = NODES.arrayNode();
      options.add(option("opt_female", "여성", null, false, null));
      options.add(option("opt_male", "남성", null, false, null));
      out.add(
          new Question(
              "GENDER", "성별", null, AnswerType.SINGLE_CHOICE, true, single(options, true), null));
    }
    affiliation(out, setup, ids);

    if (attendance) {
      ArrayNode options = NODES.arrayNode();
      options.add(option(FULL, "전체 참석", null, false, null));
      options.add(option(PARTIAL, "부분 참석", null, !setup.partial(), null));
      options.add(option(WORSHIP, meeting + "만 참석", null, !setup.worshipOnly(), null));
      out.add(
          new Question(
              "ATTENDANCE",
              "참석 방식",
              null,
              AnswerType.SINGLE_CHOICE,
              true,
              single(options, true),
              null));
    }
    JsonNode whenPartial = attendance ? when(ids, "ATTENDANCE", PARTIAL) : null;
    List<String[]> slots = slots(setup, period, days, meeting);
    if (setup.partial() && setup.range()) {
      // DEC-074: the arrival and departure slots stand for every slot between them.
      if (!slots.isEmpty()) {
        ArrayNode from = NODES.arrayNode();
        ArrayNode to = NODES.arrayNode();
        for (String[] slot : slots) {
          from.add(option(slot[0], slot[1] + "부터", null, false, null));
          to.add(option(slot[0], slot[1] + "까지", null, false, null));
        }
        out.add(
            new Question(
                "ARRIVAL_SLOT",
                wording.arrivalSlot(),
                "도착부터 출발까지의 식사와 프로그램에 모두 참석하는 것으로 신청해요.",
                AnswerType.SINGLE_CHOICE,
                true,
                single(from, false),
                whenPartial));
        out.add(
            new Question(
                "DEPARTURE_SLOT",
                wording.departureSlot(),
                null,
                AnswerType.SINGLE_CHOICE,
                true,
                single(to, false),
                whenPartial));
      }
    } else if (setup.partial() && setup.byDay()) {
      // #1328: the days a partial attendee comes; every slot of a chosen day is attended. The
      // question keeps the MEALS key so every count reads it, with day ids that are never slot ids.
      ArrayNode chosen = NODES.arrayNode();
      for (int day = 1; day <= days; day++) {
        String prefix = "opt_d" + day + "_";
        if (slots.stream().anyMatch(slot -> slot[0].startsWith(prefix))) {
          chosen.add(
              option(MealSlots.dayOptionId(day), dayLabel(period.date(day)), null, false, null));
        }
      }
      if (!chosen.isEmpty()) {
        out.add(
            new Question(
                "MEALS",
                "참석하는 날짜를 모두 골라 주세요",
                "고른 날의 일정에는 모두 참석하는 것으로 신청해요.",
                AnswerType.MULTI_CHOICE,
                true,
                multi(chosen),
                whenPartial));
      }
    } else if (setup.partial() && !setup.dayByDay()) {
      out.add(
          new Question(
              "ARRIVAL_AT",
              wording.arrivalAt(),
              null,
              AnswerType.DATE,
              true,
              dateTime(start, end),
              whenPartial));
      out.add(
          new Question(
              "DEPARTURE_AT",
              wording.departureAt(),
              null,
              AnswerType.DATE,
              true,
              dateTime(start, end),
              whenPartial));
      ArrayNode nights = NODES.arrayNode();
      for (int night = 1; night < days; night++) {
        if (!period.nightAfter(night)) {
          continue;
        }
        LocalDate date = period.date(night);
        nights.add(option("opt_n" + night, nightLabel(night, date), null, false, null));
      }
      if (!nights.isEmpty()) {
        out.add(
            new Question(
                "LODGING",
                "숙박하는 밤을 모두 골라 주세요",
                "숙박하지 않으면 비워 두세요.",
                AnswerType.MULTI_CHOICE,
                false,
                multi(nights),
                whenPartial));
      }
    }
    if (setup.asksNoLodging(days)) {
      // A commuter is inside the range or attends in full but sleeps at home, so every night drops
      // them. Worship-only attendees sleep none already.
      ArrayNode stay = NODES.arrayNode();
      stay.add(option(NO_LODGING, wording.noLodging(), null, false, null));
      out.add(
          new Question(
              "NO_LODGING",
              "숙박",
              "집에서 오가며 참석한다면 체크해 주세요.",
              AnswerType.MULTI_CHOICE,
              false,
              multi(stay),
              // A day-by-day partial attendee sleeps no night already (#1328).
              !attendance
                  ? null
                  : setup.dayByDay()
                      ? when(ids, "ATTENDANCE", FULL)
                      : when(ids, "ATTENDANCE", FULL, PARTIAL)));
    }
    if (attendance && !setup.range() && !setup.byDay()) {
      ArrayNode cells = NODES.arrayNode();
      for (String[] slot : slots) {
        cells.add(option(slot[0], slot[3], slot[2], false, null));
      }
      if (!cells.isEmpty()) {
        out.add(
            new Question(
                "MEALS",
                "참석할 프로그램과 식사를 선택해 주세요",
                setup.dayByDay()
                    ? null
                    : "참석하는 일정에 포함되는 식사와 프로그램을 모두 선택해 주세요."
                        + " ※ 식사는 실제로 드시지 않아도 참석 일정에 들어 있으면 신청 인원에 포함해요.",
                AnswerType.MULTI_CHOICE,
                true,
                multi(cells),
                setup.dayByDay() ? whenPartial : when(ids, "ATTENDANCE", PARTIAL, WORSHIP)));
      }
    }
    if (setup.worshipOnly() && setup.range()) {
      // DEC-074: a worship-only attendee still picks services; meals stay listed but hidden so
      // option ids stay the same as in SLOTS mode.
      ArrayNode cells = NODES.arrayNode();
      boolean anyWorship = false;
      for (String[] slot : slots) {
        boolean worship = "WORSHIP".equals(slot[4]);
        anyWorship |= worship;
        cells.add(option(slot[0], slot[3], slot[2], !worship, null));
      }
      if (anyWorship) {
        out.add(
            new Question(
                "MEALS",
                "참석할 " + EventWords.josa(meeting, "를") + " 선택해 주세요",
                null,
                AnswerType.MULTI_CHOICE,
                true,
                multi(cells),
                when(ids, "ATTENDANCE", WORSHIP)));
      }
    }
    if (setup.partial()) {
      // 숙박 already asks who does not sleep there, so the note asks only the rest (#1384).
      String partialNote =
          setup.version() >= 2 && setup.asksNoLodging(days)
              ? "중간에 나갔다가 다시 온다면 적어 주세요."
              : wording.partialNote();
      out.add(
          new Question(
              "PARTIAL_NOTE",
              "부분 참석과 관련해 운영진에게 알릴 내용이 있나요?",
              setup.range() ? partialNote : null,
              AnswerType.LONG_TEXT,
              false,
              longText(),
              whenPartial));
    }

    if (setup.anyTransport()) {
      transport(out, setup, period, days, attendance, slots, wording, meeting, ids);
    }

    ObjectNode consent = NODES.objectNode();
    consent.put("style", "CONSENT");
    consent.putNull("yesLabel");
    consent.putNull("noLabel");
    out.add(
        new Question(
            "CONSENT", "개인정보 수집·이용에 동의해요", consentUse, AnswerType.YES_NO, true, consent, null));
    return out;
  }

  /**
   * The middle group and cell questions. With a list on the setup card the question is a dropdown
   * of those names; otherwise it stays a short free answer. The first dropdown also gets {@link
   * #NEWCOMER}. When it is the middle group dropdown, the cell question is shown only to someone
   * who chose a listed middle group, since a newcomer has no cell.
   */
  private static void affiliation(List<Question> out, FormSetup setup, Function<String, UUID> ids) {
    boolean middleChoice = setup.middleGroup() && !setup.middleGroups().isEmpty();
    boolean newcomer = setup.newcomerOption();
    boolean cellChoice = setup.cell() && !setup.cells().isEmpty();
    // What the event calls its units (#1320): 중그룹·셀 unless the operator named them.
    String middle = setup.middleGroupName();
    String cell = setup.cellName();
    List<String> middleIds = new ArrayList<>();
    if (middleChoice) {
      ArrayNode options = NODES.arrayNode();
      for (String name : setup.middleGroups()) {
        String id = listOptionId("mg", name);
        middleIds.add(id);
        options.add(option(id, name, null, false, null));
      }
      String description = "소속 " + EventWords.josa(middle, "을") + " 골라 주세요.";
      if (newcomer) {
        options.add(option(NEWCOMER, NEWCOMER_LABEL, null, false, null));
        description +=
            " 아직 " + EventWords.josa(middle, "이") + " 없으면 '" + NEWCOMER_LABEL + "'을 골라 주세요.";
      }
      out.add(
          new Question(
              "MIDDLE_GROUP",
              middle,
              description,
              AnswerType.DROPDOWN,
              true,
              dropdown(options),
              null));
    } else if (setup.middleGroup()) {
      out.add(
          new Question(
              "MIDDLE_GROUP",
              middle,
              "소속 " + EventWords.josa(middle, "이") + " 있으면 적어 주세요.",
              AnswerType.SHORT_TEXT,
              false,
              shortText(50),
              null));
    }
    if (!setup.cell()) {
      return;
    }
    JsonNode whenListed =
        middleChoice ? when(ids, "MIDDLE_GROUP", middleIds.toArray(String[]::new)) : null;
    if (cellChoice) {
      ArrayNode options = NODES.arrayNode();
      for (String name : setup.cells()) {
        options.add(option(listOptionId("cell", name), name, null, false, null));
      }
      String description = "소속 " + EventWords.josa(cell, "을") + " 골라 주세요.";
      if (!middleChoice && newcomer) {
        options.add(option(NEWCOMER, NEWCOMER_LABEL, null, false, null));
        description +=
            " 아직 " + EventWords.josa(cell, "이") + " 없으면 '" + NEWCOMER_LABEL + "'을 골라 주세요.";
      }
      out.add(
          new Question(
              "CELL", cell, description, AnswerType.DROPDOWN, true, dropdown(options), whenListed));
    } else {
      out.add(
          new Question(
              "CELL",
              cell,
              "소속 " + EventWords.josa(cell, "이") + " 있으면 적어 주세요.",
              AnswerType.SHORT_TEXT,
              false,
              shortText(50),
              whenListed));
    }
  }

  /**
   * A listed name's option id, computed from the name so the same name keeps its id across saves.
   * Renaming an entry on the setup card makes a new option.
   */
  static String listOptionId(String prefix, String name) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256").digest(name.getBytes(StandardCharsets.UTF_8));
      return "opt_" + prefix + "_" + HexFormat.of().formatHex(hash, 0, 4);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException(exception);
    }
  }

  /**
   * Whether a participant is a newcomer (DEC-070 Follow-up 2026-11-17), the one place this is
   * decided. The middle group question decides when it offers {@link #NEWCOMER}, otherwise the cell
   * question. {@code null} when neither offers it or that question has no answer. Each config and
   * answer is the visible question's stored JSON, or null.
   */
  public static Boolean newcomer(
      JsonNode middleConfig, JsonNode middleAnswer, JsonNode cellConfig, JsonNode cellAnswer) {
    if (offersNewcomer(middleConfig)) {
      return chose(middleAnswer);
    }
    if (offersNewcomer(cellConfig)) {
      return chose(cellAnswer);
    }
    return null;
  }

  private static boolean offersNewcomer(JsonNode config) {
    if (config == null || !config.path("options").isArray()) {
      return false;
    }
    for (JsonNode option : config.get("options")) {
      JsonNode id = option.path("optionId");
      if (id.isString() && NEWCOMER.equals(id.asString())) {
        return true;
      }
    }
    return false;
  }

  private static Boolean chose(JsonNode answer) {
    JsonNode id = answer == null ? null : answer.get("optionId");
    if (id == null || !id.isString()) {
      return null;
    }
    return NEWCOMER.equals(id.asString());
  }

  private static void transport(
      List<Question> out,
      FormSetup setup,
      EventDays start,
      int days,
      boolean attendance,
      List<String[]> slots,
      PresetWording wording,
      String meeting,
      Function<String, UUID> ids) {
    // 집회 차량 runs only on days with a worship service, and only partial and worship-only
    // participants ride it. Without an attendance question everyone attends in full.
    List<Integer> worshipDays = new ArrayList<>();
    for (int day = 1; day <= days; day++) {
      if (setup.worshipOn(setup.schedule().get(day - 1))) {
        worshipDays.add(day);
      }
    }
    boolean shuttle = setup.worshipShuttle() && attendance && !worshipDays.isEmpty();
    JsonNode forBus = attendance ? when(ids, "ATTENDANCE", FULL, PARTIAL) : null;
    JsonNode forShuttle = attendance ? when(ids, "ATTENDANCE", PARTIAL, WORSHIP) : null;
    JsonNode busIn = forBus;
    JsonNode busOut = forBus;
    JsonNode shuttleIn = forShuttle;
    JsonNode shuttleOut = forShuttle;
    if (setup.partialByTime() && attendance && setup.partial() && !slots.isEmpty()) {
      // A partial attendee rides the church vehicle only when they come or leave with it: the
      // group bus at the first and last slot, the worship shuttle at a worship slot. In SLOTS mode
      // the first chosen slot cannot be told apart, so the shuttle stays as it was.
      String first = slots.get(0)[0];
      String last = slots.get(slots.size() - 1)[0];
      if (setup.range()) {
        List<String> worship = new ArrayList<>();
        for (String[] slot : slots) {
          if ("WORSHIP".equals(slot[4])) {
            worship.add(slot[0]);
          }
        }
        String[] worshipIds = worship.toArray(String[]::new);
        busIn = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "ARRIVAL_SLOT", first));
        busOut = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "DEPARTURE_SLOT", last));
        if (worshipIds.length > 0) {
          shuttleIn =
              anyOf(when(ids, "ATTENDANCE", WORSHIP), when(ids, "ARRIVAL_SLOT", worshipIds));
          shuttleOut =
              anyOf(when(ids, "ATTENDANCE", WORSHIP), when(ids, "DEPARTURE_SLOT", worshipIds));
        }
      } else if (setup.byDay()) {
        // #1328: the first and the last event day a partial attendee comes.
        String firstDay = MealSlots.dayOptionId(MealSlots.day(first));
        String lastDay = MealSlots.dayOptionId(MealSlots.day(last));
        busIn = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "MEALS", firstDay));
        busOut = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "MEALS", lastDay));
      } else {
        busIn = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "MEALS", first));
        busOut = anyOf(when(ids, "ATTENDANCE", FULL), when(ids, "MEALS", last));
      }
    }

    boolean second = setup.version() >= 2;
    // Only the church's vehicles are on offer: someone who does not take one comes on their own.
    boolean churchOnly =
        second
            && (setup.groupBus() || shuttle)
            && !setup.car()
            && !setup.publicTransit()
            && !setup.support();
    // With the group bus alone, someone who cannot take it has nothing to choose.
    boolean busOnly = churchOnly && !shuttle;

    ArrayNode in = NODES.arrayNode();
    in.add(option(GROUP_BUS, "단체 이동 차량", null, !setup.groupBus(), busIn));
    in.add(option(SHUTTLE, meeting + " 차량", null, !shuttle, shuttleIn));
    in.add(option(CAR, "자차 (직접 운전)", null, !setup.car(), null));
    in.add(option(RIDE, "카풀 (다른 사람 차를 타요)", null, !setup.car(), null));
    in.add(option(PUBLIC, "대중교통", null, !setup.publicTransit(), null));
    in.add(option(SUPPORT, "이동 지원 요청", null, !setup.support(), null));
    if (churchOnly) {
      in.add(option(OWN, "따로 이동해요", null, false, null));
    }
    out.add(
        new Question(
            "TRANSPORT_IN",
            wording.transportIn(),
            null,
            AnswerType.SINGLE_CHOICE,
            true,
            single(in, false),
            busOnly ? busIn : null));
    if (shuttle) {
      out.add(
          new Question(
              "SHUTTLE_IN",
              "가는 " + meeting + " 차량은 언제 타세요?",
              wording.shuttleIn(),
              AnswerType.MULTI_CHOICE,
              true,
              multi(rounds(worshipDays, start, meeting + " 전")),
              when(ids, "TRANSPORT_IN", SHUTTLE)));
    }
    if (setup.car()) {
      ObjectNode offers = NODES.objectNode();
      offers.put("fieldId", ids.apply("CARPOOL_OFFER").toString());
      offers.put("equals", true);
      ObjectNode yesNo = NODES.objectNode();
      yesNo.put("style", "YES_NO");
      yesNo.putNull("yesLabel");
      yesNo.putNull("noLabel");
      out.add(
          new Question(
              "CARPOOL_OFFER",
              "동승자를 태울 수 있나요?",
              null,
              AnswerType.YES_NO,
              true,
              yesNo,
              when(ids, "TRANSPORT_IN", CAR)));
      ObjectNode seats = NODES.objectNode();
      seats.put("min", 1L);
      seats.put("max", 10L);
      seats.put("unit", "명");
      out.add(
          new Question(
              "CARPOOL_SEATS", "몇 명까지 태울 수 있나요?", null, AnswerType.NUMBER, true, seats, offers));
      out.add(
          new Question(
              "CARPOOL_AREA",
              "어느 동네에서 태울 수 있나요?",
              null,
              AnswerType.SHORT_TEXT,
              true,
              shortText(100),
              offers));
      out.add(
          new Question(
              "CARPOOL_NOTE",
              "경유할 수 있는 지역이나 전할 말이 있나요?",
              null,
              AnswerType.LONG_TEXT,
              false,
              longText(),
              offers));
      // DEC-170: the vehicle board shows it next to the person, beside the drivers' CARPOOL_AREA.
      // A form made under version 1 keeps the questions it had.
      if (second) {
        out.add(
            new Question(
                "CARPOOL_PICKUP",
                "어느 동네에서 타는 게 편하세요?",
                null,
                AnswerType.SHORT_TEXT,
                true,
                shortText(100),
                when(ids, "TRANSPORT_IN", RIDE)));
      }
    }
    if (setup.support()) {
      out.add(
          new Question(
              "MOBILITY_IN",
              "갈 때 어느 동네에서 타는 게 편하세요?",
              SUPPORT_NOTICE,
              AnswerType.SHORT_TEXT,
              true,
              shortText(100),
              when(ids, "TRANSPORT_IN", SUPPORT)));
    }

    // A participant who drives there drives back, so the way back is asked of everyone else. Under
    // version 1 a 카풀 rider is not asked either.
    if (setup.groupBus() || shuttle || setup.publicTransit() || setup.support()) {
      ArrayNode back = NODES.arrayNode();
      back.add(option(GROUP_BUS, "단체 이동 차량", null, !setup.groupBus(), busOut));
      back.add(option(SHUTTLE, meeting + " 차량", null, !shuttle, shuttleOut));
      if (second) {
        back.add(option(RIDE, "카풀 (다른 사람 차를 타요)", null, !setup.car(), null));
      }
      back.add(option(PUBLIC, "대중교통", null, !setup.publicTransit(), null));
      back.add(option(SUPPORT, "이동 지원 요청", null, !setup.support(), null));
      if (churchOnly) {
        back.add(option(OWN, "따로 이동해요", null, false, null));
      }
      JsonNode asked;
      if (busOnly) {
        // Someone who came late may still take the bus back, so this does not follow the way there.
        asked = busOut;
      } else if (churchOnly) {
        asked = when(ids, "TRANSPORT_IN", GROUP_BUS, SHUTTLE, OWN);
      } else if (second) {
        asked = when(ids, "TRANSPORT_IN", GROUP_BUS, SHUTTLE, RIDE, PUBLIC, SUPPORT);
      } else {
        asked = when(ids, "TRANSPORT_IN", GROUP_BUS, SHUTTLE, PUBLIC, SUPPORT);
      }
      out.add(
          new Question(
              "TRANSPORT_OUT",
              wording.transportOut(),
              null,
              AnswerType.SINGLE_CHOICE,
              true,
              single(back, false),
              asked));
      if (shuttle) {
        out.add(
            new Question(
                "SHUTTLE_OUT",
                "오는 " + meeting + " 차량은 언제 타세요?",
                wording.shuttleOut(),
                AnswerType.MULTI_CHOICE,
                true,
                multi(rounds(worshipDays, start, meeting + " 후")),
                when(ids, "TRANSPORT_OUT", SHUTTLE)));
      }
      if (setup.support()) {
        out.add(
            new Question(
                "MOBILITY_OUT",
                "올 때 어느 동네에서 내리는 게 편하세요?",
                SUPPORT_NOTICE,
                AnswerType.SHORT_TEXT,
                true,
                shortText(100),
                when(ids, "TRANSPORT_OUT", SUPPORT)));
      }
    }
  }

  /**
   * The setup's slots in {@link MealSlots} order: option id, {@code 1월 22일 (금) 저녁}, the day label,
   * the column's word, and its kind.
   */
  private static List<String[]> slots(FormSetup setup, EventDays start, int days, String meeting) {
    List<String[]> out = new ArrayList<>();
    for (int day = 1; day <= days; day++) {
      FormSetup.Day slots = setup.schedule().get(day - 1);
      String group = dayLabel(start.date(day));
      for (FormSetup.Column column : setup.columns()) {
        if (slots.has(column.key())) {
          String word = column.word(meeting);
          out.add(
              new String[] {
                "opt_d" + day + "_" + column.key(),
                group + " " + word,
                group,
                word,
                column.worship() ? "WORSHIP" : column.kind()
              });
        }
      }
    }
    return out;
  }

  private static ArrayNode rounds(List<Integer> worshipDays, EventDays start, String suffix) {
    ArrayNode out = NODES.arrayNode();
    for (int day : worshipDays) {
      out.add(option("opt_d" + day, dayLabel(start.date(day)) + " " + suffix, null, false, null));
    }
    return out;
  }

  /**
   * Example: {@code 첫째 밤 (1월 22일 (금))}, and from the tenth night {@code 10번째 밤} (#1336). {@code
   * date} is the evening of that night.
   */
  public static String nightLabel(int night, LocalDate date) {
    String ordinal = night <= ORDINALS.length ? ORDINALS[night - 1] : night + "번째";
    return ordinal + " 밤 (" + dayLabel(date) + ")";
  }

  /** Example: {@code 1월 22일 (금)}. */
  public static String dayLabel(LocalDate date) {
    return date.getMonthValue()
        + "월 "
        + date.getDayOfMonth()
        + "일 ("
        + WEEKDAYS[date.getDayOfWeek().getValue() - 1]
        + ")";
  }

  private static JsonNode when(Function<String, UUID> ids, String targetKey, String... optionIds) {
    ObjectNode out = NODES.objectNode();
    out.put("fieldId", ids.apply(targetKey).toString());
    ArrayNode list = out.putArray("optionIds");
    for (String id : optionIds) {
      list.add(id);
    }
    return out;
  }

  private static JsonNode anyOf(JsonNode... clauses) {
    ObjectNode out = NODES.objectNode();
    ArrayNode list = out.putArray("anyOf");
    for (JsonNode clause : clauses) {
      list.add(clause);
    }
    return out;
  }

  private static ObjectNode option(
      String id, String label, String group, boolean hidden, JsonNode showWhen) {
    ObjectNode out = NODES.objectNode();
    out.put("optionId", id);
    out.put("label", label);
    if (group == null) {
      out.putNull("group");
    } else {
      out.put("group", group);
    }
    out.put("hidden", hidden);
    if (showWhen == null) {
      out.putNull("showWhen");
    } else {
      out.set("showWhen", showWhen.deepCopy());
    }
    return out;
  }

  private static ObjectNode single(ArrayNode options, boolean buttons) {
    ObjectNode out = NODES.objectNode();
    out.set("options", options);
    out.put("allowOther", false);
    out.put("display", buttons ? "BUTTONS" : "LIST");
    return out;
  }

  private static ObjectNode dropdown(ArrayNode options) {
    ObjectNode out = NODES.objectNode();
    out.set("options", options);
    return out;
  }

  private static ObjectNode multi(ArrayNode options) {
    ObjectNode out = NODES.objectNode();
    out.set("options", options);
    out.put("allowOther", false);
    out.put("minSelect", 0);
    out.putNull("maxSelect");
    return out;
  }

  private static ObjectNode shortText(int maxLength) {
    ObjectNode out = NODES.objectNode();
    out.put("maxLength", maxLength);
    out.put("format", "NONE");
    out.putNull("placeholder");
    return out;
  }

  private static ObjectNode longText() {
    ObjectNode out = NODES.objectNode();
    out.put("maxLength", FieldRules.LONG_TEXT_DEFAULT);
    out.putNull("placeholder");
    return out;
  }

  private static ObjectNode dateTime(LocalDate start, LocalDate end) {
    ObjectNode out = NODES.objectNode();
    out.put("includeTime", true);
    out.put("min", start + "T00:00");
    out.put("max", end + "T23:59");
    return out;
  }
}
