package app.scene.space.plan;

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
 * Limits on (#889): a free organization with one event in progress cannot make another until that
 * event ends; ended events do not count, and the body is checked before the limit.
 */
@SpringBootTest(properties = "scene.plans.enforce-limits=true")
@Import(PostgresTestcontainer.class)
class SpacePlanLimitHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  PlanHttpSupport s;

  @BeforeEach
  void setUp() {
    s = new PlanHttpSupport(context, jdbc);
  }

  @Test
  void freeOrganizationStopsAtOneEventInProgress() throws Exception {
    s.event("ENDED");
    s.event("ARCHIVED");
    s.create(s.owner, "첫 행사").andExpect(status().isCreated());

    s.create(s.admin, "둘째 행사")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PLAN_LIMIT_REACHED"))
        .andExpect(jsonPath("$.plan").value("FREE"))
        .andExpect(jsonPath("$.limit").value(1));
    s.plan(s.owner)
        .andExpect(jsonPath("$.limitEnforced").value(true))
        .andExpect(jsonPath("$.activeEvents").value(1));
  }

  @Test
  void endingTheEventFreesTheSlot() throws Exception {
    java.util.UUID running = s.event("ACTIVE");
    s.create(s.owner, "둘째 행사").andExpect(status().isConflict());

    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", running);

    s.create(s.owner, "둘째 행사").andExpect(status().isCreated());
  }

  /** #905: a deleted preparing event frees the slot, and bringing it back needs the slot again. */
  @Test
  void aTrashedPreparingEventFreesTheSlotAndRestoreNeedsItAgain() throws Exception {
    java.util.UUID draft = s.event("DRAFT");
    s.create(s.owner, "둘째 행사").andExpect(status().isConflict());

    s.trash(s.admin, draft).andExpect(status().isNoContent());
    s.plan(s.owner).andExpect(jsonPath("$.activeEvents").value(0));
    s.create(s.owner, "둘째 행사").andExpect(status().isCreated());

    s.restore(s.admin, draft)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PLAN_LIMIT_REACHED"));
  }

  /** #1028: reopening an ended event puts it back in progress, so it needs the slot again. */
  @Test
  void reopeningAnEndedEventNeedsTheSlotAgain() throws Exception {
    java.util.UUID ended = s.event("ENDED");
    s.operate(ended, s.owner);
    s.create(s.owner, "둘째 행사").andExpect(status().isCreated());

    s.reopen(s.owner, ended)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PLAN_LIMIT_REACHED"));
    s.plan(s.owner).andExpect(jsonPath("$.activeEvents").value(1));
  }

  @Test
  void badBodyIsReportedBeforeTheLimit() throws Exception {
    s.event("ACTIVE");

    s.create(s.owner, "")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }
}
