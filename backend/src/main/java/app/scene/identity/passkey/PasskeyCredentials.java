package app.scene.identity.passkey;

import com.yubico.webauthn.CredentialRepository;
import com.yubico.webauthn.RegisteredCredential;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.PublicKeyCredentialDescriptor;
import java.nio.ByteBuffer;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * The library's view of {@code operator_passkeys}. The WebAuthn user name is the account id and the
 * user handle is its 16 bytes, so no email or name goes to the device.
 */
@Component
class PasskeyCredentials implements CredentialRepository {

  private final PasskeyMapper rows;

  PasskeyCredentials(PasskeyMapper rows) {
    this.rows = rows;
  }

  static ByteArray handle(UUID userId) {
    ByteBuffer buffer = ByteBuffer.allocate(16);
    buffer.putLong(userId.getMostSignificantBits());
    buffer.putLong(userId.getLeastSignificantBits());
    return new ByteArray(buffer.array());
  }

  static Optional<UUID> user(ByteArray handle) {
    byte[] bytes = handle.getBytes();
    if (bytes.length != 16) {
      return Optional.empty();
    }
    ByteBuffer buffer = ByteBuffer.wrap(bytes);
    return Optional.of(new UUID(buffer.getLong(), buffer.getLong()));
  }

  @Override
  public Set<PublicKeyCredentialDescriptor> getCredentialIdsForUsername(String username) {
    return parse(username).stream()
        .flatMap(id -> rows.findByUser(id).stream())
        .map(
            row ->
                PublicKeyCredentialDescriptor.builder()
                    .id(new ByteArray(row.credentialId()))
                    .build())
        .collect(Collectors.toSet());
  }

  @Override
  public Optional<ByteArray> getUserHandleForUsername(String username) {
    return parse(username).map(PasskeyCredentials::handle);
  }

  @Override
  public Optional<String> getUsernameForUserHandle(ByteArray userHandle) {
    return user(userHandle).map(UUID::toString);
  }

  @Override
  public Optional<RegisteredCredential> lookup(ByteArray credentialId, ByteArray userHandle) {
    PasskeyRow row = rows.find(credentialId.getBytes());
    if (row == null || !handle(row.userId()).equals(userHandle)) {
      return Optional.empty();
    }
    return Optional.of(credential(row));
  }

  @Override
  public Set<RegisteredCredential> lookupAll(ByteArray credentialId) {
    PasskeyRow row = rows.find(credentialId.getBytes());
    return row == null ? Set.of() : Set.of(credential(row));
  }

  private static RegisteredCredential credential(PasskeyRow row) {
    return RegisteredCredential.builder()
        .credentialId(new ByteArray(row.credentialId()))
        .userHandle(handle(row.userId()))
        .publicKeyCose(new ByteArray(row.publicKeyCose()))
        .signatureCount(row.signatureCount())
        .build();
  }

  private static Optional<UUID> parse(String username) {
    try {
      return Optional.of(UUID.fromString(username));
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
  }
}
