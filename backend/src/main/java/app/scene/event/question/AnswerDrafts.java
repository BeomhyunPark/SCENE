package app.scene.event.question;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.question.mapper.QuestionMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "AI로 답변 쓰기" on one question (DEC-188). The one question goes to the model with what every
 * participant already reads ({@link AnswerSources}), and comes back as a draft with the sources it
 * rests on, or as no draft when they do not answer it. Nothing is saved and nobody is told: the
 * operator puts it right and registers the answer as before. The asker's name does not go, names
 * and contacts in the text are taken out, and a question about health is never sent ({@link
 * QuestionPrivacy}). Logs carry the event, the outcome, tokens and time, never the text.
 */
@Service
public class AnswerDrafts {

  static final String FEATURE = "ANSWER_DRAFT";

  private static final Logger log = LoggerFactory.getLogger(AnswerDrafts.class);

  /** What the screen gets. {@code answer} is null, with no sources, when nothing answers it. */
  public record Result(String answer, List<AnswerSource> sources) {

    static final Result NONE = new Result(null, List.of());
  }

  private final AiProperties properties;
  private final AnswerDraftModel model;
  private final QuestionService questions;
  private final QuestionMapper rows;
  private final AnswerSources sources;
  private final EventRepository events;
  private final AiDailyCalls daily;

  AnswerDrafts(
      AiProperties properties,
      AnswerDraftModel model,
      QuestionService questions,
      QuestionMapper rows,
      AnswerSources sources,
      EventRepository events,
      AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.questions = questions;
    this.rows = rows;
    this.sources = sources;
    this.events = events;
    this.daily = daily;
  }

  /**
   * 404 without a key or before the start day → 404/403/409 as answering → 404 for no such question
   * or one that may not be sent → 429 credits or daily limit → 502 model → the draft.
   */
  public Result draft(UUID actorId, UUID eventId, UUID questionId) {
    if (!questions.draftsOn()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = questions.openForDraft(actorId, eventId);
    QuestionRow row = rows.findQuestion(spaceId, eventId, questionId);
    if (row == null || QuestionPrivacy.aboutHealth(row.body())) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    List<AnswerSource> found = sources.read(spaceId, eventId);
    if (found.isEmpty()) {
      return Result.NONE;
    }
    // One mask for all, so a phone number of a notice comes back in the answer.
    ContactMask mask = new ContactMask();
    Map<String, AnswerSource> byId = new LinkedHashMap<>();
    List<AnswerDraftModel.Source> out = new ArrayList<>();
    for (AnswerSource source : found) {
      String id = "S" + (byId.size() + 1);
      byId.put(id, source);
      out.add(
          new AnswerDraftModel.Source(
              id, label(source.type()) + mask.mask(source.title()), mask.mask(source.text())));
    }
    String question = mask.mask(QuestionPrivacy.hide(row.body(), rows.findNames(spaceId, eventId)));
    String eventName = events.findProfile(eventId).map(EventProfile::name).orElse("");

    daily.take(FEATURE, spaceId, eventId);
    long started = System.nanoTime();
    try {
      AnswerDraftModel.Reply reply =
          model.draft(new AnswerDraftModel.Request(mask.mask(eventName), question, out));
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      Result result = check(reply, mask, byId);
      log.info(
          "answer draft ok event={} model={} sources={} used={} inputTokens={} outputTokens={}"
              + " ms={}",
          eventId,
          properties.model(FEATURE),
          out.size(),
          result.sources().size(),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (AnswerDraftModel.Failure e) {
      log.warn(
          "answer draft failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** An answer that names none of the sources it was given is not used. */
  private static Result check(
      AnswerDraftModel.Reply reply, ContactMask mask, Map<String, AnswerSource> byId)
      throws AnswerDraftModel.Failure {
    String answer = reply.answer() == null ? "" : reply.answer().strip();
    List<AnswerSource> used =
        reply.sourceIds().stream().map(byId::get).filter(Objects::nonNull).distinct().toList();
    if (answer.isEmpty() || used.isEmpty()) {
      return Result.NONE;
    }
    if (answer.contains(QuestionPrivacy.NAME) || answer.contains(QuestionPrivacy.NUMBER)) {
      throw new AnswerDraftModel.Failure("placeholder");
    }
    answer = mask.unmask(answer);
    if (answer.codePointCount(0, answer.length()) > QuestionTexts.BODY_MAX) {
      throw new AnswerDraftModel.Failure("too long");
    }
    return new Result(answer, used);
  }

  private static String label(AnswerSource.Type type) {
    return switch (type) {
      case EVENT -> "";
      case NOTICE -> "공지: ";
      case SCHEDULE -> "일정: ";
      case FAQ -> "자주 묻는 질문: ";
    };
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
