package app.scene.event.expense;

/** {@code event_expense_settings}: the budget and the other incomes as JSON text (DEC-159). */
public record ExpenseSettingsRow(Integer budget, String incomes, int version) {}
