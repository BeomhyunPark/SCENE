package app.scene.event.design.ai;

import app.scene.ai.ImageAiProperties;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.design.ai.mapper.DesignDraftMapper;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.schedule.paste.SchedulePaste;
import app.scene.event.sharecard.PosterImage;
import app.scene.event.task.suggest.TaskSuggest;
import app.scene.space.EventUserPermissionRepository;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * AI 디자인 (DEC-190, api.md "AI 디자인"): designs made anew for this event, never picked from ready-made
 * ones. {@link #start} has Claude turn the operator's line into three scenes, and each draft then
 * goes on one step at a time ({@link #next}): the picture model paints the poster, Claude looks at
 * it and lays the words; for the draft the operator goes on with, the same again for the wide
 * shapes, with a picture of its own for the banner and for the signs. A step asks a model once, or
 * for several pictures side by side, so it ends inside nginx's 95 s, and what it made is stored
 * before it answers: a phone that went to sleep reads it again and goes on from there.
 *
 * <p>The picture model gets the scene only. The event's name, days and place are laid on by the
 * app, so they are always right and never leave for OpenAI. Without either key the feature does not
 * exist (404) and its menu is hidden. Same gate as every AI feature (DEC-099 §4, #857). Logs carry
 * the event, the step, tokens and time, never the words or the pictures.
 */
@Service
public class EventDesignAi {

  static final String FEATURE_BRIEF = "DESIGN_BRIEF";
  static final String FEATURE_PICTURE = "DESIGN_PICTURE";
  static final String FEATURE_LETTERS = "DESIGN_LETTERS";

  static final int IDEAS = 3;
  static final int KEEP = 12;
  static final int WISH_MAX = 300;
  static final int THEME_MAX = 40;
  static final int VERSE_MAX = 60;
  static final int TITLE_MAX = 60;
  static final int NOTES_MAX = 12;
  static final int NOTE_MAX = 160;
  static final int LAID_BYTES_MAX = 2_000_000;

  /** One design has five pictures, so a day has room for twice as many of them as other calls. */
  static final int PICTURES_TIMES = 2;

  /** How often the screen may have one shape's letters laid again. */
  static final int TRIES_MAX = 2;

  /** Longer than any step takes; a claim older than this was left by a server that stopped. */
  static final Duration CLAIM = Duration.ofSeconds(100);

  private static final Logger log = LoggerFactory.getLogger(EventDesignAi.class);

  /** One draft for the screen. The pictures have their own addresses. */
  public record DraftView(
      UUID draftId,
      String title,
      String verse,
      String wish,
      boolean portrait,
      boolean landscape,
      boolean banner,
      boolean sign,
      boolean cover,
      JsonNode letters,
      JsonNode wideLetters,
      boolean working,
      boolean chosen,
      Instant createdAt) {}

  public record Drafts(DesignFacts facts, List<DraftView> drafts) {}

  private record Target(UUID actorId, UUID spaceId, UUID eventId, EventProfile event) {}

  private enum Step {
    PAINT,
    LETTERS,
    PAINT_WIDE,
    LETTERS_WIDE
  }

  private final AiProperties claude;
  private final ImageAiProperties images;
  private final DesignWriter writer;
  private final DesignPainter painter;
  private final AiDailyCalls daily;
  private final EventAccessGate gate;
  private final EventUserPermissionRepository permissions;
  private final EventRepository events;
  private final EventOverviewService overviews;
  private final DesignDraftMapper drafts;
  private final JsonMapper json;
  private final Clock clock;

  public EventDesignAi(
      AiProperties claude,
      ImageAiProperties images,
      DesignWriter writer,
      DesignPainter painter,
      AiDailyCalls daily,
      EventAccessGate gate,
      EventUserPermissionRepository permissions,
      EventRepository events,
      EventOverviewService overviews,
      DesignDraftMapper drafts,
      JsonMapper json,
      Clock clock) {
    this.claude = claude;
    this.images = images;
    this.writer = writer;
    this.painter = painter;
    this.daily = daily;
    this.gate = gate;
    this.permissions = permissions;
    this.events = events;
    this.overviews = overviews;
    this.drafts = drafts;
    this.json = json;
    this.clock = clock;
  }

  /** Whether both keys are set. Off: the menu is hidden and every address here is 404. */
  public boolean available() {
    return claude.enabled() && images.enabled();
  }

  public Drafts list(UUID actorId, UUID eventId) {
    Target target = open(actorId, eventId, false);
    return new Drafts(
        DesignFacts.of(target.event()),
        drafts.list(target.spaceId(), eventId).stream().map(this::view).toList());
  }

  /**
   * {@code {wish, theme, verse}}: three new drafts. {@code {from, wish}}: one draft changed from
   * another ("고치기").
   */
  public Drafts start(UUID actorId, UUID eventId, JsonNode body) {
    Target target = open(actorId, eventId, true);
    String wish = ContactMask.strip(words(body, "wish", WISH_MAX));
    JsonNode from = body == null ? null : body.get("from");
    if (from != null && !from.isNull()) {
      if (wish.isBlank()) {
        throw invalid("wish");
      }
      fix(target, found(target, id(from)), wish);
    } else {
      brief(target, wish, words(body, "theme", THEME_MAX), words(body, "verse", VERSE_MAX));
    }
    drafts.trim(target.spaceId(), eventId, KEEP);
    return list(actorId, eventId);
  }

  private void brief(Target target, String wish, String theme, String verse) {
    List<String> earlier =
        drafts.list(target.spaceId(), target.eventId()).stream()
            .limit(6)
            .map(row -> row.title() + ": " + cut(row.prompt(), 160))
            .toList();
    daily.take(FEATURE_BRIEF, target.spaceId(), target.eventId());
    long started = System.nanoTime();
    DesignWriter.Brief brief;
    try {
      brief =
          writer.brief(new DesignWriter.BriefRequest(facts(target), wish, theme, verse, earlier));
    } catch (DesignWriter.Failure e) {
      throw failed("brief", target, e.getMessage(), started);
    }
    used(FEATURE_BRIEF, target, brief.inputTokens(), brief.outputTokens());
    List<DesignWriter.Idea> ideas =
        brief.ideas().stream()
            .filter(idea -> !blank(idea.scene()) && !blank(idea.wideScene()))
            .filter(idea -> !theme.isBlank() || !blank(idea.title()))
            .limit(IDEAS)
            .toList();
    if (ideas.isEmpty()) {
      throw failed("brief", target, "no scene", started);
    }
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    for (int i = 0; i < ideas.size(); i++) {
      DesignWriter.Idea idea = ideas.get(i);
      insert(
          target,
          UUID.randomUUID(),
          wish,
          verse,
          theme.isBlank() ? cut(idea.title().strip(), TITLE_MAX) : theme,
          idea.scene(),
          idea.wideScene(),
          blank(idea.bannerScene()) ? null : idea.bannerScene(),
          blank(idea.signScene()) ? null : idea.signScene(),
          null,
          false,
          null,
          now.minus(i, ChronoUnit.MICROS));
    }
    done("brief", target, brief.inputTokens(), brief.outputTokens(), started);
  }

  private void fix(Target target, DesignDraftRow from, String wish) {
    if (!from.hasPortrait() || from.letters() == null) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    byte[] portrait = drafts.portrait(target.spaceId(), target.eventId(), from.id()).data();
    daily.take(FEATURE_BRIEF, target.spaceId(), target.eventId());
    long started = System.nanoTime();
    DesignWriter.Fix fix;
    try {
      fix =
          writer.fix(
              new DesignWriter.FixRequest(
                  facts(target), from.title(), text(from.verse()), from.letters(), portrait, wish));
    } catch (DesignWriter.Failure e) {
      throw failed("fix", target, e.getMessage(), started);
    }
    used(FEATURE_BRIEF, target, fix.inputTokens(), fix.outputTokens());
    boolean repaint = fix.repaint() && !blank(fix.scene());
    UUID id = UUID.randomUUID();
    insert(
        target,
        id,
        wish,
        from.verse(),
        blank(fix.title()) ? from.title() : cut(fix.title().strip(), TITLE_MAX),
        repaint ? fix.scene() : from.prompt(),
        repaint && !blank(fix.wideScene()) ? fix.wideScene() : from.widePrompt(),
        !repaint ? from.bannerPrompt() : blank(fix.bannerScene()) ? null : fix.bannerScene(),
        !repaint ? from.signPrompt() : blank(fix.signScene()) ? null : fix.signScene(),
        from.id(),
        repaint,
        // Without a note the operator's own words are the instruction.
        blank(fix.note()) && !repaint ? wish : fix.note(),
        clock.instant().truncatedTo(ChronoUnit.MICROS));
    if (!repaint) {
      drafts.copyPictures(target.spaceId(), target.eventId(), from.id(), id);
    }
    done("fix", target, fix.inputTokens(), fix.outputTokens(), started);
  }

  /**
   * The draft one step further, or as it is when nothing is left to do. {@code wide} goes on past
   * the poster. {@code 409 CONCURRENT_MODIFICATION} while another step is at work on it.
   */
  public DraftView next(UUID actorId, UUID eventId, UUID draftId, boolean wide) {
    Target target = open(actorId, eventId, true);
    if (step(found(target, draftId), wide) == null) {
      return view(found(target, draftId));
    }
    claim(target, draftId);
    try {
      // Read again behind the claim: the step before may have ended just now.
      DesignDraftRow row = found(target, draftId);
      Step step = step(row, wide);
      if (step != null) {
        switch (step) {
          case PAINT -> paint(target, row);
          case PAINT_WIDE -> paintWide(target, row);
          case LETTERS -> letters(target, row, false, null, List.of());
          case LETTERS_WIDE -> letters(target, row, true, null, List.of());
        }
      }
    } finally {
      drafts.release(draftId);
    }
    return view(found(target, draftId));
  }

  /**
   * {@code {wide, picture, notes}}: the screen measured the letters with the real fonts and found
   * something wrong ({@code notes}); {@code picture} is what it drew. Past {@link #TRIES_MAX} the
   * letters stay as they are.
   */
  public DraftView again(UUID actorId, UUID eventId, UUID draftId, JsonNode body) {
    Target target = open(actorId, eventId, true);
    boolean wide = body != null && body.path("wide").asBoolean(false);
    byte[] laid = jpeg(body);
    List<String> notes = notes(body);
    claim(target, draftId);
    try {
      DesignDraftRow row = found(target, draftId);
      boolean ready = wide ? row.wideLetters() != null && row.hasBanner() : row.letters() != null;
      if (ready && row.tries() < TRIES_MAX) {
        letters(target, row, wide, laid, notes);
      }
    } finally {
      drafts.release(draftId);
    }
    return view(found(target, draftId));
  }

  /**
   * {@code {poster, card, tag, banner}}: the words where the operator put them by hand. No model is
   * asked and nothing is charged. The last three come together, once the draft has them.
   */
  public Drafts place(UUID actorId, UUID eventId, UUID draftId, JsonNode body) {
    Target target = open(actorId, eventId, true);
    if (body == null || !body.isObject()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    claim(target, draftId);
    try {
      DesignDraftRow row = found(target, draftId);
      if (row.letters() == null) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      boolean wide = row.wideLetters() != null && body.has("banner");
      ObjectNode poster =
          DesignLetters.posterByHand(json.readTree(row.letters()), body, row.title());
      ObjectNode shapes =
          wide
              ? DesignLetters.wideByHand(json.readTree(row.wideLetters()), body, row.title())
              : null;
      if (poster == null || (wide && shapes == null)) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED);
      }
      drafts.saveLetters(draftId, json.writeValueAsString(poster), row.tries());
      if (wide) {
        drafts.saveWideLetters(draftId, json.writeValueAsString(shapes), row.tries());
      }
    } finally {
      drafts.release(draftId);
    }
    return list(actorId, eventId);
  }

  /** The draft now in use, so it is kept and opens first. */
  public Drafts choose(UUID actorId, UUID eventId, UUID draftId) {
    Target target = open(actorId, eventId, true);
    found(target, draftId);
    drafts.choose(
        target.spaceId(), eventId, draftId, clock.instant().truncatedTo(ChronoUnit.MICROS));
    return list(actorId, eventId);
  }

  public PosterImage picture(UUID actorId, UUID eventId, UUID draftId, DesignPainter.Shape shape) {
    Target target = open(actorId, eventId, false);
    PosterImage picture =
        switch (shape) {
          case PORTRAIT -> drafts.portrait(target.spaceId(), eventId, draftId);
          case LANDSCAPE -> drafts.landscape(target.spaceId(), eventId, draftId);
          case BANNER -> drafts.banner(target.spaceId(), eventId, draftId);
          case SIGN -> drafts.sign(target.spaceId(), eventId, draftId);
          case COVER -> drafts.cover(target.spaceId(), eventId, draftId);
        };
    if (picture == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return picture;
  }

  private static Step step(DesignDraftRow row, boolean wide) {
    if (!row.hasPortrait()) {
      return Step.PAINT;
    }
    if (row.letters() == null) {
      return Step.LETTERS;
    }
    // Wide letters without a banner or a sign: made before those had a picture. It is done.
    if (!wide || row.wideLetters() != null) {
      return null;
    }
    // A missing cover is not waited for: it is asked for once, beside the others.
    return row.hasLandscape() && row.hasBanner() && row.hasSign()
        ? Step.LETTERS_WIDE
        : Step.PAINT_WIDE;
  }

  private void paint(Target target, DesignDraftRow row) {
    byte[] reference = null;
    if (row.repaint() && row.fromDraft() != null) {
      PosterImage from = drafts.portrait(target.spaceId(), target.eventId(), row.fromDraft());
      if (from == null) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      reference = from.data();
    }
    String scene =
        reference == null ? DesignScene.portrait(row.prompt()) : DesignScene.repaint(row.prompt());
    paint(
        target,
        row.id(),
        List.of(new DesignPainter.Request(scene, DesignPainter.Shape.PORTRAIT, reference)));
  }

  /** The wide pictures this draft does not have yet. Each follows the poster and no other. */
  private void paintWide(Target target, DesignDraftRow row) {
    byte[] portrait = drafts.portrait(target.spaceId(), target.eventId(), row.id()).data();
    List<DesignPainter.Request> requests = new ArrayList<>();
    if (!row.hasLandscape()) {
      requests.add(
          new DesignPainter.Request(
              DesignScene.landscape(row.widePrompt()), DesignPainter.Shape.LANDSCAPE, portrait));
    }
    if (!row.hasBanner()) {
      requests.add(
          new DesignPainter.Request(
              DesignScene.banner(row.bannerPrompt(), row.widePrompt()),
              DesignPainter.Shape.BANNER,
              portrait));
    }
    if (!row.hasSign()) {
      requests.add(
          new DesignPainter.Request(
              DesignScene.sign(row.signPrompt(), row.widePrompt()),
              DesignPainter.Shape.SIGN,
              portrait));
    }
    if (!row.hasCover()) {
      try {
        requests.add(
            new DesignPainter.Request(
                DesignScene.COVER, DesignPainter.Shape.COVER, DesignSpread.of(portrait)));
      } catch (IOException | RuntimeException | LinkageError e) {
        // Also when this machine cannot draw: the booklet does without.
        log.warn("design ai no cover event={} reason={}", target.eventId(), e.toString());
      }
    }
    paint(target, row.id(), requests);
  }

  /**
   * Paints them side by side and stores every one that came back, so only a picture that failed is
   * asked for again. Nothing is stored before all have ended: a stored picture frees the draft.
   */
  private void paint(Target target, UUID draftId, List<DesignPainter.Request> requests) {
    requests.forEach(
        request ->
            daily.takeOften(FEATURE_PICTURE, target.spaceId(), target.eventId(), PICTURES_TIMES));
    long started = System.nanoTime();
    List<Callable<DesignPainter.Painting>> asked =
        requests.stream()
            .<Callable<DesignPainter.Painting>>map(request -> () -> painter.paint(request))
            .toList();
    List<Future<DesignPainter.Painting>> answers;
    try (ExecutorService threads = Executors.newVirtualThreadPerTaskExecutor()) {
      answers = threads.invokeAll(asked);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw failed("paint", target, "interrupted", started);
    }
    SceneException failure = null;
    for (int i = 0; i < requests.size(); i++) {
      DesignPainter.Shape shape = requests.get(i).shape();
      DesignPainter.Painting painting;
      try {
        painting = answers.get(i).get();
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw failed("paint " + shape, target, "interrupted", started);
      } catch (ExecutionException e) {
        String reason =
            e.getCause() instanceof DesignPainter.Failure known
                ? known.getMessage()
                : e.getCause().getClass().getSimpleName();
        SceneException failed = failed("paint " + shape, target, reason, started);
        // The booklet does without: the app mirrors the poster's picture on its back.
        if (shape != DesignPainter.Shape.COVER) {
          failure = failed;
        }
        continue;
      }
      switch (shape) {
        case PORTRAIT -> drafts.savePortrait(draftId, painting.jpeg());
        case LANDSCAPE -> drafts.saveLandscape(draftId, painting.jpeg());
        case BANNER -> drafts.saveBanner(draftId, painting.jpeg());
        case SIGN -> drafts.saveSign(draftId, painting.jpeg());
        case COVER -> drafts.saveCover(draftId, painting.jpeg());
      }
      daily.used(
          FEATURE_PICTURE,
          images.model(),
          target.spaceId(),
          target.eventId(),
          target.actorId(),
          painting.inputTokens(),
          painting.outputTokens());
      done("paint " + shape, target, painting.inputTokens(), painting.outputTokens(), started);
    }
    if (failure != null) {
      throw failure;
    }
  }

  private void letters(
      Target target, DesignDraftRow row, boolean wide, byte[] laid, List<String> notes) {
    PosterImage picture =
        wide
            ? drafts.landscape(target.spaceId(), target.eventId(), row.id())
            : drafts.portrait(target.spaceId(), target.eventId(), row.id());
    daily.take(FEATURE_LETTERS, target.spaceId(), target.eventId());
    long started = System.nanoTime();
    DesignWriter.Letters reply;
    try {
      reply =
          writer.letters(
              new DesignWriter.LettersRequest(
                  wide,
                  facts(target),
                  row.title(),
                  text(row.verse()),
                  picture.data(),
                  wide ? drafts.banner(target.spaceId(), target.eventId(), row.id()).data() : null,
                  laid,
                  before(target, row, wide, laid != null),
                  wide ? "" : text(row.note()),
                  notes));
    } catch (DesignWriter.Failure e) {
      throw failed("letters", target, e.getMessage(), started);
    }
    used(FEATURE_LETTERS, target, reply.inputTokens(), reply.outputTokens());
    ObjectNode letters =
        wide
            ? DesignLetters.wide(reply.letters(), row.title())
            : DesignLetters.poster(reply.letters(), row.title());
    if (letters == null) {
      throw failed("letters", target, "no letters", started);
    }
    int tries = laid == null ? 0 : row.tries() + 1;
    String text = json.writeValueAsString(letters);
    if (wide) {
      drafts.saveWideLetters(row.id(), text, tries);
    } else {
      drafts.saveLetters(row.id(), text, tries);
    }
    done("letters", target, reply.inputTokens(), reply.outputTokens(), started);
  }

  /** The letters to start from, as JSON. Blank for a new poster. */
  private String before(Target target, DesignDraftRow row, boolean wide, boolean again) {
    if (wide) {
      return again ? row.letters() + "\n" + row.wideLetters() : row.letters();
    }
    if (again) {
      return row.letters();
    }
    if (row.fromDraft() == null) {
      return "";
    }
    DesignDraftRow from = drafts.find(target.spaceId(), target.eventId(), row.fromDraft());
    return from == null ? "" : text(from.letters());
  }

  private void claim(Target target, UUID draftId) {
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    found(target, draftId);
    if (drafts.claim(target.spaceId(), target.eventId(), draftId, now, now.minus(CLAIM)) == 0) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
  }

  private DesignDraftRow found(Target target, UUID draftId) {
    DesignDraftRow row = drafts.find(target.spaceId(), target.eventId(), draftId);
    if (row == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return row;
  }

  private void insert(
      Target target,
      UUID id,
      String wish,
      String verse,
      String title,
      String prompt,
      String widePrompt,
      String bannerPrompt,
      String signPrompt,
      UUID from,
      boolean repaint,
      String note,
      Instant at) {
    drafts.insert(
        target.spaceId(),
        target.eventId(),
        new DesignDraftRow(
            id,
            wish,
            verse,
            title,
            prompt,
            widePrompt,
            bannerPrompt,
            signPrompt,
            from,
            repaint,
            note,
            false,
            false,
            false,
            false,
            false,
            null,
            null,
            0,
            null,
            null,
            at),
        target.actorId());
  }

  private DraftView view(DesignDraftRow row) {
    boolean working =
        row.workingSince() != null && row.workingSince().isAfter(clock.instant().minus(CLAIM));
    return new DraftView(
        row.id(),
        row.title(),
        text(row.verse()),
        text(row.wish()),
        row.hasPortrait(),
        row.hasLandscape(),
        row.hasBanner(),
        row.hasSign(),
        row.hasCover(),
        row.letters() == null ? null : json.readTree(row.letters()),
        row.wideLetters() == null ? null : json.readTree(row.wideLetters()),
        working,
        row.chosenAt() != null,
        row.createdAt());
  }

  private DesignWriter.Facts facts(Target target) {
    DesignFacts facts = DesignFacts.of(target.event());
    EventOverview overview = overviews.stored(target.spaceId(), target.eventId());
    return new DesignWriter.Facts(
        facts.event(),
        TaskSuggest.typeWord(target.event().eventType()),
        overview.audience() == null ? "" : ContactMask.strip(overview.audience()),
        facts.dates(),
        facts.days(),
        facts.place(),
        facts.church());
  }

  /** 404 off → 404/403 → 409 archived. Every address needs {@code EVENT_UPDATE}, as the poster. */
  private Target open(UUID actorId, UUID eventId, boolean write) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    EventLocation location = opened.location();
    boolean allowed =
        opened.eventRole() != null
            && PermissionEvaluator.allows(
                Permission.EVENT_UPDATE,
                opened.eventRole(),
                opened.authorityEnded(),
                permissions
                    .findEffect(
                        location.spaceId(), location.id(), actorId, Permission.EVENT_UPDATE.name())
                    .orElse(null));
    if (!allowed) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    if (write && "ARCHIVED".equals(location.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    return new Target(actorId, location.spaceId(), eventId, event);
  }

  private void used(String feature, Target target, long inputTokens, long outputTokens) {
    daily.used(
        feature, target.spaceId(), target.eventId(), target.actorId(), inputTokens, outputTokens);
  }

  private static void done(
      String step, Target target, long inputTokens, long outputTokens, long started) {
    log.info(
        "design ai ok step={} event={} inputTokens={} outputTokens={} ms={}",
        step,
        target.eventId(),
        inputTokens,
        outputTokens,
        millis(started));
  }

  private static SceneException failed(String step, Target target, String reason, long started) {
    log.warn(
        "design ai failed step={} event={} reason={} ms={}",
        step,
        target.eventId(),
        reason,
        millis(started));
    return new SceneException(ErrorCode.AI_FAILED);
  }

  private static String words(JsonNode body, String field, int max) {
    JsonNode value = body == null || !body.isObject() ? null : body.get(field);
    if (value == null || value.isNull()) {
      return "";
    }
    if (!value.isString()) {
      throw invalid(field);
    }
    String text = value.asString().strip();
    if (text.codePointCount(0, text.length()) > max) {
      throw invalid(field);
    }
    return text;
  }

  private static UUID id(JsonNode value) {
    try {
      return UUID.fromString(value.asString(""));
    } catch (IllegalArgumentException e) {
      throw invalid("from");
    }
  }

  private static List<String> notes(JsonNode body) {
    JsonNode value = body == null ? null : body.get("notes");
    if (value == null || !value.isArray() || value.isEmpty() || value.size() > NOTES_MAX) {
      throw invalid("notes");
    }
    List<String> notes = new ArrayList<>();
    for (JsonNode note : value) {
      if (!note.isString() || note.asString().length() > NOTE_MAX) {
        throw invalid("notes");
      }
      notes.add(note.asString());
    }
    return notes;
  }

  private static byte[] jpeg(JsonNode body) {
    JsonNode value = body == null ? null : body.get("picture");
    if (value == null
        || !value.isString()
        || value.asString().length() > (LAID_BYTES_MAX / 3 + 1) * 4) {
      throw invalid("picture");
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(value.asString());
    } catch (IllegalArgumentException e) {
      throw invalid("picture");
    }
    if (bytes.length > LAID_BYTES_MAX || !SchedulePaste.looksLike("image/jpeg", bytes)) {
      throw invalid("picture");
    }
    return bytes;
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static boolean blank(String text) {
    return text == null || text.isBlank();
  }

  private static String text(String value) {
    return value == null ? "" : value;
  }

  private static String cut(String text, int max) {
    return text.length() > max ? text.substring(0, max) : text;
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
