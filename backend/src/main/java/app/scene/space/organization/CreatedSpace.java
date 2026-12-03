package app.scene.space.organization;

import java.util.UUID;

/** The new space in the shape of a {@code GET /spaces} item; the creator is its {@code OWNER}. */
public record CreatedSpace(UUID spaceId, String name, String role) {}
