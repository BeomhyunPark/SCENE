package app.scene.event.form.importer;

import app.scene.event.schedule.paste.PasteModel;
import java.util.List;

/**
 * One call to the model that reads an application form the operator used before (DEC-175). The real
 * one is {@link AnthropicFormImportModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface FormImportModel {

  /**
   * What goes out: how this event asks its 또래 question ({@code 또래 (출생연도 뒤 두 자리)}), the copied form
   * with phone numbers and email addresses replaced by placeholders (may be empty when only
   * captures came), and the captures. No event name and nothing about its people.
   */
  record Request(String cohort, String text, List<PasteModel.Image> images) {
    public Request {
      images = List.copyOf(images);
    }
  }

  /**
   * One question as the model wrote it; {@link ImportedForm} decides what holds. {@code
   * whenQuestion} is the {@code number} of the earlier question whose answers lead here, 0 for a
   * question asked of everyone.
   */
  record Question(
      Integer number,
      String label,
      String description,
      String type,
      Boolean required,
      List<String> options,
      Boolean allowOther,
      String use,
      List<String> transport,
      Integer whenQuestion,
      List<String> whenAnswers) {}

  /** The form and the tokens it took. Text may still hold placeholders. */
  record Reply(String notice, List<Question> questions, long inputTokens, long outputTokens) {}

  Reply read(Request request) throws PasteModel.Failure;
}
