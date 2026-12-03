package app.scene.event.history;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;

/**
 * {@code ?category=&cursor=&limit=} of {@code GET …/history}. {@code category} is one {@link
 * HistoryCategory} or absent (all); {@code limit} is 1–100, 50 when absent. Other values are {@code
 * 400 VALIDATION_FAILED} with the field name.
 */
public record HistoryQuery(HistoryCategory category, HistoryCursor cursor, int limit) {

  public static final int LIMIT_DEFAULT = 50;
  public static final int LIMIT_MAX = 100;

  public static HistoryQuery parse(String category, String cursor, String limit) {
    HistoryCategory parsedCategory = null;
    if (category != null && !category.isBlank()) {
      try {
        parsedCategory = HistoryCategory.valueOf(category.strip());
      } catch (IllegalArgumentException e) {
        throw invalid("category");
      }
    }
    HistoryCursor parsedCursor =
        cursor == null || cursor.isBlank() ? null : HistoryCursor.decode(cursor);
    int parsedLimit = LIMIT_DEFAULT;
    if (limit != null) {
      long value;
      try {
        value = Long.parseLong(limit.strip());
      } catch (NumberFormatException e) {
        throw invalid("limit");
      }
      if (value < 1 || value > LIMIT_MAX) {
        throw invalid("limit");
      }
      parsedLimit = (int) value;
    }
    return new HistoryQuery(parsedCategory, parsedCursor, parsedLimit);
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
