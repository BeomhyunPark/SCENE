package app.scene.watch;

import app.scene.ai.credit.AiCreditProperties;
import app.scene.ai.credit.AiCredits;
import app.scene.event.lifecycle.EventDays;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Puts the overview together (#1390). Reads only. */
@Service
class WatchService {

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
                    Collectors.mapping(WatchMapper.OwnerRow::name, Collectors.toList())));
    Map<UUID, List<WatchView.Event>> events =
        mapper.findEvents().stream()
            .collect(
                Collectors.groupingBy(
                    WatchMapper.EventRow::spaceId,
                    Collectors.mapping(WatchService::event, Collectors.toList())));
    Map<UUID, List<WatchMapper.AiRow>> ai =
        mapper.findAiUsage(monthStart()).stream()
            .collect(Collectors.groupingBy(WatchMapper.AiRow::spaceId));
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
            .toList());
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
