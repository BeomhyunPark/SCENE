package app.scene.event.checkin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET …/name-tags} (명찰 인쇄, #963): what one printed name tag needs, from data that already
 * exists. Group and room are the latest publications' (never the working copy). {@code
 * groupsPublishedAt} and {@code roomsPublishedAt} are null before the first publication, and then
 * every {@code group} or {@code room} is null. {@code groups} lists the published groups that have
 * at least one tag, in board order, so the screen can offer "조 하나만". {@code items} are already in
 * print order: by group in board order, unassigned last, then by name.
 */
public record NameTags(
    Instant groupsPublishedAt,
    Instant roomsPublishedAt,
    List<GroupCount> groups,
    List<Item> items) {

  public record GroupCount(UUID groupId, String name, int count) {}

  public record GroupRef(UUID groupId, String name) {}

  public record Room(String name) {}

  /** {@code code} is the participant's arrival QR value, the same one their own screen shows. */
  public record Item(
      UUID participantId, String name, String cohort, GroupRef group, Room room, String code) {}
}
