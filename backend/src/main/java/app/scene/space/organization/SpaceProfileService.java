package app.scene.space.organization;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.OperatorAccessRepository;
import app.scene.common.tenant.SpaceMembership;
import app.scene.space.organization.mapper.SpaceProfileMapper;
import app.scene.space.terms.TermsAgreements;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Organization creation by someone who owns none, and its profile (DEC-097, DEC-172).
 *
 * <p>Create: a signed-in operator with a verified email who is not an {@code ACTIVE} {@code OWNER}
 * anywhere makes one space and becomes its {@code OWNER}; being a member elsewhere does not matter.
 * Concurrent creates by the same user are serialized on a per-user advisory lock, so only one space
 * is made; the other gets {@code 409 CONFLICT}. SCENE does not review the organization (DEC-036);
 * the creator confirms they may create it.
 *
 * <p>Profile: only an active space {@code OWNER} reads and replaces the four values. Access order
 * is the space path's: no membership row {@code 404 RESOURCE_NOT_FOUND}, {@code LEFT} {@code 403
 * NOT_A_MEMBER}, another role {@code 403 FORBIDDEN}. Field validation comes after that.
 */
@Service
public class SpaceProfileService {

  static final int NAME_MAX = 200;
  static final int REGION_MAX = 100;
  static final int CONTACT_PHONE_MAX = 50;
  static final int LEADER_NAME_MAX = 100;

  private static final String OWNER = "OWNER";
  private static final String AUTHORITY_CONFIRMED = "authorityConfirmed";
  private static final String TERMS_AGREED = "termsAgreed";
  private static final String VERSION = "version";
  private static final List<String> FIELDS =
      List.of("name", "region", "contactPhone", "leaderName");
  private static final Set<String> CREATE_KEYS =
      Set.of("name", "region", "contactPhone", "leaderName", AUTHORITY_CONFIRMED, TERMS_AGREED);
  private static final Set<String> UPDATE_KEYS = Set.copyOf(FIELDS);

  private final SpaceProfileMapper spaces;
  private final OperatorAccess access;
  private final OperatorAccessRepository memberships;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final ApplicationEventPublisher published;
  private final TermsAgreements terms;

  public SpaceProfileService(
      SpaceProfileMapper spaces,
      OperatorAccess access,
      OperatorAccessRepository memberships,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      ApplicationEventPublisher published,
      TermsAgreements terms) {
    this.spaces = spaces;
    this.access = access;
    this.memberships = memberships;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
    this.published = published;
    this.terms = terms;
  }

  /**
   * Order: no verified email {@code 403 EMAIL_NOT_VERIFIED}, already an active owner {@code 409
   * CONFLICT} (checked under the per-user lock), then the body.
   */
  @Transactional
  public CreatedSpace create(UUID actorId, String sessionEmail, JsonNode body) {
    if (sessionEmail == null || sessionEmail.isBlank()) {
      throw new SceneException(ErrorCode.EMAIL_NOT_VERIFIED);
    }
    spaces.lockCreator(actorId);
    if (memberships.countOwnedSpaces(actorId) > 0) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    Values values = parse(body, CREATE_KEYS);
    JsonNode confirmed = body.get(AUTHORITY_CONFIRMED);
    if (confirmed == null || !confirmed.isBoolean() || !confirmed.asBoolean()) {
      throw field(AUTHORITY_CONFIRMED);
    }
    if (!isTrue(body.get(TERMS_AGREED))) {
      throw field(TERMS_AGREED);
    }
    UUID spaceId = UUID.randomUUID();
    spaces.insertSpace(
        spaceId, values.name(), values.region(), values.contactPhone(), values.leaderName());
    spaces.insertOwner(spaceId, actorId);
    terms.agree(spaceId, actorId);
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put(AUTHORITY_CONFIRMED, true);
    detail.put("termsVersion", TermsAgreements.CURRENT);
    audit(spaceId, actorId, AuditActions.SPACE_CREATED, detail);
    published.publishEvent(new SpaceCreated(spaceId, values.name()));
    return new CreatedSpace(spaceId, values.name(), OWNER);
  }

  /**
   * An organization made before the terms (or before their current version) agrees now. Only an
   * active {@code OWNER}; the body names the version the screen showed, so a screen that showed an
   * older version cannot agree to a newer one. Agreeing twice writes nothing the second time.
   */
  @Transactional
  public void agreeTerms(UUID actorId, UUID spaceId, JsonNode body) {
    requireOwner(actorId, spaceId);
    JsonNode version = body == null || !body.isObject() ? null : body.get(VERSION);
    if (body == null
        || body.size() != 1
        || version == null
        || !version.isString()
        || !TermsAgreements.CURRENT.equals(version.asString())) {
      throw field(VERSION);
    }
    if (terms.agree(spaceId, actorId)) {
      audit(
          spaceId,
          actorId,
          AuditActions.TERMS_AGREED,
          Map.of("termsVersion", TermsAgreements.CURRENT));
    }
  }

  private static boolean isTrue(JsonNode node) {
    return node != null && node.isBoolean() && node.asBoolean();
  }

  @Transactional(readOnly = true)
  public SpaceProfile read(UUID actorId, UUID spaceId) {
    requireOwner(actorId, spaceId);
    SpaceProfile profile = spaces.find(spaceId);
    if (profile == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return profile;
  }

  /** Replaces all four values. The audit row names the changed fields, never their values. */
  @Transactional
  public SpaceProfile replace(UUID actorId, UUID spaceId, JsonNode body) {
    requireOwner(actorId, spaceId);
    Values values = parse(body, UPDATE_KEYS);
    SpaceProfile current = spaces.findForUpdate(spaceId);
    if (current == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    List<String> changed = new ArrayList<>();
    addIfChanged(changed, "name", current.name(), values.name());
    addIfChanged(changed, "region", current.region(), values.region());
    addIfChanged(changed, "contactPhone", current.contactPhone(), values.contactPhone());
    addIfChanged(changed, "leaderName", current.leaderName(), values.leaderName());
    if (!changed.isEmpty()) {
      spaces.update(
          spaceId, values.name(), values.region(), values.contactPhone(), values.leaderName());
      audit(spaceId, actorId, AuditActions.SPACE_PROFILE_UPDATED, Map.of("fields", changed));
    }
    return new SpaceProfile(
        spaceId, values.name(), values.region(), values.contactPhone(), values.leaderName());
  }

  private void requireOwner(UUID actorId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(actorId, spaceId);
    switch (membership.kind()) {
      case ABSENT -> throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      case ENDED -> throw new SceneException(ErrorCode.NOT_A_MEMBER);
      case ACTIVE -> {}
    }
    if (!OWNER.equals(membership.role())) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  private static void addIfChanged(List<String> changed, String key, String before, String after) {
    if (!Objects.equals(before, after)) {
      changed.add(key);
    }
  }

  /** All four are required strings, stripped, non-empty and within their length. */
  private static Values parse(JsonNode body, Set<String> allowed) {
    if (body == null || !body.isObject()) {
      throw field("name");
    }
    for (String key : body.propertyNames()) {
      if (!allowed.contains(key)) {
        throw field(key);
      }
    }
    return new Values(
        required(body, "name", NAME_MAX),
        required(body, "region", REGION_MAX),
        contactPhone(required(body, "contactPhone", CONTACT_PHONE_MAX)),
        required(body, "leaderName", LEADER_NAME_MAX));
  }

  /** One hyphenated Korean phone number (DEC-097); see {@link KoreanPhoneNumbers}. */
  private static String contactPhone(String raw) {
    return KoreanPhoneNumbers.normalize(raw).orElseThrow(() -> field("contactPhone"));
  }

  private static String required(JsonNode body, String key, int max) {
    JsonNode node = body.get(key);
    if (node == null || !node.isString()) {
      throw field(key);
    }
    String value = node.asString().strip();
    if (value.isEmpty()
        || value.length() > max
        || value.chars().anyMatch(Character::isISOControl)) {
      throw field(key);
    }
    return value;
  }

  private void audit(UUID spaceId, UUID actorId, String action, Map<String, Object> detail) {
    auditLogs.save(
        spaceId, null, actorId, action, json.writeValueAsString(detail), clock.instant());
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }

  private record Values(String name, String region, String contactPhone, String leaderName) {}
}
