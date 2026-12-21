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
import app.scene.event.group.AutoOptions;
import app.scene.event.group.BoardParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.GroupResults.Assigned;
import app.scene.event.group.GroupService;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.group.together.GroupTogetherService;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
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
  GroupTogetherService togethers;
  FakeModel model;
  List<Group> list;
  List<BoardParticipant> people;
  AutoOptions saved = AutoOptions.DEFAULT;

  @BeforeEach
  void setUp() {
    groups = mock(GroupService.class);
    daily = mock(AiDailyCalls.class);
    separations = mock(GroupSeparationService.class);
    togethers = mock(GroupTogetherService.class);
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
        new AiProperties(key ? "test-key-not-real" : null, null, null, null, null, null);
    return new GroupAutoAssign(
        groups,
        properties,
        model,
        daily,
        separations,
        togethers,
        mock(EventRepository.class),
        Clock.fixed(Instant.parse("2026-12-11T00:00:00Z"), ZoneOffset.UTC));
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
  void staffWithoutAGroupStayWhereTheyAre() {
    // #1303: a 교사 is placed by hand, as a leader or beside one.
    BoardParticipant teacher = people.get(3);
    people.set(3, staff(teacher));
    GroupAutoAssign.Result result = run(false, 7);
    assertThat(result.placed()).isEqualTo(11);
    assertThat(written()).hasSize(11).doesNotContainKey(teacher.participantId());

    people.removeIf(person -> person.groupId() == null && !person.staff());
    assertThat(run(false, 7).method()).isEqualTo("NONE");
  }

  private static BoardParticipant staff(BoardParticipant person) {
    return new BoardParticipant(
        person.participantId(),
        person.applicationId(),
        person.name(),
        person.cohort(),
        person.gender(),
        person.attendance(),
        person.middleGroup(),
        person.cell(),
        person.newcomer(),
        person.groupId(),
        person.leader(),
        person.deputy(),
        person.position(),
        person.publishedGroupId(),
        person.publishedLeader(),
        person.publishedDeputy(),
        person.slotIds(),
        true);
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

  // DEC-126: options.

  GroupAutoAssign.Result runWith(boolean key, String options) {
    when(groups.board(actor, event)).thenReturn(board(7));
    return service(key)
        .assign(
            actor,
            event,
            json.readTree("{\"expectedBoardVersion\":7,\"options\":" + options + "}"));
  }

  private static final String SEPARATE =
      "{\"gender\":\"SEPARATE\",\"leaderAge\":\"OFF\",\"leaderAgeYears\":null,\"ageSpanYears\":null}";

  private UUID groupOf(BoardParticipant person) {
    return written().get(person.participantId());
  }

  private BoardParticipant unassigned(String name, String gender, String cohort) {
    BoardParticipant out = person(name, gender, cohort, null, false);
    people.add(out);
    return out;
  }

  @Test
  void separateGenderPutsOnlyTheLeadersGenderInAGroupByRuleAndByModel(CapturedOutput output) {
    // Group 1 is led by a woman, groups 2 and 3 by men; six women and six men are unassigned.
    for (boolean key : List.of(false, true)) {
      model.answer = this::evenAnswer; // mixes genders: code moves people where they belong
      GroupAutoAssign.Result result = runWith(key, SEPARATE);
      assertThat(result.method()).isEqualTo(key ? "AI" : "RULE");
      assertThat(result.placed()).isEqualTo(12);
      assertThat(result.conditionLeft()).isZero();
      for (BoardParticipant person : people.subList(3, people.size())) {
        UUID at = groupOf(person);
        boolean woman = person.gender().optionId().equals("opt_female");
        assertThat(at.equals(list.get(0).groupId())).isEqualTo(woman);
      }
      assertThat(sizes(written())).containsExactly(6L, 3L, 3L);
    }
    assertThat(output.getAll()).contains("options=true");
    verify(groups, org.mockito.Mockito.atLeastOnce())
        .saveAutoOptions(actor, event, new AutoOptions("SEPARATE", "OFF", null, null));

    AssignModel.Request sent = model.requests.getLast();
    assertThat(sent.rules()).containsExactly("남녀 나눔");
    assertThat(sent.only()).hasSize(12);
    String text = AnthropicAssignModel.userText(sent);
    assertThat(text).contains("<only>").contains("<rules>\n남녀 나눔\n</rules>");
  }

  @Test
  void anAnswerCodeCannotMendForTheOptionsGivesWayToTheRule(CapturedOutput output) {
    // Leaders of unknown 또래, span 0, four people of four years: one group each, one left over.
    for (int i = 0; i < 3; i++) {
      people.set(i, person("조장" + i, "opt_male", null, list.get(i).groupId(), true));
    }
    people.subList(3, people.size()).clear();
    for (String cohort : List.of("96", "97", "98", "99")) {
      unassigned(cohort + "년생", "opt_male", cohort);
    }
    model.answer = this::allInFirst;
    GroupAutoAssign.Result result =
        runWith(
            true,
            "{\"gender\":\"MIX\",\"leaderAge\":\"OFF\",\"leaderAgeYears\":null,\"ageSpanYears\":0}");
    assertThat(result.method()).isEqualTo("RULE");
    assertThat(output.getAll()).contains("reason=rules");
    assertThat(result.placed()).isEqualTo(3);
    assertThat(result.conditionLeft()).isEqualTo(1);
    assertThat(sizes(written())).containsExactly(1L, 1L, 1L);
  }

  @Test
  void aGoodAnswerThatKeepsTheOptionsStaysAnAiRun() {
    model.answer =
        request -> {
          List<String> first = new ArrayList<>();
          List<String> rest = new ArrayList<>();
          for (AssignModel.Person person : request.people()) {
            (person.gender().equals("여") ? first : rest).add(person.id());
          }
          return new AssignModel.Reply(
              List.of(
                  new AssignModel.Placement(1, first),
                  new AssignModel.Placement(2, rest.subList(0, 3)),
                  new AssignModel.Placement(3, rest.subList(3, rest.size()))),
              1,
              1);
        };
    GroupAutoAssign.Result result = runWith(true, SEPARATE);
    assertThat(result.method()).isEqualTo("AI");
    assertThat(sizes(written())).containsExactly(6L, 3L, 3L);
  }

  @Test
  void someoneOfUnknownGenderOrWithNoGroupOfTheirGenderStaysUnassigned() throws Exception {
    // Every leader a man: the six women have no group.
    people.set(0, person("조장0", "opt_male", "95", list.get(0).groupId(), true));
    GroupAutoAssign.Result result = runWith(false, SEPARATE);
    assertThat(result.placed()).isEqualTo(6);
    assertThat(result.conditionLeft()).isEqualTo(6);
    assertThat(json.writeValueAsString(result)).contains("\"conditionLeft\":6");
    // A leader of unknown gender takes anyone.
    people.set(
        0,
        new BoardParticipant(
            UUID.randomUUID(),
            UUID.randomUUID(),
            "조장0",
            "95",
            null,
            "FULL",
            null,
            null,
            null,
            list.get(0).groupId(),
            true,
            false,
            0,
            null,
            false,
            false,
            null,
            false));
    assertThat(runWith(false, SEPARATE).conditionLeft()).isZero();
  }

  @Test
  void leaderYoungerOnlyReadsTwoDigitYearsAcrossTheCentury() {
    // Leaders are 95. 96, 01 (2001) are younger; 95 itself and 93 are not; text cohorts pass.
    BoardParticipant same = unassigned("같은해", "opt_male", "95");
    BoardParticipant older = unassigned("많은", "opt_male", "93");
    BoardParticipant young = unassigned("01년생", "opt_male", "01");
    GroupAutoAssign.Result result =
        runWith(
            false,
            "{\"gender\":\"MIX\",\"leaderAge\":\"YOUNGER\",\"leaderAgeYears\":null,\"ageSpanYears\":null}");
    assertThat(result.conditionLeft()).isEqualTo(2);
    assertThat(written()).doesNotContainKeys(same.participantId(), older.participantId());
    assertThat(written()).containsKey(young.participantId());
    assertThat(result.placed()).isEqualTo(13);
  }

  @Test
  void leaderUpToNYearsOlderCountsFromEachGroupsOwnLeader() {
    // Group 1's leader becomes 97: with N=2, 95 may join group 1 but 94 may not; other leaders 95.
    people.set(0, person("조장0", "opt_female", "97", list.get(0).groupId(), true));
    BoardParticipant ninetyFive = unassigned("95년생", "opt_female", "95");
    BoardParticipant ninetyThree = unassigned("93년생", "opt_female", "93");
    BoardParticipant ninetyTwo = unassigned("92년생", "opt_female", "92");
    GroupAutoAssign.Result result =
        runWith(
            false,
            "{\"gender\":\"MIX\",\"leaderAge\":\"UP_TO\",\"leaderAgeYears\":2,\"ageSpanYears\":null}");
    assertThat(written()).doesNotContainKey(ninetyTwo.participantId());
    assertThat(groupOf(ninetyThree)).isNotEqualTo(list.get(0).groupId());
    assertThat(written()).containsKey(ninetyFive.participantId());
    assertThat(result.conditionLeft()).isEqualTo(1);
  }

  @Test
  void ageSpanKeepsEveryGroupWithinNYearsAndUnknownCohortsPass() {
    // Leaders 95, span 1: 96 fits, 97 does not; 비밀또래94 is no year and passes.
    BoardParticipant far = unassigned("97년생", "opt_male", "97");
    model.answer = this::evenAnswer;
    GroupAutoAssign.Result result =
        runWith(
            true,
            "{\"gender\":\"MIX\",\"leaderAge\":\"OFF\",\"leaderAgeYears\":null,\"ageSpanYears\":1}");
    assertThat(result.conditionLeft()).isEqualTo(1);
    assertThat(written()).doesNotContainKey(far.participantId()).hasSize(12);
    AssignModel.Request sent = model.requests.getLast();
    assertThat(sent.rules()).containsExactly("나이 폭 1");
    // Ordered codes: Y0 for the earliest known year (95), Y1 for 96; text cohorts get Z codes.
    assertThat(sent.groups())
        .allSatisfy(team -> assertThat(team.leader().cohort()).isEqualTo("Y0"));
    assertThat(sent.people()).extracting(AssignModel.Person::cohort).containsOnly("Y1", "Z1");
    assertThat(AnthropicAssignModel.userText(sent)).doesNotContain(SECRET_COHORT);
  }

  @Test
  void aPairCaseIsNeverCountedAsAConditionCase() throws Exception {
    // Separate genders: a woman paired with group 1's leader (the only woman leader) has no group.
    BoardParticipant woman = people.get(4);
    when(separations.pairs(space, event))
        .thenReturn(
            List.of(
                new GroupSeparationService.Apart(
                    woman.participantId(), people.get(0).participantId())));
    GroupAutoAssign.Result plain = runWith(false, SEPARATE);
    assertThat(plain.conditionLeft()).isZero();
    assertThat(plain.apartLeft()).isNull();
    assertThat(json.writeValueAsString(plain)).doesNotContain("apart");
    assertThat(written()).doesNotContainKey(woman.participantId());

    when(separations.mayManage(actor, event)).thenReturn(true);
    GroupAutoAssign.Result told = runWith(false, SEPARATE);
    assertThat(told.conditionLeft()).isZero();
    assertThat(told.apartLeft()).isEqualTo(1);
  }

  @Test
  void savedOptionsApplyWhenTheRequestHasNone() {
    saved = new AutoOptions("SEPARATE", "OFF", null, null);
    GroupAutoAssign.Result result = run(false, 7);
    assertThat(result.conditionLeft()).isZero();
    assertThat(sizes(written())).containsExactly(6L, 3L, 3L);
    verify(groups, never()).saveAutoOptions(any(), any(), any());
    // Default options: no conditionLeft in the response.
    saved = AutoOptions.DEFAULT;
    assertThat(run(false, 7).conditionLeft()).isNull();
  }

  @Test
  void badOptionsAreRefused() {
    for (String options :
        List.of(
            "{}",
            "{\"gender\":\"MIX\",\"leaderAge\":\"UP_TO\",\"leaderAgeYears\":null}",
            "{\"gender\":\"MIX\",\"leaderAge\":\"OFF\",\"leaderAgeYears\":3}",
            "{\"gender\":\"MIX\",\"leaderAge\":\"OFF\",\"ageSpanYears\":-1}",
            "{\"gender\":\"MIX\",\"leaderAge\":\"OFF\",\"ageSpanYears\":\"2\"}",
            "{\"gender\":\"BOTH\",\"leaderAge\":\"OFF\"}")) {
      assertThatThrownBy(() -> runWith(false, options))
          .isInstanceOfSatisfying(
              SceneException.class,
              e -> assertThat(e.code()).isEqualTo(ErrorCode.VALIDATION_FAILED));
    }
    verify(groups, never()).saveAutoOptions(any(), any(), any());
  }

  @Test
  void cohortYears() {
    assertThat(GroupAutoAssign.year("97", 2026)).isEqualTo(1997);
    assertThat(GroupAutoAssign.year("01", 2026)).isEqualTo(2001);
    assertThat(GroupAutoAssign.year("26", 2026)).isEqualTo(2026);
    assertThat(GroupAutoAssign.year("27", 2026)).isEqualTo(1927);
    assertThat(GroupAutoAssign.year(" 1999 ", 2026)).isEqualTo(1999);
    assertThat(GroupAutoAssign.year("97년생", 2026)).isNull();
    assertThat(GroupAutoAssign.year(null, 2026)).isNull();
  }

  // DEC-126 §11: 꼭 같은 조.

  private void link(BoardParticipant... chain) {
    List<GroupTogetherService.Link> out = new ArrayList<>();
    for (int i = 1; i < chain.length; i++) {
      out.add(
          new GroupTogetherService.Link(chain[i - 1].participantId(), chain[i].participantId()));
    }
    when(togethers.links(space, event)).thenReturn(out);
  }

  @Test
  void aBundleGoesIntoOneGroupWhateverTheAnswerSays() throws Exception {
    // 3–4 and 4–5: one bundle of three.
    link(people.get(3), people.get(4), people.get(5));
    model.answer = this::evenAnswer;
    GroupAutoAssign.Result result = run(true, 7);
    Map<UUID, UUID> placements = written();
    assertThat(placements).hasSize(12);
    assertThat(placements.get(people.get(3).participantId()))
        .isEqualTo(placements.get(people.get(4).participantId()))
        .isEqualTo(placements.get(people.get(5).participantId()));
    assertThat(result.togetherLeft()).isZero();
    assertThat(result.togetherExceptions()).isZero();
    // The bundle is placed by code: the model never sees its people.
    assertThat(model.requests.getLast().people()).hasSize(9);
    assertThat(json.writeValueAsString(result)).contains("\"togetherLeft\":0");
  }

  @Test
  void someoneAlreadyInAGroupPullsTheirPairThere() {
    BoardParticipant leader = people.get(1);
    link(leader, people.get(6));
    run(false, 7);
    assertThat(written().get(people.get(6).participantId())).isEqualTo(list.get(1).groupId());
  }

  @Test
  void aBundleBeatsTheOptionsAndIsCountedAsAnException() {
    // A man and a woman together under 안 섞기.
    link(people.get(3), people.get(4));
    GroupAutoAssign.Result result = runWith(false, SEPARATE);
    assertThat(groupOf(people.get(3))).isEqualTo(groupOf(people.get(4)));
    assertThat(result.togetherExceptions()).isEqualTo(1);
    assertThat(result.conditionLeft()).isZero();
  }

  @Test
  void aBundleTooBigForAnyGroupStaysUnassigned() {
    // 15 people, 3 groups: at most 5 a group; a bundle of 6 waiting people fits nowhere.
    link(people.get(3), people.get(4), people.get(5), people.get(6), people.get(7), people.get(8));
    GroupAutoAssign.Result result = run(false, 7);
    assertThat(result.togetherLeft()).isEqualTo(6);
    assertThat(written()).hasSize(6).doesNotContainKey(people.get(3).participantId());
  }

  @Test
  void aPairKeptApartWinsSilentlyForSomeoneWithoutTheKey() throws Exception {
    // Together with group 1's leader, but kept apart from them too: the apart rule wins.
    link(people.get(0), people.get(6));
    when(separations.pairs(space, event))
        .thenReturn(
            List.of(
                new GroupSeparationService.Apart(
                    people.get(6).participantId(), people.get(0).participantId())));
    GroupAutoAssign.Result plain = run(false, 7);
    assertThat(written()).doesNotContainKey(people.get(6).participantId());
    assertThat(plain.togetherLeft()).isZero();
    assertThat(json.writeValueAsString(plain)).doesNotContain("apart");

    when(separations.mayManage(actor, event)).thenReturn(true);
    assertThat(run(false, 7).apartLeft()).isEqualTo(1);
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
        "ACTIVE",
        version,
        list,
        Collections.unmodifiableList(people),
        List.of(),
        null,
        null,
        saved);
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
        null,
        false);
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
