package app.scene.event.survey;

import java.util.List;
import java.util.UUID;

/**
 * Survey results without names (DEC-113 §5). Per question: how many answered, then counts for
 * choice ({@code options}) and yes/no ({@code yes}, {@code no}) questions, and the typed texts
 * ({@code texts}: text, number and date answers, and the 기타 text of a choice) in random order.
 */
public record SurveyResults(
    long responseCount, long participantCount, List<QuestionResult> questions) {

  public record QuestionResult(
      UUID fieldId,
      String label,
      String answerType,
      int answered,
      List<OptionCount> options,
      Integer yes,
      Integer no,
      List<String> texts) {}

  public record OptionCount(String optionId, String label, int count) {}
}
