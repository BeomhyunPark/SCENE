package app.scene.event.retrospective.draft;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.retrospective.RetrospectiveService;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "초안 받기" on the retrospective (DEC-101): the event's counted material goes to the model once and
 * comes back as "잘된 점 / 아쉬운 점 / 다음에는" text. Nothing is saved: the screen puts it in the editor and
 * the operator saves as usual. Logs carry the event, the outcome, tokens and time, never the
 * material or the draft.
 */
@Service
public class RetrospectiveDraft {

  static final String FEATURE = "RETRO_DRAFT";
  static final int LINES_MAX = 5;

  private static final Logger log = LoggerFactory.getLogger(RetrospectiveDraft.class);

  /** What the screen gets back. */
  public record Result(String text) {}

  private final AiProperties properties;
  private final DraftModel model;
  private final RetrospectiveService retrospectives;
  private final DraftMaterials materials;
  private final DraftExtras extras;
  private final AiDailyCalls daily;

  public RetrospectiveDraft(
      AiProperties properties,
      DraftModel model,
      RetrospectiveService retrospectives,
      DraftMaterials materials,
      DraftExtras extras,
      AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.retrospectives = retrospectives;
    this.materials = materials;
    this.extras = extras;
    this.daily = daily;
  }

  /** Whether the key is set. Off: the screen shows no button and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → retrospective write checks (404/403/409) → 429 daily limit → 502 model → text. */
  public Result draft(UUID actorId, UUID eventId) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = retrospectives.openForDraft(actorId, eventId);
    String material =
        (materials.read(spaceId, eventId, actorId) + "\n" + extras.read(actorId, eventId)).strip();
    daily.take(FEATURE, spaceId, eventId);

    long started = System.nanoTime();
    try {
      DraftModel.Reply reply = model.draft(material);
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      String text = format(reply);
      log.info(
          "retrospective draft ok event={} model={} inputTokens={} outputTokens={} ms={}",
          eventId,
          properties.model(FEATURE),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return new Result(text);
    } catch (DraftModel.Failure e) {
      log.warn(
          "retrospective draft failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** The three lists as plain text, the shape the editor and the saved retrospective use. */
  static String format(DraftModel.Reply reply) throws DraftModel.Failure {
    List<String> sections = new ArrayList<>();
    section(sections, "잘된 점", reply.wentWell());
    section(sections, "아쉬운 점", reply.toImprove());
    section(sections, "다음에는", reply.nextTime());
    if (sections.isEmpty()) {
      throw new DraftModel.Failure("empty");
    }
    String text = String.join("\n\n", sections);
    if (text.codePointCount(0, text.length()) > RetrospectiveService.TEXT_MAX) {
      throw new DraftModel.Failure("too long");
    }
    return text;
  }

  private static void section(List<String> sections, String heading, List<String> lines) {
    if (lines == null) {
      return;
    }
    StringBuilder out = new StringBuilder(heading);
    int added = 0;
    for (String line : lines) {
      String clean = line == null ? "" : line.replaceAll("\\s+", " ").strip();
      clean = clean.replaceFirst("^(?:[-•*·]|[0-9]+[.)])\\s*", "").strip();
      if (clean.isEmpty()) {
        continue;
      }
      out.append("\n- ").append(clean);
      if (++added == LINES_MAX) {
        break;
      }
    }
    if (added > 0) {
      sections.add(out.toString());
    }
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
