package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.Person;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 선택 특강 (DEC-189): the list, opening it, picking, the last seat, and who is told. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ScheduleChoiceHttpIT {

  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void participantsPickFromWhatIsOpenAndSeeItOnTheirTimetable() throws Exception {
    World w = world();
    Person mina = w.participant("민아");
    String item = w.create(2, "14:00", "선택특강 1", "ALL").get("itemId").asString();
    w.publish();
    JsonNode empty = f.read(path(w, item), w.owner);
    assertThat(empty.get("version").asInt()).isZero();
    assertThat(empty.get("choices")).isEmpty();
    assertThat(empty.get("published").asBoolean()).isTrue();

    Map<String, Object> prayer = choice("  기도의 기초 ", 2);
    prayer.put("speaker", "김은혜 목사");
    prayer.put("place", "본당");
    Map<String, Object> world = choice("세계관과 신앙", 1);
    world.put("speaker", " ");
    JsonNode saved = f.body(save(w, item, 0, prayer, world).andExpect(status().isOk()));
    assertThat(saved.get("version").asInt()).isEqualTo(1);
    assertThat(saved.get("open").asBoolean()).isFalse();
    assertThat(saved.get("unpicked").asInt()).isEqualTo(1);
    assertThat(saved.get("choices").get(0).get("title").asString()).isEqualTo("기도의 기초");
    assertThat(saved.get("choices").get(1).get("speaker").isNull()).isTrue();
    // Not a timetable change: nothing to publish.
    JsonNode board = w.board();
    assertThat(board.get("items").get(0).get("choiceCount").asInt()).isEqualTo(2);
    assertThat(board.get("publication").get("hasUnpublishedChanges").asBoolean()).isFalse();

    // Closed: the participant sees an ordinary item and no names of what is being prepared.
    assertThat(onItem(w, mina).isNull()).isTrue();
    JsonNode closed = f.read(offer(item), mina.session());
    assertThat(closed.get("open").asBoolean()).isFalse();
    assertThat(closed.get("choices")).isEmpty();
    pick(mina, item, prayer)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CHOICE_CLOSED"));

    long feed = w.feed();
    int told = w.notificationsOf(mina);
    assertThat(f.body(open(w, item, true, true).andExpect(status().isOk())).get("open").asBoolean())
        .isTrue();
    assertThat(w.feed()).isGreaterThan(feed);
    assertThat(w.notificationsOf(mina)).isEqualTo(told + 1);
    Map<String, Object> note =
        jdbc.queryForMap(
            "SELECT kind, target_type, target_id::text AS target, title, body FROM notifications"
                + " WHERE recipient_participant_id = ? AND kind = 'SCHEDULE_CHOICE'",
            mina.id());
    assertThat(note.get("target")).isEqualTo(item);
    assertThat(note.get("title")).isEqualTo("선택 특강을 골라 주세요");
    assertThat((String) note.get("body")).startsWith("선택특강 1 · ").endsWith("14:00");
    // Opening it again tells nobody twice.
    open(w, item, true, true).andExpect(status().isOk());
    assertThat(w.notificationsOf(mina)).isEqualTo(told + 1);

    assertThat(onItem(w, mina).get("open").asBoolean()).isTrue();
    assertThat(onItem(w, mina).get("asked").asBoolean()).isTrue();
    assertThat(onItem(w, mina).get("picked").isNull()).isTrue();
    assertThat(f.read(offer(item), mina.session()).get("choices").get(0).get("left").asInt())
        .isEqualTo(2);

    JsonNode mine = f.body(pick(mina, item, prayer).andExpect(status().isOk()));
    assertThat(mine.get("pickedId").asString()).isEqualTo(prayer.get("choiceId"));
    assertThat(mine.get("choices").get(0).get("left").asInt()).isEqualTo(1);
    JsonNode shown = onItem(w, mina);
    assertThat(shown.get("asked").asBoolean()).isFalse();
    assertThat(shown.get("picked").get("title").asString()).isEqualTo("기도의 기초");
    assertThat(shown.get("picked").get("place").asString()).isEqualTo("본당");
    // Moving gives the first seat back.
    JsonNode moved = f.body(pick(mina, item, world).andExpect(status().isOk()));
    assertThat(moved.get("choices").get(0).get("left").asInt()).isEqualTo(2);
    assertThat(moved.get("choices").get(1).get("left").asInt()).isZero();
    // The one who has it can press it again; the next person finds it full.
    pick(mina, item, world).andExpect(status().isOk());
    Person late = w.participant("늦은이");
    pick(late, item, world)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CHOICE_FULL"));

    // A place edited afterwards shows at once.
    world.put("place", "201호");
    save(w, item, 1, prayer, world).andExpect(status().isOk());
    assertThat(onItem(w, mina).get("picked").get("place").asString()).isEqualTo("201호");

    // Closing keeps what was picked and shows nothing to the rest.
    open(w, item, false, false).andExpect(status().isOk());
    assertThat(onItem(w, mina).get("open").asBoolean()).isFalse();
    assertThat(onItem(w, mina).get("picked").get("title").asString()).isEqualTo("세계관과 신앙");
    assertThat(f.read(offer(item), mina.session()).get("choices")).hasSize(1);
    assertThat(onItem(w, late).isNull()).isTrue();
  }

  /**
   * One Kakao account's children (DEC-130): each has their own pick, and nobody else's child does.
   */
  @Test
  void aFamilyPicksForEachChild() throws Exception {
    World w = world();
    Person first = w.participant("첫째");
    Person second = w.participant("둘째");
    Person stranger = w.participant("이웃");
    jdbc.update(
        "UPDATE participants SET kakao_user_id = ? WHERE id IN (?, ?)",
        "family-" + UUID.randomUUID(),
        first.id(),
        second.id());
    String item = w.create(2, "14:00", "선택특강 1", "ALL").get("itemId").asString();
    w.publish();
    Map<String, Object> prayer = choice("기도의 기초", 5);
    Map<String, Object> world = choice("세계관과 신앙", 5);
    save(w, item, 0, prayer, world).andExpect(status().isOk());
    open(w, item, true, false).andExpect(status().isOk());

    pick(first, item, prayer).andExpect(status().isOk());
    f.mvc
        .perform(
            write(put(offer(item) + "/mine"), first.session())
                .param("participantId", second.id().toString())
                .content(f.json(Map.of("choiceId", world.get("choiceId")))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.pickedId").value(world.get("choiceId")));
    f.mvc
        .perform(
            write(put(offer(item) + "/mine"), first.session())
                .param("participantId", stranger.id().toString())
                .content(f.json(Map.of("choiceId", world.get("choiceId")))))
        .andExpect(status().isNotFound());
    assertThat(onItem(w, first).get("picked").get("title").asString()).isEqualTo("기도의 기초");
    assertThat(onItem(w, second).get("picked").get("title").asString()).isEqualTo("세계관과 신앙");
    assertThat(onItem(w, stranger).get("picked").isNull()).isTrue();
  }

  /** Forty people press the last three seats at once: three get in, and nobody is counted twice. */
  @Test
  void theLastSeatsNeverGoToMoreThanFit() throws Exception {
    World w = world();
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 40; i++) {
      people.add(w.participant("참가자" + i));
    }
    String item = w.create(2, "14:00", "선택특강 1", "ALL").get("itemId").asString();
    w.publish(false);
    Map<String, Object> small = choice("작은 특강", 3);
    Map<String, Object> other = choice("다른 특강", 25);
    save(w, item, 0, small, other).andExpect(status().isOk());
    open(w, item, true, false).andExpect(status().isOk());

    List<Integer> first = together(people, person -> pick(person, item, small));
    assertThat(first).filteredOn(code -> code == 200).hasSize(3);
    assertThat(first).filteredOn(code -> code == 409).hasSize(37);
    assertThat(taken(small)).isEqualTo(3);

    // Everyone presses the other one, those with a seat too: 25 fit and the freed seats are real.
    List<Integer> second = together(people, person -> pick(person, item, other));
    assertThat(second).filteredOn(code -> code == 200).hasSize(25);
    assertThat(taken(other)).isEqualTo(25);
    assertThat(taken(small)).isLessThanOrEqualTo(3);
    assertThat(w.count("SELECT count(*) FROM schedule_choice_picks WHERE event_id = ?"))
        .isEqualTo(taken(small) + 25);

    // Half cancel their application while everyone presses again: no seat stays with them.
    List<Callable<Integer>> calls = new ArrayList<>();
    for (int i = 0; i < people.size(); i++) {
      Person person = people.get(i);
      if (i % 2 == 0) {
        calls.add(() -> withdraw(w, person).andReturn().getResponse().getStatus());
      }
      calls.add(() -> pick(person, item, small).andReturn().getResponse().getStatus());
    }
    assertThat(run(calls)).doesNotContain(500);
    assertThat(
            w.count(
                "SELECT count(*) FROM schedule_choice_picks k WHERE k.event_id = ? AND NOT EXISTS"
                    + " (SELECT 1 FROM applications a WHERE a.participant_id = k.participant_id"
                    + " AND a.status = 'SUBMITTED')"))
        .isZero();
    assertThat(taken(small)).isLessThanOrEqualTo(3);
    assertThat(taken(other)).isLessThanOrEqualTo(25);
  }

  @Test
  void theOperatorPlacesPeopleAndTellsOnlyThoseWithoutAPick() throws Exception {
    World w = world();
    Person mina = w.participant("민아");
    Person jun = w.participant("준");
    Person away = w.participant("첫날만");
    onlyFirstEvening(w, away);
    Person waiting = w.participant("대기자");
    jdbc.update(
        "UPDATE applications SET status = 'WAITING' WHERE participant_id = ?", waiting.id());
    String item = w.create(2, "14:00", "선택특강 1", "ALL").get("itemId").asString();
    w.publish(false);
    Map<String, Object> prayer = choice("기도의 기초", 1);
    Map<String, Object> world = choice("세계관과 신앙", 5);
    JsonNode saved = f.body(save(w, item, 0, prayer, world).andExpect(status().isOk()));
    assertThat(saved.get("unpicked").asInt()).isEqualTo(2);
    open(w, item, true, false).andExpect(status().isOk());

    // Away that day: 홈 does not ask, but they can still pick. Waiting for the event: they cannot.
    assertThat(onItem(w, away).get("open").asBoolean()).isTrue();
    assertThat(onItem(w, away).get("asked").asBoolean()).isFalse();
    pick(waiting, item, prayer).andExpect(status().isNotFound());

    JsonNode people = f.read(path(w, item) + "/people", w.owner).get("people");
    assertThat(people.toString()).contains("민아", "준").doesNotContain("첫날만", "대기자");
    JsonNode placed = f.body(place(w, item, mina, prayer).andExpect(status().isOk()));
    assertThat(placed.get("choices").get(0).get("picked").asInt()).isEqualTo(1);
    assertThat(placed.get("unpicked").asInt()).isEqualTo(1);
    assertThat(onItem(w, mina).get("picked").get("title").asString()).isEqualTo("기도의 기초");
    place(w, item, jun, prayer)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CHOICE_FULL"));
    place(w, item, waiting, world).andExpect(status().isNotFound());

    f.mvc
        .perform(write(post(path(w, item) + "/remind"), w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.notifiedCount").value(1));
    assertThat(w.notificationsOf(jun)).isEqualTo(1);
    assertThat(w.notificationsOf(mina)).isZero();
    assertThat(w.notificationsOf(away)).isZero();

    // Fewer seats than taken keeps the person; leaving their choice out asks first.
    place(w, item, jun, world).andExpect(status().isOk());
    save(w, item, 1, world)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFIRMATION_REQUIRED"))
        .andExpect(jsonPath("$.pickedCount").value(1));
    JsonNode dropped =
        f.body(
            f.mvc
                .perform(
                    write(put(path(w, item)), w.owner)
                        .content(
                            f.json(
                                Map.of(
                                    "expectedVersion",
                                    1,
                                    "choices",
                                    List.of(world),
                                    "dropPicks",
                                    true))))
                .andExpect(status().isOk()));
    assertThat(dropped.get("choices")).hasSize(1);
    assertThat(dropped.get("unpicked").asInt()).isEqualTo(1);
    assertThat(onItem(w, mina).get("asked").asBoolean()).isTrue();

    JsonNode cleared = f.body(place(w, item, jun, null).andExpect(status().isOk()));
    assertThat(cleared.get("choices").get(0).get("picked").asInt()).isZero();

    // An empty list closes, so an item is ordinary again.
    JsonNode none = f.body(save(w, item, 2).andExpect(status().isOk()));
    assertThat(none.get("open").asBoolean()).isFalse();
    open(w, item, true, false).andExpect(status().isConflict());
    assertThat(w.board().get("items").toString()).contains("\"choiceCount\":0");
  }

  @Test
  void closesWhenTheItemStartsAndStaysInsideItsAudience() throws Exception {
    World w = world();
    Person mina = w.participant("민아");
    String leadersOnly = w.create(2, "14:00", "조장 특강", "LEADERS").get("itemId").asString();
    String item = w.create(2, "15:00", "선택특강 1", "ALL").get("itemId").asString();
    Map<String, Object> prayer = choice("기도의 기초", 5);
    save(w, leadersOnly, 0, prayer).andExpect(status().isOk());
    save(w, item, 0, prayer).andExpect(status().isOk());

    // Not on anyone's timetable yet: it can be switched on, but tells and offers nothing.
    JsonNode opened = f.body(open(w, item, true, true).andExpect(status().isOk()));
    assertThat(opened.get("published").asBoolean()).isFalse();
    assertThat(w.notificationsOf(mina)).isZero();
    f.mvc.perform(get(offer(item)).cookie(mina.session())).andExpect(status().isNotFound());
    pick(mina, item, prayer).andExpect(status().isNotFound());
    w.publish(false);
    pick(mina, item, prayer).andExpect(status().isOk());
    open(w, leadersOnly, true, false).andExpect(status().isOk());
    pick(mina, leadersOnly, prayer).andExpect(status().isNotFound());
    assertThat(f.read(path(w, leadersOnly), w.owner).get("unpicked").asInt()).isZero();

    // The item began: closed without anyone pressing, and what was picked stays.
    LocalDate yesterday = LocalDate.now(SEOUL).minusDays(1);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        yesterday.minusDays(1),
        yesterday.plusDays(1),
        w.eventId);
    JsonNode state = f.read(path(w, item), w.owner);
    assertThat(state.get("open").asBoolean()).isFalse();
    assertThat(state.get("started").asBoolean()).isTrue();
    assertThat(onItem(w, mina).get("open").asBoolean()).isFalse();
    assertThat(onItem(w, mina).get("picked").get("title").asString()).isEqualTo("기도의 기초");
    pick(mina, item, prayer).andExpect(jsonPath("$.code").value("CHOICE_CLOSED"));
    f.mvc
        .perform(write(post(path(w, item) + "/remind"), w.owner))
        .andExpect(jsonPath("$.code").value("CHOICE_CLOSED"));
    // The desk can still move someone who turns up.
    place(w, item, w.participant("현장"), prayer).andExpect(status().isOk());
    w.lifecycle("ENDED");
    place(w, item, mina, null).andExpect(status().isConflict());

    // Everything goes with the item.
    w.lifecycle("ACTIVE");
    w.deleteRaw(item, "expectedVersion=1").andExpect(status().isOk());
    assertThat(w.count("SELECT count(*) FROM schedule_choice_picks WHERE event_id = ?")).isZero();
  }

  @Test
  void rejectsInvalidListsAndPeopleWithoutTheRight() throws Exception {
    World w = world();
    Person mina = w.participant("민아");
    String item = w.create(2, "14:00", "선택특강 1", "ALL").get("itemId").asString();
    w.publish(false);
    List<Object[]> cases = new ArrayList<>();
    cases.add(new Object[] {"title", " "});
    cases.add(new Object[] {"title", "가".repeat(61)});
    cases.add(new Object[] {"speaker", "가".repeat(41)});
    cases.add(new Object[] {"place", "가".repeat(41)});
    cases.add(new Object[] {"capacity", 0});
    cases.add(new Object[] {"capacity", 10000});
    cases.add(new Object[] {"capacity", null});
    cases.add(new Object[] {"choiceId", "1"});
    for (Object[] c : cases) {
      Map<String, Object> bad = choice("특강", 5);
      bad.put((String) c[0], c[1]);
      save(w, item, 0, choice("먼저", 5), bad)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value(c[0]));
    }
    Map<String, Object> one = choice("특강", 5);
    save(w, item, 0, one, one).andExpect(status().isBadRequest());
    save(w, item, 0, one).andExpect(status().isOk());
    save(w, item, 0, one, choice("둘째", 5))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));
    // The same list again is no new version.
    assertThat(f.body(save(w, item, 1, one).andExpect(status().isOk())).get("version").asInt())
        .isEqualTo(1);

    Cookie staff = w.operator("STAFF");
    f.mvc
        .perform(
            write(put(path(w, item)), staff)
                .content(f.json(Map.of("expectedVersion", 1, "choices", List.of()))))
        .andExpect(status().isForbidden());
    f.mvc
        .perform(write(post(path(w, item) + "/open"), staff).content("{\"open\":true}"))
        .andExpect(status().isForbidden());
    f.mvc
        .perform(
            write(put(path(w, item) + "/people/" + mina.id()), staff)
                .content("{\"choiceId\":null}"))
        .andExpect(status().isForbidden());

    // Another event reaches neither the item nor its people.
    World other = world();
    Person stranger = other.participant("다른 행사");
    f.mvc.perform(get(path(w, item)).cookie(other.owner)).andExpect(status().isNotFound());
    f.mvc.perform(get(path(other, item)).cookie(other.owner)).andExpect(status().isNotFound());
    open(w, item, true, false).andExpect(status().isOk());
    f.mvc.perform(get(offer(item)).cookie(stranger.session())).andExpect(status().isNotFound());
    pick(stranger, item, one).andExpect(status().isNotFound());
    place(w, item, stranger, one).andExpect(status().isNotFound());
    pick(mina, item, choice("없는 특강", 5)).andExpect(status().isNotFound());
    f.mvc.perform(get(offer(item))).andExpect(status().isUnauthorized());
  }

  // ---------------------------------------------------------------- helpers

  /** Three days that start in a month, so nothing has begun. */
  private World world() throws Exception {
    World w = f.world();
    LocalDate start = LocalDate.now(SEOUL).plusDays(30);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        start,
        start.plusDays(2),
        w.eventId);
    return w;
  }

  /** The form asks which meals; this person answered only the first evening. */
  private void onlyFirstEvening(World w, Person person) throws Exception {
    String form = w.path("/forms/" + w.formId);
    f.mvc
        .perform(
            write(put(form + "/setup"), w.owner)
                .content(
                    "{\"gender\":false,\"middleGroup\":false,\"cell\":false,"
                        + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,"
                        + "\"mode\":\"SLOTS\"},\"schedule\":["
                        + "{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
                        + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
                        + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}"
                        + "],\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,"
                        + "\"car\":false,\"publicTransit\":false,\"support\":false}}"))
        .andExpect(status().isOk());
    UUID applicationId =
        jdbc.queryForObject(
            "SELECT id FROM applications WHERE participant_id = ?", UUID.class, person.id());
    for (JsonNode field : f.read(form, w.owner).get("fields")) {
      String value =
          switch (field.path("presetKey").asString("")) {
            case "ATTENDANCE" -> "{\"optionId\":\"opt_partial\"}";
            case "MEALS" -> "{\"optionIds\":[\"opt_d1_dinner\"]}";
            default -> null;
          };
      if (value != null) {
        jdbc.update(
            "INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)"
                + " VALUES (?, ?, ?, ?, ?, ?::jsonb)",
            UUID.randomUUID(),
            w.spaceId,
            w.eventId,
            applicationId,
            UUID.fromString(field.get("fieldId").asString()),
            value);
      }
    }
  }

  private static Map<String, Object> choice(String title, int capacity) {
    Map<String, Object> out = new HashMap<>();
    out.put("choiceId", UUID.randomUUID().toString());
    out.put("title", title);
    out.put("capacity", capacity);
    return out;
  }

  private static String path(World w, String item) {
    return w.path("/schedule/items/" + item + "/choices");
  }

  private static String offer(String item) {
    return "/api/v1/participant/schedule/items/" + item + "/choices";
  }

  @SafeVarargs
  private final ResultActions save(
      World w, String item, int version, Map<String, Object>... choices) throws Exception {
    return f.mvc.perform(
        write(put(path(w, item)), w.owner)
            .content(f.json(Map.of("expectedVersion", version, "choices", List.of(choices)))));
  }

  private ResultActions open(World w, String item, boolean open, boolean notify) throws Exception {
    return f.mvc.perform(
        write(post(path(w, item) + "/open"), w.owner)
            .content(f.json(Map.of("open", open, "notify", notify))));
  }

  private ResultActions pick(Person person, String item, Map<String, Object> choice)
      throws Exception {
    return f.mvc.perform(
        write(put(offer(item) + "/mine"), person.session())
            .content(f.json(Map.of("choiceId", choice.get("choiceId")))));
  }

  private ResultActions place(World w, String item, Person person, Map<String, Object> choice)
      throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("choiceId", choice == null ? null : choice.get("choiceId"));
    return f.mvc.perform(
        write(put(path(w, item) + "/people/" + person.id()), w.owner).content(f.json(body)));
  }

  private ResultActions withdraw(World w, Person person) throws Exception {
    UUID applicationId =
        jdbc.queryForObject(
            "SELECT id FROM applications WHERE participant_id = ?", UUID.class, person.id());
    return f.mvc.perform(
        write(post(w.path("/applications/" + applicationId + "/withdraw")), w.owner).content("{}"));
  }

  /** {@code choice} of the first item that has one on this person's timetable. */
  private JsonNode onItem(World w, Person person) throws Exception {
    JsonNode last = null;
    for (JsonNode item : w.schedule(person).get("items")) {
      last = item.get("choice");
      if (!last.isNull()) {
        return last;
      }
    }
    return last;
  }

  private int taken(Map<String, Object> choice) {
    Integer count =
        jdbc.queryForObject(
            "SELECT count(*) FROM schedule_choice_picks WHERE choice_id = ?::uuid",
            Integer.class,
            choice.get("choiceId"));
    return count == null ? 0 : count;
  }

  interface Act {
    ResultActions on(Person person) throws Exception;
  }

  private List<Integer> together(List<Person> people, Act act) throws Exception {
    List<Callable<Integer>> calls = new ArrayList<>();
    for (Person person : people) {
      calls.add(() -> act.on(person).andReturn().getResponse().getStatus());
    }
    return run(calls);
  }

  /** Every call waits for the last thread, then all go. */
  private static List<Integer> run(List<Callable<Integer>> calls) throws Exception {
    CountDownLatch ready = new CountDownLatch(calls.size());
    try (ExecutorService pool = Executors.newFixedThreadPool(calls.size())) {
      List<Future<Integer>> results = new ArrayList<>();
      for (Callable<Integer> call : calls) {
        results.add(
            pool.submit(
                () -> {
                  ready.countDown();
                  ready.await();
                  return call.call();
                }));
      }
      List<Integer> out = new ArrayList<>();
      for (Future<Integer> result : results) {
        out.add(result.get());
      }
      return out;
    }
  }
}
