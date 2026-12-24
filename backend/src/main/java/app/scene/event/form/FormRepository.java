package app.scene.event.form;

import app.scene.common.mybatis.PageParam;
import app.scene.common.web.PageRequest;
import app.scene.event.form.mapper.FieldMapper;
import app.scene.event.form.mapper.FormMapper;
import app.scene.event.form.mapper.FormQueryMapper;
import app.scene.event.form.param.EventFormKey;
import app.scene.event.form.param.FieldInsert;
import app.scene.event.form.param.FieldKey;
import app.scene.event.form.param.FieldListQuery;
import app.scene.event.form.param.FieldPositionUpdate;
import app.scene.event.form.param.FieldPresetStateUpdate;
import app.scene.event.form.param.FieldUpdate;
import app.scene.event.form.param.FieldValues;
import app.scene.event.form.param.FormAcceptingUpdate;
import app.scene.event.form.param.FormCompletionNoticeUpdate;
import app.scene.event.form.param.FormInsert;
import app.scene.event.form.param.FormKey;
import app.scene.event.form.param.FormListQuery;
import app.scene.event.form.param.FormPeriodUpdate;
import app.scene.event.form.param.FormSetupUpdate;
import app.scene.event.form.param.FormStartNoticeUpdate;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Form and field rows. Applications are not stored here. */
@Component
public class FormRepository {

  /** One form per event, so the page order is only a stable id. */
  static final String LIST_ORDER = "id ASC";

  /** Field order is position, then id. Client sort is not accepted. */
  static final String FIELD_ORDER = "position ASC, id ASC";

  private final FormMapper forms;
  private final FieldMapper fields;
  private final FormQueryMapper queries;

  public FormRepository(FormMapper forms, FieldMapper fields, FormQueryMapper queries) {
    this.forms = forms;
    this.fields = fields;
    this.queries = queries;
  }

  public Optional<FormRow> findByEvent(UUID spaceId, UUID eventId) {
    return Optional.ofNullable(queries.findByEvent(EventFormKey.of(spaceId, eventId)));
  }

  public Optional<FormRow> find(UUID spaceId, UUID eventId, UUID formId) {
    return Optional.ofNullable(queries.find(FormKey.of(spaceId, eventId, formId)));
  }

  /**
   * Locks the form row for the date shift (#916). A participant's submit or edit waits for it in
   * {@link #lockForShare}. Does nothing when there is no such form.
   */
  public void lockForUpdate(UUID spaceId, UUID eventId, UUID formId) {
    queries.lockForUpdate(FormKey.of(spaceId, eventId, formId));
  }

  /**
   * Holds the form row for share before a participant's answers are read against the questions
   * (#916), so a date shift is never half seen. Participants do not wait on each other.
   */
  public void lockForShare(UUID spaceId, UUID eventId, UUID formId) {
    queries.lockForShare(FormKey.of(spaceId, eventId, formId));
  }

  public long count(UUID spaceId, UUID eventId) {
    return queries.countByEvent(EventFormKey.of(spaceId, eventId));
  }

  public List<FormListRow> list(UUID spaceId, UUID eventId, PageRequest request) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return queries.findPage(
        FormListQuery.of(spaceId, eventId, PageParam.of((int) offset, request.size(), LIST_ORDER)));
  }

  /** Stored order with the 동의 questions last ({@link ConsentOrder}). */
  public List<FormFieldRow> findFields(UUID spaceId, UUID eventId, UUID formId) {
    return ConsentOrder.pin(
        queries.findFields(FieldListQuery.of(spaceId, eventId, formId, FIELD_ORDER)));
  }

  public Optional<FormFieldRow> findField(UUID spaceId, UUID eventId, UUID formId, UUID fieldId) {
    return Optional.ofNullable(queries.findField(FieldKey.of(spaceId, eventId, formId, fieldId)));
  }

  public int countFields(UUID spaceId, UUID eventId, UUID formId) {
    return queries.countFields(FormKey.of(spaceId, eventId, formId));
  }

  /**
   * Submitted and withdrawn applications on the form. One or more locks type changes (DEC-068); a
   * withdrawn one counts because it can be restored with its answers (DEC-084 §4).
   */
  public int countSubmitted(UUID spaceId, UUID eventId, UUID formId) {
    return queries.countSubmitted(FormKey.of(spaceId, eventId, formId));
  }

  public int nextPosition(UUID spaceId, UUID eventId, UUID formId) {
    return queries.maxPosition(FormKey.of(spaceId, eventId, formId)) + 1;
  }

  @Transactional
  public int save(UUID id, UUID spaceId, UUID eventId) {
    return forms.save(FormInsert.of(id, spaceId, eventId));
  }

  @Transactional
  public int updateAccepting(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      Boolean acceptingApplications,
      Boolean acceptingEdits) {
    return forms.updateAccepting(
        FormAcceptingUpdate.of(spaceId, eventId, formId, acceptingApplications, acceptingEdits));
  }

  /**
   * Turns "신청 받기" and "신청 수정 받기" off on the event's forms when the event ends (DEC-109). Returns
   * the number of forms that had a switch on.
   */
  @Transactional
  public int closeForEventEnd(UUID spaceId, UUID eventId) {
    return forms.closeForEventEnd(EventFormKey.of(spaceId, eventId));
  }

  /** Writes the switch and both period times together (DEC-095). A null time clears it. */
  @Transactional
  public int updatePeriod(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      boolean acceptingApplications,
      Instant opensAt,
      Instant closesAt) {
    return forms.updatePeriod(
        FormPeriodUpdate.of(spaceId, eventId, formId, acceptingApplications, opensAt, closesAt));
  }

  @Transactional
  public int saveField(
      UUID id,
      UUID spaceId,
      UUID eventId,
      UUID formId,
      String kind,
      String systemKey,
      String label,
      int position,
      FieldValues values) {
    return fields.save(
        FieldInsert.of(id, spaceId, eventId, formId, kind, systemKey, label, position, values));
  }

  /** Stores a generated question with its preset key and state (DEC-070). */
  @Transactional
  public int savePreset(
      UUID id,
      UUID spaceId,
      UUID eventId,
      UUID formId,
      String label,
      int position,
      FieldValues values,
      String presetKey,
      String presetState) {
    return fields.save(
        FieldInsert.preset(
            id, spaceId, eventId, formId, label, position, values, presetKey, presetState));
  }

  @Transactional
  public int updatePresetState(
      UUID spaceId, UUID eventId, UUID formId, UUID fieldId, String presetState) {
    return fields.updatePresetState(
        FieldPresetStateUpdate.of(spaceId, eventId, formId, fieldId, presetState));
  }

  @Transactional
  public int updateSetup(UUID spaceId, UUID eventId, UUID formId, String setup) {
    return forms.updateSetup(FormSetupUpdate.of(spaceId, eventId, formId, setup));
  }

  /** Stores or clears the start notice. It is not locked by submitted applications. */
  @Transactional
  public int updateStartNotice(UUID spaceId, UUID eventId, UUID formId, String startNotice) {
    return forms.updateStartNotice(FormStartNoticeUpdate.of(spaceId, eventId, formId, startNotice));
  }

  /** Stores or clears the completion notice. It is not locked by submitted applications. */
  @Transactional
  public int updateCompletionNotice(
      UUID spaceId, UUID eventId, UUID formId, String completionNotice) {
    return forms.updateCompletionNotice(
        FormCompletionNoticeUpdate.of(spaceId, eventId, formId, completionNotice));
  }

  @Transactional
  public int update(
      UUID spaceId, UUID eventId, UUID formId, UUID fieldId, String label, FieldValues values) {
    return fields.update(FieldUpdate.of(spaceId, eventId, formId, fieldId, label, values));
  }

  @Transactional
  public int updatePosition(UUID spaceId, UUID eventId, UUID formId, UUID fieldId, int position) {
    return fields.updatePosition(
        FieldPositionUpdate.of(spaceId, eventId, formId, fieldId, position));
  }

  @Transactional
  public int deleteCustom(UUID spaceId, UUID eventId, UUID formId, UUID fieldId) {
    return fields.delete(FieldKey.of(spaceId, eventId, formId, fieldId));
  }
}
