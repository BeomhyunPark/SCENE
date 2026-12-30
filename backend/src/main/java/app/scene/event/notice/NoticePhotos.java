package app.scene.event.notice;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.mapper.NoticePhotoMapper;
import app.scene.event.schedule.paste.SchedulePaste;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Photos under a notice (DEC-185, api.md "공지"): up to {@link #MAX}, in order. They come in the
 * notice's own write, so no photo is ever left without a notice. Who may open one is decided by the
 * caller, by the same rule as the notice itself.
 */
@Component
public class NoticePhotos {

  public static final String FIELD = "photos";
  public static final int MAX = 5;
  public static final int BYTES_MAX = SchedulePaste.IMAGE_BYTES_MAX;
  static final String MEDIA_TYPE = "image/jpeg";

  /** One entry of a write: a photo the notice already has ({@code id}), or a new one. */
  record Entry(UUID id, byte[] data) {}

  private final NoticePhotoMapper photos;

  public NoticePhotos(NoticePhotoMapper photos) {
    this.photos = photos;
  }

  /**
   * {@code photos}, the whole list in order: {@code {photoId}} keeps one, {@code {mediaType, data}}
   * (JPEG, base64) adds one. Null when the key is absent; any other shape is {@code 400}.
   */
  static List<Entry> read(JsonNode body) {
    JsonNode value = body.get(FIELD);
    if (value == null) {
      return null;
    }
    if (!value.isArray() || value.size() > MAX) {
      throw invalid();
    }
    List<Entry> entries = new ArrayList<>();
    Set<UUID> kept = new HashSet<>();
    for (JsonNode item : value) {
      if (!item.isObject()) {
        throw invalid();
      }
      if (item.has("photoId")) {
        UUID id = uuid(item.get("photoId"));
        if (!kept.add(id)) {
          throw invalid();
        }
        entries.add(new Entry(id, null));
      } else {
        entries.add(new Entry(null, bytes(item)));
      }
    }
    return entries;
  }

  /** Photo ids by notice, in the order they show. No statement for no notices. */
  Map<UUID, List<UUID>> ids(UUID spaceId, UUID eventId, Collection<UUID> noticeIds) {
    Map<UUID, List<UUID>> out = new LinkedHashMap<>();
    if (!noticeIds.isEmpty()) {
      for (NoticePhotoIdRow row : photos.findIds(spaceId, eventId, noticeIds)) {
        out.computeIfAbsent(row.noticeId(), id -> new ArrayList<>()).add(row.id());
      }
    }
    return out;
  }

  List<UUID> ids(UUID spaceId, UUID eventId, UUID noticeId) {
    return ids(spaceId, eventId, List.of(noticeId)).getOrDefault(noticeId, List.of());
  }

  /** Whether {@code entries} differ from {@code current}. A kept id not in it is {@code 400}. */
  static boolean changes(List<Entry> entries, List<UUID> current) {
    for (Entry entry : entries) {
      if (entry.id() != null && !current.contains(entry.id())) {
        throw invalid();
      }
    }
    return !entries.stream().map(Entry::id).toList().equals(current);
  }

  /** Makes the notice's photos exactly {@code entries}. Under the event lock. */
  void replace(
      UUID spaceId,
      UUID eventId,
      UUID noticeId,
      List<UUID> current,
      List<Entry> entries,
      Instant now) {
    List<UUID> kept = entries.stream().map(Entry::id).toList();
    for (UUID id : current) {
      if (!kept.contains(id)) {
        photos.delete(spaceId, eventId, noticeId, id);
      }
    }
    for (int position = 0; position < entries.size(); position++) {
      Entry entry = entries.get(position);
      if (entry.id() == null) {
        photos.insert(UUID.randomUUID(), spaceId, eventId, noticeId, position, entry.data(), now);
      } else {
        photos.move(spaceId, eventId, noticeId, entry.id(), position);
      }
    }
  }

  NoticePhoto find(UUID spaceId, UUID eventId, UUID noticeId, UUID id) {
    NoticePhoto photo = photos.find(spaceId, eventId, noticeId, id);
    if (photo == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return photo;
  }

  private static UUID uuid(JsonNode node) {
    if (!node.isString()) {
      throw invalid();
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException e) {
      throw invalid();
    }
  }

  private static byte[] bytes(JsonNode item) {
    JsonNode type = item.get("mediaType");
    JsonNode data = item.get("data");
    if (type == null
        || !type.isString()
        || !MEDIA_TYPE.equals(type.asString())
        || data == null
        || !data.isString()) {
      throw invalid();
    }
    String base64 = data.asString();
    // Cheap bound before decoding: base64 is 4 characters for 3 bytes.
    if (base64.length() > (BYTES_MAX / 3 + 1) * 4) {
      throw invalid();
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(base64);
    } catch (IllegalArgumentException e) {
      throw invalid();
    }
    if (bytes.length > BYTES_MAX || !SchedulePaste.looksLike(MEDIA_TYPE, bytes)) {
      throw invalid();
    }
    return bytes;
  }

  private static SceneException invalid() {
    return NoticeService.invalid(FIELD);
  }
}
