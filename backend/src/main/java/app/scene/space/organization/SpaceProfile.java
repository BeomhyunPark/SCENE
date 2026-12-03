package app.scene.space.organization;

import java.util.UUID;

/**
 * The four values a creator enters, read and edited on organization settings (DEC-097). A space
 * made before them (the bootstrap space, DEC-069) has {@code null} for the three newer ones.
 */
public record SpaceProfile(
    UUID spaceId, String name, String region, String contactPhone, String leaderName) {}
