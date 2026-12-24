package app.scene.identity.passkey;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 비상 번호 (#1406): {@link #COUNT} one-time codes per account, shown once. Five wrong codes in a row
 * stop tries for {@link #BLOCK}. A code is 10 letters and digits without look-alikes (about 49 bits).
 */
@Component
class RecoveryCodes {

  static final int COUNT = 8;
  static final int FAILURES = 5;
  static final Duration BLOCK = Duration.ofMinutes(15);
  private static final char[] ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".toCharArray();

  private final RecoveryCodeMapper rows;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();
  private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(10);
  private final Map<UUID, Failures> failures = new ConcurrentHashMap<>();

  RecoveryCodes(RecoveryCodeMapper rows, Clock clock) {
    this.rows = rows;
    this.clock = clock;
  }

  private record Failures(int count, Instant until) {}

  /** New codes in place of the old ones. The plain codes leave only in this answer. */
  @Transactional
  List<String> replace(UUID userId) {
    rows.deleteAll(userId);
    Instant now = clock.instant();
    List<String> codes = new ArrayList<>();
    for (int i = 0; i < COUNT; i++) {
      String code = code();
      rows.insert(UUID.randomUUID(), userId, encoder.encode(normalize(code)), now);
      codes.add(code);
    }
    return codes;
  }

  int left(UUID userId) {
    return rows.findUnused(userId).size();
  }

  /** True when the code was one of the account's unused codes; it is used up. */
  @Transactional
  boolean use(UUID userId, String typed) {
    Instant now = clock.instant();
    Failures current = failures.get(userId);
    if (current != null && current.until() != null && now.isBefore(current.until())) {
      return false;
    }
    String code = normalize(typed);
    if (code.length() == 10) {
      for (RecoveryCodeMapper.Code row : rows.findUnused(userId)) {
        if (encoder.matches(code, row.codeHash()) && rows.use(row.id(), now) == 1) {
          failures.remove(userId);
          return true;
        }
      }
    }
    int count = current == null ? 1 : current.count() + 1;
    failures.put(userId, new Failures(count, count >= FAILURES ? now.plus(BLOCK) : null));
    if (count >= FAILURES) {
      failures.put(userId, new Failures(0, now.plus(BLOCK)));
    }
    return false;
  }

  static String normalize(String typed) {
    return typed == null ? "" : typed.replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT);
  }

  private String code() {
    StringBuilder out = new StringBuilder(11);
    for (int i = 0; i < 10; i++) {
      if (i == 5) {
        out.append('-');
      }
      out.append(ALPHABET[random.nextInt(ALPHABET.length)]);
    }
    return out.toString();
  }
}
