package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ConsentOrderTest {

  private static final String CONSENT = "{\"style\":\"CONSENT\"}";

  @Test
  void consentsCloseTheFormWithTheGeneralOneLast() {
    FormFieldRow general = row("general", "YES_NO", CONSENT, null, "CONSENT", 0);
    FormFieldRow health = row("health", "YES_NO", CONSENT, null, null, 1);
    FormFieldRow note = row("note", "SHORT_TEXT", "{}", null, null, 2);

    List<FormFieldRow> pinned = ConsentOrder.pin(List.of(general, health, note));

    assertThat(pinned).extracting(FormFieldRow::label).containsExactly("note", "health", "general");
    assertThat(pinned).extracting(FormFieldRow::position).containsExactly(0, 1, 2);
  }

  @Test
  void aConsentAConditionPointsAtStaysBeforeIt() {
    FormFieldRow health = row("health", "YES_NO", CONSENT, null, null, 0);
    String showWhen = "{\"fieldId\":\"" + health.fieldId() + "\"}";
    FormFieldRow detail = row("detail", "SHORT_TEXT", "{}", showWhen, null, 1);

    assertThat(ConsentOrder.pin(List.of(health, detail)))
        .extracting(FormFieldRow::label)
        .containsExactly("health", "detail");
  }

  private static FormFieldRow row(
      String label, String type, String config, String showWhen, String presetKey, int position) {
    return new FormFieldRow(
        UUID.randomUUID(),
        "CUSTOM",
        null,
        label,
        position,
        type,
        true,
        null,
        config,
        showWhen,
        false,
        presetKey,
        null);
  }
}
