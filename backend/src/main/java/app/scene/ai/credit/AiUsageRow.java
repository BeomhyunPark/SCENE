package app.scene.ai.credit;

import java.time.Instant;

/** One answered AI call of 사용 내역. {@code userName} is null in one's own list and in old rows. */
public record AiUsageRow(
    long seq, Instant createdAt, String feature, long credits, String eventName, String userName) {}
