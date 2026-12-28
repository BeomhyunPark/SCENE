package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nextstep.NextStepModel;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code GET …/next-steps} sits on the event home, the screen operators open most (#1090, #1168).
 * It shows three steps, so once three are found the later rules are not read: the rides board is
 * not built when groups, rooms and the schedule already fill the list. The three are the first
 * three of the full list the AI ask is told, so stopping early changes nothing on the screen.
 * Statements are counted at the JDBC connection, as in {@code OperatorUpdatesCostIT}.
 */
@SpringBootTest(properties = "scene.ai.anthropic-api-key=test-key-not-real")
@Import({PostgresTestcontainer.class, NextStepsCostIT.Counting.class, NextStepsCostIT.Fake.class})
class NextStepsCostIT {

  static final List<String> STATEMENTS = new CopyOnWriteArrayList<>();
  static volatile Thread recording;

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired NextStepsHttpIT.FakeModel model;

  NoticeFixture f;
  World w;
  LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new NoticeFixture(context, jdbc, json);
    w = f.world();
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'DRAFT', start_date = ?, end_date = ?,"
            + " place = '가평 수양관' WHERE id = ?",
        today.plusDays(30),
        today.plusDays(32),
        w.eventId);
    jdbc.update("DELETE FROM event_features WHERE event_id = ?", w.eventId);
    w.operator("STAFF"); // not preparing alone (#1187): the invitation step is read, not shown
    for (int i = 0; i < 5; i++) {
      w.participant("참가자" + i, "010-0000-000" + i, false);
    }
    for (String feature : List.of("groups", "rooms", "rides")) {
      f.mvc
          .perform(write(put(w.path("/features/" + feature)), w.owner.session()))
          .andExpect(status().isOk());
    }
  }

  /** The statements one {@code GET …/next-steps} makes, after a warm-up read. */
  List<String> measure() throws Exception {
    String path = w.path("/next-steps");
    f.read(path, w.owner.session());
    STATEMENTS.clear();
    recording = Thread.currentThread();
    try {
      f.read(path, w.owner.session());
    } finally {
      recording = null;
    }
    List<String> seen = List.copyOf(STATEMENTS);
    System.out.println("next-steps statements: " + seen.size());
    seen.forEach(sql -> System.out.println("  " + sql.replaceAll("\\s+", " ")));
    return seen;
  }

  List<String> shown() throws Exception {
    List<String> actions = new ArrayList<>();
    f.read(w.path("/next-steps"), w.owner.session())
        .get("steps")
        .forEach(step -> actions.add(step.get("action").asString() + ":" + count(step)));
    return actions;
  }

  /** Every candidate the rules produced, as told to the model by the AI ask. */
  List<String> candidates() throws Exception {
    model.answer =
        r ->
            new NextStepModel.Reply(
                List.of(new NextStepModel.Pick(r.candidates().getFirst().action(), "먼저")), 1, 1);
    f.mvc.perform(write(post(w.path("/next-steps/ask")), w.owner.session()));
    return model.requests.getLast().candidates().stream()
        .map(c -> c.action() + ":" + (c.count() == null ? "-" : c.count()))
        .toList();
  }

  static String count(JsonNode step) {
    return step.get("count").isNull() ? "-" : String.valueOf(step.get("count").asLong());
  }

  @Test
  void threeStepsFoundEarlyLeaveTheLaterBoardsUnread() throws Exception {
    List<String> shown = shown();
    List<String> all = candidates();
    System.out.println("next-steps shown " + shown + " of " + all);
    // The screen's three are the first three of the full list: nothing reorders or drops.
    assertThat(all).hasSizeGreaterThan(3);
    assertThat(shown).containsExactlyElementsOf(all.subList(0, 3));
    assertThat(shown.get(1)).isEqualTo("ASSIGN_GROUPS:5");

    List<String> seen = measure();
    // The rides board is the fourth area; three steps were already found.
    for (String sql : seen) {
      assertThat(sql.toLowerCase(Locale.ROOT))
          .as(sql)
          .doesNotContain("ride_boards")
          .doesNotContain("ride_publications")
          .doesNotContain("as ride_id");
    }
    assertThat(seen).hasSizeLessThanOrEqualTo(BUSY_LIMIT);
  }

  @Test
  void withFewerThanThreeStepsEveryAreaIsStillRead() throws Exception {
    // Two steps only: every area is read, as before, the rides board included.
    jdbc.update(
        "DELETE FROM event_features WHERE event_id = ? AND feature IN ('rooms', 'rides')",
        w.eventId);
    List<String> shown = shown();
    List<String> all = candidates();
    System.out.println("next-steps shown " + shown + " of " + all);
    assertThat(shown).containsExactlyElementsOf(all.subList(0, Math.min(3, all.size())));
    assertThat(shown).hasSizeLessThan(3);
    List<String> seen = measure();
    assertThat(seen).anyMatch(sql -> sql.contains("ride_boards"));
    assertThat(seen).hasSizeLessThanOrEqualTo(FULL_LIMIT);
  }

  /**
   * Measured on 2026-12-11 (#1168), Spring Session's 3 included. Three steps found by the rooms
   * board: 74 before (every board read), 61 after (the rides board's 13 not made). #1187 adds one:
   * the operator count of the invitation step (with another operator, no invitation is read). 팀
   * (#1273) adds one: the reader's team for the task step, and one more: the request guard's read
   * of the reader's place (미배정 or a team).
   */
  static final int BUSY_LIMIT = 64;

  /**
   * Fewer than three steps: 59 before and after; every area is read. 60 with #1187's count, 61 with
   * the reader's team of #1273, 62 with the guard's read of the reader's place, 63 with the group
   * names of the working copy on the rides board (DEC-168).
   */
  static final int FULL_LIMIT = 63;

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    NextStepsHttpIT.FakeModel fakeNextStepModelForCost() {
      return new NextStepsHttpIT.FakeModel();
    }
  }

  /**
   * Wraps the data source so each statement made on the recording thread is listed (Spring Session
   * cleanup runs on its own thread).
   */
  @TestConfiguration(proxyBeanMethods = false)
  static class Counting {

    @Bean
    static BeanPostProcessor countingNextStepsDataSource() {
      return new BeanPostProcessor() {
        @Override
        public Object postProcessAfterInitialization(Object bean, String beanName) {
          if (bean instanceof DataSource source && !Proxy.isProxyClass(bean.getClass())) {
            return Proxy.newProxyInstance(
                DataSource.class.getClassLoader(),
                new Class<?>[] {DataSource.class},
                (proxy, method, args) -> {
                  Object result = invoke(method, source, args);
                  return "getConnection".equals(method.getName())
                      ? connection((Connection) result)
                      : result;
                });
          }
          return bean;
        }
      };
    }

    private static Connection connection(Connection target) {
      return (Connection)
          Proxy.newProxyInstance(
              Connection.class.getClassLoader(),
              new Class<?>[] {Connection.class},
              (proxy, method, args) -> {
                String name = method.getName();
                if (recording == Thread.currentThread()
                    && (name.equals("prepareStatement")
                        || name.equals("prepareCall")
                        || name.equals("createStatement"))) {
                  STATEMENTS.add(args != null && args.length > 0 ? String.valueOf(args[0]) : name);
                }
                return invoke(method, target, args);
              });
    }

    private static Object invoke(java.lang.reflect.Method method, Object target, Object[] args)
        throws Throwable {
      try {
        return method.invoke(target, args);
      } catch (InvocationTargetException exception) {
        throw exception.getCause();
      }
    }
  }
}
