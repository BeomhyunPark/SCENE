package app.scene.event.task;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/**
 * Detail and command body: {@link TaskStateResponse} plus {@code title}. {@code outcome} is null
 * here. {@code startDate} and {@code dueDate} are optional dates (#475). A 409 body keeps the
 * progress task shape and does not add {@code title}, the dates, or {@code description}. {@code
 * description} is null when the task has none (the list does not carry it). {@code starred} is the
 * one importance mark (#1138). {@code teamId} is the task's team (#1273), null for the 준비팀.
 */
public record TaskCommandResponse(
    UUID taskId,
    String title,
    String status,
    int version,
    TaskStateResponse.Checklist checklist,
    List<TaskAssignee> assignees,
    UUID completedByUserId,
    String completedByDisplayName,
    Instant completedAt,
    TaskStateResponse.Actions actions,
    String outcome,
    LocalDate startDate,
    LocalDate dueDate,
    @JsonFormat(pattern = "HH:mm") LocalTime startTime,
    @JsonFormat(pattern = "HH:mm") LocalTime dueTime,
    String description,
    boolean starred,
    UUID teamId) {}
