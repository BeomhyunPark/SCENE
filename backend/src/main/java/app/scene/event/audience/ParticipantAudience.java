package app.scene.event.audience;

import app.scene.event.audience.mapper.AudienceQueryMapper;
import app.scene.event.group.GroupRepository;
import app.scene.event.participant.ParticipantFamily;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantSelf;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * The one audience check for participants (DEC-080 §8). An active participant has a {@code
 * SUBMITTED} application, the same rule the group board, check-in roster and {@code GET
 * /participant/group} use; a withdrawn or superseded-only participant is not active, so it sees no
 * item and receives no notification.
 *
 * <ul>
 *   <li>{@code ALL}: active participants.
 *   <li>{@code LEADERS}: active participants marked leader in the latest group publication as
 *       {@link GroupRepository#publishedLeaderIds} reads it. None before the first publication. A
 *       leader cleared by a later publication stops seeing them, and a leader withdrawn after the
 *       publication is not one again when restored or reapplied (DEC-084 §3).
 *   <li>{@code GROUP}, {@code RIDE}, {@code ROOM}, {@code UNPAID} (notices, DEC-178): active
 *       participants {@link AudienceTargets} finds now. Someone moved out by a later publication,
 *       or confirmed as paid, stops seeing them.
 *   <li>{@code STAFF} and unknown types: nobody.
 * </ul>
 *
 * <p>Reading a list: take one {@link Viewer} per request with {@link #viewer}, then call {@link
 * Viewer#sees} for each stored item. Making notifications: {@link #participantIds} gives the active
 * participants inside an audience at that moment.
 */
@Component
public class ParticipantAudience {

  private final AudienceQueryMapper queries;
  private final GroupRepository groups;
  private final AudienceTargets targets;
  private final ParticipantFamily family;

  public ParticipantAudience(
      AudienceQueryMapper queries,
      GroupRepository groups,
      AudienceTargets targets,
      ParticipantFamily family) {
    this.queries = queries;
    this.groups = groups;
    this.targets = targets;
    this.family = family;
  }

  /** What one participant can see, and for picked types their family too. Read once per request. */
  public Viewer viewer(ParticipantSelf self) {
    return viewer(
        self.spaceId(),
        self.eventId(),
        self.participantId(),
        () ->
            family.members(self).stream()
                .filter(person -> person.applicationId() != null && !person.waiting())
                .map(ParticipantIdentity::id)
                .filter(id -> !id.equals(self.participantId()))
                .toList());
  }

  public Viewer viewer(UUID spaceId, UUID eventId, UUID participantId) {
    return viewer(spaceId, eventId, participantId, List::of);
  }

  private Viewer viewer(
      UUID spaceId, UUID eventId, UUID participantId, Supplier<List<UUID>> others) {
    boolean active = queries.isActive(spaceId, eventId, participantId);
    return new Viewer(
        participantId,
        active,
        active && groups.publishedLeaderIds(spaceId, eventId).contains(participantId),
        targets.lookup(spaceId, eventId),
        others);
  }

  /** The event's groups, rides, rooms and unpaid people for one request (DEC-178). */
  public AudienceTargets.Lookup lookup(UUID spaceId, UUID eventId) {
    return targets.lookup(spaceId, eventId);
  }

  /**
   * Active participant ids inside {@code audience} now, without duplicates, for notification
   * recipients. {@code STAFF} and unknown types add nobody.
   */
  public List<UUID> participantIds(UUID spaceId, UUID eventId, Audience audience) {
    return targets.lookup(spaceId, eventId).participantIds(audience);
  }

  /** One participant's view: whether they are active and a published leader. For one request. */
  public static final class Viewer {

    private final UUID participantId;
    private final boolean active;
    private final boolean leader;
    private final AudienceTargets.Lookup lookup;
    private final Supplier<List<UUID>> others;
    private List<UUID> family;

    private Viewer(
        UUID participantId,
        boolean active,
        boolean leader,
        AudienceTargets.Lookup lookup,
        Supplier<List<UUID>> others) {
      this.participantId = participantId;
      this.active = active;
      this.leader = leader;
      this.lookup = lookup;
      this.others = others;
    }

    public boolean active() {
      return active;
    }

    public boolean leader() {
      return leader;
    }

    /** Whether this participant may see an item with {@code audience}. */
    public boolean sees(Audience audience) {
      for (Audience.Entry entry : audience.entries()) {
        AudienceType type = entry.known();
        if (type == AudienceType.ALL && active) {
          return true;
        }
        if (type == AudienceType.LEADERS && leader) {
          return true;
        }
        if (type != null && type.picked() && active && lookup.picks(entry, participantId)) {
          return true;
        }
      }
      return active && !throughFamily(audience).isEmpty();
    }

    /**
     * The other people of the family this session covers (DEC-130) who are picked by {@code
     * audience}: a guardian sees the notice of a child's bus or group on the one home they have.
     */
    public List<UUID> throughFamily(Audience audience) {
      if (!audience.picked()) {
        return List.of();
      }
      if (family == null) {
        family = others.get();
      }
      return family.stream()
          .filter(
              id ->
                  audience.entries().stream()
                      .anyMatch(
                          entry ->
                              entry.known() != null
                                  && entry.known().picked()
                                  && lookup.picks(entry, id)))
          .toList();
    }
  }
}
