package app.scene.identity.passkey;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

/**
 * A software passkey for tests: one ES256 key, "none" attestation, user present and verified. It
 * builds the JSON a browser hands back from {@code navigator.credentials.create} and {@code get}.
 */
final class SoftPasskey {

  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();

  final byte[] credentialId = new byte[16];
  private final KeyPair keys;
  private final String rpId;
  private final String origin;
  private int counter;

  SoftPasskey(String rpId, String origin) throws Exception {
    this.rpId = rpId;
    this.origin = origin;
    new java.security.SecureRandom().nextBytes(credentialId);
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    keys = generator.generateKeyPair();
  }

  String id() {
    return B64.encodeToString(credentialId);
  }

  /** The registration response for a challenge (base64url, as the options carry it). */
  String create(String challenge) throws Exception {
    byte[] clientData = clientData("webauthn.create", challenge);
    ByteArrayOutputStream auth = authData(true);
    auth.write(new byte[16]); // AAGUID
    auth.write((credentialId.length >> 8) & 0xff);
    auth.write(credentialId.length & 0xff);
    auth.write(credentialId);
    auth.write(coseKey());
    ByteArrayOutputStream attestation = new ByteArrayOutputStream();
    attestation.write(0xa3); // map of 3
    text(attestation, "fmt");
    text(attestation, "none");
    text(attestation, "attStmt");
    attestation.write(0xa0);
    text(attestation, "authData");
    bytes(attestation, auth.toByteArray());
    return "{\"id\":\""
        + id()
        + "\",\"rawId\":\""
        + id()
        + "\",\"type\":\"public-key\",\"clientExtensionResults\":{},\"response\":{"
        + "\"clientDataJSON\":\""
        + B64.encodeToString(clientData)
        + "\",\"attestationObject\":\""
        + B64.encodeToString(attestation.toByteArray())
        + "\",\"transports\":[\"internal\"]}}";
  }

  /** The assertion response for a challenge, signed with this key. */
  String get(String challenge, byte[] userHandle) throws Exception {
    byte[] clientData = clientData("webauthn.get", challenge);
    byte[] auth = authData(false).toByteArray();
    Signature signer = Signature.getInstance("SHA256withECDSA");
    signer.initSign(keys.getPrivate());
    signer.update(auth);
    signer.update(MessageDigest.getInstance("SHA-256").digest(clientData));
    return "{\"id\":\""
        + id()
        + "\",\"rawId\":\""
        + id()
        + "\",\"type\":\"public-key\",\"clientExtensionResults\":{},\"response\":{"
        + "\"clientDataJSON\":\""
        + B64.encodeToString(clientData)
        + "\",\"authenticatorData\":\""
        + B64.encodeToString(auth)
        + "\",\"signature\":\""
        + B64.encodeToString(signer.sign())
        + "\",\"userHandle\":\""
        + B64.encodeToString(userHandle)
        + "\"}}";
  }

  private byte[] clientData(String type, String challenge) {
    return ("{\"type\":\""
            + type
            + "\",\"challenge\":\""
            + challenge
            + "\",\"origin\":\""
            + origin
            + "\",\"crossOrigin\":false}")
        .getBytes(StandardCharsets.UTF_8);
  }

  private ByteArrayOutputStream authData(boolean attested) throws Exception {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    out.write(MessageDigest.getInstance("SHA-256").digest(rpId.getBytes(StandardCharsets.UTF_8)));
    int flags = 0x01 | 0x04; // user present, user verified
    if (attested) {
      flags |= 0x40;
    }
    out.write(flags);
    out.write(ByteBuffer.allocate(4).putInt(++counter).array());
    return out;
  }

  private byte[] coseKey() {
    ECPublicKey key = (ECPublicKey) keys.getPublic();
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    out.write(0xa5); // map of 5
    out.write(0x01); // kty
    out.write(0x02); // EC2
    out.write(0x03); // alg
    out.write(0x26); // -7 ES256
    out.write(0x20); // crv (-1)
    out.write(0x01); // P-256
    out.write(0x21); // x (-2)
    bytes(out, fixed(key.getW().getAffineX()));
    out.write(0x22); // y (-3)
    bytes(out, fixed(key.getW().getAffineY()));
    return out.toByteArray();
  }

  private static byte[] fixed(BigInteger value) {
    byte[] raw = value.toByteArray();
    byte[] out = new byte[32];
    int copy = Math.min(raw.length, 32);
    System.arraycopy(raw, raw.length - copy, out, 32 - copy, copy);
    return out;
  }

  private static void text(ByteArrayOutputStream out, String value) {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    head(out, 0x60, bytes.length);
    out.writeBytes(bytes);
  }

  private static void bytes(ByteArrayOutputStream out, byte[] value) {
    head(out, 0x40, value.length);
    out.writeBytes(value);
  }

  private static void head(ByteArrayOutputStream out, int major, int length) {
    if (length < 24) {
      out.write(major | length);
    } else if (length < 256) {
      out.write(major | 24);
      out.write(length);
    } else {
      out.write(major | 25);
      out.write((length >> 8) & 0xff);
      out.write(length & 0xff);
    }
  }
}
