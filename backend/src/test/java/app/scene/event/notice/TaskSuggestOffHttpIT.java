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
import tools.jackson.databind.json.JsonMapper;

/** Without {@code ANTHROPIC_API_KEY} the server starts as before and "추천 받기" is off (DEC-100). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class TaskSuggestOffHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  @Test
  void withoutAKeySuggestIsOff() throws Exception {
    NoticeFixture f = new NoticeFixture(context, jdbc, json);
    World w = f.world();

    assertThat(
            f.read("/api/v1/operator/task-suggest", w.owner.session()).get("available").asBoolean())
        .isFalse();
    f.mvc
        .perform(write(post(w.path("/task-suggest")), w.owner.session()))
        .andExpect(status().isNotFound());
    // #1072: the checklist suggestion is off too, before the task is even looked up.
    f.mvc
        .perform(
            write(
                post(w.path("/tasks/" + java.util.UUID.randomUUID() + "/checklist-suggest")),
                w.owner.session()))
        .andExpect(status().isNotFound());
    // #1459: and for a task still being written.
    f.mvc
        .perform(
            write(post(w.path("/tasks/checklist-suggest")), w.owner.session())
                .content("{\"title\":\"간식\"}"))
        .andExpect(status().isNotFound());
  }
}
