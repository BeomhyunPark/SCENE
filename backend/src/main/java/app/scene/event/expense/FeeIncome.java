package app.scene.event.expense;

/** 회비 confirmed so far (DEC-132): how many people and the won they paid. */
public record FeeIncome(int paidCount, long received) {}
