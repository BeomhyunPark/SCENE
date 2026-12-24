package app.scene.identity.access;

import java.time.Instant;
import java.util.UUID;

/**
 * An operator signed in from a browser SCENE has not seen for that account (DEC-161). Published
 * after the sign-in, which it never stops. {@code email} is the verified Google address of the
 * session, or null; {@code device} is a short label such as {@code Windows · Chrome}.
 */
public record NewDeviceSignedIn(UUID userId, String email, String device, Instant at) {}
