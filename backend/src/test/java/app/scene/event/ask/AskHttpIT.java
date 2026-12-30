package app.scene.event.ask;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.ask.AskModel.Filter;
import app.scene.event.ask.AskModel.Plan;
import app.scene.event.ask.AskModel.Reply;
import app.scene.event.ask.AskModel.Request;
import app.scene.space.AccountDeletion;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * AI에게 묻기 (DEC-193) with a key set and a fake model: what goes out, answers made with the asker's
 * own permissions, the conversation that stays, and everything that deletes it. No test reaches the
 * API.
 */
@SpringBootTest(properties = "scene.ai.anthropic-api-key=test-key-not-real")
@Import({PostgresTestcontainer.class, MovableClock.Config.class, AskHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class AskHttpIT {

  private static final String CSRF = "csrf-token";

  private static final String SETUP =
      "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"RANGE\"},"
          + "\"schedule\":[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}],"
          + "\"transport\":{\"groupBus\":true,\"worshipShuttle\":false,\"car\":true,"
          + "\"publicTransit\":true,\"support\":false,\"partialByTime\":true}}";

  /** After dinner of the first day: whoever is not here is late. */
  private static final Instant EVENING = Instant.parse("2027-01-22T10:00:00Z");

  /** Before the first slot: everyone is still due. */
  private static final Instant AFTERNOON = Instant.parse("2027-01-22T07:20:00Z");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;
  @Autowired FakeModel model;
  @Autowired AccountDeletion accounts;

  MockMvc mvc;

  @BeforeEach
  void setUp() {
    model.reset();
    clock.travelTo(EVENING);
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @AfterEach
  void realClock() {
    clock.reset();
  }

  @Test
  void whoIsNotHereNeedsNoModelAndStaysInTheConversation() throws Exception {
    World w = world();
    UUID sky = w.add("김하늘", "88");
    w.add("박민준", "90");
    UUID group = w.group("1조");
    w.place(sky, group);
    w.checkIn(w.add("이서연", "92"));

    JsonNode turn = w.ask("아직 안 온 사람 누구야?");

    assertThat(model.requests).isEmpty();
    JsonNode answer = turn.get("answer");
    assertThat(answer.get("kind").asString()).isEqualTo("FOUND");
    assertThat(answer.get("say").asString()).isEqualTo("아직 안 온 사람은 2명이에요.");
    assertThat(rows(answer)).containsExactly("88 김하늘 | 1조", "90 박민준 | 미배정");
    assertThat(answer.get("rows").get(0).get("to").get("screen").asString())
        .isEqualTo("PARTICIPANT");
    // The 개인정보 처리 기록 of the request names whom the answer showed.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM personal_data_logs WHERE event_id = ? AND route = ?"
                    + " AND subject_count = 2 AND ? = ANY (subject_ids)",
                Integer.class,
                w.eventId,
                "POST /api/v1/operator/events/{eventId}/ask",
                sky))
        .isEqualTo(1);

    // Another sign-in of the same operator reads the same conversation; nobody else does.
    JsonNode again = w.conversation(login(w.ownerId));
    assertThat(again.get("available").asBoolean()).isTrue();
    assertThat(again.get("mayChange").asBoolean()).isTrue();
    assertThat(again.get("turns")).hasSize(1);
    assertThat(again.get("turns").get(0)).isEqualTo(turn);
    assertThat(w.conversation(login(w.operator("이수민", "MANAGER"))).get("turns")).isEmpty();

    mvc.perform(write(delete(w.path("/ask")), w.owner, "")).andExpect(status().isNoContent());
    assertThat(w.conversation(w.owner).get("turns")).isEmpty();
  }

  @Test
  void beforeTheFirstSlotEveryoneIsStillDue() throws Exception {
    clock.travelTo(AFTERNOON);
    World w = world();
    w.add("김하늘", "88");

    JsonNode answer = w.ask("아직 안 온 사람 누구야?").get("answer");

    assertThat(answer.get("say").asString()).isEqualTo("아직 안 온 1명은 모두 도착 예정이에요.");
    assertThat(rows(answer)).containsExactly("88 김하늘 | 미배정");
  }

  @Test
  void namesStayHereAndTheNextAskKnowsTheLast(CapturedOutput output) throws Exception {
    World w = world();
    UUID sky = w.add("김하늘", "88");
    w.add("박민준", "90");
    UUID sumin = w.operator("이수민", "MANAGER");
    w.task("김하늘 방 배정 다시 보기", sumin, LocalDate.of(2027, 1, 20));
    w.schedule("저녁 집회", 1, "19:30");
    UUID bus = w.ride("3호차", 20);
    w.board(sky, bus);
    model.answer =
        r ->
            reply(
                new Plan(
                    "FIND",
                    "PEOPLE",
                    "LIST",
                    "",
                    List.of(new Filter("WHO", "[사람1]", false), new Filter("RIDE", "3호차", false)),
                    List.of(),
                    List.of()));

    JsonNode answer = w.ask("하늘이 3호차 맞아? 010-1234-5678").get("answer");

    Request sent = model.requests.getFirst();
    assertThat(sent.ask()).isEqualTo("[사람1]이 3호차 맞아? [연락처1]");
    assertThat(sent.now()).isEqualTo("2027년 1월 22일 (금) 19:00");
    assertThat(sent.days()).extracting(AskModel.Item::text).contains("1월 23일 (토)");
    assertThat(sent.tasks()).extracting(AskModel.Item::text).containsExactly("[사람2] 방 배정 다시 보기");
    assertThat(sent.schedule()).extracting(AskModel.Item::text).contains("1일차 19:30 저녁 집회 (대강당)");
    assertThat(sent.questions()).extracting(AskModel.Question::text).contains("성별");
    assertThat(sent.toString()).doesNotContain("하늘", "민준", "수민", "1234", "5555");
    JsonNode card = answer.get("cards").get(0);
    assertThat(card.get("title").asString()).isEqualTo("88 김하늘");
    assertThat(card.get("lines").get(0).get("label").asString()).isEqualTo("갈 때 차량");
    assertThat(card.get("lines").get(0).get("value").asString()).isEqualTo("3호차");

    model.answer = r -> reply(Plan.find("TASKS", "LIST", new Filter("WHO", "[사람1]", false)));
    JsonNode tasks = w.ask("이수민이 맡은 일은?").get("answer");

    Request next = model.requests.getLast();
    assertThat(next.ask()).isEqualTo("[사람1]이 맡은 일은?");
    assertThat(next.before()).hasSize(1);
    assertThat(next.before().getFirst().read()).isEqualTo("PEOPLE LIST; WHO=[사람2]; RIDE=3호차");
    assertThat(next.toString()).doesNotContain("하늘", "수민");
    assertThat(tasks.get("say").asString()).isEqualTo("이수민 님이 맡은 아직 안 끝난 할 일은 1개예요.");
    assertThat(rows(tasks)).containsExactly("김하늘 방 배정 다시 보기 | 1월 20일 · 이수민 late");
    assertThat(output.getAll())
        .contains("ask ok event=" + w.eventId)
        .doesNotContain("하늘이 3호차", "이수민이 맡은");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE event_id = ? AND feature = 'ASK'",
                Integer.class,
                w.eventId))
        .isEqualTo(2);
  }

  @Test
  void countsAreTheScreensOwn() throws Exception {
    World w = world();
    UUID sky = w.add("김하늘", "88");
    UUID min = w.add("박민준", "90");
    w.add("이서연", "92");
    UUID bus = w.ride("3호차", 20);
    w.ride("13호차", 20);
    w.board(sky, bus);
    w.board(min, bus);
    w.place(sky, w.group("1조"));

    model.answer = r -> reply(Plan.find("PEOPLE", "COUNT", new Filter("RIDE", "3호차", false)));
    JsonNode fact = w.ask("3호차 몇 명이야?").get("answer").get("fact");
    assertThat(fact.get("value").asString()).isEqualTo("2명");
    assertThat(fact.get("label").asString()).isEqualTo("3호차");
    assertThat(fact.get("meta").asString()).isEqualTo("20인승 · 18자리 남음");

    model.answer =
        r ->
            reply(
                Plan.find(
                    "PEOPLE",
                    "LIST",
                    new Filter("GROUP", "1조", false),
                    new Filter("RIDE_OUT", "3호차", false),
                    new Filter("ARRIVAL", "NOT_YET", false)));
    assertThat(w.ask("1조에서 3호차 타는데 안 온 사람").get("answer").get("say").asString())
        .isEqualTo("1조에서 3호차를 타고 아직 안 온 사람은 1명이에요.");

    model.answer = r -> reply(Plan.find("PEOPLE", "LIST", new Filter("GROUP", "13조", false)));
    JsonNode missing = w.ask("13조 누구야").get("answer");
    assertThat(missing.get("kind").asString()).isEqualTo("TOLD");
    assertThat(missing.get("say").asString()).isEqualTo("‘13조’를 찾지 못했어요.");

    JsonNode table = w.ask("차량별로 몇 명이야?").get("answer").get("table");
    assertThat(table.get("rows").toString())
        .isEqualTo("[[\"3호차\",\"2\"],[\"13호차\",\"0\"],[\"미배정\",\"1\"]]");

    model.answer = r -> reply(Plan.find("RIDES", "LIST", new Filter("STATE", "EMPTY", false)));
    JsonNode empty = w.ask("빈 차 있어?").get("answer");
    assertThat(empty.get("say").asString()).isEqualTo("아무도 없는 차량은 1대예요.");
    assertThat(rows(empty)).containsExactly("13호차 | 0명 · 20인승 · 20자리 남음");

    model.answer =
        r -> {
          AskModel.Question gender =
              r.questions().stream().filter(q -> q.text().equals("성별")).findFirst().orElseThrow();
          String female =
              gender.options().stream()
                  .filter(o -> o.text().startsWith("여"))
                  .findFirst()
                  .orElseThrow()
                  .id();
          return reply(
              Plan.find(
                  "PEOPLE",
                  "COUNT",
                  new Filter(gender.id(), female, false),
                  new Filter("MOMENT", "m1", false)));
        };
    assertThat(w.ask("오늘 저녁 먹는 여자 몇 명?").get("answer").get("say").asString())
        .isEqualTo("‘성별’에 여성을 골랐고 1월 22일 (금) 저녁에 있는 사람은 3명이에요.");
  }

  @Test
  void anAnswerNeverHoldsWhatTheAskersScreensDoNotShow() throws Exception {
    World w = world();
    w.add("김하늘", "88");
    mvc.perform(write(put(w.path("/features/fees")), w.owner, "")).andExpect(status().isOk());
    UUID staffId = w.operator("이수민", "STAFF");
    Cookie staff = login(staffId);

    JsonNode fees = w.ask(staff, "회비 안 낸 사람 누구야?").get("answer");
    assertThat(fees.get("kind").asString()).isEqualTo("TOLD");
    assertThat(fees.get("say").asString()).isEqualTo("회비를 볼 수 있는 권한이 없어요.");
    assertThat(w.ask(staff, "답 안 한 질문 있어?").get("answer").get("say").asString())
        .isEqualTo("질문을 볼 수 있는 권한이 없어요.");
    // The desk is theirs, 참가 현황 is not: the name without a link, and no question of the form out.
    JsonNode late = w.ask(staff, "아직 안 온 사람 누구야?").get("answer");
    assertThat(late.get("rows").get(0).get("title").asString()).isEqualTo("88 김하늘");
    assertThat(late.get("rows").get(0).has("to")).isFalse();
    model.answer = r -> reply(Plan.find("FEES", "COUNT"));
    assertThat(w.ask(staff, "회비 얼마 걷혔어?").get("answer").get("say").asString())
        .isEqualTo("회비를 볼 수 있는 권한이 없어요.");
    assertThat(model.requests.getLast().questions()).isEmpty();
    assertThat(model.requests.getLast().moments()).isEmpty();
    assertThat(w.conversation(staff).get("mayChange").asBoolean()).isFalse();
    model.answer = r -> reply(Plan.of("CHANGE"));
    assertThat(w.ask(staff, "하늘이 내일 온대").get("answer").get("say").asString())
        .isEqualTo("참가자를 고칠 수 있는 권한이 없어요.");
    model.answer = r -> reply(Plan.of("SHEET"));
    assertThat(w.ask(staff, "시트에 조별 표 만들어 줘").get("answer").get("say").asString())
        .isEqualTo("참가 현황 시트를 고칠 수 있는 권한이 없어요.");

    // The owner's answer about money goes once the permission does.
    UUID manager = w.operator("정예은", "MANAGER");
    Cookie money = login(manager);
    assertThat(w.ask(money, "회비 안 낸 사람 누구야?").get("answer").get("say").asString())
        .isEqualTo("회비를 안 낸 사람은 1명이에요.");
    w.revoke(manager, "FINANCE_READ");
    JsonNode hidden = w.conversation(money).get("turns").get(0);
    assertThat(hidden.get("text").asString()).isEqualTo("회비 안 낸 사람 누구야?");
    assertThat(hidden.get("answer").get("say").asString()).isEqualTo("지금은 볼 수 있는 권한이 없어요.");
    assertThat(hidden.toString()).doesNotContain("김하늘");

    Cookie stranger = login(user("Stranger"));
    mvc.perform(get(w.path("/ask")).cookie(stranger)).andExpect(status().isNotFound());
    mvc.perform(write(post(w.path("/ask")), stranger, "{\"text\":\"회비\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  void aTeamAsksAboutItsOwnWorkOnly() throws Exception {
    World w = world();
    w.add("김하늘", "88");
    mvc.perform(write(put(w.path("/features/teams")), w.owner, "")).andExpect(status().isOk());
    UUID team =
        UUID.fromString(
            read(mvc.perform(write(post(w.path("/teams")), w.owner, "{\"name\":\"방송팀\"}")))
                .get("teamId")
                .asString());
    UUID leader = w.operator("방송팀장", "STAFF");
    jdbc.update("UPDATE event_users SET team_id = ? WHERE user_id = ?", team, leader);
    w.task("버스 예약", null, null);
    UUID mics = w.task("마이크 점검", null, null);
    jdbc.update("UPDATE tasks SET team_id = ? WHERE id = ?", team, mics);
    Cookie by = login(leader);

    JsonNode start = w.conversation(by);
    assertThat(start.get("starts").toString()).doesNotContain("안 온", "회비", "뭐부터");
    assertThat(rows(w.ask(by, "아직 안 끝난 할 일 뭐야?").get("answer"))).containsExactly("마이크 점검 | 날짜 없음");
    assertThat(w.ask(by, "아직 안 온 사람 누구야?").get("answer").get("say").asString())
        .isEqualTo("도착 현황을 볼 수 있는 권한이 없어요.");
    model.answer = r -> reply(Plan.find("PEOPLE", "LIST"));
    assertThat(w.ask(by, "참가자 누구야").get("answer").get("say").asString())
        .isEqualTo("참가자를 볼 수 있는 권한이 없어요.");
    assertThat(model.requests.getLast().tasks())
        .extracting(AskModel.Item::text)
        .containsExactly("마이크 점검");

    JsonNode owner = w.ask("아직 안 끝난 할 일 뭐야?").get("answer");
    assertThat(owner.get("say").asString()).isEqualTo("아직 안 끝난 할 일은 1개예요.\n팀은 방송팀 0/1 끝났어요.");
  }

  @Test
  void whatIsNotForHereIsToldAndAFailureLeavesNoTurn() throws Exception {
    World w = world();
    w.add("김하늘", "88");
    model.answer = r -> reply(Plan.of("PRIVATE"));
    assertThat(w.ask("하늘이 전화번호 뭐야").get("answer").get("say").asString())
        .isEqualTo("연락처나 건강 정보는 여기서 답하지 않아요.");
    model.answer = r -> reply(Plan.of("SHEET"));
    JsonNode sheet = w.ask("조별 인원 탭 만들어 줘");
    assertThat(sheet.get("answer").get("kind").asString()).isEqualTo("SHEET");
    mvc.perform(
            write(
                put(w.path("/ask/" + sheet.get("turnId").asString())),
                w.owner,
                "{\"outcome\":{\"applied\":true}}"))
        .andExpect(status().isNoContent());
    assertThat(w.conversation(w.owner).get("turns").get(1).get("outcome").toString())
        .isEqualTo("{\"applied\":true}");
    Cookie manager = login(w.operator("이수민", "MANAGER"));
    mvc.perform(
            write(
                put(w.path("/ask/" + sheet.get("turnId").asString())),
                manager,
                "{\"outcome\":null}"))
        .andExpect(status().isNotFound());

    model.answer =
        r -> {
          throw new IllegalStateException("down");
        };
    w.send(w.owner, "뭐든").andExpect(status().isBadGateway());
    w.send(w.owner, " ").andExpect(status().isBadRequest());
    w.send(w.owner, "가".repeat(501)).andExpect(status().isBadRequest());
    assertThat(w.conversation(w.owner).get("turns")).hasSize(2);

    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    w.send(w.owner, "뭐든")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(w.conversation(w.owner).get("available").asBoolean()).isFalse();
  }

  @Test
  void theConversationGoesWithThePersonTheEventAndTheAccount() throws Exception {
    World w = world();
    UUID sky = w.add("김하늘", "88");
    UUID min = w.add("박민준", "90");
    model.answer = r -> reply(Plan.find("PEOPLE", "LIST", new Filter("WHO", "[사람1]", false)));
    w.ask("하늘이 어디야");
    w.ask("민준이 어디야");
    // Words that name nobody, but what was done with the answer names 김하늘.
    model.answer = r -> reply(Plan.find("PEOPLE", "COUNT", new Filter("ARRIVAL", "LATE", false)));
    JsonNode about = w.ask("몇 명 안 왔어?");
    String outcome =
        "{\"outcome\":{\"change\":{\"preview\":{\"people\":[{\"participantId\":\"%s\"}]}}}}"
            .formatted(sky);
    mvc.perform(write(put(w.path("/ask/" + about.get("turnId").asString())), w.owner, outcome))
        .andExpect(status().isNoContent());
    assertThat(w.stored()).isEqualTo(3);

    mvc.perform(write(post(w.path("/participants/" + sky + "/delete")), w.owner, "{}"))
        .andExpect(status().isNoContent());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM participants WHERE id = ?", Integer.class, sky))
        .isZero();
    assertThat(w.stored()).isEqualTo(1);
    assertThat(w.conversation(w.owner).toString()).doesNotContain("하늘").contains("민준");
    assertThat(min).isNotNull();

    UUID managerId = w.operator("이수민", "MANAGER");
    w.ask(login(managerId), "아직 안 온 사람 누구야?");
    assertThat(w.stored()).isEqualTo(2);
    mvc.perform(write(delete(w.path("/operators/" + managerId)), w.owner, ""))
        .andExpect(status().is2xxSuccessful());
    assertThat(w.stored()).isEqualTo(1);

    UUID leaving = w.operator("정예은", "MANAGER");
    w.ask(login(leaving), "아직 안 온 사람 누구야?");
    accounts.delete(leaving, leaving);
    assertThat(w.stored()).isEqualTo(1);
  }

  // ---- fixtures ----

  private static Reply reply(Plan plan) {
    return new Reply(plan, 100, 20);
  }

  private static List<String> rows(JsonNode answer) {
    List<String> out = new ArrayList<>();
    for (JsonNode row : answer.path("rows")) {
      String meta = row.path("meta").asString(null);
      out.add(
          row.get("title").asString()
              + (meta == null ? "" : " | " + meta)
              + (row.get("late").asBoolean() ? " late" : ""));
    }
    return out;
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID ownerId;
    final Cookie owner;
    String formId;
    JsonNode form;
    int people;

    World(UUID spaceId, UUID eventId, UUID ownerId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.ownerId = ownerId;
      this.owner = owner;
    }

    String path(String rest) {
      return "/api/v1/operator/events/" + eventId + rest;
    }

    ResultActions send(Cookie by, String text) throws Exception {
      return mvc.perform(
          write(
              post(path("/ask")),
              by,
              json.writeValueAsString(json.createObjectNode().put("text", text))));
    }

    JsonNode ask(String text) throws Exception {
      return ask(owner, text);
    }

    JsonNode ask(Cookie by, String text) throws Exception {
      return read(send(by, text));
    }

    JsonNode conversation(Cookie by) throws Exception {
      return read(mvc.perform(get(path("/ask")).cookie(by)));
    }

    int stored() {
      return jdbc.queryForObject(
          "SELECT count(*) FROM event_ask_turns WHERE event_id = ?", Integer.class, eventId);
    }

    JsonNode post(String rest, JsonNode body) throws Exception {
      return read(
          mvc.perform(
              write(
                  org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
                      path(rest)),
                  owner,
                  json.writeValueAsString(body))));
    }

    private MockHttpServletRequestBuilder post(String path) {
      return org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path);
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      member(spaceId, id, "MEMBER");
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    void revoke(UUID userId, String permission) {
      jdbc.update(
          "INSERT INTO event_user_permissions"
              + " (space_id, event_id, user_id, permission, effect, granted_by, granted_at)"
              + " VALUES (?, ?, ?, ?, 'REVOKE', ?, now())",
          spaceId,
          eventId,
          userId,
          permission,
          ownerId);
    }

    UUID add(String name, String cohort) throws Exception {
      ObjectNode body = json.createObjectNode().put("formId", formId);
      ArrayNode answers = body.putArray("answers");
      answers.addObject().put("fieldId", field("NAME")).put("text", name);
      answers
          .addObject()
          .put("fieldId", field("PHONE"))
          .put("text", "010-5555-00" + (10 + people++));
      answers.addObject().put("fieldId", field("COHORT")).put("text", cohort);
      choose(answers, "GENDER", "opt_female");
      choose(answers, "ATTENDANCE", "opt_full");
      choose(answers, "TRANSPORT_IN", "opt_group");
      return UUID.fromString(post("/applications", body).get("participantId").asString());
    }

    private void choose(ArrayNode answers, String key, String option) {
      answers.addObject().put("fieldId", field(key)).putObject("value").put("optionId", option);
    }

    String field(String key) {
      for (JsonNode field : form.get("fields")) {
        if (key.equals(field.get("presetKey").asString(null))
            || key.equals(field.get("systemKey").asString(null))) {
          return field.get("fieldId").asString();
        }
      }
      throw new AssertionError("no field " + key);
    }

    UUID ride(String name, int capacity) throws Exception {
      ObjectNode body =
          json.createObjectNode()
              .put("name", name)
              .put("leg", "OUTBOUND")
              .put("capacity", capacity);
      return UUID.fromString(post("/rides", body).get("ride").get("rideId").asString());
    }

    void board(UUID person, UUID ride) throws Exception {
      ObjectNode body = json.createObjectNode().put("leg", "OUTBOUND");
      ObjectNode change = body.putArray("changes").addObject();
      change.put("participantId", person.toString()).putNull("fromRideId");
      change.put("toRideId", ride.toString());
      post("/ride-assignments", body);
    }

    UUID group(String name) throws Exception {
      return UUID.fromString(
          post("/groups", json.createObjectNode().put("name", name))
              .get("group")
              .get("groupId")
              .asString());
    }

    void place(UUID person, UUID group) throws Exception {
      ObjectNode body = json.createObjectNode();
      ObjectNode change = body.putArray("changes").addObject();
      change.put("participantId", person.toString()).putNull("fromGroupId");
      change.put("toGroupId", group.toString());
      post("/group-assignments", body);
    }

    void checkIn(UUID person) throws Exception {
      mvc.perform(
              write(
                      post(path("/check-ins")),
                      owner,
                      "{\"mode\":\"MANUAL\",\"participantId\":\"" + person + "\"}")
                  .header("Idempotency-Key", UUID.randomUUID().toString()))
          .andExpect(status().is2xxSuccessful());
    }

    UUID task(String title, UUID assignee, LocalDate due) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO tasks (id, space_id, event_id, title, status, due_date)"
              + " VALUES (?, ?, ?, ?, 'TODO', ?)",
          id,
          spaceId,
          eventId,
          title,
          due);
      if (assignee != null) {
        jdbc.update(
            "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
                + " VALUES (?, ?, ?, ?, true)",
            spaceId,
            eventId,
            id,
            assignee);
      }
      return id;
    }

    void schedule(String title, int day, String start) throws Exception {
      ObjectNode body = json.createObjectNode().put("day", day).put("startTime", start);
      body.put("title", title).put("place", "대강당").put("category", "WORSHIP");
      body.putArray("audience").addObject().put("type", "ALL");
      post("/schedule/items", body);
    }
  }

  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Ask");
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    JsonNode created =
        read(
            mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"겨울 행사\"}")));
    World w =
        new World(spaceId, UUID.fromString(created.get("eventId").asString()), ownerId, owner);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.of(2027, 1, 22),
        LocalDate.of(2027, 1, 24),
        w.eventId);
    for (String feature : List.of("rides", "rooms", "groups", "checkin", "tasks", "questions")) {
      mvc.perform(write(put(w.path("/features/" + feature)), owner, "")).andExpect(status().isOk());
    }
    w.formId = w.post("/forms", json.createObjectNode()).get("formId").asString();
    w.form = read(mvc.perform(write(put(w.path("/forms/" + w.formId + "/setup")), owner, SETUP)));
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", w.eventId);
    return w;
  }

  private JsonNode read(ResultActions result) throws Exception {
    result.andExpect(status().is2xxSuccessful());
    return json.readTree(
        result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie by, String body) {
    return request
        .cookie(by, new Cookie("XSRF-TOKEN", CSRF))
        .header("X-XSRF-TOKEN", CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private Cookie login(UUID userId) throws Exception {
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + userId + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  static class FakeModel implements AskModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> reply(Plan.of("CANNOT"));

    @Override
    public Reply read(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> reply(Plan.of("CANNOT"));
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeAskModel() {
      return new FakeModel();
    }
  }
}
