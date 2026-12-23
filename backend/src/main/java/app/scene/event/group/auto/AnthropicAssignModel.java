package app.scene.event.group.auto;

import app.scene.ai.AnthropicClients;
import app.scene.event.notice.polish.AiProperties;
import com.anthropic.client.AnthropicClient;
import com.anthropic.errors.AnthropicException;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.StructuredMessage;
import com.anthropic.models.messages.StructuredMessageCreateParams;
import com.anthropic.models.messages.StructuredOutputConfig;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * {@link AssignModel} over the Claude Messages API (DEC-103): one request, structured output
 * (people numbers per group), effort {@code low}, no tools, no history. The call is cut at {@link
 * #TIMEOUT} without a retry so that the rule distribution still answers within the proxy's 30
 * seconds.
 */
@Component
class AnthropicAssignModel implements AssignModel {

  static final long MAX_TOKENS = 16000L;
  static final Duration TIMEOUT = Duration.ofSeconds(20);

  /** The instructions. Fixed text: only the attribute lines change between requests. */
  static final String SYSTEM =
      """
      너는 교회와 기독교 단체 행사의 조 편성 초안을 만든다. 조는 행사에 따라 반, 셀, 팀일 수 있다. 운영자가 나중에 손으로 고친다.
      <groups>는 조 번호와 그 조 조장의 속성, <people>은 아직 조가 없는 사람의 임시 번호와 속성이다.
      한 줄은 "번호 성별 또래 새가족 참석"이다. 성별은 남·여·모름, 또래는 Y나 Z로 시작하는 코드(-는 모름),
      새가족은 새가족·기존·-(모름), 참석은 FULL(전체)·PARTIAL(일부)·WORSHIP_ONLY(예배만)이다.
      또래 코드의 숫자는 순서 뜻이 없다. <rules>에 "나이 폭"이 있을 때만 아래처럼 읽는다.

      1. 반드시 지킬 것. 어떤 균형보다 먼저다.
      - 조장·부조장과 이미 조에 있는 사람은 그 조에 고정이다. 옮기거나 역할을 바꾸지 않고 <people>만 나눈다.
      - <people>의 모든 번호를 정확히 한 조에 한 번씩 넣는다. 없는 번호나 없는 조 번호를 쓰지 않는다.
      - <apart>가 있으면 한 줄 "번호 번호"의 두 사람은 같은 조에 넣지 않는다.
      - <away>가 있으면 한 줄 "번호 조번호"의 사람은 그 조에 넣지 않는다.
      - <only>가 있으면 한 줄 "번호 조번호 조번호…"의 사람은 적힌 조 가운데 하나에만 넣는다.
      - <rules>에 "남녀 나눔"이 있으면 조마다 남녀를 섞지 않는다(조장과 같은 성별만, <only>가 정해 준다).
      - <rules>에 "나이 폭 N"이 있으면 또래 코드 Y 뒤 숫자는 출생연도 차이(작을수록 나이가 많음)다.
        한 조 안에서 이 숫자의 가장 큰 값과 가장 작은 값의 차이가 N 이하여야 한다. 조장도 포함한다. Z 코드와 -는 따지지 않는다.

      2. 고르게 할 것. 함께 지킬 수 없으면 위에 적힌 것을 먼저 지킨다.
      - 조마다 인원(조장 포함)을 고르게 한다.
      - 조마다 남녀 비율을 고르게 한다. "남녀 나눔"이 있으면 따지지 않는다.
      - 같은 또래가 한 조에 몰리지 않게 섞는다. 조장과 같은 또래도 그 조에 몰리지 않게 한다. "나이 폭"이 있으면 그 폭 안에서만 섞는다.
      - 새가족과 일부·예배만 참석하는 사람은 여러 조에 나눈다.
      - 모름과 -는 어느 쪽으로도 짐작하지 않고, 여러 조에 나눈다.

      3. 답하기 전에 빠진 번호와 두 번 넣은 번호가 없는지, 1번을 어긴 조가 없는지 다시 센다.

      groups: 조마다 group(조 번호)과 people(그 조에 넣을 임시 번호 목록). 조장은 넣지 않는다.
      """;

  /** The structured output. Descriptions become the JSON schema the model must follow. */
  record Plan(@JsonPropertyDescription("조별 배정") List<PlanGroup> groups) {}

  record PlanGroup(
      @JsonPropertyDescription("조 번호") int group,
      @JsonPropertyDescription("이 조에 넣을 임시 번호") List<String> people) {}

  private final AiProperties properties;
  private final AnthropicClients clients;

  AnthropicAssignModel(AiProperties properties, AnthropicClients clients) {
    this.properties = properties;
    this.clients = clients;
  }

  @Override
  public Reply assign(Request request) throws Failure {
    StructuredMessageCreateParams<Plan> params =
        params(properties.model(GroupAutoAssign.FEATURE), request);
    try {
      StructuredMessage<Plan> message = client().messages().create(params);
      Optional<StopReason> stop = message.stopReason();
      if (stop.isEmpty() || !StopReason.END_TURN.equals(stop.get())) {
        throw new Failure("stop " + stop.map(Object::toString).orElse("none"));
      }
      Plan plan =
          message.content().stream()
              .flatMap(block -> block.text().stream())
              .map(text -> text.text())
              .findFirst()
              .orElseThrow(() -> new Failure("no text"));
      List<Placement> groups = new ArrayList<>();
      if (plan.groups() != null) {
        for (PlanGroup group : plan.groups()) {
          if (group != null) {
            groups.add(new Placement(group.group(), group.people()));
          }
        }
      }
      return new Reply(groups, message.usage().inputTokens(), message.usage().outputTokens());
    } catch (AnthropicException e) {
      throw new Failure(e.getClass().getSimpleName(), e);
    } catch (RuntimeException e) {
      // Output that does not parse and the like. Its message may quote the reply: only the class.
      throw new Failure(e.getClass().getSimpleName(), e);
    }
  }

  /** The request body (no network); tests read it to check what goes out. */
  static StructuredMessageCreateParams<Plan> params(String model, Request request) {
    return MessageCreateParams.builder()
        .model(model)
        .maxTokens(MAX_TOKENS)
        .system(SYSTEM)
        .outputConfig(
            StructuredOutputConfig.<Plan>builder()
                .format(Plan.class)
                .effort(OutputConfig.Effort.LOW)
                .build())
        .addUserMessage(userText(request))
        .build();
  }

  static String userText(Request request) {
    StringBuilder out = new StringBuilder("<groups>\n");
    for (Team team : request.groups()) {
      out.append(team.number()).append(' ').append(attributes(team.leader())).append('\n');
    }
    out.append("</groups>\n<people>\n");
    for (Person person : request.people()) {
      out.append(person.id()).append(' ').append(attributes(person)).append('\n');
    }
    out.append("</people>");
    if (!request.apart().isEmpty()) {
      out.append("\n<apart>\n");
      for (AssignModel.Apart pair : request.apart()) {
        out.append(pair.first()).append(' ').append(pair.second()).append('\n');
      }
      out.append("</apart>");
    }
    if (!request.away().isEmpty()) {
      out.append("\n<away>\n");
      for (AssignModel.Away away : request.away()) {
        out.append(away.person()).append(' ').append(away.group()).append('\n');
      }
      out.append("</away>");
    }
    if (!request.only().isEmpty()) {
      out.append("\n<only>\n");
      for (AssignModel.Only only : request.only()) {
        out.append(only.person());
        for (int group : only.groups()) {
          out.append(' ').append(group);
        }
        out.append('\n');
      }
      out.append("</only>");
    }
    if (!request.rules().isEmpty()) {
      out.append("\n<rules>\n");
      for (String rule : request.rules()) {
        out.append(rule).append('\n');
      }
      out.append("</rules>");
    }
    return out.toString();
  }

  private static String attributes(Person person) {
    String newcomer =
        person.newcomer() == null ? "-" : Boolean.TRUE.equals(person.newcomer()) ? "새가족" : "기존";
    return person.gender()
        + ' '
        + (person.cohort() == null ? "-" : person.cohort())
        + ' '
        + newcomer
        + ' '
        + person.attendance();
  }

  private AnthropicClient client() {
    return clients.get().withOptions(options -> options.timeout(TIMEOUT).maxRetries(0));
  }
}
