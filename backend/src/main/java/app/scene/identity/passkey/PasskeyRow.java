package app.scene.identity.passkey;

import java.time.Instant;
import java.util.UUID;

/** One {@code operator_passkeys} row. */
record PasskeyRow(
    byte[] credentialId,
    UUID userId,
    byte[] publicKeyCose,
    long signatureCount,
    String label,
    Instant createdAt,
    Instant lastUsedAt) {}
