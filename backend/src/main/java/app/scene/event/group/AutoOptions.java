package app.scene.event.group;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/**
 * The options of group auto assignment (DEC-126), one set per event in {@code group_auto_options}.
 * The board carries them so every operator sees what the last run used, and auto assignment saves
 * them when it runs with options.
 *
 * <p>{@code gender}: {@code MIX} spreads men and women over the groups (as before); {@code
 * SEPARATE} puts only people of the leader's gender in a group. {@code leaderAge}: {@code OFF},
 * {@code YOUNGER} (born after the leader) or {@code UP_TO} (born at most {@code leaderAgeYears}
 * years before the leader). {@code ageSpanYears}: null when off, else the widest 또래 gap inside one
 * group, leader and deputy included.
 */
public record AutoOptions(
    String gender, String leaderAge, Integer leaderAgeYears, Integer ageSpanYears) {

  public static final int LEADER_AGE_MAX = 20;
  public static final int AGE_SPAN_MAX = 30;

  /** What a run without saved options does: the behaviour before DEC-126. */
  public static final AutoOptions DEFAULT = new AutoOptions("MIX", "OFF", null, null);

  public boolean separateGender() {
    return "SEPARATE".equals(gender);
  }

  /** Whether any option changes the run from {@link #DEFAULT}. */
  public boolean conditional() {
    return separateGender() || !"OFF".equals(leaderAge) || ageSpanYears != null;
  }

  /** {@code options} of a request body; 400 {@code VALIDATION_FAILED} with the field otherwise. */
  public static AutoOptions parse(JsonNode node) {
    if (node == null || !node.isObject()) {
      throw invalid("options");
    }
    String gender = text(node.get("gender"));
    if (!"MIX".equals(gender) && !"SEPARATE".equals(gender)) {
      throw invalid("options.gender");
    }
    String leaderAge = text(node.get("leaderAge"));
    if (!"OFF".equals(leaderAge) && !"YOUNGER".equals(leaderAge) && !"UP_TO".equals(leaderAge)) {
      throw invalid("options.leaderAge");
    }
    Integer leaderAgeYears = years(node.get("leaderAgeYears"), LEADER_AGE_MAX);
    if ("UP_TO".equals(leaderAge) != (leaderAgeYears != null)) {
      throw invalid("options.leaderAgeYears");
    }
    Integer ageSpanYears = years(node.get("ageSpanYears"), AGE_SPAN_MAX);
    if (node.has("ageSpanYears") && !node.get("ageSpanYears").isNull() && ageSpanYears == null) {
      throw invalid("options.ageSpanYears");
    }
    return new AutoOptions(gender, leaderAge, leaderAgeYears, ageSpanYears);
  }

  private static String text(JsonNode node) {
    return node == null || !node.isString() ? null : node.asString();
  }

  /** Null when absent or null; 400 when present but not a whole number in 0…max. */
  private static Integer years(JsonNode node, int max) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isIntegralNumber() || !node.canConvertToInt()) {
      throw invalid("options");
    }
    int value = node.asInt();
    if (value < 0 || value > max) {
      throw invalid("options");
    }
    return value;
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
