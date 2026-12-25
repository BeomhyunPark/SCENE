package app.scene.ai.credit;

import java.util.List;

/**
 * AI 사용 내역 (DEC-164). {@code balance} is the asked space's, null without one. {@code nextBefore} is
 * null on the last page.
 */
public record AiUsagePage(List<AiUsageRow> items, AiCredits.Balance balance, Long nextBefore) {}
