package app.scene.event.sharecard;

import java.util.UUID;

/**
 * What a messenger shows for the event's address (DEC-174). {@code description} is the days and the
 * place, null without either. {@code posterId} is null without a poster. {@code canEdit}: may this
 * operator put, change or take away the poster now.
 */
public record ShareCard(String title, String description, UUID posterId, boolean canEdit) {}
