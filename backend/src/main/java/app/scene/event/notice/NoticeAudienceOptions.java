package app.scene.event.notice;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.UUID;

/**
 * What a notice can be sent to (DEC-178, api.md "공지"). A list is null while its feature is off and
 * empty before its first publication. {@code unpaidIds} is null without 회비 or without {@code
 * FINANCE_READ}. Member ids are active participants, for counting each person once; no names.
 */
public record NoticeAudienceOptions(
    List<UUID> leaderIds,
    List<Option> groups,
    List<Option> rides,
    List<Option> rooms,
    List<UUID> unpaidIds) {

  public record Option(
      UUID id,
      String name,
      @JsonInclude(JsonInclude.Include.NON_NULL) String leg,
      List<UUID> memberIds) {}
}
