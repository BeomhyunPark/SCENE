package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code GET /check-in-roster} and {@code GET /check-ins/summary} cost (#1167). Every desk device
 * polls both about every 10 seconds. The roster returns one page, so the rooms and lodging are read
 * for that page's people only, not the whole event. Statements and the rows they return are counted
 * at the JDBC connection like {@code OperatorUpdatesCostIT}, but only on the thread that runs the
 * request: MockMvc serves it on the test thread, and a background statement such as Spring
 * Session's expired-session cleanup is never counted (the flake seen in {@code NoticeCostIT}).
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, CheckInRosterCostIT.Counting.class})
class CheckInRosterCostIT {

  private static final int PEOPLE = 200;
  private static final int PAGE = 50;

  static final List<Read> READS = new CopyOnWriteArrayList<>();
  static volatile Thread recording;

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  /** One statement made while recording and the rows its result sets gave. */
  record Read(String sql, AtomicInteger rows) {}

  @Test
  void rosterPageReadsRoomsForThePageOnly() throws Exception {
    MockMvc mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    UUID spaceId = UUID.randomUUID();
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", "t"))
                    .header("X-XSRF-TOKEN", "t")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + ownerId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, new Cookie("XSRF-TOKEN", "t"))
                    .header("X-XSRF-TOKEN", "t")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
    CheckIns.dayReached(jdbc, eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    List<UUID> people = new ArrayList<>();
    for (int i = 0; i < PEOPLE; i++) {
      people.add(participant(spaceId, eventId, formId, String.format("참가자%03d", i), i));
    }
    for (int i = 0; i < PEOPLE; i += 4) {
      CheckIns.arrive(jdbc, spaceId, eventId, people.get(i));
    }

    String roster = "/api/v1/operator/events/" + eventId + "/check-in-roster";
    String summary = "/api/v1/operator/events/" + eventId + "/check-ins/summary";
    mvc.perform(get(roster).cookie(owner)).andExpect(status().isOk());

    List<Read> page = record(() -> mvc.perform(get(roster).cookie(owner)));
    JsonNode body =
        json.readTree(
            mvc.perform(get(roster).cookie(owner)).andReturn().getResponse().getContentAsString());
    assertThat(body.get("items")).hasSize(PAGE);
    assertThat(body.get("page").get("totalItems").asLong()).isEqualTo(PEOPLE);
    print("check-in roster page", page);

    List<Read> later = record(() -> mvc.perform(get(roster).param("page", "3").cookie(owner)));
    print("check-in roster last page", later);

    List<Read> checkedIn =
        record(() -> mvc.perform(get(roster).param("checkedIn", "true").cookie(owner)));
    print("check-in roster checked in", checkedIn);

    List<Read> filtered =
        record(() -> mvc.perform(get(roster).param("departure", "DUE").cookie(owner)));
    print("check-in roster departure filter", filtered);

    List<Read> counts = record(() -> mvc.perform(get(summary).cookie(owner)));
    print("check-in summary", counts);

    // Rooms and lodging come from one participants read joined to room_assignments, for the page
    // only: at most PAGE rows, never the whole event, and none for an empty page.
    for (List<Read> reads : List.of(page, later, checkedIn, filtered)) {
      List<Read> rooms = reads.stream().filter(r -> r.sql().contains("room_assignments")).toList();
      assertThat(rooms).hasSizeLessThanOrEqualTo(1);
      assertThat(rooms).allSatisfy(r -> assertThat(r.rows().get()).isLessThanOrEqualTo(PAGE));
    }
    assertThat(page).filteredOn(r -> r.sql().contains("room_assignments")).hasSize(1);
    // Measured on 2026-12-11 with 200 people (#1167). The roster page: 16 statements outside Spring
    // Session and 309 rows (was 459, with every room read). The arrival standing still reads the
    // whole event (200 rows) since its filter and counts need everyone. The summary: 12 statements.
    // 팀 (#1273) adds the team guard's one indexed read on routes a team cannot open: 17 and 13.
    // The event's 예배 word (#1346) adds one read by primary key for the arrival slots' labels to
    // both: 18 and 14.
    assertThat(product(page)).hasSizeLessThanOrEqualTo(18);
    assertThat(page.stream().mapToInt(r -> r.rows().get()).sum()).isLessThan(2 * PEOPLE);
    assertThat(product(counts)).hasSizeLessThanOrEqualTo(14);
  }

  private UUID participant(UUID spaceId, UUID eventId, UUID formId, String name, int i) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO participants (
          id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, now(), now())
        """,
        id,
        spaceId,
        eventId,
        name,
        String.format("010-5%03d-%04d", i / 100, i),
        "h".repeat(64),
        String.format("%04d", i));
    jdbc.update(
        """
        INSERT INTO applications (
          id, space_id, event_id, form_id, status, submitted_at, participant_id)
        VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        formId,
        id);
    return id;
  }

  private static List<Read> product(List<Read> reads) {
    return reads.stream()
        .filter(r -> !r.sql().toUpperCase(Locale.ROOT).contains("SPRING_SESSION"))
        // #1406: the per-request 처리 기록 is one write after the response, not part of the roster.
        .filter(r -> !r.sql().contains("personal_data_logs"))
        .toList();
  }

  private static void print(String label, List<Read> reads) {
    int rows = reads.stream().mapToInt(r -> r.rows().get()).sum();
    System.out.println(
        label
            + ": "
            + reads.size()
            + " statements ("
            + product(reads).size()
            + " outside Spring Session), "
            + rows
            + " rows");
    for (Read read : reads) {
      String sql = read.sql().replaceAll("\\s+", " ");
      System.out.println(
          "  " + read.rows().get() + " rows: " + sql.substring(0, Math.min(sql.length(), 140)));
    }
  }

  interface Call {
    void run() throws Exception;
  }

  private static List<Read> record(Call call) throws Exception {
    READS.clear();
    recording = Thread.currentThread();
    try {
      call.run();
    } finally {
      recording = null;
    }
    return List.copyOf(READS);
  }

  /**
   * Wraps the data source so each statement made on the recording thread is listed with the rows
   * its result sets return.
   */
  @TestConfiguration(proxyBeanMethods = false)
  static class Counting {

    @Bean
    static BeanPostProcessor countingDataSource() {
      return new BeanPostProcessor() {
        @Override
        public Object postProcessAfterInitialization(Object bean, String beanName) {
          if (bean instanceof DataSource source && !(Proxy.isProxyClass(bean.getClass()))) {
            return wrap(
                source,
                DataSource.class,
                (method, result, args) ->
                    "getConnection".equals(method.getName())
                        ? connection((Connection) result)
                        : result);
          }
          return bean;
        }
      };
    }

    private static Connection connection(Connection target) {
      return wrap(
          target,
          Connection.class,
          (method, result, args) -> {
            String name = method.getName();
            if (recording == Thread.currentThread()
                && result instanceof Statement statement
                && (name.equals("prepareStatement")
                    || name.equals("prepareCall")
                    || name.equals("createStatement"))) {
              Read read =
                  new Read(
                      args != null && args.length > 0 ? String.valueOf(args[0]) : name,
                      new AtomicInteger());
              READS.add(read);
              return statement(statement, read);
            }
            return result;
          });
    }

    @SuppressWarnings("unchecked")
    private static <T extends Statement> T statement(T target, Read read) {
      Class<?> type =
          target instanceof java.sql.CallableStatement
              ? java.sql.CallableStatement.class
              : target instanceof java.sql.PreparedStatement
                  ? java.sql.PreparedStatement.class
                  : Statement.class;
      return (T)
          wrap(
              target,
              (Class<Statement>) type,
              (method, result, args) -> {
                if (result instanceof ResultSet rows) {
                  return wrap(
                      rows,
                      ResultSet.class,
                      (m, r, a) -> {
                        if ("next".equals(m.getName()) && Boolean.TRUE.equals(r)) {
                          read.rows().incrementAndGet();
                        }
                        return r;
                      });
                }
                return result;
              });
    }

    interface After {
      Object apply(Method method, Object result, Object[] args);
    }

    @SuppressWarnings("unchecked")
    private static <T> T wrap(T target, Class<T> type, After after) {
      InvocationHandler handler =
          (proxy, method, args) -> {
            if (method.getName().equals("unwrap")
                && args != null
                && args[0] instanceof Class<?> wanted
                && wanted.isInstance(target)) {
              return target;
            }
            if (method.getName().equals("isWrapperFor")
                && args != null
                && args[0] instanceof Class<?> wanted
                && wanted.isInstance(target)) {
              return true;
            }
            try {
              return after.apply(method, method.invoke(target, args), args);
            } catch (InvocationTargetException e) {
              throw e.getCause();
            }
          };
      return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, handler);
    }
  }
}
