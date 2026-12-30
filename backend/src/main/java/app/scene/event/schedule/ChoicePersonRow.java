package app.scene.event.schedule;

import java.util.UUID;

/** One submitted applicant and their pick of an item, null for none (DEC-189). */
public record ChoicePersonRow(
    UUID participantId, UUID applicationId, String name, String cohort, UUID choiceId) {}
