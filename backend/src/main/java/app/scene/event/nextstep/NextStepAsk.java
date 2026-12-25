package app.scene.event.nextstep;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.task.DueTask;
import app.scene.event.task.suggest.TaskSuggest;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "AI에게 물어보기" on 다음 할 일 (DEC-122 §4, #1076): the same state and candidates the code rules made go
 * to the model once, and it answers with up to three of them in order, each with one reason line. A
 * key not among the candidates, a repeat, or a blank reason is dropped by the code (DEC-103). Only
 * the event kind, length, how far away it is, its state, the features that are on and counts go
 * out, and the titles of the asker's late or due tasks without contacts (DEC-163): no event name.
 * Nothing is saved and nothing changes (DEC-066). Logs carry the event, the outcome, tokens and
 * time, never the text.
 */
@Service
public class NextStepAsk {

  static final String FEATURE = "NEXT_STEPS";
  static final int REASON_MAX = 80;

  private static final Logger log = LoggerFactory.getLogger(NextStepAsk.class);

  private static final Map<String, String> STATUS =
      Map.of("DRAFT", "준비 중", "ACTIVE", "진행 중", "ENDED", "종료");

  private static final Map<String, String> FEATURES =
      Map.of(
          "groups", "조 편성",
          "rooms", "숙소",
          "meals", "식수 현황",
          "rides", "차량",
          "checkin", "현장 체크인",
          "tasks", "할 일",
          "wrapup", "설문·회고");

  /** One ordered step: a candidate from {@link NextSteps} with the model's reason. */
  public record AskedStep(String action, Long count, String feature, String reason) {}

  public record Result(List<AskedStep> steps) {}

  private final AiProperties properties;
  private final NextStepModel model;
  private final NextSteps rules;
  private final AiDailyCalls daily;

  public NextStepAsk(
      AiProperties properties, NextStepModel model, NextSteps rules, AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.rules = rules;
    this.daily = daily;
  }

  /**
   * 404 off → 404/403 event read → 403 not the event OWNER (effective {@code EVENT_LIFECYCLE}, user
   * decision 2026-12-11) → 409 archived → no candidate: empty, no call → 429 credits or daily limit
   * → 502 model → result.
   */
  public Result ask(UUID actorId, UUID eventId) {
    if (!properties.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    NextSteps.State state = rules.state(actorId, eventId, true);
    if (!state.askAllowed()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String status = state.event().lifecycleStatus();
    if ("ARCHIVED".equals(status)) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", status));
    }
    if (state.candidates().isEmpty()) {
      return new Result(List.of());
    }
    daily.take(FEATURE, state.spaceId(), eventId);

    NextStepModel.Request request = request(state);
    long started = System.nanoTime();
    try {
      NextStepModel.Reply reply = model.pick(request);
      daily.used(
          FEATURE, state.spaceId(), eventId, actorId, reply.inputTokens(), reply.outputTokens());
      Result result = check(reply, state.candidates());
      log.info(
          "next steps ask ok event={} model={} candidates={} steps={} inputTokens={}"
              + " outputTokens={} ms={}",
          eventId,
          properties.model(FEATURE),
          state.candidates().size(),
          result.steps().size(),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (NextStepModel.Failure e) {
      log.warn(
          "next steps ask failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  static NextStepModel.Request request(NextSteps.State state) {
    List<NextStepModel.Candidate> candidates = new ArrayList<>();
    for (NextSteps.Step step : state.candidates()) {
      NextStepAction action = NextStepAction.valueOf(step.action());
      candidates.add(
          new NextStepModel.Candidate(
              step.action(), action.words(), step.count(), step.feature() != null));
    }
    return new NextStepModel.Request(
        TaskSuggest.typeWord(state.event().eventType()),
        TaskSuggest.period(state.event().days()),
        TaskSuggest.timing(state.event().startDate(), state.event().endDate(), state.today()),
        STATUS.getOrDefault(state.event().lifecycleStatus(), "미정"),
        state.features().stream().map(key -> FEATURES.getOrDefault(key, key)).toList(),
        state.applicants(),
        candidates,
        state.dueTasks().stream()
            .map(task -> urgent(task, state.today()))
            .filter(line -> !line.isEmpty())
            .toList());
  }

  /** {@code 차량 예약 (마감 2일 지남)}; empty when only a contact was in the title. */
  static String urgent(DueTask task, LocalDate today) {
    String title = ContactMask.strip(task.title());
    if (title.isEmpty()) {
      return "";
    }
    long days = ChronoUnit.DAYS.between(today, task.dueDate());
    String when = days < 0 ? "마감 " + -days + "일 지남" : days == 0 ? "오늘 마감" : "마감까지 " + days + "일 남음";
    return title + " (" + when + ")";
  }

  /**
   * Keeps the picks whose key is a candidate (the allowlist), once each, with a usable reason, up
   * to three; the count and feature come from the candidate, never from the model. Nothing usable
   * is a failure.
   */
  static Result check(NextStepModel.Reply reply, List<NextSteps.Step> candidates)
      throws NextStepModel.Failure {
    Map<String, NextSteps.Step> allowed = new HashMap<>();
    candidates.forEach(step -> allowed.put(step.action(), step));
    Set<String> seen = new HashSet<>();
    List<AskedStep> kept = new ArrayList<>();
    for (NextStepModel.Pick pick :
        reply.picks() == null ? List.<NextStepModel.Pick>of() : reply.picks()) {
      if (kept.size() == NextSteps.SHOWN) {
        break;
      }
      String key = pick.action() == null ? "" : pick.action().strip();
      NextSteps.Step step = allowed.get(key);
      String reason = pick.reason() == null ? "" : pick.reason().strip();
      // The reason first: an unusable pick does not use up its key for a later usable one.
      if (step == null || reason.isEmpty() || reason.length() > REASON_MAX || !seen.add(key)) {
        continue;
      }
      kept.add(new AskedStep(step.action(), step.count(), step.feature(), reason));
    }
    if (kept.isEmpty()) {
      throw new NextStepModel.Failure("empty");
    }
    return new Result(kept);
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
