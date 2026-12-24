package app.scene.event.task;

import java.time.LocalDate;

/** An open task that is late or due soon (DEC-163): what "AI에게 물어보기" names to the model. */
public record DueTask(String title, LocalDate dueDate) {}
