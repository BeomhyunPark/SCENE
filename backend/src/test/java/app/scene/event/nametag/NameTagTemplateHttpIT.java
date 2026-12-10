package app.scene.event.nametag;

import static app.scene.event.nametag.NameTagWorld.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 명찰 템플릿 저장 (#990, DEC-119 Follow-up, api.md "명찰 템플릿"): version, schema check, who may, archived,
 * audit. Without an AI key the AI routes say unavailable and answer 404.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NameTagTemplateHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NameTagWorld w;

  @BeforeEach
  void setUp() throws Exception {
    w = new NameTagWorld(context, jdbc, json);
  }

  /** A small template like the reference tag: title, role, fitted name, a line, a timetable. */
  static String template() {
    return """
        {"schema":1,"card":{"widthMm":105,"heightMm":148},
         "front":{"background":"#FFFFFF","elements":[
           {"id":"bg","type":"image","x":0,"y":0,"w":105,"h":148,"src":null,"role":"background","fit":"cover","opacity":1},
           {"id":"title","type":"text","x":5,"y":20,"w":95,"h":20,"text":"OVERCOME","font":"myeongjo","size":40,"weight":700,
            "color":"#1f2a5a","letterSpacing":0.05,"lineHeight":1.2,"align":"center","fit":false},
           {"id":"role","type":"text","x":5,"y":50,"w":95,"h":10,"text":"{조 역할}","font":"gothic","size":16,"weight":900,
            "color":"#111111","letterSpacing":0,"lineHeight":1.2,"align":"center","fit":false},
           {"id":"name","type":"text","x":5,"y":62,"w":95,"h":30,"text":"{이름}","font":"gothic","size":60,"weight":900,
            "color":"#111111","letterSpacing":0.3,"lineHeight":1.1,"align":"center","fit":true},
           {"id":"rule","type":"line","x":10,"y":95,"w":85,"h":0.5,"color":"#1f2a5a","thickness":0.4},
           {"id":"box","type":"rect","x":1,"y":1,"w":103,"h":146,"fill":"none","stroke":"#cccccc","strokeWidth":0.2,"radius":2}
         ]},
         "back":{"background":"#ffffff","elements":[
           {"id":"tt","type":"timetable","x":4,"y":4,"w":97,"h":140,"size":6,"color":"#000000","startHour":7,"endHour":26}
         ]}}
        """;
  }

  ResultActions save(Cookie by, String template, int expected) throws Exception {
    return w.mvc.perform(
        write(put(w.path("/name-tag-template")), by)
            .content("{\"template\":" + template + ",\"expectedVersion\":" + expected + "}"));
  }

  @Test
  void savesWithVersionAndGivesBackTheCheckedTemplate() throws Exception {
    w.mvc
        .perform(get(w.path("/name-tag-template")).cookie(w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.template").doesNotExist())
        .andExpect(jsonPath("$.version").value(0));

    save(w.owner, template(), 0)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.updatedByDisplayName").value("Owner"))
        .andExpect(jsonPath("$.template.front.background").value("#ffffff"))
        .andExpect(jsonPath("$.template.front.elements.length()").value(6))
        .andExpect(jsonPath("$.template.front.elements[3].fit").value(true))
        .andExpect(jsonPath("$.template.back.elements[0].endHour").value(26));
    // A second tab still holding version 0 loses; the current version comes back.
    save(w.owner, template(), 0)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"))
        .andExpect(jsonPath("$.version").value(1));
    save(w.owner, template(), 1)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value(2));

    assertThat(w.audits("NAME_TAG_TEMPLATE_UPDATED")).isEqualTo(2);
    String detail =
        jdbc.queryForObject(
            "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action ="
                + " 'NAME_TAG_TEMPLATE_UPDATED' ORDER BY occurred_at DESC LIMIT 1",
            String.class,
            w.eventId);
    assertThat(detail).isEqualTo("{\"version\": 2}").doesNotContain("OVERCOME");
  }

  @Test
  void refusesValuesOutsideTheShape() throws Exception {
    ObjectNode base = (ObjectNode) json.readTree(template());
    expectField(base, "front.elements[1].x", "200", "template.front.elements[1].x");
    // an element running off the right edge
    expectField(base, "front.elements[1].w", "120", "template.front.elements[1].w");
    // unknown variable
    expectField(base, "front.elements[3].text", "\"{전화번호}\"", "template.front.elements[3].text");
    expectField(base, "front.elements[3].font", "\"comic\"", "template.front.elements[3].font");
    expectField(base, "front.elements[3].color", "\"red\"", "template.front.elements[3].color");
    expectField(base, "back.elements[0].endHour", "40", "template.back.elements[0].endHour");
    expectField(base, "card.widthMm", "10", "template.card.widthMm");
    // an SVG (it can carry script) or a file that is not what it claims
    String svg =
        "\"data:image/svg+xml;base64,"
            + Base64.getEncoder().encodeToString("<svg/>".getBytes())
            + "\"";
    expectField(base, "front.elements[0].src", svg, "template.front.elements[0].src");
    String fake =
        "\"data:image/png;base64," + Base64.getEncoder().encodeToString("hello".getBytes()) + "\"";
    expectField(base, "front.elements[0].src", fake, "template.front.elements[0].src");
    String png =
        "\"data:image/png;base64,"
            + Base64.getEncoder()
                .encodeToString(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0})
            + "\"";
    ObjectNode withImage = base.deepCopy();
    set(withImage, "front.elements[0].src", png);
    save(w.owner, withImage.toString(), 0).andExpect(status().isOk());

    // unknown key on an element
    ObjectNode extra = base.deepCopy();
    ((ObjectNode) extra.get("front").get("elements").get(1)).put("onclick", "x");
    save(w.owner, extra.toString(), 1)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("template.front.elements[1].onclick"));
    w.mvc
        .perform(
            write(put(w.path("/name-tag-template")), w.owner)
                .content("{\"template\":" + template() + "}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("expectedVersion"));
  }

  @Test
  void onlyParticipantReadersOpenAndSaveAndArchivedEventsAreReadOnly() throws Exception {
    Cookie manager = w.operator("Manager", "MANAGER");
    Cookie staff = w.operator("Staff", "STAFF");
    save(manager, template(), 0).andExpect(status().isOk());
    w.mvc
        .perform(get(w.path("/name-tag-template")).cookie(staff))
        .andExpect(status().isForbidden());
    save(staff, template(), 1).andExpect(status().isForbidden());

    NameTagWorld other = new NameTagWorld(context, jdbc, json);
    w.mvc
        .perform(get(w.path("/name-tag-template")).cookie(other.owner))
        .andExpect(status().isNotFound());

    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    w.mvc.perform(get(w.path("/name-tag-template")).cookie(w.owner)).andExpect(status().isOk());
    save(w.owner, template(), 1)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
  }

  @Test
  void withoutAKeyTheAiIsOff() throws Exception {
    w.mvc
        .perform(get("/api/v1/operator/name-tag-ai").cookie(w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.available").value(false));
    w.mvc
        .perform(
            write(post(w.path("/name-tag-template/ai/suggest")), w.owner)
                .content("{\"card\":{\"widthMm\":105,\"heightMm\":148}}"))
        .andExpect(status().isNotFound());
  }

  private void expectField(ObjectNode base, String path, String value, String field)
      throws Exception {
    ObjectNode copy = base.deepCopy();
    set(copy, path, value);
    save(w.owner, copy.toString(), 0)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value(field));
  }

  /** Sets {@code a.b[1].c} to a JSON value. */
  private void set(ObjectNode root, String path, String value) {
    String[] parts = path.split("\\.");
    JsonNode at = root;
    for (int i = 0; i < parts.length - 1; i++) {
      at = step(at, parts[i]);
    }
    ((ObjectNode) at).set(parts[parts.length - 1], json.readTree(value));
  }

  private static JsonNode step(JsonNode at, String part) {
    int bracket = part.indexOf('[');
    if (bracket < 0) {
      return at.get(part);
    }
    int index = Integer.parseInt(part.substring(bracket + 1, part.length() - 1));
    return at.get(part.substring(0, bracket)).get(index);
  }
}
