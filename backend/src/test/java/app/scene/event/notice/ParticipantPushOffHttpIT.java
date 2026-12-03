package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.notification.push.PushTestClient;
import app.scene.support.PostgresTestcontainer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Without a VAPID key (the default) the server runs as before: push is off, the screen gets {@code
 * available: false}, a subscription is refused and publishing a notice still works (D7, DEC-098).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ParticipantPushOffHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  @Test
  void withoutKeysPushIsOffAndNoticesStillPublish() throws Exception {
    NoticeFixture f = new NoticeFixture(context, jdbc, json);
    World w = f.world();
    Person p = w.participant("이키없음", "010-6800-0001");

    JsonNode info = f.read("/api/v1/participant/push", p.session());
    assertThat(info.get("available").asBoolean()).isFalse();
    assertThat(info.get("publicKey").isNull()).isTrue();

    PushTestClient client = PushTestClient.create("https://fcm.googleapis.com/fcm/send/off");
    f.mvc
        .perform(
            write(put("/api/v1/participant/push-subscription"), p.session()).content(client.json()))
        .andExpect(status().isNotFound());

    w.create(w.owner, "키 없는 공지", "ALL", true, null);
    assertThat(w.notificationsFor(p.id(), "NOTICE_PUBLISHED")).isEqualTo(1);
  }
}
