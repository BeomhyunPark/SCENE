package app.scene.event.notice.polish;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.NoticeService;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * "다듬기" on the notice editor (DEC-099): the operator's title and body go to the model once and come
 * back as a draft title, body and group chat text. Nothing is saved: the screen puts the draft in
 * the form and the operator publishes as usual. Only the event name, who reads it, and the title
 * and body go out, with phone numbers and email addresses replaced by placeholders. Logs carry the
 * event, the outcome, tokens and time, never the text.
 */
@Service
public class NoticePolish {

  static final String FEATURE = "NOTICE_POLISH";
  static final int TITLE_MAX = 100;
  static final int BODY_MAX = 5000;
  static final int SHARE_MAX = 1000;

  private static final Logger log = LoggerFactory.getLogger(NoticePolish.class);

  /** LEADERS reads as the event's own word (#1302): 조장, 교사, 팀장. */
  private static final Map<String, String> AUDIENCES =
      Map.of(
          "EVERYONE", "참가자 전체와 운영진",
          "ALL", "참가자 전체",
          "LEADERS", "조장",
          "LEADERS_STAFF", "조장, 운영진",
          "STAFF", "운영진",
          "PICKED", "참가자 일부");

  /** What the screen gets back. */
  public record Result(String title, String body, String shareText) {}

  private final AiProperties properties;
  private final PolishModel model;
  private final NoticeService notices;
  private final EventRepository events;
  private final AiDailyCalls daily;

  public NoticePolish(
      AiProperties properties,
      PolishModel model,
      NoticeService notices,
      EventRepository events,
      AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.notices = notices;
    this.events = events;
    this.daily = daily;
  }

  /** Whether the key is set. Off: the screen shows no button and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → 404/403/409 as a notice write → 400 → 429 daily limit → 502 model → result. */
  public Result polish(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = notices.openForPolish(actorId, eventId);
    String title = text(body, "title");
    String text = text(body, "body");
    String audience = text(body, "audience");
    if (audience.isEmpty()) {
      audience = "ALL";
    }
    if (title.length() > TITLE_MAX) {
      throw invalid("title");
    }
    if (text.isEmpty()) {
      throw invalid("body");
    }
    if (text.length() > BODY_MAX) {
      throw invalid("body");
    }
    String audienceLabel = AUDIENCES.get(audience);
    if (audienceLabel == null) {
      throw invalid("audience");
    }
    String toneName = text(body, "tone");
    Tone tone =
        toneName.isEmpty() ? Tone.DEFAULT : Tone.parse(toneName).orElseThrow(() -> invalid("tone"));
    String eventName = events.findProfile(eventId).map(EventProfile::name).orElse("");
    if (audience.equals("LEADERS")) {
      audienceLabel = events.findWords(spaceId, eventId).group().leader;
    } else if (audience.equals("LEADERS_STAFF")) {
      audienceLabel = events.findWords(spaceId, eventId).group().leader + ", 운영진";
    }
    daily.take(FEATURE, spaceId, eventId);

    ContactMask mask = new ContactMask();
    PolishModel.Request request =
        new PolishModel.Request(eventName, audienceLabel, mask.mask(title), mask.mask(text), tone);
    long started = System.nanoTime();
    try {
      PolishModel.Reply reply = model.polish(request);
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      Result result = check(reply, mask);
      log.info(
          "notice polish ok event={} model={} inputTokens={} outputTokens={} ms={}",
          eventId,
          properties.model(FEATURE),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (PolishModel.Failure e) {
      log.warn(
          "notice polish failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  private static Result check(PolishModel.Reply reply, ContactMask mask)
      throws PolishModel.Failure {
    String title = strip(reply.title());
    String body = strip(reply.body());
    String share = strip(reply.shareText());
    if (title.isEmpty() || body.isEmpty()) {
      throw new PolishModel.Failure("empty");
    }
    if (!mask.keepsAll(title + "\n" + body)) {
      throw new PolishModel.Failure("dropped contact");
    }
    title = mask.unmask(title);
    body = mask.unmask(body);
    share = mask.unmask(share);
    if (title.length() > TITLE_MAX || body.length() > BODY_MAX || share.length() > SHARE_MAX) {
      throw new PolishModel.Failure("too long");
    }
    return new Result(title, body, share);
  }

  private static String text(JsonNode body, String field) {
    if (body == null || body.get(field) == null || body.get(field).isNull()) {
      return "";
    }
    JsonNode value = body.get(field);
    if (!value.isString()) {
      throw invalid(field);
    }
    return value.asString().strip();
  }

  private static String strip(String value) {
    return value == null ? "" : value.strip();
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
