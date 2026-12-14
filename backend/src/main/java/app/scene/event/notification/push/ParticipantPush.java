package app.scene.event.notification.push;

import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.push.mapper.OperatorPushSubscriptionMapper;
import app.scene.event.notification.push.mapper.PushSubscriptionMapper;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiConsumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.json.JsonMapper;

/**
 * Web push to participants (D7 #582, DEC-098): one more way to deliver a participant notification,
 * not a second notion of who gets what. {@link app.scene.event.notification.Notifications} calls
 * {@link #notified} with the recipients it just wrote rows for; only the kinds in {@link #KINDS} go
 * out. Sending waits for the publishing transaction to commit and runs on this class's own threads,
 * so a slow or failing push service never fails or slows a publish, and a rolled back publish sends
 * nothing. The message carries no personal data (it shows on a locked phone): the event name, a
 * fixed phrase and the screen to open. A subscription the push service reports gone (404, 410) is
 * deleted. Nothing is retried and no delivery is recorded: the inbox row is the record (DEC-080).
 */
@Component
@EnableConfigurationProperties(PushProperties.class)
public class ParticipantPush implements DisposableBean {

  /** Kinds sent as a push (DEC-098 §2). The rest stay in the inbox only. */
  public static final Set<String> KINDS =
      Set.of("NOTICE_PUBLISHED", "SCHEDULE_PUBLISHED", "SCHEDULE_CHANGED");

  static final int QUERY_CHUNK = 1000;
  static final int TITLE_MAX = 60;

  private static final Logger log = LoggerFactory.getLogger(ParticipantPush.class);

  private final PushSubscriptionMapper subscriptions;
  private final OperatorPushSubscriptionMapper operatorSubscriptions;
  private final PushTransport transport;
  private final PushProperties properties;
  private final JsonMapper json;
  private final Clock clock;
  private final Optional<VapidKeys> keys;
  private final ThreadPoolExecutor senders;

  public ParticipantPush(
      PushSubscriptionMapper subscriptions,
      OperatorPushSubscriptionMapper operatorSubscriptions,
      PushTransport transport,
      PushProperties properties,
      JsonMapper json,
      Clock clock) {
    this.subscriptions = subscriptions;
    this.operatorSubscriptions = operatorSubscriptions;
    this.transport = transport;
    this.properties = properties;
    this.json = json;
    this.clock = clock;
    this.keys = VapidKeys.load(properties);
    AtomicInteger count = new AtomicInteger();
    this.senders =
        new ThreadPoolExecutor(
            properties.threads(),
            properties.threads(),
            60,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(properties.queue()),
            runnable -> {
              Thread thread = new Thread(runnable, "scene-push-" + count.incrementAndGet());
              thread.setDaemon(true);
              return thread;
            },
            (runnable, executor) -> log.warn("push queue is full; a message was dropped"));
    this.senders.allowCoreThreadTimeOut(true);
  }

  /** Whether push is on (the VAPID key is set and valid). */
  public boolean available() {
    return keys.isPresent();
  }

  /** The key the browser subscribes with, or empty when push is off. */
  public Optional<String> publicKey() {
    return keys.map(VapidKeys::publicKey);
  }

  /**
   * Called by {@code Notifications.toParticipants} inside the publishing transaction, after the
   * rows went in. Schedules the push for after commit; does nothing for other kinds or with push
   * off.
   */
  public void notified(
      UUID spaceId, UUID eventId, Collection<UUID> participantIds, NotificationDraft draft) {
    if (keys.isEmpty() || !KINDS.contains(draft.kind()) || participantIds.isEmpty()) {
      return;
    }
    List<UUID> ids = new ArrayList<>(new LinkedHashSet<>(participantIds));
    ids.remove(null);
    afterCommit(() -> submit(() -> deliver(spaceId, eventId, ids, draft)));
  }

  /**
   * Called by {@code Notifications.toOperators} with the operators who got the row (their topic
   * switches already applied, #1212). Every operator kind is sent (#1214). Same after-commit rule
   * as {@link #notified}. The message is the event name and a fixed phrase for the kind: no names.
   */
  public void operatorsNotified(
      UUID spaceId, UUID eventId, Collection<UUID> userIds, NotificationDraft draft) {
    if (keys.isEmpty() || userIds.isEmpty()) {
      return;
    }
    List<UUID> ids = new ArrayList<>(new LinkedHashSet<>(userIds));
    ids.remove(null);
    if (ids.isEmpty()) {
      return;
    }
    afterCommit(() -> submit(() -> deliverToOperators(spaceId, eventId, ids, draft)));
  }

  private void afterCommit(Runnable job) {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              job.run();
            }
          });
    } else {
      job.run();
    }
  }

  private void deliverToOperators(
      UUID spaceId, UUID eventId, List<UUID> userIds, NotificationDraft draft) {
    List<PushSubscriptionRow> rows = new ArrayList<>();
    for (int from = 0; from < userIds.size(); from += QUERY_CHUNK) {
      rows.addAll(
          operatorSubscriptions.findForUsers(
              userIds.subList(from, Math.min(userIds.size(), from + QUERY_CHUNK))));
    }
    if (rows.isEmpty()) {
      return;
    }
    byte[] payload = operatorPayload(subscriptions.findEventName(spaceId, eventId), eventId, draft);
    log.info("operator push {}: {} subscriptions", draft.kind(), rows.size());
    for (PushSubscriptionRow row : rows) {
      submit(() -> send(row, payload, operatorSubscriptions::deleteGone));
    }
  }

  /** Lock-screen phrases per operator kind. Another kind says {@link #OPERATOR_DEFAULT}. */
  static final Map<String, String> OPERATOR_PHRASES =
      Map.of(
          "APPLICATION_REVISED", "신청이 수정됐어요",
          "APPLICATION_RESUBMITTED", "신청이 수정됐어요",
          "APPLICATION_ADDED", "참가자가 추가됐어요",
          "APPLICATION_CANCELLED", "신청이 취소됐어요",
          "APPLICATION_RESTORED", "취소된 신청이 돌아왔어요",
          "TASK_ASSIGNED", "업무가 배정됐어요",
          "STAFF_NOTICE_PUBLISHED", "운영진 공지가 올라왔어요",
          "STAFF_NOTICE_UPDATED", "운영진 공지가 수정됐어요",
          "LIFECYCLE_OVERRIDE", "행사 상태가 바뀌었어요");

  static final String OPERATOR_DEFAULT = "새 알림이 있어요";

  /** {@code {title, body, url, tag}}: event name, the kind's phrase, the operator's list. */
  byte[] operatorPayload(String eventName, UUID eventId, NotificationDraft draft) {
    Map<String, Object> message = new LinkedHashMap<>();
    message.put("title", cut(eventName == null || eventName.isBlank() ? "SCENE" : eventName));
    message.put("body", OPERATOR_PHRASES.getOrDefault(draft.kind(), OPERATOR_DEFAULT));
    message.put("url", "/events/" + eventId + "/notifications");
    message.put(
        "tag",
        draft.kind().toLowerCase(Locale.ROOT)
            + "-"
            + (draft.targetId() == null ? eventId : draft.targetId()));
    return json.writeValueAsString(message).getBytes(StandardCharsets.UTF_8);
  }

  private void submit(Runnable task) {
    senders.execute(
        () -> {
          try {
            task.run();
          } catch (RuntimeException e) {
            log.warn("push failed: {}", e.getClass().getSimpleName());
          }
        });
  }

  private void deliver(
      UUID spaceId, UUID eventId, List<UUID> participantIds, NotificationDraft draft) {
    List<PushSubscriptionRow> rows = new ArrayList<>();
    for (int from = 0; from < participantIds.size(); from += QUERY_CHUNK) {
      List<UUID> chunk =
          participantIds.subList(from, Math.min(participantIds.size(), from + QUERY_CHUNK));
      rows.addAll(subscriptions.findForParticipants(spaceId, eventId, chunk));
    }
    if (rows.isEmpty()) {
      return;
    }
    byte[] payload = payload(subscriptions.findEventName(spaceId, eventId), eventId, draft);
    log.info("push {}: {} subscriptions", draft.kind(), rows.size());
    for (PushSubscriptionRow row : rows) {
      submit(() -> send(row, payload, subscriptions::deleteGone));
    }
  }

  private void send(PushSubscriptionRow row, byte[] payload, BiConsumer<UUID, String> gone) {
    URI endpoint = URI.create(row.endpoint());
    try {
      byte[] body =
          WebPushEncryption.encrypt(
              payload, Base64Url.decode(row.p256dh()), Base64Url.decode(row.auth()));
      Map<String, String> headers = new LinkedHashMap<>();
      headers.put("Authorization", keys.orElseThrow().authorization(endpoint, clock.instant()));
      headers.put("TTL", Long.toString(properties.ttl().toSeconds()));
      headers.put("Content-Encoding", "aes128gcm");
      headers.put("Content-Type", "application/octet-stream");
      headers.put("Urgency", "high");
      int status = transport.post(endpoint, headers, body);
      if (status == 404 || status == 410) {
        gone.accept(row.id(), row.endpoint());
      } else if (status >= 400) {
        // The endpoint is a capability URL: log the host only.
        log.warn("push to {} answered {}", endpoint.getHost(), status);
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (Exception e) {
      log.warn("push to {} failed: {}", endpoint.getHost(), e.getClass().getSimpleName());
    }
  }

  /** {@code {title, body, url, tag}}: event name, a fixed phrase, the screen, a replace key. */
  byte[] payload(String eventName, UUID eventId, NotificationDraft draft) {
    String base = "/participate/" + eventId;
    String url;
    String tag;
    if ("NOTICE".equals(draft.targetType()) && draft.targetId() != null) {
      url = base + "/notices/" + draft.targetId();
      tag = "notice-" + draft.targetId();
    } else if ("SCHEDULE".equals(draft.targetType())) {
      url = base + "/schedule";
      tag = "schedule-" + eventId;
    } else {
      url = base + "/inbox";
      tag = draft.kind().toLowerCase(Locale.ROOT) + "-" + eventId;
    }
    Map<String, Object> message = new LinkedHashMap<>();
    message.put("title", cut(eventName == null || eventName.isBlank() ? "SCENE" : eventName));
    message.put("body", draft.title());
    message.put("url", url);
    message.put("tag", tag);
    return json.writeValueAsString(message).getBytes(StandardCharsets.UTF_8);
  }

  private static String cut(String text) {
    String stripped = text.strip();
    if (stripped.codePointCount(0, stripped.length()) <= TITLE_MAX) {
      return stripped;
    }
    return stripped.substring(0, stripped.offsetByCodePoints(0, TITLE_MAX));
  }

  @Override
  public void destroy() {
    senders.shutdown();
  }
}
