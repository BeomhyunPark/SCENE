package app.scene.event.group.separation;

import java.util.UUID;

/**
 * One stored pair with both people as the board shows them now; group fields null when unassigned.
 */
public record SeparationRow(
    UUID id,
    UUID participantA,
    String nameA,
    UUID groupIdA,
    String groupNameA,
    UUID participantB,
    String nameB,
    UUID groupIdB,
    String groupNameB) {}
