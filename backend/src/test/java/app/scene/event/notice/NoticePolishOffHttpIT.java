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

/**
 * Without {@code ANTHROPIC_API_KEY} (the default) the server starts as before: "다듬기" is off and
 * notices are written as usual (DEC-099 §3).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NoticePolishOffHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  @Test
  void withoutAKeyPolishIsOffAndNoticesStillPublish() throws Exception {
    NoticeFixture f = new NoticeFixture(context, jdbc, json);
    World w = f.world();

    assertThat(
            f.read("/api/v1/operator/notice-polish", w.owner.session())
                .get("available")
                .asBoolean())
        .isFalse();
    f.mvc
        .perform(
            write(post(w.path("/notice-polish")), w.owner.session()).content("{\"body\":\"본문\"}"))
        .andExpect(status().isNotFound());
    assertThat(w.create(w.owner, "키 없는 공지", "ALL", true, null)).isNotNull();
  }
}
