package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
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

/**
 * 신청 열기는 행사의 시작일·종료일이 둘 다 있어야 한다 (#907, DEC-092 후속 2026-12-10). 신청이 들어오면 기간을 바꿀 수 없으므로, 날짜는 첫 신청 전에
 * 정해진다. 이미 날짜 없이 신청을 받고 있는 행사는 이 규칙으로 닫히지 않는다.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ApplicationsNeedPeriodHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void withoutBothDatesApplicationsCannotBeOpenedNorReserved() throws Exception {
    World w = f.world();
    String future =
        OffsetDateTime.now(ZoneOffset.UTC).plusDays(2).truncatedTo(ChronoUnit.MINUTES).toString();

    for (String dates :
        new String[] {
          "start_date = NULL, end_date = NULL",
          "start_date = DATE '2027-01-22', end_date = NULL",
          "start_date = NULL, end_date = DATE '2027-01-24'"
        }) {
      jdbc.update("UPDATE events SET " + dates + " WHERE id = ?", w.eventId);

      assertRequired(patchForm(w, "{\"acceptingApplications\":true}"));
      assertRequired(patchForm(w, "{\"opensAt\":\"" + future + "\",\"closesAt\":null}"));
      assertThat(accepting(w)).isFalse();
    }

    // Closing, the edit switch, and clearing a period do not open anything.
    patchForm(w, "{\"acceptingApplications\":false}").andExpect(status().isOk());
    patchForm(w, "{\"opensAt\":null,\"closesAt\":null}").andExpect(status().isOk());

    jdbc.update(
        "UPDATE events SET start_date = DATE '2027-01-22', end_date = DATE '2027-01-24' WHERE id = ?",
        w.eventId);
    JsonNode opened =
        f.body(patchForm(w, "{\"acceptingApplications\":true}").andExpect(status().isOk()));
    assertThat(opened.get("acceptingApplications").asBoolean()).isTrue();
  }

  @Test
  void aFormThatAlreadyTakesApplicationsWithoutDatesIsNotClosedAndKeepsWorking() throws Exception {
    World w = f.world();
    jdbc.update("UPDATE events SET start_date = NULL, end_date = NULL WHERE id = ?", w.eventId);
    jdbc.update("UPDATE forms SET accepting_applications = true WHERE id = ?", w.formId);
    String later =
        OffsetDateTime.now(ZoneOffset.UTC).plusDays(5).truncatedTo(ChronoUnit.MINUTES).toString();

    // Saving a closing time, switching again, and closing all still work for this form.
    patchForm(w, "{\"opensAt\":null,\"closesAt\":\"" + later + "\"}").andExpect(status().isOk());
    patchForm(w, "{\"acceptingApplications\":true}").andExpect(status().isOk());
    patchForm(w, "{\"acceptingEdits\":true}").andExpect(status().isOk());
    patchForm(w, "{\"acceptingApplications\":false}").andExpect(status().isOk());
    assertThat(accepting(w)).isFalse();
    // Once closed it is a closed form like any other: opening it again needs the dates.
    assertRequired(patchForm(w, "{\"acceptingApplications\":true}"));
  }

  private void assertRequired(ResultActions result) throws Exception {
    JsonNode problem = f.body(result.andExpect(status().isConflict()));
    assertThat(problem.get("code").asString()).isEqualTo("CONFLICT");
    assertThat(problem.get("reason").asString()).isEqualTo("EVENT_PERIOD_REQUIRED");
  }

  private ResultActions patchForm(World w, String body) throws Exception {
    return f.mvc.perform(write(patch(w.path("/forms/" + w.formId)), w.owner).content(body));
  }

  private boolean accepting(World w) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            "SELECT accepting_applications FROM forms WHERE id = ?", Boolean.class, w.formId));
  }
}
