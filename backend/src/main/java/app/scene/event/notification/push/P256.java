package app.scene.event.notification.push;

import java.math.BigInteger;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;

/** P-256 keys from and to the raw forms web push uses, with the JDK only (no new dependency). */
final class P256 {

  static final int POINT_LENGTH = 65;
  static final int SCALAR_LENGTH = 32;

  private static final ECParameterSpec PARAMS = params();

  private P256() {}

  /** A 65-byte uncompressed point ({@code 0x04 || x || y}) on the curve. */
  static ECPublicKey publicKey(byte[] raw) throws GeneralSecurityException {
    if (raw.length != POINT_LENGTH || raw[0] != 0x04) {
      throw new GeneralSecurityException("not an uncompressed P-256 point");
    }
    BigInteger x = new BigInteger(1, Arrays.copyOfRange(raw, 1, 33));
    BigInteger y = new BigInteger(1, Arrays.copyOfRange(raw, 33, 65));
    BigInteger p = ((java.security.spec.ECFieldFp) PARAMS.getCurve().getField()).getP();
    BigInteger a = PARAMS.getCurve().getA();
    BigInteger b = PARAMS.getCurve().getB();
    if (x.compareTo(p) >= 0
        || y.compareTo(p) >= 0
        || !y.multiply(y)
            .subtract(x.pow(3).add(a.multiply(x)).add(b))
            .mod(p)
            .equals(BigInteger.ZERO)) {
      throw new GeneralSecurityException("point is not on P-256");
    }
    return (ECPublicKey)
        KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), PARAMS));
  }

  static ECPrivateKey privateKey(byte[] raw) throws GeneralSecurityException {
    if (raw.length != SCALAR_LENGTH) {
      throw new GeneralSecurityException("not a 32-byte P-256 private value");
    }
    return (ECPrivateKey)
        KeyFactory.getInstance("EC")
            .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, raw), PARAMS));
  }

  static byte[] raw(ECPublicKey key) {
    byte[] out = new byte[POINT_LENGTH];
    out[0] = 0x04;
    put(key.getW().getAffineX(), out, 1);
    put(key.getW().getAffineY(), out, 33);
    return out;
  }

  static KeyPair generate() throws GeneralSecurityException {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    return generator.generateKeyPair();
  }

  private static void put(BigInteger value, byte[] out, int offset) {
    byte[] bytes = value.toByteArray();
    int skip = bytes.length > 32 ? bytes.length - 32 : 0;
    int len = bytes.length - skip;
    System.arraycopy(bytes, skip, out, offset + 32 - len, len);
  }

  private static ECParameterSpec params() {
    try {
      AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
      parameters.init(new ECGenParameterSpec("secp256r1"));
      return parameters.getParameterSpec(ECParameterSpec.class);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("P-256 is not available", e);
    }
  }
}
