package app.scene.event.copy;

import java.util.UUID;

/** One question of the source form, with its JSON columns as text. */
public record SourceField(
    UUID id,
    String kind,
    String systemKey,
    String label,
    int position,
    String answerType,
    boolean required,
    String description,
    String config,
    String showWhen,
    boolean hidden,
    String presetKey,
    String presetState) {}
