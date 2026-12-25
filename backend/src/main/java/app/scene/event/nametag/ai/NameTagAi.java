package app.scene.event.nametag.ai;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.nametag.NameTagTemplateSchema;
import app.scene.event.nametag.NameTagTemplateService;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.task.suggest.TaskSuggest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * AI name-tag drafts (명찰 편집기 #990, DEC-119 Follow-up §6). "AI로 레퍼런스 따라 만들기" sends one or two photos
 * of an existing tag; "AI로 명찰 만들기" sends the event name, kind and audience, whether 조 편성 is on, the
 * organization name and the theme and phrase the operator typed. No participant data goes out. What
 * comes back passes the template schema ({@link NameTagDrafts}) and is returned, never saved: the
 * editor opens it as a draft and only "저장" writes. Same gate as every AI feature (DEC-099 §4,
 * #857): the key, the monthly credits and the daily counts. Logs carry the event, the outcome,
 * counts, tokens and time, never the photos or the words.
 */
@Service
public class NameTagAi {

  static final String FEATURE_REFERENCE = "NAME_TAG_REFERENCE";
  static final String FEATURE_SUGGEST = "NAME_TAG_SUGGEST";
  static final int IMAGES_MAX = 2;
  static final int IMAGE_BYTES_MAX = 3 * 1024 * 1024;
  static final int THEME_MAX = 40;
  static final int PHRASE_MAX = 120;
  static final int DRAFTS_MAX = 3;
  static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

  private static final Logger log = LoggerFactory.getLogger(NameTagAi.class);

  /** One draft for the screen: a name and a template that passed the schema. */
  public record DraftView(String name, JsonNode template, int dropped) {}

  public record Result(List<DraftView> drafts) {}

  private final AiProperties properties;
  private final NameTagModel model;
  private final NameTagTemplateService templates;
  private final AiDailyCalls daily;
  private final EventRepository events;
  private final EventOverviewService overviews;
  private final EventFeatureRepository features;

  public NameTagAi(
      AiProperties properties,
      NameTagModel model,
      NameTagTemplateService templates,
      AiDailyCalls daily,
      EventRepository events,
      EventOverviewService overviews,
      EventFeatureRepository features) {
    this.properties = properties;
    this.model = model;
    this.templates = templates;
    this.daily = daily;
    this.events = events;
    this.overviews = overviews;
    this.features = features;
  }

  /** Whether the key is set. Off: the editor shows the AI buttons disabled and POSTs are 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → 404/403/409 as a template read → 400 → 429 → 502 → drafts. */
  public Result reference(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    NameTagTemplateService.Target target = templates.openForDraft(actorId, eventId);
    double[] card = card(body);
    List<NameTagModel.Image> images = images(body);
    daily.take(FEATURE_REFERENCE, target.spaceId(), eventId);
    int bytes = images.stream().mapToInt(NameTagModel.Image::bytes).sum();
    long started = System.nanoTime();
    try {
      NameTagModel.Reply reply =
          model.reference(new NameTagModel.ReferenceRequest(images, card[0], card[1]));
      return finish(
          FEATURE_REFERENCE, actorId, target, reply, card, 1, started, images.size(), bytes);
    } catch (NameTagModel.Failure e) {
      return failed(FEATURE_REFERENCE, eventId, e, started);
    }
  }

  public Result suggest(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    NameTagTemplateService.Target target = templates.openForDraft(actorId, eventId);
    double[] card = card(body);
    String theme = words(body, "theme", THEME_MAX);
    String phrase = words(body, "phrase", PHRASE_MAX);
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    EventOverview overview = overviews.stored(target.spaceId(), eventId);
    daily.take(FEATURE_SUGGEST, target.spaceId(), eventId);
    long started = System.nanoTime();
    try {
      NameTagModel.Reply reply =
          model.suggest(
              new NameTagModel.SuggestRequest(
                  target.eventName(),
                  target.spaceName() == null ? "" : target.spaceName(),
                  theme,
                  phrase,
                  TaskSuggest.typeWord(event.eventType()),
                  overview.audience() == null ? "" : ContactMask.strip(overview.audience()),
                  features.find(target.spaceId(), eventId).contains(EventFeature.GROUPS),
                  card[0],
                  card[1]));
      return finish(FEATURE_SUGGEST, actorId, target, reply, card, DRAFTS_MAX, started, 0, 0);
    } catch (NameTagModel.Failure e) {
      return failed(FEATURE_SUGGEST, eventId, e, started);
    }
  }

  private Result finish(
      String feature,
      UUID actorId,
      NameTagTemplateService.Target target,
      NameTagModel.Reply reply,
      double[] card,
      int max,
      long started,
      int images,
      int bytes) {
    daily.used(
        feature,
        target.spaceId(),
        target.eventId(),
        actorId,
        reply.inputTokens(),
        reply.outputTokens());
    List<NameTagDrafts.Checked> checked =
        NameTagDrafts.check(reply.drafts(), card[0], card[1]).stream().limit(max).toList();
    int dropped = checked.stream().mapToInt(NameTagDrafts.Checked::dropped).sum();
    if (checked.isEmpty()) {
      log.warn(
          "name tag ai empty feature={} event={} model={} drafts={} ms={}",
          feature,
          target.eventId(),
          properties.model(feature),
          reply.drafts() == null ? 0 : reply.drafts().size(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
    log.info(
        "name tag ai ok feature={} event={} model={} images={} imageBytes={} drafts={}"
            + " droppedElements={} inputTokens={} outputTokens={} ms={}",
        feature,
        target.eventId(),
        properties.model(feature),
        images,
        bytes,
        checked.size(),
        dropped,
        reply.inputTokens(),
        reply.outputTokens(),
        millis(started));
    List<DraftView> drafts = new ArrayList<>();
    for (NameTagDrafts.Checked draft : checked) {
      drafts.add(new DraftView(draft.name(), draft.template(), draft.dropped()));
    }
    return new Result(drafts);
  }

  private Result failed(String feature, UUID eventId, NameTagModel.Failure e, long started) {
    log.warn(
        "name tag ai failed feature={} event={} model={} reason={} ms={}",
        feature,
        eventId,
        properties.model(feature),
        e.getMessage(),
        millis(started));
    throw new SceneException(ErrorCode.AI_FAILED);
  }

  /** {@code card}: {@code {widthMm, heightMm}} inside the template's range. */
  private static double[] card(JsonNode body) {
    try {
      ObjectNode card =
          NameTagTemplateSchema.object(body == null ? null : body.get("card"), "card");
      double width =
          NameTagTemplateSchema.number(
              card.get("widthMm"),
              "card",
              NameTagTemplateSchema.CARD_MIN_MM,
              NameTagTemplateSchema.CARD_MAX_MM);
      double height =
          NameTagTemplateSchema.number(
              card.get("heightMm"),
              "card",
              NameTagTemplateSchema.CARD_MIN_MM,
              NameTagTemplateSchema.CARD_MAX_MM);
      return new double[] {width, height};
    } catch (NameTagTemplateSchema.Invalid e) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "card"));
    }
  }

  private static String words(JsonNode body, String field, int max) {
    JsonNode value = body == null ? null : body.get(field);
    if (value == null || value.isNull()) {
      return "";
    }
    if (!value.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
    }
    String text = value.asString().strip();
    if (text.codePointCount(0, text.length()) > max) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
    }
    return text;
  }

  /** {@code images}: one or two of {@code {mediaType, data}} (front, then back), base64. */
  private static List<NameTagModel.Image> images(JsonNode body) {
    JsonNode value = body == null ? null : body.get("images");
    if (value == null || !value.isArray() || value.isEmpty() || value.size() > IMAGES_MAX) {
      throw imagesInvalid();
    }
    List<NameTagModel.Image> images = new ArrayList<>();
    for (JsonNode item : value) {
      JsonNode type = item.get("mediaType");
      JsonNode data = item.get("data");
      if (type == null || !type.isString() || data == null || !data.isString()) {
        throw imagesInvalid();
      }
      String mediaType = type.asString();
      String base64 = data.asString();
      if (!IMAGE_TYPES.contains(mediaType)
          || base64.isEmpty()
          || base64.length() > (IMAGE_BYTES_MAX / 3 + 1) * 4) {
        throw imagesInvalid();
      }
      byte[] bytes;
      try {
        bytes = Base64.getDecoder().decode(base64);
      } catch (IllegalArgumentException e) {
        throw imagesInvalid();
      }
      if (bytes.length > IMAGE_BYTES_MAX || !looksLike(mediaType, bytes)) {
        throw imagesInvalid();
      }
      images.add(new NameTagModel.Image(mediaType, base64, bytes.length));
    }
    return List.copyOf(images);
  }

  private static boolean looksLike(String mediaType, byte[] bytes) {
    return NameTagTemplateSchema.looksLikeImage(mediaType, bytes);
  }

  private static SceneException imagesInvalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "images"));
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
