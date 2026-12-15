package app.scene.event.fee;

import java.time.LocalDate;

/** The stored {@code event_fee_settings} row. {@code amount} is in won. */
public record FeeSettingsRow(Integer amount, String guide, LocalDate dueDate, int version) {}
