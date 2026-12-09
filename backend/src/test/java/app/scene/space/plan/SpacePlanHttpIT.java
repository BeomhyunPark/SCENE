package app.scene.space.plan;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.support.PostgresTestcontainer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;

/**
 * The plan tab (#889) with limits off, as deployed: the OWNER reads plans and events in progress,
 * and creating events past the free limit still works.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class SpacePlanHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  PlanHttpSupport s;

  @BeforeEach
  void setUp() {
    s = new PlanHttpSupport(context, jdbc);
  }

  @Test
  void ownerReadsPlansAndEventsInProgress() throws Exception {
    s.event("DRAFT");
    s.event("ACTIVE");
    s.event("ENDED");
    s.event("ARCHIVED");

    s.plan(s.owner)
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.current").value("FREE"))
        .andExpect(jsonPath("$.activeEvents").value(2))
        .andExpect(jsonPath("$.limitEnforced").value(false))
        .andExpect(jsonPath("$.yearlyDiscountPercent").value(17))
        .andExpect(jsonPath("$.plans.length()").value(3))
        .andExpect(jsonPath("$.plans[0].code").value("FREE"))
        .andExpect(jsonPath("$.plans[0].name").value("무료"))
        .andExpect(jsonPath("$.plans[0].monthlyPrice").value(0))
        .andExpect(jsonPath("$.plans[0].activeEventLimit").value(1))
        .andExpect(jsonPath("$.plans[1].code").value("STANDARD"))
        .andExpect(jsonPath("$.plans[1].name").value("스탠다드"))
        .andExpect(jsonPath("$.plans[1].monthlyPrice").value(19000))
        .andExpect(jsonPath("$.plans[1].yearlyPrice").value(190000))
        .andExpect(jsonPath("$.plans[1].activeEventLimit").value(5))
        .andExpect(jsonPath("$.plans[2].code").value("PRO"))
        .andExpect(jsonPath("$.plans[2].monthlyPrice").value(49000))
        .andExpect(jsonPath("$.plans[2].activeEventLimit").doesNotExist());
  }

  @Test
  void onlyTheOwnerReadsThePlan() throws Exception {
    s.plan(s.admin)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    s.plan(s.outsider)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
  }

  @Test
  void limitOffNeverRefusesANewEvent() throws Exception {
    s.event("ACTIVE");
    s.event("DRAFT");

    s.create(s.owner, "겨울 수련회").andExpect(status().isCreated());
  }
}
