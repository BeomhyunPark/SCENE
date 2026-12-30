package app.scene.event.design.ai;

import static app.scene.event.nametag.NameTagWorld.write;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nametag.NameTagWorld;
import app.scene.support.PostgresTestcontainer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/** Until the OpenAI key is on the server there is no AI 디자인 at all, whatever the Claude key. */
@SpringBootTest(properties = "scene.ai.anthropic-api-key=test-key-not-real")
@Import(PostgresTestcontainer.class)
class EventDesignAiOffHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  @Test
  void withoutThePictureKeyItDoesNotExist() throws Exception {
    NameTagWorld w = new NameTagWorld(context, jdbc, json);
    w.mvc
        .perform(get("/api/v1/operator/design-ai").cookie(w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.available").value(false));
    w.mvc
        .perform(get(w.path("/design-ai/drafts")).cookie(w.owner))
        .andExpect(status().isNotFound());
    w.mvc
        .perform(write(post(w.path("/design-ai/drafts")), w.owner).content("{}"))
        .andExpect(status().isNotFound());
  }
}
