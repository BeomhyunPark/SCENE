package app.scene.event.printout;

import static app.scene.event.nametag.NameTagWorld.write;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nametag.NameTagWorld;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/** 안내 표지 저장 (DEC-187, api.md "안내 표지"): what was picked, the hand-made signs, and who may. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class SignDesignHttpIT {

  private static final String SETTINGS =
      """
      {"design":"night","color":"#0E6A7A","each":true,
       "kinds":{"room":{"roster":true,"size":"a4","custom":false},
                "ride":{"roster":false,"size":"a5","custom":false},
                "group":{"roster":false,"size":"tent","custom":true},
                "place":{"roster":false,"size":"a4","custom":false}},
       "places":[{"name":" 화장실 ","way":"left","added":true},{"name":"식당","way":"none","added":false}]}
      """;

  private static final String SIGN =
      """
      {"schema":1,"card":{"widthMm":297,"heightMm":210},
       "front":{"background":"#ffffff","elements":[
         {"id":"art","type":"art","x":0,"y":0,"w":297,"h":210,"art":"night","color":"#0e6a7a"},
         {"id":"name","type":"text","x":20,"y":20,"w":250,"h":60,"text":"{이름} {설명}","font":"display","size":120,
          "weight":400,"color":"#ffffff","letterSpacing":0,"lineHeight":1.1,"align":"center","fit":true},
         {"id":"who","type":"roster","x":20,"y":100,"w":250,"h":60,"font":"gothic","weight":700,"size":34,
          "color":"#ffffff","align":"left","group":true},
         {"id":"way","type":"arrow","x":20,"y":165,"w":60,"h":40,"color":"#ffffff"}]},
       "back":{"background":"#ffffff","elements":[]}}
      """;

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NameTagWorld w;

  @BeforeEach
  void setUp() throws Exception {
    w = new NameTagWorld(context, jdbc, json);
  }

  private ResultActions save(Cookie by, String kind, String document, int expected)
      throws Exception {
    return w.mvc.perform(
        write(put(w.path("/designs/" + kind)), by)
            .content("{\"document\":" + document + ",\"expectedVersion\":" + expected + "}"));
  }

  private void refuses(String kind, String document, String from, String to, String field)
      throws Exception {
    save(w.owner, kind, document.replace(from, to), 0)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("document." + field));
  }

  @Test
  void keepsWhatWasPickedWithItsVersion() throws Exception {
    w.mvc
        .perform(get(w.path("/designs/signs")).cookie(w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.document").doesNotExist())
        .andExpect(jsonPath("$.version").value(0));
    save(w.owner, "signs", SETTINGS, 0).andExpect(status().isOk());
    save(w.owner, "signs", SETTINGS, 0)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));
    w.mvc
        .perform(get(w.path("/designs/signs")).cookie(w.owner))
        .andExpect(jsonPath("$.version").value(1))
        .andExpect(jsonPath("$.document.design").value("night"))
        .andExpect(jsonPath("$.document.color").value("#0e6a7a"))
        .andExpect(jsonPath("$.document.kinds.group.size").value("tent"))
        .andExpect(jsonPath("$.document.places[0].name").value("화장실"));
  }

  @Test
  void refusesPicksItDoesNotKnow() throws Exception {
    refuses("signs", SETTINGS, "\"night\"", "\"comic\"", "design");
    refuses("signs", SETTINGS, "\"a5\"", "\"a3\"", "kinds.ride.size");
    refuses("signs", SETTINGS, "\"left\"", "\"back\"", "places[0].way");
    refuses("signs", SETTINGS, "\"식당\"", "\"화장실\"", "places[1].name");
    refuses("signs", SETTINGS, "\"each\":true", "\"each\":true,\"people\":[]", "signs.people");
  }

  @Test
  void keepsAHandMadeSignPerKind() throws Exception {
    save(w.owner, "sign-room", SIGN, 0)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.document.front.elements.length()").value(4))
        .andExpect(jsonPath("$.document.front.elements[0].art").value("night"));
    w.mvc
        .perform(get(w.path("/designs/sign-ride")).cookie(w.owner))
        .andExpect(jsonPath("$.version").value(0));

    refuses("sign-place", SIGN, "\"art\":\"night\"", "\"art\":\"disco\"", "front.elements[0].art");
    refuses("sign-place", SIGN, "{설명}", "{전화}", "front.elements[1].text");
    refuses("sign-place", SIGN, "\"widthMm\":297", "\"widthMm\":280", "front.elements[0].w");
    // The name tag stays as it was: no sign elements and no A4.
    w.mvc
        .perform(
            write(put(w.path("/name-tag-template")), w.owner)
                .content("{\"template\":" + SIGN + ",\"expectedVersion\":0}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void keepsTheBorderAnAiDesignPainted() throws Exception {
    String frame =
        """
        {"poster":"0B6F7B0E-3C1D-4A52-9E0B-5B7C1D2E3F40","art":"data:image/jpeg;base64,/9j/4A==",
         "name":"#1D4FB0","text":"#5a2a0c","panel":null}
        """;
    save(w.owner, "sign-frame", frame, 0)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.document.poster").value("0b6f7b0e-3c1d-4a52-9e0b-5b7c1d2e3f40"))
        .andExpect(jsonPath("$.document.name").value("#1d4fb0"));
    refuses("sign-frame", frame, "0B6F7B0E-", "", "poster");
    refuses("sign-frame", frame, "data:image/jpeg;base64,/9j/4A==", "https://a.b/c.jpg", "art");
    refuses("sign-frame", frame, "null", "\"white\"", "panel");
    refuses("sign-frame", frame, "\"panel\"", "\"people\"", "frame.people");
  }

  @Test
  void keepsTheBackOfTheBooklet() throws Exception {
    String cover =
        """
        {"poster":"0B6F7B0E-3C1D-4A52-9E0B-5B7C1D2E3F40","design":"a1.9f",
         "back":"data:image/jpeg;base64,/9j/4A=="}
        """;
    save(w.owner, "booklet-cover", cover, 0)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.document.poster").value("0b6f7b0e-3c1d-4a52-9e0b-5b7c1d2e3f40"))
        .andExpect(jsonPath("$.document.design").value("a1.9f"));
    refuses("booklet-cover", cover, "0B6F7B0E-", "", "poster");
    refuses("booklet-cover", cover, "a1.9f", "a".repeat(81), "design");
    refuses("booklet-cover", cover, "data:image/jpeg;base64,/9j/4A==", "https://a.b/c.jpg", "back");
    refuses("booklet-cover", cover, "\"back\"", "\"people\"", "cover.people");
  }

  @Test
  void needsParticipantReadAndAnOpenEvent() throws Exception {
    Cookie staff = w.operator("준비팀", "STAFF");
    w.mvc.perform(get(w.path("/designs/signs")).cookie(staff)).andExpect(status().isForbidden());
    save(staff, "signs", SETTINGS, 0).andExpect(status().isForbidden());

    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    save(w.owner, "signs", SETTINGS, 0)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
  }
}
