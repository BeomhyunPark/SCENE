package app.scene.space.organization;

import java.util.UUID;

/** Published inside the transaction that makes a space (#1392). Act on it after the commit. */
public record SpaceCreated(UUID spaceId, String name) {}
