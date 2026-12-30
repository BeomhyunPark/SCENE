package app.scene.event.audience;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Who an item (notice, schedule item) is for, stored as one {@code jsonb} value in this exact shape
 * (DEC-080 §8): {@code [{"type": "ALL"}]}. The list means a union. A picked type of a notice
 * (DEC-178) also has {@code ids}: {@code [{"type": "RIDE", "ids": [...]}]}.
 *
 * <p>A schedule item goes through {@link #parse}: exactly one entry, {@code type} one of {@code
 * ALL}, {@code LEADERS}, {@code STAFF}, no {@code ids} or other key; anything else is {@code 400
 * VALIDATION_FAILED} with field {@code audience}. Stored values go back through {@link #read},
 * which never fails: an unknown or broken entry keeps its raw type and {@link ParticipantAudience}
 * treats it as visible to nobody, so a value written by a newer server does not leak to
 * participants.
 */
public record Audience(List<Entry> entries) {

  public static final String FIELD = "audience";

  /** Ids of one kind in one notice, far above any event's groups, rides or rooms. */
  static final int IDS_MAX = 300;

  /**
   * One entry. {@code type} is the stored text; {@link #known()} is null for an unknown one. {@code
   * ids} is empty but for a type with ids, and sorted, so the same choice is always equal.
   */
  public record Entry(String type, List<UUID> ids) {

    public Entry {
      ids = List.copyOf(new TreeSet<>(ids));
    }

    public Entry(String type) {
      this(type, List.of());
    }

    public AudienceType known() {
      for (AudienceType value : AudienceType.values()) {
        if (value.name().equals(type)) {
          return value;
        }
      }
      return null;
    }
  }

  public Audience {
    entries = List.copyOf(entries);
  }

  public static Audience of(AudienceType type) {
    return new Audience(List.of(new Entry(type.name())));
  }

  /** Checks a request value. Throws {@code 400 VALIDATION_FAILED} (field {@code audience}). */
  public static Audience parse(JsonNode node) {
    if (node == null || !node.isArray() || node.size() != 1) {
      throw invalid();
    }
    return new Audience(List.of(entry(node.get(0))));
  }

  private static Entry entry(JsonNode entry) {
    if (entry == null || !entry.isObject()) {
      throw invalid();
    }
    for (String key : entry.propertyNames()) {
      if (!"type".equals(key)) {
        throw invalid();
      }
    }
    JsonNode type = entry.get("type");
    if (type == null || !type.isString()) {
      throw invalid();
    }
    Entry parsed = new Entry(type.asString());
    if (parsed.known() == null || parsed.known().picked()) {
      throw invalid();
    }
    return parsed;
  }

  /**
   * A notice's audience (#1216, #1218, DEC-178): different types, any mix of {@code ALL}
   * (participants), {@code LEADERS}, {@code STAFF}, {@code GROUP}, {@code RIDE}, {@code ROOM} (each
   * with one or more {@code ids}) and {@code UNPAID}. Stored in that order; next to {@code ALL} the
   * other participant types are dropped, since it already holds them. A repeated type is invalid.
   * Whether the ids exist is the caller's check.
   */
  public static Audience parseNotice(JsonNode node) {
    if (node == null
        || !node.isArray()
        || node.isEmpty()
        || node.size() > AudienceType.values().length) {
      throw invalid();
    }
    Map<AudienceType, Entry> found = new EnumMap<>(AudienceType.class);
    for (JsonNode one : node) {
      Entry entry = noticeEntry(one);
      if (found.put(entry.known(), entry) != null) {
        throw invalid();
      }
    }
    if (found.containsKey(AudienceType.ALL)) {
      found.keySet().removeIf(type -> type != AudienceType.ALL && type != AudienceType.STAFF);
    }
    return new Audience(List.copyOf(found.values()));
  }

  private static Entry noticeEntry(JsonNode node) {
    JsonNode type = node == null || !node.isObject() ? null : node.get("type");
    AudienceType known =
        type == null || !type.isString() ? null : new Entry(type.asString()).known();
    if (known == null || !known.hasIds()) {
      return known == AudienceType.UNPAID && node.size() == 1
          ? new Entry(known.name())
          : entry(node);
    }
    JsonNode ids = node.get("ids");
    if (node.size() != 2
        || ids == null
        || !ids.isArray()
        || ids.isEmpty()
        || ids.size() > IDS_MAX) {
      throw invalid();
    }
    List<UUID> out = new ArrayList<>();
    for (JsonNode id : ids) {
      UUID parsed = uuid(id);
      if (parsed == null) {
        throw invalid();
      }
      out.add(parsed);
    }
    return new Entry(known.name(), out);
  }

  private static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      return null;
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException broken) {
      return null;
    }
  }

  /** Reads a stored value. Never throws; a broken value is an audience nobody sees. */
  public static Audience read(JsonMapper json, String value) {
    if (value == null) {
      return new Audience(List.of());
    }
    try {
      JsonNode node = json.readTree(value);
      List<Entry> out = new ArrayList<>();
      if (node != null && node.isArray()) {
        for (JsonNode entry : node) {
          JsonNode type = entry == null ? null : entry.get("type");
          List<UUID> ids = new ArrayList<>();
          JsonNode stored = entry == null ? null : entry.get("ids");
          if (stored != null && stored.isArray()) {
            for (JsonNode id : stored) {
              UUID parsed = uuid(id);
              if (parsed != null) {
                ids.add(parsed);
              }
            }
          }
          out.add(new Entry(type != null && type.isString() ? type.asString() : "", ids));
        }
      }
      return new Audience(out);
    } catch (RuntimeException broken) {
      return new Audience(List.of());
    }
  }

  /** The stored text, for example {@code [{"type":"ALL"}]}. */
  public String toJson(JsonMapper json) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (Entry entry : entries) {
      Map<String, Object> one = new LinkedHashMap<>();
      one.put("type", entry.type());
      if (!entry.ids().isEmpty()) {
        one.put("ids", entry.ids());
      }
      out.add(one);
    }
    return json.writeValueAsString(out);
  }

  /** Whether some participant can see it (any known type but {@code STAFF}). */
  public boolean includesParticipants() {
    return has(AudienceType.ALL) || has(AudienceType.LEADERS) || picked();
  }

  /** Whether it is exactly {@code LEADERS} for participants (no {@code ALL}, nothing picked). */
  public boolean leadersOnly() {
    return has(AudienceType.LEADERS) && !has(AudienceType.ALL) && !picked();
  }

  /** Whether it holds a picked type (DEC-178). */
  public boolean picked() {
    for (Entry entry : entries) {
      if (entry.known() != null && entry.known().picked()) {
        return true;
      }
    }
    return false;
  }

  /** The {@code ids} of {@code type}, empty when it is not in the audience. */
  public List<UUID> ids(AudienceType type) {
    for (Entry entry : entries) {
      if (entry.known() == type) {
        return entry.ids();
      }
    }
    return List.of();
  }

  public boolean has(AudienceType type) {
    for (Entry entry : entries) {
      if (entry.known() == type) {
        return true;
      }
    }
    return false;
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", FIELD));
  }
}
