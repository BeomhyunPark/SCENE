package app.scene.event.ride;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.ProtectedSheets;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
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

/**
 * Vehicles (#961, DEC-118). Each test names the 시험 조건 of api.md "차량" it covers. The form is stored
 * by SQL so each case controls whether TRANSPORT_IN exists. The event runs 2027-01-22 to 01-24.
 * Participants are not checked in: vehicles show before arrival (DEC-118 §9).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class RideHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String MY_RIDES = "/api/v1/participant/rides";
  private static final String TRANSPORT_OPTIONS =
      "{\"options\":[{\"optionId\":\"opt_group\",\"label\":\"단체 이동 차량\",\"hidden\":false},"
          + "{\"optionId\":\"opt_car\",\"label\":\"자차 (직접 운전)\",\"hidden\":false},"
          + "{\"optionId\":\"opt_ride\",\"label\":\"카풀\",\"hidden\":false},"
          + "{\"optionId\":\"opt_public\",\"label\":\"대중교통\",\"hidden\":true}]}";
  private static final String GROUP = "{\"optionId\":\"opt_group\"}";
  private static final String CAR = "{\"optionId\":\"opt_car\"}";
  private static final String RIDE = "{\"optionId\":\"opt_ride\"}";
  private static final String PUBLIC = "{\"optionId\":\"opt_public\"}";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired app.scene.event.erasure.ParticipantErasure erasure;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  /** 시험 조건 1: vehicle fields, rules, order, and delete with history. */
  @Test
  void vehiclesAreCreatedEditedOrderedAndDeleted() throws Exception {
    World w = world();
    w.transport();
    Person rider = w.participant("가", "010-7000-0001", GROUP);
    JsonNode created =
        json.readTree(
            created(
                write(
                    post(ridesPath(w)),
                    w.owner,
                    "{\"name\":\" 1호차 \",\"meetingPoint\":\"교회 앞\",\"departureDay\":1,"
                        + "\"departureTime\":\"07:30\",\"capacity\":45,"
                        + "\"driverNote\":\"기사 010-0000-0000\"}")));
    assertThat(created.propertyNames()).containsExactly("ride", "boardVersion");
    JsonNode ride = created.get("ride");
    assertThat(ride.propertyNames())
        .containsExactly(
            "rideId",
            "leg",
            "kind",
            "name",
            "meetingPoint",
            "departureDay",
            "departureTime",
            "arrivalPoint",
            "arrivalDay",
            "arrivalTime",
            "capacity",
            "driverNote",
            "sortOrder",
            "version",
            "carpool",
            "memberCount",
            "warnings",
            "leadParticipantId");
    assertThat(ride.get("name").asString()).isEqualTo("1호차");
    assertThat(ride.get("leg").asString()).isEqualTo("OUTBOUND");
    assertThat(ride.get("kind").asString()).isEqualTo("VEHICLE");
    assertThat(ride.get("departureTime").asString()).isEqualTo("07:30");
    String r1 = ride.get("rideId").asString();
    String r2 = createRide(w, "2호차");

    problem(write(post(ridesPath(w)), w.owner, "{\"name\":\" \"}"), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("name"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"A\",\"departureTime\":\"7:30\"}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("departureTime"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"A\",\"departureDay\":4}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("departureDay"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"A\",\"capacity\":101}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("capacity"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"A\",\"leg\":\"BACK\"}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("leg"));
    problem(write(post(ridesPath(w)), w.owner, "{\"name\":\"1호차\"}"), 409, "CONFLICT");

    JsonNode edited =
        json.readTree(
            ok(
                write(
                    patch(ridesPath(w) + "/" + r1),
                    w.owner,
                    "{\"departureTime\":null,\"meetingPoint\":\"정문\",\"expectedVersion\":0}")));
    assertThat(edited.get("ride").get("departureTime").isNull()).isTrue();
    assertThat(edited.get("ride").get("meetingPoint").asString()).isEqualTo("정문");
    assertThat(edited.get("ride").get("capacity").asInt()).isEqualTo(45);
    assertThat(edited.get("ride").get("version").asInt()).isEqualTo(1);
    problem(
            write(
                patch(ridesPath(w) + "/" + r1), w.owner, "{\"capacity\":3,\"expectedVersion\":0}"),
            409,
            "CONCURRENT_MODIFICATION")
        .andExpect(jsonPath("$.version").value(1));

    ok(write(put(ridesPath(w) + "/order"), w.owner, ids("rideIds", r2, r1)));
    assertThat(board(w).get("rides").get(0).get("rideId").asString()).isEqualTo(r2);
    problem(write(put(ridesPath(w) + "/order"), w.owner, ids("rideIds", r2)), 409, "CONFLICT");

    assign(w, change(rider.id, null, r1));
    JsonNode deleted =
        json.readTree(
            ok(write(delete(ridesPath(w) + "/" + r1 + "?expectedVersion=1"), w.owner, null)));
    assertThat(deleted.get("unassignedCount").asInt()).isEqualTo(1);
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignment_logs WHERE event_id = ? AND cause = 'RIDE_DELETED'",
                w.eventId))
        .isEqualTo(1);
    assertThat(person(board(w), rider).get("rideId").isNull()).isTrue();
  }

  /**
   * DEC-168: the board gives the shown GENDER answer, and the group working copy's groups only to a
   * reader with GROUP_WRITE.
   */
  @Test
  void boardGivesGenderAndDraftGroups() throws Exception {
    World w = world();
    w.transport();
    Person man = w.participant("가남", "010-7150-0001", GROUP);
    Person hidden = w.participant("나숨김", "010-7150-0002", GROUP);
    Person none = w.participant("다없음", "010-7150-0003", GROUP);
    UUID gender = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO fields (
          id, space_id, event_id, form_id, kind, label, position, answer_type, required,
          config, preset_key, preset_state)
        VALUES (?, ?, ?, ?, 'CUSTOM', '성별',
          (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?),
          'SINGLE_CHOICE', false, ?::jsonb, 'GENDER', '{"active": true}'::jsonb)
        """,
        gender,
        w.spaceId,
        w.eventId,
        w.formId,
        w.formId,
        "{\"options\":[{\"optionId\":\"opt_male\",\"label\":\"남성\"},"
            + "{\"optionId\":\"opt_female\",\"label\":\"여성\",\"hidden\":true}]}");
    for (var answer : Map.of(man, "opt_male", hidden, "opt_female").entrySet()) {
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          w.spaceId,
          w.eventId,
          w.applications.get(answer.getKey().id),
          gender,
          "{\"optionId\":\"" + answer.getValue() + "\"}");
    }
    UUID groupId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO groups (
          id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, '1조', 0, 0, ?, now(), now())
        """,
        groupId,
        w.spaceId,
        w.eventId,
        w.ownerId);
    jdbc.update(
        """
        INSERT INTO group_assignments (
          space_id, event_id, participant_id, group_id, leader, position, updated_by, updated_at)
        VALUES (?, ?, ?, ?, false, 0, ?, now())
        """,
        w.spaceId,
        w.eventId,
        man.id,
        groupId,
        w.ownerId);

    JsonNode board = board(w);
    assertThat(person(board, man).get("gender").toString())
        .isEqualTo("{\"optionId\":\"opt_male\",\"label\":\"남성\"}");
    assertThat(person(board, hidden).get("gender").isNull()).isTrue();
    assertThat(person(board, none).get("gender").isNull()).isTrue();
    assertThat(names(board.get("draftGroups"))).containsExactly("1조");
    assertThat(person(board, man).get("draftGroupId").asString()).isEqualTo(groupId.toString());
    assertThat(board.get("groups")).isEmpty();

    UUID driver = w.operator("차량 담당", "STAFF");
    jdbc.update(
        "INSERT INTO event_user_permissions"
            + " (space_id, event_id, user_id, permission, effect, granted_by, granted_at)"
            + " VALUES (?, ?, ?, 'RIDE_WRITE', 'GRANT', ?, now())",
        w.spaceId,
        w.eventId,
        driver,
        w.ownerId);
    JsonNode seen = json.readTree(ok(get(eventPath(w) + "/ride-board").cookie(login(driver))));
    assertThat(seen.get("draftGroups")).isEmpty();
    assertThat(person(seen, man).get("draftGroupId").isNull()).isTrue();
    assertThat(person(seen, man).get("gender").isNull()).isFalse();
  }

  /**
   * 시험 조건 2, 3, 4: "차량 필요" is opt_group (a hidden option reads as no answer), unassigned counts
   * only those people, anyone active can ride, a stale fromRideId stores nothing, and a ride takes
   * no one past its capacity (DEC-166).
   */
  @Test
  void wantsRideCountsAndAssignmentRules() throws Exception {
    World w = world();
    w.transport();
    Person bus = w.participant("가버스", "010-7100-0001", GROUP);
    Person car = w.participant("나자차", "010-7100-0002", CAR);
    Person gone = w.participant("다숨김", "010-7100-0003", PUBLIC);
    JsonNode board = board(w);
    assertThat(board.get("transportAsked").asBoolean()).isTrue();
    assertThat(person(board, bus).get("wantsRide").asBoolean()).isTrue();
    assertThat(person(board, bus).get("transport").toString())
        .isEqualTo("{\"optionId\":\"opt_group\",\"label\":\"단체 이동 차량\"}");
    assertThat(person(board, car).get("wantsRide").asBoolean()).isFalse();
    assertThat(person(board, gone).get("transport").isNull()).isTrue();
    assertThat(person(board, gone).get("wantsRide").asBoolean()).isFalse();
    assertThat(board.get("publication").get("eligibleCount").asLong()).isEqualTo(1);
    assertThat(board.get("publication").get("unassignedCount").asLong()).isEqualTo(1);
    assertThat(board.get("days")).hasSize(3);

    String r1 = createRide(w, "1호차", 1);
    // One seat, two people: neither is stored.
    problem(
            write(
                post(assignPath(w)),
                w.owner,
                "{\"changes\":["
                    + change(bus.id, null, r1)
                    + ","
                    + change(car.id, null, r1)
                    + "]}"),
            409,
            "CONFLICT")
        .andExpect(jsonPath("$.reason").value("OVER_CAPACITY"))
        .andExpect(jsonPath("$.rideId").value(r1))
        .andExpect(jsonPath("$.capacity").value(1))
        .andExpect(jsonPath("$.memberCount").value(0));
    assertThat(person(board(w), bus).get("rideId").isNull()).isTrue();
    // The last seat, then one more; a swap in one request keeps the count and is stored.
    assign(w, change(bus.id, null, r1));
    problem(
        write(post(assignPath(w)), w.owner, "{\"changes\":[" + change(car.id, null, r1) + "]}"),
        409,
        "CONFLICT");
    assign(w, change(bus.id, r1, null), change(car.id, null, r1));
    assertThat(person(board(w), car).get("rideId").asString()).isEqualTo(r1);
    assign(w, change(car.id, r1, null));

    // Lowering the capacity under the people already in stays a warning.
    ok(write(patch(ridesPath(w) + "/" + r1), w.owner, "{\"capacity\":2,\"expectedVersion\":0}"));
    JsonNode assigned = assign(w, change(bus.id, null, r1), change(car.id, null, r1));
    assertThat(assigned.get("changed").asInt()).isEqualTo(2);
    assertThat(assigned.get("rides").get(0).get("memberCount").asLong()).isEqualTo(2);
    JsonNode state =
        json.readTree(
                ok(
                    write(
                        patch(ridesPath(w) + "/" + r1),
                        w.owner,
                        "{\"capacity\":1,\"expectedVersion\":1}")))
            .get("ride");
    assertThat(state.get("memberCount").asLong()).isEqualTo(2);
    assertThat(state.get("warnings").toString())
        .isEqualTo("[{\"code\":\"OVER_CAPACITY\",\"count\":2,\"capacity\":1}]");
    board = board(w);
    assertThat(board.get("publication").get("unassignedCount").asLong()).isZero();
    assertThat(board.get("publication").get("assignedCount").asLong()).isEqualTo(2);

    // Same destination again is applied; a stale fromRideId stores nothing.
    assertThat(assign(w, change(bus.id, null, r1)).get("alreadyApplied").asInt()).isEqualTo(1);
    String r2 = createRide(w, "2호차", null);
    long before = board(w).get("boardVersion").asLong();
    problem(
            write(
                post(assignPath(w)),
                w.owner,
                "{\"changes\":[" + change(car.id, r1, r2) + "," + change(gone.id, r1, r2) + "]}"),
            409,
            "CONCURRENT_MODIFICATION")
        .andExpect(jsonPath("$.conflicts[0].participantId").value(gone.id.toString()));
    assertThat(board(w).get("boardVersion").asLong()).isEqualTo(before);
    assertThat(person(board(w), car).get("rideId").asString()).isEqualTo(r1);

    // No TRANSPORT_IN question: everyone wants a ride.
    World plain = world();
    Person anyone = plain.participant("라", "010-7100-0004", null);
    JsonNode open = board(plain);
    assertThat(open.get("transportAsked").asBoolean()).isFalse();
    assertThat(person(open, anyone).get("wantsRide").asBoolean()).isTrue();
    assertThat(open.get("publication").get("unassignedCount").asLong()).isEqualTo(1);
  }

  /**
   * 시험 조건 5, 6, 7: unassigned riders need confirmation, the same content is ALREADY_PUBLISHED,
   * publication raises updates.rides and features.rides, notifies without check-in, and the
   * participant sees their vehicle without the driver note.
   */
  @Test
  void publicationShowsTheVehicleBeforeCheckIn() throws Exception {
    World w = world();
    w.transport();
    Person bus = w.participant("가버스", "010-7200-0001", GROUP);
    Person late = w.participant("나늦음", "010-7200-0002", GROUP);
    Person car = w.participant("다자차", "010-7200-0003", CAR);
    JsonNode home = json.readTree(ok(get("/api/v1/participant/home").cookie(bus.session)));
    // DEC-118 §15: no publication, no rides key at all.
    assertThat(home.get("features").has("rides")).isFalse();
    long updates = updatesRides(bus);
    assertThat(myRides(bus).get("status").asString()).isEqualTo("NOT_PUBLISHED");

    String r1 =
        json.readTree(
                created(
                    write(
                        post(ridesPath(w)),
                        w.owner,
                        "{\"name\":\"1호차\",\"meetingPoint\":\"교회 앞\",\"departureDay\":1,"
                            + "\"departureTime\":\"07:30\",\"driverNote\":\"기사 비밀\"}")))
            .get("ride")
            .get("rideId")
            .asString();
    assign(w, change(bus.id, null, r1));

    problem(publishRequest(w, false, true), 409, "CONFIRMATION_REQUIRED")
        .andExpect(jsonPath("$.unassignedCount").value(1));
    JsonNode published = json.readTree(ok(publishRequest(w, true, true)));
    assertThat(published.get("result").asString()).isEqualTo("PUBLISHED");
    assertThat(published.get("notifiedCount").asLong()).isEqualTo(1);
    assertThat(updatesRides(bus)).isEqualTo(updates + 1);
    home = json.readTree(ok(get("/api/v1/participant/home").cookie(bus.session)));
    assertThat(home.get("features").get("rides").asBoolean()).isTrue();

    String mine = ok(get(MY_RIDES).cookie(bus.session));
    assertThat(mine).doesNotContain("기사 비밀").doesNotContain(bus.id.toString());
    JsonNode body = json.readTree(mine);
    assertThat(body.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(body.get("myRide").toString())
        .isEqualTo(
            "{\"name\":\"1호차\",\"meetingPoint\":\"교회 앞\",\"departureDay\":1,"
                + "\"departureDate\":\"2027-01-22\",\"departureTime\":\"07:30\","
                + "\"leg\":\"OUTBOUND\",\"kind\":\"VEHICLE\",\"arrivalPoint\":null,"
                + "\"arrivalDay\":null,\"arrivalDate\":null,\"arrivalTime\":null,"
                + "\"headcount\":null}");
    assertThat(body.get("myRides")).hasSize(1);
    assertThat(myRides(late).get("status").asString()).isEqualTo("UNASSIGNED");
    assertThat(myRides(car).get("myRide").isNull()).isTrue();
    assertThat(notificationsOf(bus))
        .containsExactly("차량이 정해졌어요|1호차 · 교회 앞 · 1월 22일 (금) 07:30|" + r1);
    assertThat(notificationsOf(late)).isEmpty();
    assertThat(auditCount(w, "RIDES_PUBLISHED")).isEqualTo(1);

    JsonNode again = json.readTree(ok(publishRequest(w, true, true)));
    assertThat(again.get("result").asString()).isEqualTo("ALREADY_PUBLISHED");
    assertThat(updatesRides(bus)).isEqualTo(updates + 1);

    // A later publication tells only people whose vehicle or its shown values changed.
    ok(
        write(
            patch(ridesPath(w) + "/" + r1),
            w.owner,
            "{\"meetingPoint\":\"정문\",\"expectedVersion\":0}"));
    assign(w, change(late.id, null, r1));
    json.readTree(ok(publishRequest(w, false, true)));
    // An unread notification of the same target is merged into one row (DEC-080 §7.3).
    assertThat(notificationsOf(bus))
        .containsExactly("차량 정보가 바뀌었어요|1호차 · 정문 · 1월 22일 (금) 07:30|" + r1);
    assertThat(notificationsOf(late))
        .containsExactly("차량이 바뀌었어요|1호차 · 정문 · 1월 22일 (금) 07:30|" + r1);
    assertThat(notificationsOf(car)).isEmpty();
  }

  /** 시험 조건 8: no RIDE_WRITE, no write; the board needs it too. */
  @Test
  void writesNeedRideWrite() throws Exception {
    World w = world();
    UUID staffId = w.operator("Staff", "STAFF");
    Cookie staff = login(staffId);
    problem(write(post(ridesPath(w)), staff, "{\"name\":\"1호차\"}"), 403, "FORBIDDEN");
    problem(write(get(eventPath(w) + "/ride-board"), staff, null), 403, "FORBIDDEN");
    jdbc.update(
        "INSERT INTO event_user_permissions"
            + " (space_id, event_id, user_id, permission, effect, granted_by, granted_at)"
            + " VALUES (?, ?, ?, 'RIDE_WRITE', 'GRANT', ?, now())",
        w.spaceId,
        w.eventId,
        staffId,
        w.ownerId);
    created(write(post(ridesPath(w)), staff, "{\"name\":\"1호차\"}"));
    lifecycle(w.eventId, "ENDED");
    problem(write(post(ridesPath(w)), w.owner, "{\"name\":\"2호차\"}"), 409, "EVENT_ENDED");
  }

  /**
   * 시험 조건 11 (DEC-169): an edit to 자차 takes the person out of the vehicle; someone who already
   * drove and was seated on purpose stays, and so does an edit to 카풀.
   */
  @Test
  void changingToOwnCarLeavesTheVehicle() throws Exception {
    World w = world();
    w.nameField = w.system("NAME", "이름", 0);
    w.phoneField = w.system("PHONE", "전화번호", 1);
    w.transport();
    Person own = w.participant("가본인", "010-7500-0001", GROUP);
    Person byOperator = w.participant("나운영", "010-7500-0002", GROUP);
    Person driver = w.participant("다자차", "010-7500-0003", CAR);
    Person stays = w.participant("라카풀", "010-7500-0004", GROUP);
    String r1 = createRide(w, "1호차", null);
    assign(
        w,
        change(own.id, null, r1),
        change(byOperator.id, null, r1),
        change(driver.id, null, r1),
        change(stays.id, null, r1));
    String flight =
        json.readTree(
                created(
                    write(
                        post(ridesPath(w)),
                        w.owner,
                        "{\"kind\":\"FLIGHT\",\"leg\":\"OUTBOUND\",\"name\":\"KE689\"}")))
            .get("ride")
            .get("rideId")
            .asString();
    assignIn(w, "OUTBOUND", "FLIGHT", change(own.id, null, flight));
    json.readTree(ok(publishRequest(w, true, false)));
    long version = board(w).get("boardVersion").asLong();

    ok(
        write(
            put("/api/v1/participant/application"),
            own.session,
            edit(w, "가본인", "010-7500-0001", CAR)));
    JsonNode board = board(w);
    assertThat(person(board, own).get("rideId").isNull()).isTrue();
    assertThat(board.get("boardVersion").asLong()).isEqualTo(version + 1);
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignments WHERE participant_id = ? AND kind = 'FLIGHT'",
                own.id))
        .isEqualTo(1);
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignment_logs WHERE participant_id = ?"
                    + " AND cause = 'ANSWER_CHANGED' AND actor_user_id IS NULL",
                own.id))
        .isEqualTo(1);
    // What participants see waits for the next publication, as with every change on the board.
    assertThat(myRides(own).get("myRide").get("name").asString()).isEqualTo("1호차");

    revise(w, byOperator, "나운영", "010-7500-0002", CAR);
    assertThat(person(board(w), byOperator).get("rideId").isNull()).isTrue();
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignment_logs WHERE participant_id = ?"
                    + " AND cause = 'ANSWER_CHANGED' AND actor_user_id = ?",
                byOperator.id,
                w.ownerId))
        .isEqualTo(1);

    revise(w, driver, "다자차둘", "010-7500-0003", CAR);
    revise(w, stays, "라카풀", "010-7500-0004", RIDE);
    board = board(w);
    assertThat(person(board, driver).get("rideId").asString()).isEqualTo(r1);
    assertThat(person(board, stays).get("rideId").asString()).isEqualTo(r1);
  }

  /**
   * DEC-170: a driver who offers seats is a car on the board with the area, note and seats from the
   * answers; 카풀 people need a ride and show where they want to be picked up; the car takes no one
   * past its seats and leaves the board, with its riders unassigned, when the driver stops
   * offering.
   */
  @Test
  void carpoolRidersGoInTheCarOfADriverWhoOffersSeats() throws Exception {
    World w = world();
    w.transport();
    Person driver = w.participant("가운전", "010-7170-0001", CAR);
    Person alone = w.participant("나혼자", "010-7170-0002", CAR);
    Person rider = w.participant("다카풀", "010-7170-0003", RIDE);
    Person other = w.participant("라카풀", "010-7170-0004", RIDE);
    UUID offer = w.preset("CARPOOL_OFFER", "YES_NO", "{\"style\":\"YES_NO\"}");
    UUID seats = w.preset("CARPOOL_SEATS", "NUMBER", "{\"min\":1,\"max\":10}");
    UUID area = w.preset("CARPOOL_AREA", "SHORT_TEXT", "{\"maxLength\":100}");
    UUID pickup = w.preset("CARPOOL_PICKUP", "SHORT_TEXT", "{\"maxLength\":100}");
    w.answer(driver, offer, "{\"value\":true}");
    w.answer(driver, seats, "{\"number\":1}");
    w.answer(driver, area, "{\"text\":\"합정동\"}");
    w.answer(alone, offer, "{\"value\":false}");
    w.answer(rider, pickup, "{\"text\":\" 망원동 \"}");

    String bus = createRide(w, "1호차");
    String car = driver.id.toString();
    JsonNode board = board(w);
    assertThat(names(board.get("rides"))).containsExactly("1호차", "가운전 차");
    JsonNode shown = board.get("rides").get(1);
    assertThat(shown.get("rideId").asString()).isEqualTo(car);
    assertThat(shown.get("carpool").asBoolean()).isTrue();
    assertThat(shown.get("meetingPoint").asString()).isEqualTo("합정동");
    assertThat(shown.get("capacity").asInt()).isEqualTo(1);
    assertThat(person(board, rider).get("wantsCarpool").asBoolean()).isTrue();
    assertThat(person(board, rider).get("carpoolArea").asString()).isEqualTo("망원동");
    assertThat(person(board, other).get("carpoolArea").isNull()).isTrue();
    assertThat(board.get("publication").get("unassignedCount").asLong()).isEqualTo(2);

    // The car is not the operators' to edit, delete or order, and its driver is not a passenger.
    problem(
        write(patch(ridesPath(w) + "/" + car), w.owner, "{\"capacity\":3,\"expectedVersion\":0}"),
        404,
        "RESOURCE_NOT_FOUND");
    problem(
        write(delete(ridesPath(w) + "/" + car + "?expectedVersion=0"), w.owner, null),
        404,
        "RESOURCE_NOT_FOUND");
    ok(write(put(ridesPath(w) + "/order"), w.owner, ids("rideIds", bus)));
    problem(
        write(post(assignPath(w)), w.owner, "{\"changes\":[" + change(driver.id, null, car) + "]}"),
        400,
        "VALIDATION_FAILED");

    assign(w, change(rider.id, null, car));
    problem(
            write(
                post(assignPath(w)),
                w.owner,
                "{\"changes\":[" + change(other.id, null, car) + "]}"),
            409,
            "CONFLICT")
        .andExpect(jsonPath("$.reason").value("OVER_CAPACITY"));
    assertThat(board(w).get("rides").get(1).get("memberCount").asLong()).isEqualTo(1);

    // Participants see whose car it is; what is stored names no one.
    long version = board(w).get("boardVersion").asLong();
    ok(
        write(
            post(ridesPath(w) + "/publish"),
            w.owner,
            "{\"expectedBoardVersion\":" + version + ",\"confirmUnassigned\":true}"));
    mvc.perform(get(MY_RIDES).cookie(rider.session))
        .andExpect(jsonPath("$.myRide.name").value("가운전 차"))
        .andExpect(jsonPath("$.myRide.meetingPoint").value("합정동"));
    assertThat(board(w).get("publication").get("hasUnpublishedChanges").asBoolean()).isFalse();
    assertThat(
            count(
                "SELECT (SELECT count(*) FROM ride_publications WHERE event_id = ?"
                    + " AND snapshot::text LIKE '%가운전%')"
                    + " + (SELECT count(*) FROM rides WHERE event_id = ? AND name LIKE '%가운전%')"
                    + " + (SELECT count(*) FROM notifications WHERE event_id = ?"
                    + " AND title || coalesce(body, '') LIKE '%가운전%')",
                w.eventId, w.eventId, w.eventId))
        .isZero();

    jdbc.update(
        "UPDATE answers SET value = '{\"value\":false}'::jsonb WHERE field_id = ? AND application_id = ?",
        offer,
        w.applications.get(driver.id));
    board = board(w);
    assertThat(names(board.get("rides"))).containsExactly("1호차");
    assertThat(person(board, rider).get("rideId").isNull()).isTrue();
    assertThat(board.get("publication").get("unassignedCount").asLong()).isEqualTo(2);
    assertThat(board.get("publication").get("hasUnpublishedChanges").asBoolean()).isTrue();
    assign(w, change(rider.id, null, bus));
    assertThat(person(board(w), rider).get("rideId").asString()).isEqualTo(bus);

    // Deleting the driver takes their car with them, even with someone in it.
    jdbc.update(
        "UPDATE answers SET value = '{\"value\":true}'::jsonb WHERE field_id = ? AND application_id = ?",
        offer,
        w.applications.get(driver.id));
    assign(w, change(rider.id, bus, car));
    erasure.delete(w.ownerId, w.eventId, driver.id);
    assertThat(names(board(w).get("rides"))).containsExactly("1호차");
    assertThat(person(board(w), rider).get("rideId").isNull()).isTrue();
  }

  private void revise(World w, Person person, String name, String phone, String transport)
      throws Exception {
    ok(
        write(
            put(eventPath(w) + "/applications/" + w.applications.get(person.id) + "/answers"),
            w.owner,
            edit(w, name, phone, transport)));
  }

  /** An edit body with every question of the form. */
  private String edit(World w, String name, String phone, String transport) {
    return "{\"expectedRevision\":1,\"answers\":["
        + "{\"fieldId\":\""
        + w.nameField
        + "\",\"text\":\""
        + name
        + "\"},{\"fieldId\":\""
        + w.phoneField
        + "\",\"text\":\""
        + phone
        + "\"},{\"fieldId\":\""
        + w.transportField
        + "\",\"value\":"
        + transport
        + "}]}";
  }

  /** 시험 조건 9: a withdraw takes the vehicle out; the table and the CSV read the publication. */
  @Test
  void withdrawAndTheTableFollowThePublication() throws Exception {
    World w = world();
    w.transport();
    Person bus = w.participant("가버스", "010-7300-0001", GROUP);
    Person other = w.participant("나버스", "010-7300-0002", GROUP);
    String r1 = createRide(w, "1호차", null);
    assign(w, change(bus.id, null, r1), change(other.id, null, r1));

    JsonNode table = json.readTree(ok(get(eventPath(w) + "/applications/table").cookie(w.owner)));
    assertThat(table.get("ridePublishedAt").isNull()).isTrue();
    // DEC-118 §15: no publication, no 차량 column in the CSV.
    assertThat(csv(w).split("\r?\n")[0]).endsWith(",방");
    assertThat(table.get("rows").get(0).get("ride").isNull()).isTrue();

    json.readTree(ok(publishRequest(w, true, false)));
    table = json.readTree(ok(get(eventPath(w) + "/applications/table").cookie(w.owner)));
    assertThat(table.get("ridePublishedAt").isNull()).isFalse();
    assertThat(table.get("rows").get(0).get("ride").get("name").asString()).isEqualTo("1호차");
    String[] lines = csv(w).split("\r?\n");
    assertThat(lines[0]).endsWith(",방,차량");
    assertThat(lines[1]).endsWith(",1호차");

    long updates = updatesRides(other);
    ok(
        write(
            post(eventPath(w) + "/applications/" + w.applications.get(bus.id) + "/withdraw"),
            w.owner,
            "{\"reason\":\"취소\"}"));
    assertThat(count("SELECT count(*) FROM ride_assignments WHERE participant_id = ?", bus.id))
        .isZero();
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignment_logs WHERE participant_id = ? AND cause = 'WITHDRAWN'",
                bus.id))
        .isEqualTo(1);
    assertThat(updatesRides(other)).isEqualTo(updates + 1);
  }

  /**
   * 시험 조건 10 (DEC-134): flights are rides of kind FLIGHT in their own lanes. One person takes the
   * bus to the airport and both flights; the board, the counts, the publication, the participant
   * view, the notification, the table and a withdraw all follow the lanes.
   */
  @Test
  void flightsAreAssignedPerLaneLikeVehicles() throws Exception {
    World w = world();
    Person both = w.participant("가모두", "010-7400-0001", null);
    Person flyer = w.participant("나비행", "010-7400-0002", null);

    JsonNode out =
        json.readTree(
                created(
                    write(
                        post(ridesPath(w)),
                        w.owner,
                        "{\"kind\":\"FLIGHT\",\"leg\":\"OUTBOUND\",\"name\":\"KE689\","
                            + "\"meetingPoint\":\"ICN\",\"departureDay\":1,"
                            + "\"departureTime\":\"10:30\",\"arrivalPoint\":\"PNH\","
                            + "\"arrivalDay\":1,\"arrivalTime\":\"13:20\",\"capacity\":300}")))
            .get("ride");
    assertThat(out.get("kind").asString()).isEqualTo("FLIGHT");
    assertThat(out.get("arrivalPoint").asString()).isEqualTo("PNH");
    assertThat(out.get("arrivalTime").asString()).isEqualTo("13:20");
    assertThat(out.get("capacity").asInt()).isEqualTo(300);
    String outbound = out.get("rideId").asString();
    String back =
        json.readTree(
                created(
                    write(
                        post(ridesPath(w)),
                        w.owner,
                        "{\"kind\":\"FLIGHT\",\"leg\":\"RETURN\",\"name\":\"KE690\","
                            + "\"meetingPoint\":\"PNH\",\"departureDay\":3,"
                            + "\"departureTime\":\"23:40\",\"arrivalPoint\":\"ICN\","
                            + "\"arrivalDay\":4,\"arrivalTime\":\"07:00\"}")))
            .get("ride")
            .get("rideId")
            .asString();
    String bus = createRide(w, "1호차");

    // A vehicle keeps 1–100 seats and has no arrival; a flight cannot become another lane.
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"2호차\",\"capacity\":300}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("capacity"));
    problem(
            write(
                post(ridesPath(w)),
                w.owner,
                "{\"kind\":\"FLIGHT\",\"name\":\"KE2\",\"arrivalDay\":5}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("arrivalDay"));
    problem(
            write(
                post(ridesPath(w)),
                w.owner,
                "{\"kind\":\"FLIGHT\",\"name\":\"KE2\",\"departureDay\":4}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("departureDay"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"2호차\",\"arrivalPoint\":\"X\"}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("arrivalPoint"));
    problem(
            write(
                post(ridesPath(w)),
                w.owner,
                "{\"kind\":\"FLIGHT\",\"name\":\"KE1\",\"capacity\":501}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("capacity"));
    problem(
            write(post(ridesPath(w)), w.owner, "{\"name\":\"A\",\"kind\":\"SHIP\"}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("kind"));
    problem(
            write(
                patch(ridesPath(w) + "/" + outbound),
                w.owner,
                "{\"kind\":\"VEHICLE\",\"expectedVersion\":0}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("kind"));
    problem(
            write(
                patch(ridesPath(w) + "/" + bus),
                w.owner,
                "{\"capacity\":101,\"expectedVersion\":0}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("capacity"));

    // Assignments name the lane; a flight is not on the default (bus) lane.
    problem(
        write(
            post(assignPath(w)),
            w.owner,
            "{\"changes\":[" + change(both.id, null, outbound) + "]}"),
        404,
        "RESOURCE_NOT_FOUND");
    assign(w, change(both.id, null, bus));
    assignIn(
        w, "OUTBOUND", "FLIGHT", change(both.id, null, outbound), change(flyer.id, null, outbound));
    assignIn(w, "RETURN", "FLIGHT", change(both.id, null, back));
    assertThat(count("SELECT count(*) FROM ride_assignments WHERE participant_id = ?", both.id))
        .isEqualTo(3);

    JsonNode board = board(w);
    assertThat(board.get("leg").asString()).isEqualTo("OUTBOUND");
    assertThat(board.get("kind").asString()).isEqualTo("VEHICLE");
    assertThat(names(board.get("rides"))).containsExactly("1호차");
    assertThat(person(board, flyer).get("rideId").isNull()).isTrue();
    List<String> lanes = new ArrayList<>();
    board
        .get("lanes")
        .forEach(
            lane ->
                lanes.add(
                    lane.get("leg").asString()
                        + "/"
                        + lane.get("kind").asString()
                        + " "
                        + lane.get("rideCount").asInt()
                        + " "
                        + lane.get("assignedCount").asLong()
                        + "/"
                        + lane.get("eligibleCount").asLong()));
    assertThat(lanes)
        .containsExactly("OUTBOUND/VEHICLE 1 1/2", "OUTBOUND/FLIGHT 1 2/2", "RETURN/FLIGHT 1 1/2");
    assertThat(board.get("publication").get("unassignedCount").asLong()).isEqualTo(2);
    JsonNode flights =
        json.readTree(
            ok(get(eventPath(w) + "/ride-board?leg=OUTBOUND&kind=FLIGHT").cookie(w.owner)));
    assertThat(names(flights.get("rides"))).containsExactly("KE689");
    assertThat(flights.get("rides").get(0).get("memberCount").asLong()).isEqualTo(2);
    assertThat(person(flights, flyer).get("rideId").asString()).isEqualTo(outbound);
    problem(
        write(get(eventPath(w) + "/ride-board?kind=BOAT"), w.owner, null),
        400,
        "VALIDATION_FAILED");

    problem(publishRequest(w, false, true), 409, "CONFIRMATION_REQUIRED")
        .andExpect(jsonPath("$.unassignedCount").value(2));
    JsonNode published = json.readTree(ok(publishRequest(w, true, true)));
    assertThat(published.get("assignedCount").asLong()).isEqualTo(4);

    JsonNode mine = myRides(both);
    assertThat(mine.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(names(mine.get("myRides"))).containsExactly("1호차", "KE689", "KE690");
    assertThat(mine.get("myRide").get("name").asString()).isEqualTo("1호차");
    JsonNode flight = mine.get("myRides").get(1);
    assertThat(flight.get("kind").asString()).isEqualTo("FLIGHT");
    assertThat(flight.get("leg").asString()).isEqualTo("OUTBOUND");
    assertThat(flight.get("meetingPoint").asString()).isEqualTo("ICN");
    assertThat(flight.get("departureDate").asString()).isEqualTo("2027-01-22");
    assertThat(flight.get("arrivalPoint").asString()).isEqualTo("PNH");
    assertThat(flight.get("arrivalDate").asString()).isEqualTo("2027-01-22");
    assertThat(flight.get("arrivalTime").asString()).isEqualTo("13:20");
    assertThat(mine.toString()).doesNotContain("\"capacity\"");
    // A night flight home lands the day after the 3-day event (차량-기타 12-17).
    JsonNode home = mine.get("myRides").get(2);
    assertThat(home.get("departureDate").asString()).isEqualTo("2027-01-24");
    assertThat(home.get("arrivalDate").asString()).isEqualTo("2027-01-25");
    assertThat(names(myRides(flyer).get("myRides"))).containsExactly("KE689");

    assertThat(notificationsOf(both)).containsExactly("차량·항공편이 정해졌어요|홈에서 확인해 주세요|null");
    assertThat(notificationsOf(flyer))
        .containsExactly("항공편이 정해졌어요|KE689 · ICN → PNH · 1월 22일 (금) 10:30 · 도착 13:20|" + outbound);

    // Another arrival time is another shown value: only that flight's people hear of it.
    ok(
        write(
            patch(ridesPath(w) + "/" + back),
            w.owner,
            "{\"arrivalTime\":\"07:30\",\"expectedVersion\":0}"));
    json.readTree(ok(publishRequest(w, true, true)));
    assertThat(notificationsOf(both))
        .containsExactly(
            "차량·항공편이 정해졌어요|홈에서 확인해 주세요|null",
            "항공편 정보가 바뀌었어요|KE690 · PNH → ICN · 1월 24일 (일) 23:40 · 도착 1월 25일 (월) 07:30|" + back);
    assertThat(notificationsOf(flyer)).hasSize(1);

    JsonNode table = json.readTree(ok(get(eventPath(w) + "/applications/table").cookie(w.owner)));
    JsonNode row = null;
    for (JsonNode item : table.get("rows")) {
      if (item.get("applicationId").asString().equals(w.applications.get(both.id).toString())) {
        row = item;
      }
    }
    assertThat(row).isNotNull();
    assertThat(row.get("ride").get("name").asString()).isEqualTo("1호차 · KE689 · KE690");
    assertThat(row.get("ride").get("segments")).hasSize(3);

    ok(
        write(
            post(eventPath(w) + "/applications/" + w.applications.get(both.id) + "/withdraw"),
            w.owner,
            "{\"reason\":\"취소\"}"));
    assertThat(count("SELECT count(*) FROM ride_assignments WHERE participant_id = ?", both.id))
        .isZero();
    assertThat(
            count(
                "SELECT count(*) FROM ride_assignment_logs WHERE participant_id = ?"
                    + " AND cause = 'WITHDRAWN' AND kind = 'FLIGHT'",
                both.id))
        .isEqualTo(2);
  }

  private JsonNode assignIn(World w, String leg, String kind, String... changes) throws Exception {
    return json.readTree(
        ok(
            write(
                post(assignPath(w)),
                w.owner,
                "{\"leg\":\""
                    + leg
                    + "\",\"kind\":\""
                    + kind
                    + "\",\"changes\":["
                    + String.join(",", changes)
                    + "]}")));
  }

  // ---- helpers ----

  private String csv(World w) throws Exception {
    return ProtectedSheets.csv(
        mvc.perform(
                write(post(eventPath(w) + "/applications/export"), w.owner, ProtectedSheets.BODY))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsByteArray());
  }

  private String createRide(World w, String name) throws Exception {
    return createRide(w, name, null);
  }

  private String createRide(World w, String name, Integer capacity) throws Exception {
    String body =
        "{\"name\":\"" + name + "\"" + (capacity == null ? "" : ",\"capacity\":" + capacity) + "}";
    return json.readTree(created(write(post(ridesPath(w)), w.owner, body)))
        .get("ride")
        .get("rideId")
        .asString();
  }

  private JsonNode assign(World w, String... changes) throws Exception {
    return json.readTree(
        ok(
            write(
                post(assignPath(w)),
                w.owner,
                "{\"changes\":[" + String.join(",", changes) + "]}")));
  }

  private JsonNode board(World w) throws Exception {
    return json.readTree(ok(get(eventPath(w) + "/ride-board").cookie(w.owner)));
  }

  private JsonNode myRides(Person p) throws Exception {
    return json.readTree(ok(get(MY_RIDES).cookie(p.session)));
  }

  private long updatesRides(Person p) throws Exception {
    return json.readTree(ok(get("/api/v1/participant/updates").cookie(p.session)))
        .get("rides")
        .asLong();
  }

  private static String change(UUID participantId, String from, String to) {
    return "{\"participantId\":\""
        + participantId
        + "\",\"fromRideId\":"
        + (from == null ? "null" : "\"" + from + "\"")
        + ",\"toRideId\":"
        + (to == null ? "null" : "\"" + to + "\"")
        + "}";
  }

  private MockHttpServletRequestBuilder publishRequest(
      World w, boolean confirmUnassigned, boolean notify) throws Exception {
    long version = board(w).get("boardVersion").asLong();
    return write(
        post(ridesPath(w) + "/publish"),
        w.owner,
        "{\"expectedBoardVersion\":"
            + version
            + ",\"confirmUnassigned\":"
            + confirmUnassigned
            + ",\"notify\":"
            + notify
            + "}");
  }

  private String ids(String key, String... values) {
    return json.writeValueAsString(Map.of(key, List.of(values)));
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, csrf()).header(CSRF_HEADER, CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static JsonNode person(JsonNode board, Person p) {
    for (JsonNode item : board.get("participants")) {
      if (item.get("participantId").asString().equals(p.id.toString())) {
        return item;
      }
    }
    throw new AssertionError("not on the board: " + p.id);
  }

  private List<String> notificationsOf(Person p) {
    return jdbc.queryForList(
        "SELECT title || '|' || coalesce(body, '') || '|' || coalesce(target_id::text, 'null')"
            + " FROM notifications WHERE recipient_participant_id = ? AND kind = 'RIDE_PUBLISHED'"
            + " ORDER BY seq",
        String.class,
        p.id);
  }

  private int auditCount(World w, String action) {
    return count(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?", w.eventId, action);
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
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

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static String ridesPath(World w) {
    return eventPath(w) + "/rides";
  }

  private static String assignPath(World w) {
    return eventPath(w) + "/ride-assignments";
  }

  private record Person(UUID id, Cookie session) {}

  /** A space with an ACTIVE 3-day event created by its owner, and its form. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"수련회\"}"));
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    jdbc.update(
        "UPDATE events SET start_date = DATE '2027-01-22', end_date = DATE '2027-01-24' WHERE id = ?",
        eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    // A new event starts with every feature off (#1007): this one uses 차량.
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_at)"
            + " VALUES (?, ?, 'rides', now())",
        spaceId,
        eventId);
    return new World(spaceId, eventId, formId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;
    final Map<UUID, UUID> applications = new java.util.LinkedHashMap<>();
    UUID transportField;
    UUID nameField;
    UUID phoneField;

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, UUID ownerId) {
      this.ownerId = ownerId;
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    UUID system(String key, String label, int position) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, system_key, label, position, answer_type,
            required, config)
          VALUES (?, ?, ?, ?, 'SYSTEM', ?, ?, ?, 'SHORT_TEXT', true, ?::jsonb)
          """,
          id,
          spaceId,
          eventId,
          formId,
          key,
          label,
          position,
          "{\"maxLength\":50" + ("PHONE".equals(key) ? ",\"format\":\"PHONE\"" : "") + "}");
      return id;
    }

    void transport() {
      transportField = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, label, position, answer_type, required,
            config, preset_key, preset_state)
          VALUES (?, ?, ?, ?, 'CUSTOM', '수련회장에 어떻게 가세요?',
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?),
            'SINGLE_CHOICE', false, ?::jsonb, 'TRANSPORT_IN', '{"active": true}'::jsonb)
          """,
          transportField,
          spaceId,
          eventId,
          formId,
          formId,
          TRANSPORT_OPTIONS);
    }

    /** Another question of the form setup, always shown. */
    UUID preset(String key, String type, String config) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, label, position, answer_type, required,
            config, preset_key, preset_state)
          VALUES (?, ?, ?, ?, 'CUSTOM', ?,
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?),
            ?, false, ?::jsonb, ?, '{"active": true}'::jsonb)
          """,
          id,
          spaceId,
          eventId,
          formId,
          key,
          formId,
          type,
          config,
          key);
      return id;
    }

    void answer(Person person, UUID field, String value) {
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          applications.get(person.id),
          field,
          value);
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

    /** A participant with one SUBMITTED application and a session; not checked in. */
    Person participant(String name, String phone, String transport) {
      UUID id = UUID.randomUUID();
      String digits = phone.replaceAll("[^0-9]", "");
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
          phone,
          "h".repeat(64),
          digits.substring(digits.length() - 4));
      UUID applicationId = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
          """,
          applicationId,
          spaceId,
          eventId,
          formId,
          id);
      applications.put(id, applicationId);
      if (transport != null) {
        jdbc.update(
            """
            INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
            VALUES (?, ?, ?, ?, ?, ?::jsonb)
            """,
            UUID.randomUUID(),
            spaceId,
            eventId,
            applicationId,
            transportField,
            transport);
      }
      return new Person(id, ParticipantSessions.open(jdbc, spaceId, eventId, id));
    }
  }

  private static List<String> names(JsonNode list) {
    List<String> out = new ArrayList<>();
    list.forEach(item -> out.add(item.get("name").asString()));
    return out;
  }
}
