package app.scene.space.terms;

import java.time.Clock;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 이용약관 동의 rows (V82). The terms an organization's representative agrees to cover entrusting
 * participant data to SCENE and SCENE passing it on to the providers named in the privacy policy
 * (개인정보 보호법 제26조제6항). A new version of the terms is a new {@link #CURRENT} value: every
 * organization is then asked again, and its earlier rows stay.
 */
@Component
public class TermsAgreements {

  /** The version of the terms the screen shows, the effective date of /terms. */
  public static final String CURRENT = "2026-12-24";

  private final TermsAgreementMapper agreements;
  private final Clock clock;

  public TermsAgreements(TermsAgreementMapper agreements, Clock clock) {
    this.agreements = agreements;
    this.clock = clock;
  }

  /**
   * Records that {@code userId} agreed to the current terms for {@code spaceId}, once per version.
   * False when the space had already agreed to it.
   */
  public boolean agree(UUID spaceId, UUID userId) {
    return agreements.insert(UUID.randomUUID(), spaceId, userId, CURRENT, clock.instant()) == 1;
  }

  /** The ones of {@code spaceIds} that agreed to the current terms. */
  public Set<UUID> agreed(Collection<UUID> spaceIds) {
    if (spaceIds.isEmpty()) {
      return Set.of();
    }
    return Set.copyOf(agreements.findAgreed(List.copyOf(spaceIds), CURRENT));
  }
}
