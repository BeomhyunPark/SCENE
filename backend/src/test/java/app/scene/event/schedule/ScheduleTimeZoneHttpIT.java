package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.item;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.Person;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Schedule times are wall-clock values in the event's zone (DEC-131, #1227): the operator board,
 * the published read and the participant read give the zone and the offset times in it, so "지금 진행
 * 중" on the screens is the event's local time. Seoul stays the default.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ScheduleTimeZoneHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void aSeoulEventKeepsItsTimesAsBefore() throws Exception {
    World w = f.world();
    JsonNode created = w.create(1, "09:30", "오전 집회", "ALL");
    assertThat(created.get("startsAt").asString()).isEqualTo("2027-01-22T09:30:00+09:00");
    assertThat(w.board().get("timeZone").asString()).isEqualTo("Asia/Seoul");
  }

  @Test
  void timesAreInTheEventZoneForOperatorsAndParticipants() throws Exception {
    World w = f.world();
    jdbc.update("UPDATE events SET time_zone = 'Asia/Phnom_Penh' WHERE id = ?", w.eventId);
    Person member = w.participant("가람");

    Map<String, Object> late = item(1, "22:00", "찬양 집회", "ALL");
    late.put("endTime", "00:30");
    JsonNode created = w.create(late);
    assertThat(created.get("startTime").asString()).isEqualTo("22:00");
    assertThat(created.get("startsAt").asString()).isEqualTo("2027-01-22T22:00:00+07:00");
    assertThat(created.get("endsAt").asString()).isEqualTo("2027-01-23T00:30:00+07:00");
    // 22:00 in Phnom Penh is midnight in Seoul.
    assertThat(Instant.parse("2027-01-22T15:00:00Z"))
        .isEqualTo(java.time.OffsetDateTime.parse(created.get("startsAt").asString()).toInstant());

    JsonNode board = w.board();
    assertThat(board.get("timeZone").asString()).isEqualTo("Asia/Phnom_Penh");
    assertThat(board.get("items").get(0).get("startsAt").asString())
        .isEqualTo("2027-01-22T22:00:00+07:00");

    JsonNode before = w.schedule(member);
    assertThat(before.get("status").asString()).isEqualTo("NOT_PUBLISHED");
    assertThat(before.get("timeZone").asString()).isEqualTo("Asia/Phnom_Penh");

    w.publish(false);
    JsonNode published = f.read(w.path("/schedule/published"), w.owner);
    assertThat(published.get("timeZone").asString()).isEqualTo("Asia/Phnom_Penh");
    assertThat(published.get("items").get(0).get("startsAt").asString())
        .isEqualTo("2027-01-22T22:00:00+07:00");

    JsonNode participant = w.schedule(member);
    assertThat(participant.get("timeZone").asString()).isEqualTo("Asia/Phnom_Penh");
    assertThat(participant.get("items").get(0).get("startsAt").asString())
        .isEqualTo("2027-01-22T22:00:00+07:00");
    assertThat(participant.get("items").get(0).get("endsAt").asString())
        .isEqualTo("2027-01-23T00:30:00+07:00");
  }

  /** A zone change moves every published time, so the participant schedule reloads. */
  @Test
  void changingTheZoneReloadsTheParticipantSchedule() throws Exception {
    World w = f.world();
    w.create(1, "09:30", "오전 집회", "ALL");
    w.publish(false);
    long feed = w.feed();
    f.mvc
        .perform(
            ScheduleFixture.write(patch(w.path("")), w.owner)
                .content("{\"timeZone\":\"Asia/Phnom_Penh\"}"))
        .andExpect(status().isOk());
    assertThat(w.feed()).isGreaterThan(feed);
    assertThat(w.schedule(w.participant("나래")).get("items").get(0).get("startsAt").asString())
        .isEqualTo("2027-01-22T09:30:00+07:00");

    long unchanged = w.feed();
    f.mvc
        .perform(ScheduleFixture.write(patch(w.path("")), w.owner).content("{\"name\":\"이름만\"}"))
        .andExpect(status().isOk());
    assertThat(w.feed()).isEqualTo(unchanged);
  }
}
