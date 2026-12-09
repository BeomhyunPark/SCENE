package app.scene.space.plan;

import java.util.List;

/**
 * The plan tab (#889). {@code current} is a {@link Plan} name. {@code limitEnforced} false means
 * the limit is shown but creating events is not refused.
 */
public record SpacePlanView(
    String current,
    long activeEvents,
    boolean limitEnforced,
    int yearlyDiscountPercent,
    List<Item> plans) {

  public record Item(
      String code, String name, long monthlyPrice, long yearlyPrice, Integer activeEventLimit) {

    static Item of(Plan plan) {
      return new Item(
          plan.name(),
          plan.displayName(),
          plan.monthlyPrice(),
          plan.yearlyPrice(),
          plan.activeEventLimit());
    }
  }
}
