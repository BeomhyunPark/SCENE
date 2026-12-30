package app.scene.event.form.importer;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.form.OperatorFormService;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.paste.PasteModel;
import app.scene.event.schedule.paste.SchedulePaste;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 쓰던 구글 폼 옮기기 (DEC-175): captures or the copied text of an old form go to the model once and come
 * back as questions the code has checked ({@link ImportedForm}). Nothing is saved: the screen shows
 * the questions, and the operator's 확인 makes them through the ordinary question calls. Only the
 * text (phone numbers and email addresses replaced by placeholders), the captures and the name of
 * the event's 또래 question go out. Logs carry counts, tokens and time, never the form.
 */
@Service
public class FormImport {

  static final String FEATURE = "FORM_IMPORT";

  /** A long form copied whole is about 3,000 characters. */
  static final int TEXT_MAX = 10_000;

  private static final Logger log = LoggerFactory.getLogger(FormImport.class);

  private final AiProperties properties;
  private final FormImportModel model;
  private final OperatorFormService forms;
  private final AiDailyCalls daily;

  public FormImport(
      AiProperties properties,
      FormImportModel model,
      OperatorFormService forms,
      AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.forms = forms;
    this.daily = daily;
  }

  /** Whether the key is set. Off: the screen does not offer it and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → 403/409 as a question write → 400 → 429 daily limit → 502 model → the form. */
  public ImportedForm read(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    OperatorFormService.ImportTarget target = forms.openForImport(actorId, eventId);
    String text = SchedulePaste.text(body);
    if (text.length() > TEXT_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    List<PasteModel.Image> images = SchedulePaste.images(body);
    if (text.isEmpty() && images.isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    daily.take(FEATURE, target.spaceId(), eventId);

    ContactMask mask = new ContactMask();
    FormImportModel.Request request =
        new FormImportModel.Request(cohort(target.cohort()), mask.mask(text), images);
    // A number the model read off a capture is taken out; the text's own ones are put back.
    UnaryOperator<String> contacts =
        images.isEmpty() ? mask::unmask : value -> mask.unmask(ContactMask.strip(value));
    long started = System.nanoTime();
    try {
      FormImportModel.Reply reply = model.read(request);
      daily.used(
          FEATURE, target.spaceId(), eventId, actorId, reply.inputTokens(), reply.outputTokens());
      ImportedForm form = ImportedForm.check(reply, target.cohort(), contacts);
      log.info(
          "form import ok event={} model={} chars={} images={} questions={} inputTokens={}"
              + " outputTokens={} ms={}",
          eventId,
          properties.model(FEATURE),
          text.length(),
          images.size(),
          form.questions().size(),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return form;
    } catch (PasteModel.Failure e) {
      log.warn(
          "form import failed event={} model={} chars={} images={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          text.length(),
          images.size(),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** What the event's own 또래 question asks: {@code 또래 (출생연도 뒤 두 자리를 적어 주세요.)}. */
  static String cohort(EventWords.Cohort cohort) {
    return cohort.label
        + " ("
        + (cohort.description == null ? cohort.placeholder : cohort.description)
        + ")";
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
