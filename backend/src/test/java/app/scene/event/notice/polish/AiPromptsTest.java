package app.scene.event.notice.polish;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** #1361: no AI instruction leans to one kind of event or assumes a first-time operator. */
class AiPromptsTest {

  private static final Pattern TEXT_BLOCK = Pattern.compile("\"\"\"\\R(.*?)\"\"\"", Pattern.DOTALL);

  @Test
  void noInstructionNamesOneKindOfEventOrAFirstTimeOperator() throws IOException {
    List<Path> models;
    try (Stream<Path> files = Files.walk(Path.of("src/main/java/app/scene/event"))) {
      models =
          files.filter(f -> f.getFileName().toString().matches("Anthropic.*Model\\.java")).toList();
    }
    assertThat(models).hasSizeGreaterThanOrEqualTo(9);
    for (Path file : models) {
      // The task suggestion is rewritten in #1359.
      if (file.endsWith("AnthropicTaskSuggestModel.java")) {
        continue;
      }
      Matcher blocks = TEXT_BLOCK.matcher(Files.readString(file));
      assertThat(blocks.find()).as(file.toString()).isTrue();
      do {
        assertThat(blocks.group(1))
            .as(file.toString())
            .doesNotContain("수련회", "단기선교", "처음 준비하는", "처음 운영하는");
      } while (blocks.find());
    }
  }
}
