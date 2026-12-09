package app.scene.event.application;

import java.util.UUID;

/** The highest revision of the participant's application one operator opened (#844). */
public record ApplicationSeenRow(UUID participantId, int revision) {}
