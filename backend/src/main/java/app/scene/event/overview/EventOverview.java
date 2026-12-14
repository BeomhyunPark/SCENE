package app.scene.event.overview;

/**
 * 행사 개요 (#1208): why the event is held, who it is for, and its budget in won. Each may be null; an
 * event never given one reads as all null.
 */
public record EventOverview(String purpose, String audience, Long budgetWon) {

  public static final EventOverview EMPTY = new EventOverview(null, null, null);

  public boolean isEmpty() {
    return purpose == null && audience == null && budgetWon == null;
  }
}
