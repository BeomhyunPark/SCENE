package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Without {@code ANTHROPIC_API_KEY} 다음 할 일 still reads; only the ask is off (DEC-122 §4). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NextStepsOffHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  @Test
  void withoutAKeyTheReadWorksAndTheAskIs404() throws Exception {
    NoticeFixture f = new NoticeFixture(context, jdbc, json);
    World w = f.world();
    jdbc.update("UPDATE events SET lifecycle_status = 'DRAFT' WHERE id = ?", w.eventId);

    JsonNode body = f.read(w.path("/next-steps"), w.owner.session());
    assertThat(body.get("askAvailable").asBoolean()).isFalse();
    assertThat(body.get("steps").get(0).get("action").asString()).isEqualTo("EVENT_INFO");
    f.mvc
        .perform(write(post(w.path("/next-steps/ask")), w.owner.session()))
        .andExpect(status().isNotFound());
  }
}
