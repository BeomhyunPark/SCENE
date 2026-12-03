package app.scene.event.entry;

import java.util.UUID;

/**
 * Public read of a code. {@code formId} is the form taking applications, or null when applications
 * are not open; the screen then opens the participant sign-in.
 */
public record PublicEntry(UUID eventId, UUID formId) {}
