package app.scene.event.checkin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET …/name-tags} (명찰 인쇄, #963, 명찰 편집기 #990): what one printed name tag needs, from data
 * that already exists. The group is the latest publication's (never the working copy). {@code
 * groupsPublishedAt} is null before the first publication, and then every {@code group} is null.
 * There is no room: the user decided the tag needs none (2026-12-10, DEC-119). {@code groups} lists
 * the published groups that have at least one tag, in board order, so the screen can offer "조 하나만".
 * {@code items} are already in print order: by group in board order, unassigned last, then by name.
 */
public record NameTags(Instant groupsPublishedAt, List<GroupCount> groups, List<Item> items) {

  public record GroupCount(UUID groupId, String name, int count) {}

  public record GroupRef(UUID groupId, String name) {}

  /**
   * {@code role} is {@code LEADER} (조장) or {@code DEPUTY} (부조장, DEC-112) in the latest group
   * publication, or null. There is no QR value: the editable tag (#990) prints none (user decision
   * 2026-12-10).
   */
  public record Item(UUID participantId, String name, String cohort, GroupRef group, String role) {}
}
