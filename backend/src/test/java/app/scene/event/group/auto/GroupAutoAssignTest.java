package app.scene.event.group.auto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.group.BoardParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.GroupResults.Assigned;
import app.scene.event.group.GroupService;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.json.JsonMapper;

/**
 * Auto assignment with a fake model (DEC-103): what goes out, that bad answers are thrown away for
 * the rule, the leader and board-version checks, and that people stay out of the logs. No test
 * reaches the API.
 */
@ExtendWith(OutputCaptureExtension.class)
class GroupAutoAssignTest {

  static final String SECRET_NAME = "홍길동비밀이름";
  static final String SECRET_COHORT = "비밀또래94";

  final UUID actor = UUID.randomUUID();
  final UUID event = UUID.randomUUID();
  final UUID space = UUID.randomUUID();
  final JsonMapper json = JsonMapper.builder().build();

  GroupService groups;
  AiDailyCalls daily;
  GroupSeparationService separations;
  FakeModel model;
  List<Group> list;
  List<BoardParticipant> people;

  @BeforeEach
  void setUp() {
    groups = mock(GroupService.class);
    daily = mock(AiDailyCalls.class);
    separations = mock(GroupSeparationService.class);
    model = new FakeModel();
    list = new ArrayList<>();
    people = new ArrayList<>();
    when(groups.openForAutoAssign(actor, event)).thenReturn(space);
    when(groups.placeUnassigned(eq(actor), eq(event), anyLong(), any()))
        .thenAnswer(
            call -> {
              Map<?, ?> placements = call.getArgument(3);
              return new Assigned(placements.size(), 0, 8);
            });
    for (int i = 0; i < 3; i++) {
      Group group = new Group(UUID.randomUUID(), (i + 1) + "조", i, 1);
      list.add(group);
      people.add(person("조장" + i, i == 0 ? "opt_female" : "opt_male", "95", group.groupId(), true));
    }
    for (int i = 0; i < 12; i++) {
      people.add(
          person(
              SECRET_NAME + i,
              i % 2 == 0 ? "opt_male" : "opt_female",
              i % 3 == 0 ? SECRET_COHORT : "96",
              null,
              false));
    }
  }

  GroupAutoAssign service(boolean key) {
    AiProperties properties =
        new AiProperties(key ? "test-key-not-real" : null, null, null, null, null);
    return new GroupAutoAssign(groups, properties, model, daily, separations);
  }

  GroupAutoAssign.Result run(boolean key, long version) {
    when(groups.board(actor, event)).thenReturn(board(7));
    return service(key)
        .assign(actor, event, json.readTree("{\"expectedBoardVersion\":" + version + "}"));
  }

  @Test
  void onlyNumbersAndAttributesGoOutAndAGoodAnswerIsWritten(CapturedOutput output) {
    model.answer = this::evenAnswer;
    GroupAutoAssign.Result result = run(true, 7);

    assertThat(result.method()).isEqualTo("AI");
    assertThat(result.placed()).isEqualTo(12);
    AssignModel.Request sent = model.requests.getFirst();
    String text = AnthropicAssignModel.userText(sent);
    assertThat(text)
        .doesNotContain(SECRET_NAME)
        .doesNotContain(SECRET_COHORT)
        .doesNotContain("010")
        .doesNotContain("조장")
        .doesNotContain("1조");
    for (BoardParticipant person : people) {
      assertThat(text).doesNotContain(person.participantId().toString());
    }
    assertThat(sent.people()).hasSize(12);
    assertThat(sent.people()).extracting(AssignModel.Person::id).doesNotHaveDuplicates();
    assertThat(sent.groups()).extracting(AssignModel.Team::number).containsExactly(1, 2, 3);
    assertThat(sent.groups().getFirst().leader().gender()).isEqualTo("여");
    verify(daily).take(GroupAutoAssign.FEATURE, space, event);

    Map<UUID, UUID> placements = written();
    assertThat(placements).hasSize(12);
    for (UUID groupId : placements.values()) {
      assertThat(list).extracting(Group::groupId).contains(groupId);
    }
    assertThat(output.getAll())
        .contains("group auto")
        .contains("method=AI")
        .doesNotContain(SECRET_NAME)
        .doesNotContain(SECRET_COHORT);
  }

  @Test
  void aBadAnswerIsThrownAwayAndTheRuleSpreadsEveryone(CapturedOutput output) {
    // Everyone twice: duplicates.
    model.answer =
        request -> {
          List<String> ids = request.people().stream().map(AssignModel.Person::id).toList();
          return new AssignModel.Reply(
              List.of(new AssignModel.Placement(1, ids), new AssignModel.Placement(2, ids)), 1, 1);
        };
    GroupAutoAssign.Result result = run(true, 7);
    assertThat(result.method()).isEqualTo("RULE");
    assertThat(written()).hasSize(12);
    assertThat(sizes(written())).containsExactly(4L, 4L, 4L);
    assertThat(output.getAll()).contains("reason=duplicate person");

    // A number that was never sent.
    model.answer =
        request ->
            new AssignModel.Reply(List.of(new AssignModel.Placement(1, List.of("P999"))), 1, 1);
    assertThat(run(true, 7).method()).isEqualTo("RULE");
    // The model fails outright.
    model.answer =
        request -> {
          throw new IllegalStateException();
        };
    assertThat(run(true, 7).method()).isEqualTo("RULE");
  }

  @Test
  void aLopsidedAnswerIsEvenedOutByCode() {
    model.answer =
        request ->
            new AssignModel.Reply(
                List.of(
                    new AssignModel.Placement(
                        1, request.people().stream().map(AssignModel.Person::id).toList())),
                1,
                1);
    GroupAutoAssign.Result result = run(true, 7);
    assertThat(result.method()).isEqualTo("AI");
    assertThat(sizes(written())).containsExactly(4L, 4L, 4L);
  }

  @Test
  void noKeyOrDailyLimitUsesTheRuleWithoutTheModel() {
    assertThat(run(false, 7).method()).isEqualTo("RULE");
    assertThat(model.requests).isEmpty();
    verify(daily, never()).take(any(), any(), any());

    doThrow(new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "EVENT")))
        .when(daily)
        .take(any(), any(), any());
    assertThat(run(true, 7).method()).isEqualTo("RULE");
    assertThat(model.requests).isEmpty();
  }

  @Test
  void aGroupWithoutLeaderOrAStaleBoardStopsBeforeTheModel() {
    assertThatThrownBy(() -> run(true, 6))
        .isInstanceOfSatisfying(
            SceneException.class,
            e -> assertThat(e.code()).isEqualTo(ErrorCode.CONCURRENT_MODIFICATION));
    people.removeIf(person -> person.name().equals("조장2"));
    assertThatThrownBy(() -> run(true, 7))
        .isInstanceOfSatisfying(
            SceneException.class,
            e -> {
              assertThat(e.code()).isEqualTo(ErrorCode.INVALID_STATE_TRANSITION);
              assertThat(e.details()).containsEntry("reason", "GROUP_LEADER_MISSING");
            });
    assertThatThrownBy(
            () ->
                service(true)
                    .assign(actor, event, json.readTree("{\"expectedBoardVersion\":\"7\"}")))
        .isInstanceOfSatisfying(
            SceneException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.VALIDATION_FAILED));
    assertThat(model.requests).isEmpty();
    verify(groups, never()).placeUnassigned(any(), any(), anyLong(), any());
  }

  @Test
  void nobodyUnassignedWritesNothing() {
    people.removeIf(person -> person.groupId() == null);
    GroupAutoAssign.Result result = run(true, 7);
    assertThat(result.method()).isEqualTo("NONE");
    assertThat(result.placed()).isZero();
    assertThat(model.requests).isEmpty();
  }

  @Test
  void numbersAreMadeUpAgainForEachRequest() {
    // evenAnswer places by P-number, so the written order follows the numbering of each request.
    model.answer = this::evenAnswer;
    List<List<UUID>> orders = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      run(true, 7);
      orders.add(new ArrayList<>(written().keySet()));
    }
    assertThat(orders.get(0).equals(orders.get(1)) && orders.get(1).equals(orders.get(2)))
        .isFalse();
  }

  // DEC-125: pairs kept apart.

  /** People 3 and 4 (both unassigned) are a pair; person 5 is paired with group 1's leader. */
  private void pairs() {
    when(separations.pairs(space, event))
        .thenReturn(
            List.of(
                new GroupSeparationService.Apart(
                    people.get(3).participantId(), people.get(4).participantId()),
                new GroupSeparationService.Apart(
                    people.get(0).participantId(), people.get(5).participantId())));
  }

  /** Everyone into group 1: every pair clashes. */
  private AssignModel.Reply allInFirst(AssignModel.Request request) {
    return new AssignModel.Reply(
        List.of(
            new AssignModel.Placement(
                1, request.people().stream().map(AssignModel.Person::id).toList())),
        1,
        1);
  }

  @Test
  void pairsGoOutAsNumbersAndCodeMovesPeopleOutOfAClash(CapturedOutput output) throws Exception {
    pairs();
    model.answer = this::allInFirst;
    GroupAutoAssign.Result result = run(true, 7);

    AssignModel.Request sent = model.requests.getFirst();
    assertThat(sent.apart()).hasSize(1);
    assertThat(sent.away()).hasSize(1);
    assertThat(sent.away().getFirst().group()).isEqualTo(1);
    String text = AnthropicAssignModel.userText(sent);
    assertThat(text).contains("<apart>").contains("<away>");
    for (BoardParticipant person : people) {
      assertThat(text).doesNotContain(person.participantId().toString());
    }

    assertThat(result.method()).isEqualTo("AI");
    Map<UUID, UUID> placements = written();
    assertThat(placements.get(people.get(3).participantId()))
        .isNotEqualTo(placements.get(people.get(4).participantId()));
    assertThat(placements.get(people.get(5).participantId())).isNotEqualTo(list.get(0).groupId());
    assertThat(sizes(placements)).containsExactly(4L, 4L, 4L);

    // Not a holder of the key: nothing about pairs in the response or the log.
    assertThat(result.apartTogether()).isNull();
    assertThat(json.writeValueAsString(result)).doesNotContain("apart");
    assertThat(output.getAll()).doesNotContain("apart").doesNotContain("away");
  }

  @Test
  void theRuleAvoidsPairsToo() {
    pairs();
    GroupAutoAssign.Result result = run(false, 7);
    assertThat(result.method()).isEqualTo("RULE");
    Map<UUID, UUID> placements = written();
    assertThat(placements.get(people.get(3).participantId()))
        .isNotEqualTo(placements.get(people.get(4).participantId()));
    assertThat(placements.get(people.get(5).participantId())).isNotEqualTo(list.get(0).groupId());
    assertThat(sizes(placements)).containsExactly(4L, 4L, 4L);
  }

  @Test
  void aHolderOfTheKeyIsToldHowManyPairsCouldNotBeKeptApart() throws Exception {
    when(separations.mayManage(actor, event)).thenReturn(true);
    // Four unassigned people, every two of them a pair, and three groups: one pair must share.
    List<GroupSeparationService.Apart> all = new ArrayList<>();
    for (int i = 3; i < 7; i++) {
      for (int j = i + 1; j < 7; j++) {
        all.add(
            new GroupSeparationService.Apart(
                people.get(i).participantId(), people.get(j).participantId()));
      }
    }
    when(separations.pairs(space, event)).thenReturn(all);
    model.answer = this::allInFirst;
    GroupAutoAssign.Result result = run(true, 7);
    assertThat(result.apartTogether()).isEqualTo(1);
    assertThat(result.apartLeft()).isZero();
    assertThat(json.writeValueAsString(result))
        .contains("\"apartTogether\":1")
        .contains("\"apartLeft\":0");

    // Without pairs the holder reads 0.
    when(separations.pairs(space, event)).thenReturn(List.of());
    assertThat(run(true, 7).apartTogether()).isZero();
  }

  /** DEC-125 §2-1: the pair of a leader or deputy never joins that group, whatever the answer. */
  @Test
  void nobodyJoinsAGroupLedByTheirPair() {
    // Person 3 with group 1's leader; the model puts everyone in group 1.
    when(separations.pairs(space, event))
        .thenReturn(
            List.of(
                new GroupSeparationService.Apart(
                    people.get(3).participantId(), people.get(0).participantId())));
    model.answer = this::allInFirst;
    run(true, 7);
    assertThat(written().get(people.get(3).participantId())).isNotEqualTo(list.get(0).groupId());

    // And by rule.
    run(false, 7);
    assertThat(written().get(people.get(3).participantId())).isNotEqualTo(list.get(0).groupId());
  }

  @Test
  void someonePairedWithEveryLeaderStaysUnassignedAndOnlyTheHolderIsTold() throws Exception {
    List<GroupSeparationService.Apart> all = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      all.add(
          new GroupSeparationService.Apart(
              people.get(5).participantId(), people.get(i).participantId()));
    }
    when(separations.pairs(space, event)).thenReturn(all);
    model.answer = this::evenAnswer;

    GroupAutoAssign.Result plain = run(true, 7);
    assertThat(plain.placed()).isEqualTo(11);
    assertThat(written()).doesNotContainKey(people.get(5).participantId());
    assertThat(model.requests.getLast().people()).hasSize(11);
    assertThat(json.writeValueAsString(plain)).doesNotContain("apart");

    when(separations.mayManage(actor, event)).thenReturn(true);
    GroupAutoAssign.Result told = run(true, 7);
    assertThat(told.apartLeft()).isEqualTo(1);
    assertThat(told.apartTogether()).isZero();
  }

  private AssignModel.Reply evenAnswer(AssignModel.Request request) {
    List<List<String>> lists = new ArrayList<>();
    for (int i = 0; i < request.groups().size(); i++) {
      lists.add(new ArrayList<>());
    }
    for (int i = 0; i < request.people().size(); i++) {
      lists.get(i % lists.size()).add(request.people().get(i).id());
    }
    List<AssignModel.Placement> out = new ArrayList<>();
    for (int i = 0; i < lists.size(); i++) {
      out.add(new AssignModel.Placement(i + 1, lists.get(i)));
    }
    return new AssignModel.Reply(out, 2400, 900);
  }

  private Map<UUID, UUID> written() {
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<UUID, UUID>> captor = ArgumentCaptor.forClass(Map.class);
    verify(groups, org.mockito.Mockito.atLeastOnce())
        .placeUnassigned(eq(actor), eq(event), eq(7L), captor.capture());
    return captor.getValue();
  }

  private List<Long> sizes(Map<UUID, UUID> placements) {
    List<Long> out = new ArrayList<>();
    for (Group group : list) {
      out.add(placements.values().stream().filter(group.groupId()::equals).count());
    }
    return out;
  }

  private GroupBoard board(long version) {
    return new GroupBoard(
        "ACTIVE", version, list, Collections.unmodifiableList(people), List.of(), null, null);
  }

  private static BoardParticipant person(
      String name, String gender, String cohort, UUID groupId, boolean leader) {
    return new BoardParticipant(
        UUID.randomUUID(),
        UUID.randomUUID(),
        name,
        cohort,
        new BoardParticipant.Gender(gender, gender.equals("opt_male") ? "남성" : "여성"),
        "FULL",
        "비밀중그룹",
        "비밀셀",
        null,
        groupId,
        leader,
        false,
        groupId == null ? null : 0,
        null,
        false,
        false,
        null);
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements AssignModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);

    @Override
    public Reply assign(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }
  }
}
