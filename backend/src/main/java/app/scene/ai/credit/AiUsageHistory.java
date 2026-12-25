package app.scene.ai.credit;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Who used which AI, when, for how many credits (DEC-164). An active OWNER of the asked space sees
 * every call of it; anyone else sees their own calls, in whatever space the event was.
 */
@Component
public class AiUsageHistory {

  public static final int LIMIT_DEFAULT = 30;
  public static final int LIMIT_MAX = 50;

  private final AiCreditMapper mapper;
  private final AiCredits credits;
  private final OperatorAccess access;

  public AiUsageHistory(AiCreditMapper mapper, AiCredits credits, OperatorAccess access) {
    this.mapper = mapper;
    this.credits = credits;
    this.access = access;
  }

  /** {@code spaceId} is null for someone in no organization, who only works on its events. */
  @Transactional(readOnly = true)
  public AiUsagePage page(UUID userId, UUID spaceId, Long before, Integer limit) {
    if (before != null && before < 1) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "before"));
    }
    if (limit != null && (limit < 1 || limit > LIMIT_MAX)) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "limit"));
    }
    int size = limit == null ? LIMIT_DEFAULT : limit;
    boolean everyone = spaceId != null && owner(userId, spaceId);
    List<AiUsageRow> rows =
        everyone
            ? mapper.findSpaceUsage(spaceId, before, size + 1)
            : mapper.findUserUsage(userId, before, size + 1);
    boolean more = rows.size() > size;
    List<AiUsageRow> items = more ? rows.subList(0, size) : rows;
    return new AiUsagePage(
        items,
        spaceId == null ? null : credits.balance(spaceId),
        more ? items.get(size - 1).seq() : null);
  }

  private boolean owner(UUID userId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(userId, spaceId);
    return switch (membership.kind()) {
      case ABSENT -> throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      case ENDED -> throw new SceneException(ErrorCode.NOT_A_MEMBER);
      case ACTIVE -> SpaceMembership.OWNER.equals(membership.role());
    };
  }
}
