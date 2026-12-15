package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.notification.push.PushTestClient;
import app.scene.event.notification.push.PushTransport;
import app.scene.support.PostgresTestcontainer;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Web push to participants (D7 #582, DEC-098), with the push service replaced by {@link
 * FakeTransport}: who gets a push (the same people the inbox row went to, only for the push kinds),
 * what it says, that it leaves after commit and outside the request, and how subscriptions are
 * cleaned up (gone at the push service, logout, another person on the same phone).
 */
@SpringBootTest(
    properties = {
      "scene.push.vapid-public-key="
          + "BPpROKqr1pZN7efd4L8oxXUDZFJqXe0dK0BzeGPxDVj9fr-RyXGSl67APidRrShs9waDi51yA5HNhU6Kvqx7_2Q",
      "scene.push.vapid-private-key=1RZ9RjXuEBA3DDXeObEOIz8n_mq0P7dxNnl3_lvlWlY",
      "scene.push.subject=https://scene.test"
    })
@Import({PostgresTestcontainer.class, ParticipantPushHttpIT.FakePush.class})
class ParticipantPushHttpIT {

  static final String SUBSCRIPTION = "/api/v1/participant/push-subscription";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeTransport transport;
  @Autowired Notifications notifications;
  @Autowired TransactionTemplate transactions;

  NoticeFixture f;
  MockMvc mvc;

  @BeforeEach
  void setUp() {
    f = new NoticeFixture(context, jdbc, json);
    mvc = f.mvc;
    transport.reset();
  }

  @AfterEach
  void release() {
    transport.release();
  }

  @Test
  void availableWithThePublicKey() throws Exception {
    World w = f.world();
    Person p = w.participant("김참가", "010-6100-0001");
    JsonNode info = f.read("/api/v1/participant/push", p.session());
    assertThat(info.get("available").asBoolean()).isTrue();
    assertThat(info.get("publicKey").asString()).startsWith("BPpROKqr");
  }

  @Test
  void aNoticeGoesToEverySubscribedPhoneOfItsAudienceWithoutPersonalData() throws Exception {
    World w = f.world();
    Person leader = w.participant("김조장", "010-6200-0001");
    Person member = w.participant("이조원", "010-6200-0002");
    Person quiet = w.participant("박안받음", "010-6200-0003");
    w.publishGroup(leader, member);
    PushTestClient leaderPhone = subscribe(leader, "leader-phone");
    PushTestClient leaderTablet = subscribe(leader, "leader-tablet");
    PushTestClient memberPhone = subscribe(member, "member-phone");
    // The group publication made inbox rows, but GROUP_PUBLISHED is not a push kind.
    assertThat(w.notificationsFor(member.id(), "GROUP_PUBLISHED")).isEqualTo(1);
    assertThat(transport.calls()).isEmpty();

    JsonNode notice = w.create(w.owner, "김조장 생일 축하", "ALL", true, "\"important\":true");
    String noticeId = notice.get("notice").get("noticeId").asString();

    List<Call> calls = transport.await(3);
    assertThat(calls)
        .extracting(Call::endpoint)
        .containsExactlyInAnyOrder(
            leaderPhone.endpoint(), leaderTablet.endpoint(), memberPhone.endpoint());
    Call call =
        calls.stream()
            .filter(c -> c.endpoint().equals(memberPhone.endpoint()))
            .findFirst()
            .orElseThrow();
    assertThat(call.headers()).containsEntry("Content-Encoding", "aes128gcm");
    assertThat(call.headers()).containsKey("TTL");
    assertThat(call.headers().get("Authorization")).startsWith("vapid t=").contains(", k=BPpROKqr");
    JsonNode message = json.readTree(memberPhone.decrypt(call.body()));
    assertThat(message.get("title").asString()).isEqualTo("수련회");
    assertThat(message.get("body").asString()).isEqualTo("중요 공지 · 김조장 생일 축하");
    assertThat(message.get("url").asString())
        .isEqualTo("/participate/" + w.eventId + "/notices/" + noticeId);
    assertThat(message.get("tag").asString()).isEqualTo("notice-" + noticeId);
    // The phone shows the notice title (#1216), never its body or another participant's name.
    assertThat(message.toString()).doesNotContain("본문", "이조원");

    // A leaders-only notice reaches only the leader's two devices.
    transport.reset();
    w.create(w.owner, "조장 모임", "LEADERS", true, null);
    assertThat(transport.await(2))
        .extracting(Call::endpoint)
        .containsExactlyInAnyOrder(leaderPhone.endpoint(), leaderTablet.endpoint());
    assertThat(quiet).isNotNull();
  }

  @Test
  void aScheduleChangeOpensTheScheduleAndARolledBackPublishSendsNothing() throws Exception {
    World w = f.world();
    Person p = w.participant("최일정", "010-6300-0001");
    PushTestClient phone = subscribe(p, "schedule-phone");
    NotificationDraft draft =
        new NotificationDraft("SCHEDULE_CHANGED", "SCHEDULE", null, "일정이 바뀌었어요", "오전 집회", false);

    transactions.executeWithoutResult(
        tx -> {
          notifications.toParticipants(w.spaceId, w.eventId, List.of(p.id()), draft);
          tx.setRollbackOnly();
        });
    transactions.executeWithoutResult(
        tx -> notifications.toParticipants(w.spaceId, w.eventId, List.of(p.id()), draft));

    Call call = transport.await(1).get(0);
    JsonNode message = json.readTree(phone.decrypt(call.body()));
    assertThat(message.get("body").asString()).isEqualTo("일정이 바뀌었어요 · 오전 집회");
    assertThat(message.get("url").asString()).isEqualTo("/participate/" + w.eventId + "/schedule");
    assertThat(message.get("tag").asString()).isEqualTo("schedule-" + w.eventId);
    Thread.sleep(300);
    assertThat(transport.calls()).hasSize(1);
  }

  @Test
  void aSlowPushServiceDoesNotHoldThePublish() throws Exception {
    World w = f.world();
    Person p = w.participant("정느림", "010-6400-0001");
    subscribe(p, "slow-phone");
    transport.block();

    Instant start = Instant.now();
    w.create(w.owner, "느린 날", "ALL", true, null);
    assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(5));
    assertThat(transport.waiting.await(10, TimeUnit.SECONDS)).isTrue();
    // The notice is published and in the inbox while the push is still stuck.
    assertThat(w.notificationsFor(p.id(), "NOTICE_PUBLISHED")).isEqualTo(1);
    transport.release();
    assertThat(transport.await(1)).hasSize(1);
  }

  @Test
  void goneSubscriptionsAreDeletedAndOtherFailuresKept() throws Exception {
    World w = f.world();
    Person p = w.participant("한기기", "010-6500-0001");
    PushTestClient gone = subscribe(p, "gone-phone");
    PushTestClient broken = subscribe(p, "broken-phone");
    transport.answer(gone.endpoint(), 410);
    transport.answer(broken.endpoint(), 500);

    w.create(w.owner, "정리", "ALL", true, null);
    transport.await(2);
    waitFor(() -> endpoints(p).size() == 1);
    assertThat(endpoints(p)).containsExactly(broken.endpoint());
  }

  /**
   * DEC-130 §10: a phone that turned push on in a Kakao session gets what reaches any child of that
   * Kakao account, once per message, and nothing of another account or a withdrawn child.
   */
  @Test
  void aGuardianPhoneGetsEachChildsPushOnce() throws Exception {
    World w = f.world();
    Person first = w.participant("김첫째", "010-6700-0001");
    Person second = w.participant("김둘째", "010-6700-0001");
    Person stranger = w.participant("박남", "010-6700-0002");
    jdbc.update(
        "UPDATE participants SET kakao_user_id = 'family-1', birth_date_hash = NULL"
            + " WHERE id IN (?, ?)",
        first.id(),
        second.id());
    jdbc.update("UPDATE participants SET kakao_user_id = 'other-1' WHERE id = ?", stranger.id());
    PushTestClient guardian = subscribe(first, "guardian-phone");
    NotificationDraft draft =
        new NotificationDraft("SCHEDULE_CHANGED", "SCHEDULE", null, "일정이 바뀌었어요", "오전 집회", false);

    // Only the second child is a recipient: the guardian's phone still gets it.
    transactions.executeWithoutResult(
        tx -> notifications.toParticipants(w.spaceId, w.eventId, List.of(second.id()), draft));
    assertThat(transport.await(1)).extracting(Call::endpoint).containsExactly(guardian.endpoint());

    // Both children: one push on the phone, not two.
    transport.reset();
    transactions.executeWithoutResult(
        tx ->
            notifications.toParticipants(
                w.spaceId, w.eventId, List.of(first.id(), second.id()), draft));
    assertThat(transport.await(1)).hasSize(1);
    Thread.sleep(300);
    assertThat(transport.calls()).hasSize(1);

    // Another Kakao account's child and a withdrawn child reach nothing on this phone.
    transport.reset();
    jdbc.update(
        "UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ? AND status = 'SUBMITTED'",
        second.id());
    transactions.executeWithoutResult(
        tx ->
            notifications.toParticipants(
                w.spaceId, w.eventId, List.of(second.id(), stranger.id()), draft));
    Thread.sleep(500);
    assertThat(transport.calls()).isEmpty();
  }

  @Test
  void logoutAndAnotherPersonOnTheSamePhoneMoveTheSubscription() throws Exception {
    World w = f.world();
    Person first = w.participant("첫사람", "010-6600-0001");
    Person second = w.participant("둘째사람", "010-6600-0002");
    PushTestClient phone = subscribe(first, "shared-phone");
    assertThat(endpoints(first)).containsExactly(phone.endpoint());

    // The same browser subscribed by someone else now belongs to them.
    mvc.perform(write(put(SUBSCRIPTION), second.session()).content(phone.json()))
        .andExpect(status().isNoContent());
    assertThat(endpoints(first)).isEmpty();
    assertThat(endpoints(second)).containsExactly(phone.endpoint());

    // Logout deletes the session and the subscription with it.
    mvc.perform(write(post("/api/v1/participant/auth/logout"), second.session()))
        .andExpect(status().is2xxSuccessful());
    assertThat(endpoints(second)).isEmpty();

    // Unsubscribing is idempotent and touches only the caller's row.
    PushTestClient again = subscribe(first, "again-phone");
    mvc.perform(
            write(delete(SUBSCRIPTION), second.session())
                .content("{\"endpoint\":\"" + again.endpoint() + "\"}"))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            write(delete(SUBSCRIPTION), first.session())
                .content("{\"endpoint\":\"" + again.endpoint() + "\"}"))
        .andExpect(status().isNoContent());
    mvc.perform(
            write(delete(SUBSCRIPTION), first.session())
                .content("{\"endpoint\":\"" + again.endpoint() + "\"}"))
        .andExpect(status().isNoContent());
    assertThat(endpoints(first)).isEmpty();
  }

  @Test
  void onlyKnownPushServicesAndWellFormedKeysAreAccepted() throws Exception {
    World w = f.world();
    Person p = w.participant("유검사", "010-6700-0001");
    PushTestClient client = PushTestClient.create("https://fcm.googleapis.com/fcm/send/ok");
    String keys = client.json().substring(client.json().indexOf(",\"keys\""));
    for (String endpoint :
        List.of(
            "http://fcm.googleapis.com/fcm/send/x",
            "https://evil.test/fcm/send/x",
            "https://fcm.googleapis.com.evil.test/x",
            "https://user@fcm.googleapis.com/x",
            "https://fcm.googleapis.com:8443/x",
            "https://10.0.0.1/x")) {
      mvc.perform(
              write(put(SUBSCRIPTION), p.session())
                  .content("{\"endpoint\":\"" + endpoint + "\"" + keys))
          .andExpect(status().isBadRequest());
    }
    mvc.perform(
            write(put(SUBSCRIPTION), p.session())
                .content(
                    "{\"endpoint\":\"https://fcm.googleapis.com/fcm/send/x\","
                        + "\"keys\":{\"p256dh\":\"AAAA\",\"auth\":\"AAAA\"}}"))
        .andExpect(status().isBadRequest());
    mvc.perform(write(put(SUBSCRIPTION), p.session()).content(client.json()))
        .andExpect(status().isNoContent());
    // Apple, Mozilla and Windows hosts are accepted too.
    for (String endpoint :
        List.of(
            "https://web.push.apple.com/QGx",
            "https://updates.push.services.mozilla.com/wpush/v2/x",
            "https://wns2-sg2p.notify.windows.com/w/?token=x")) {
      mvc.perform(
              write(put(SUBSCRIPTION), p.session())
                  .content("{\"endpoint\":\"" + endpoint + "\"" + keys))
          .andExpect(status().isNoContent());
    }
    // Without a session: 401.
    mvc.perform(write(put(SUBSCRIPTION), null).content(client.json()))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/participant/push")).andExpect(status().isUnauthorized());
  }

  @Test
  void aStaffNoticeReachesTheOtherOperatorsPhonesWithItsTitleAndLogoutStopsIt() throws Exception {
    World w = f.world();
    NoticeFixture.Operator manager = w.operator("MANAGER");
    NoticeFixture.Operator muted = w.operator("MANAGER");
    JsonNode info = f.read("/api/v1/operator/push", manager.session());
    assertThat(info.get("available").asBoolean()).isTrue();
    PushTestClient managerPhone = subscribeOperator(manager, "manager-phone");
    PushTestClient ownerPhone = subscribeOperator(w.owner, "owner-phone");
    PushTestClient mutedPhone = subscribeOperator(muted, "muted-phone");
    mvc.perform(
            write(
                    put(
                        "/api/v1/operator/events/"
                            + w.eventId
                            + "/notification-settings/STAFF_NOTICE"),
                    muted.session())
                .content("{\"on\":false}"))
        .andExpect(status().isOk());

    w.create(w.owner, "김조장 운영 회의", "STAFF", true, null);
    List<Call> calls = transport.await(1);
    // The author and the operator who turned 운영진 공지 off get nothing.
    assertThat(calls).extracting(Call::endpoint).containsExactly(managerPhone.endpoint());
    JsonNode message = json.readTree(managerPhone.decrypt(calls.get(0).body()));
    assertThat(message.get("title").asString()).isEqualTo("수련회");
    assertThat(message.get("body").asString()).isEqualTo("운영진 공지 · 김조장 운영 회의");
    assertThat(message.get("url").asString()).isEqualTo("/events/" + w.eventId + "/notifications");
    assertThat(ownerPhone).isNotNull();
    assertThat(mutedPhone).isNotNull();

    // 전체 (#1216): participants and operators together.
    transport.reset();
    Person reader = w.participant("최참가", "010-6300-0001");
    PushTestClient readerPhone = subscribe(reader, "reader-phone");
    mvc.perform(
            write(post(w.notices("")), w.owner.session())
                .content(
                    "{\"title\":\"모두 모여요\",\"body\":\"본문\",\"audience\":[{\"type\":\"STAFF\"},"
                        + "{\"type\":\"ALL\"}],\"publish\":true}"))
        .andExpect(status().isCreated());
    assertThat(transport.await(2))
        .extracting(Call::endpoint)
        .containsExactlyInAnyOrder(managerPhone.endpoint(), readerPhone.endpoint());
    assertThat(
            jdbc.queryForObject(
                "SELECT audience::text FROM notices WHERE title = '모두 모여요'", String.class))
        .isEqualTo("[{\"type\": \"ALL\"}, {\"type\": \"STAFF\"}]");
    // Several groups (#1218): 조장 + 운영진 is kept as it is; LEADERS next to ALL is dropped.
    for (String[] pick :
        new String[][] {
          {
            "[{\"type\":\"STAFF\"},{\"type\":\"LEADERS\"}]",
            "[{\"type\": \"LEADERS\"}, {\"type\": \"STAFF\"}]"
          },
          {"[{\"type\":\"LEADERS\"},{\"type\":\"ALL\"}]", "[{\"type\": \"ALL\"}]"},
        }) {
      jdbc.update("DELETE FROM notices WHERE title = 'x'");
      mvc.perform(
              write(post(w.notices("")), w.owner.session())
                  .content(
                      "{\"title\":\"x\",\"body\":\"y\",\"audience\":"
                          + pick[0]
                          + ",\"publish\":false}"))
          .andExpect(status().isCreated());
      assertThat(
              jdbc.queryForObject(
                  "SELECT audience::text FROM notices WHERE title = 'x'", String.class))
          .isEqualTo(pick[1]);
    }
    mvc.perform(
            write(post(w.notices("")), w.owner.session())
                .content(
                    "{\"title\":\"x\",\"body\":\"y\",\"audience\":[{\"type\":\"STAFF\"},"
                        + "{\"type\":\"STAFF\"}],\"publish\":false}"))
        .andExpect(status().isBadRequest());

    // Off on this browser: the row goes, nothing more arrives.
    mvc.perform(
            write(delete("/api/v1/operator/push-subscription"), manager.session())
                .content("{\"endpoint\":\"" + managerPhone.endpoint() + "\"}"))
        .andExpect(status().isNoContent());
    Integer left =
        jdbc.queryForObject(
            "SELECT count(*) FROM operator_push_subscriptions WHERE user_id = ?",
            Integer.class,
            manager.id());
    assertThat(left).isZero();
  }

  private PushTestClient subscribeOperator(NoticeFixture.Operator operator, String name)
      throws Exception {
    PushTestClient client =
        PushTestClient.create(
            "https://fcm.googleapis.com/fcm/send/" + name + "-" + UUID.randomUUID());
    mvc.perform(
            write(put("/api/v1/operator/push-subscription"), operator.session())
                .content(client.json()))
        .andExpect(status().isNoContent());
    return client;
  }

  private PushTestClient subscribe(Person person, String name) throws Exception {
    PushTestClient client =
        PushTestClient.create(
            "https://fcm.googleapis.com/fcm/send/" + name + "-" + UUID.randomUUID());
    mvc.perform(write(put(SUBSCRIPTION), person.session()).content(client.json()))
        .andExpect(status().isNoContent());
    return client;
  }

  private List<String> endpoints(Person person) {
    return jdbc.queryForList(
        "SELECT endpoint FROM participant_push_subscriptions WHERE participant_id = ?",
        String.class,
        person.id());
  }

  private static void waitFor(Supplier<Boolean> condition) throws InterruptedException {
    for (int i = 0; i < 100 && !condition.get(); i++) {
      Thread.sleep(50);
    }
  }

  record Call(String endpoint, Map<String, String> headers, byte[] body) {}

  /** Records what would go to the push service; can answer a status per endpoint or block. */
  static class FakeTransport implements PushTransport {
    final List<Call> calls = Collections.synchronizedList(new ArrayList<>());
    final Map<String, Integer> answers = new java.util.concurrent.ConcurrentHashMap<>();
    volatile CountDownLatch gate = new CountDownLatch(0);
    volatile CountDownLatch waiting = new CountDownLatch(1);

    @Override
    public int post(URI endpoint, Map<String, String> headers, byte[] body)
        throws InterruptedException {
      waiting.countDown();
      gate.await(30, TimeUnit.SECONDS);
      calls.add(new Call(endpoint.toString(), Map.copyOf(headers), body));
      return answers.getOrDefault(endpoint.toString(), 201);
    }

    void reset() {
      calls.clear();
      answers.clear();
      gate = new CountDownLatch(0);
      waiting = new CountDownLatch(1);
    }

    void block() {
      gate = new CountDownLatch(1);
    }

    void release() {
      gate.countDown();
    }

    void answer(String endpoint, int status) {
      answers.put(endpoint, status);
    }

    List<Call> calls() {
      synchronized (calls) {
        return List.copyOf(calls);
      }
    }

    List<Call> await(int count) throws InterruptedException {
      for (int i = 0; i < 200 && calls().size() < count; i++) {
        Thread.sleep(50);
      }
      assertThat(calls()).hasSize(count);
      return calls();
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class FakePush {
    @Bean
    @Primary
    FakeTransport fakePushTransport() {
      return new FakeTransport();
    }
  }
}
