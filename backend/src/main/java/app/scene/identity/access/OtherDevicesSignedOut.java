package app.scene.identity.access;

import java.util.UUID;

/**
 * The operator signed every other browser out (DEC-161). {@code keepEndpoint} is this browser's
 * push subscription, or null; every other one of the user's subscriptions goes.
 */
public record OtherDevicesSignedOut(UUID userId, String keepEndpoint) {}
