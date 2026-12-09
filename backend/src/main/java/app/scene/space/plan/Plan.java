package app.scene.space.plan;

/**
 * The plans an organization can be on (#889, decided 2026-12-09 as working values before paid plans
 * exist). A plan limits how many events are in progress ({@code DRAFT} or {@code ACTIVE}) at once;
 * ended and archived events do not count. {@code activeEventLimit} null means no limit. A year
 * costs ten months.
 */
public enum Plan {
  FREE("무료", 0, 1),
  STANDARD("스탠다드", 19_000, 5),
  PRO("프로", 49_000, null);

  /** Shown next to the yearly toggle: ten months for twelve is about 17% off. */
  public static final int YEARLY_DISCOUNT_PERCENT = 17;

  private final String displayName;
  private final long monthlyPrice;
  private final Integer activeEventLimit;

  Plan(String displayName, long monthlyPrice, Integer activeEventLimit) {
    this.displayName = displayName;
    this.monthlyPrice = monthlyPrice;
    this.activeEventLimit = activeEventLimit;
  }

  public String displayName() {
    return displayName;
  }

  public long monthlyPrice() {
    return monthlyPrice;
  }

  public long yearlyPrice() {
    return monthlyPrice * 10;
  }

  public Integer activeEventLimit() {
    return activeEventLimit;
  }
}
