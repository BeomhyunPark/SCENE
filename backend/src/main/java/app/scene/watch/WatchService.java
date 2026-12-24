package app.scene.watch;

import app.scene.ai.credit.AiCreditProperties;
import app.scene.ai.credit.AiCredits;
import app.scene.event.lifecycle.EventDays;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Puts the overview together (#1390). Reads only. */
@Service
class WatchService {

  /** A failure not seen for this long is no longer something to look at. */
  static final Duration ERRORS_SHOWN = Duration.ofDays(7);

  static final int STEPS_MAX = 200;

  private final WatchMapper mapper;
  private final AiCreditProperties rates;
  private final Clock clock;

  WatchService(WatchMapper mapper, AiCreditProperties rates, Clock clock) {
    this.mapper = mapper;
    this.rates = rates;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public WatchView read() {
    Map<UUID, List<String>> owners =
        mapper.findOwners().stream()
            .collect(
                Collectors.groupingBy(
                    WatchMapper.OwnerRow::spaceId,
                    Collectors.mapping(owner -> NameMask.mask(owner.name()), Collectors.toList())));
    Map<UUID, List<WatchView.Event>> events =
        mapper.findEvents().stream()
            .collect(
                Collectors.groupingBy(
                    WatchMapper.EventRow::spaceId,
                    Collectors.mapping(WatchService::event, Collectors.toList())));
    List<WatchMapper.AiRow> usage = mapper.findAiUsage(monthStart());
    Map<UUID, List<WatchMapper.AiRow>> ai =
        usage.stream().collect(Collectors.groupingBy(WatchMapper.AiRow::spaceId));
    return new WatchView(
        mapper.findSpaces().stream()
            .map(
                space -> {
                  List<WatchMapper.AiRow> used = ai.getOrDefault(space.spaceId(), List.of());
                  return new WatchView.Space(
                      space.spaceId(),
                      space.name(),
                      owners.getOrDefault(space.spaceId(), List.of()),
                      space.memberCount(),
                      space.lastActiveAt(),
                      used.stream().mapToLong(WatchMapper.AiRow::calls).sum(),
                      cost(used),
                      events.getOrDefault(space.spaceId(), List.of()));
                })
            .toList(),
        mapper.findNewcomers().stream()
            .map(
                row ->
                    new WatchView.Newcomer(
                        NameMask.mask(row.name()), row.signedUpAt(), row.lastActiveAt()))
            .toList(),
        byFeature(usage),
        mapper.findFeatureUse(),
        mapper.findErrors(clock.instant().minus(ERRORS_SHOWN)));
  }

  /** What the space did, oldest first; the latest {@link #STEPS_MAX} when there is more. */
  @Transactional(readOnly = true)
  public WatchActivity activity(UUID spaceId) {
    return new WatchActivity(mapper.findActivity(spaceId, STEPS_MAX).reversed());
  }

  private List<WatchView.AiUse> byFeature(List<WatchMapper.AiRow> usage) {
    return usage.stream()
        .collect(Collectors.groupingBy(WatchMapper.AiRow::feature))
        .entrySet()
        .stream()
        .map(
            entry ->
                new WatchView.AiUse(
                    entry.getKey(),
                    entry.getValue().stream().mapToLong(WatchMapper.AiRow::calls).sum(),
                    cost(entry.getValue())))
        .sorted(
            Comparator.comparing(WatchView.AiUse::costUsd)
                .reversed()
                .thenComparing(WatchView.AiUse::feature))
        .toList();
  }

  /** The first of this month, as the bill counts it, not a space's own credit period. */
  private Instant monthStart() {
    return LocalDate.ofInstant(clock.instant(), AiCredits.ZONE)
        .withDayOfMonth(1)
        .atStartOfDay(AiCredits.ZONE)
        .toInstant();
  }

  private BigDecimal cost(List<WatchMapper.AiRow> used) {
    return used.stream()
        .map(row -> rates.usd(row.model(), row.inputTokens(), row.outputTokens()))
        .reduce(BigDecimal.ZERO, BigDecimal::add)
        .setScale(2, RoundingMode.HALF_UP);
  }

  private static WatchView.Event event(WatchMapper.EventRow row) {
    EventDays days = EventDays.of(row.startDate(), row.endDate(), row.eventDates());
    return new WatchView.Event(
        row.eventId(),
        row.name(),
        row.lifecycleStatus(),
        row.startDate(),
        row.endDate(),
        days.apartDates(),
        row.formMade(),
        row.formOpened(),
        row.applied(),
        row.applications(),
        row.schedulePublished());
  }
}
