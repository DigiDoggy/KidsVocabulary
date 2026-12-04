package com.kidsvocab.web.toddler;

import com.kidsvocab.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ToddlerIntegrationTest extends IntegrationTest {

    /** Three years old on the test clock's date (2027-01-13). */
    private static final LocalDate THREE_YEARS_OLD = LocalDate.of(2024, 1, 13);

    private Session parent;
    private long childId;
    private Session child;

    @BeforeEach
    void setUp() throws Exception {
        parent = register();
        childId = createChild(THREE_YEARS_OLD);
        child = childSession(childId);
    }

    @Test
    void aYoungChildOpensTheToddlerAreaWithDefaults() throws Exception {
        as(child, get("/api/v1/me/home")).andExpect(status().isOk())
                .andExpect(jsonPath("$.child.toddler").value(true));
        as(child, get("/api/v1/me/little")).andExpect(status().isOk())
                .andExpect(jsonPath("$.toddler").value(true))
                .andExpect(jsonPath("$.nativeLang").value("ru"))
                .andExpect(jsonPath("$.lettersLang").value("ru"))
                .andExpect(jsonPath("$.games.length()").value(12))
                .andExpect(jsonPath("$.colourings.length()").value(0))
                .andExpect(jsonPath("$.secondsLeft").value(600))
                .andExpect(jsonPath("$.stickers.length()").value(0))
                .andExpect(jsonPath("$.items.length()").value(0))
                .andExpect(jsonPath("$.hints").value(true));
        jdbc.update("update child set hints_toddler = false where id = ?", childId);
        as(child, get("/api/v1/me/little")).andExpect(jsonPath("$.hints").value(false));
    }

    @Test
    void theParentDecidesTheAreaWhenThereIsNoBirthDate() throws Exception {
        long other = createChild(null);
        Session otherChild = childSession(other);
        as(otherChild, get("/api/v1/me/home")).andExpect(jsonPath("$.child.toddler").value(false));

        saveSettings(other, Map.of("area", "TODDLER", "dailyMinutes", 10, "games", List.of("NUMBERS")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.toddler").value(true));
        as(otherChild, get("/api/v1/me/home")).andExpect(jsonPath("$.child.toddler").value(true));

        saveSettings(childId, Map.of("area", "SCHOOL", "dailyMinutes", 10, "games", List.of()))
                .andExpect(jsonPath("$.toddler").value(false));
        as(child, get("/api/v1/me/home")).andExpect(jsonPath("$.child.toddler").value(false));
    }

    @Test
    void lettersAndDigitsBecomeKnownAfterThreeRightFirstTaps() throws Exception {
        saveSettings(childId, Map.of("area", "AUTO", "lettersLang", "en", "dailyMinutes", 10,
                "games", List.of("LETTER_INTRO", "FIND_LETTER", "NUMBERS")))
                .andExpect(jsonPath("$.lettersLang").value("en"));

        item("LETTER", "B", "SEEN").andExpect(jsonPath("$.status").value("SEEN"));
        item("LETTER", "b", "RIGHT");
        item("LETTER", "b", "RIGHT");
        item("LETTER", "b", "RIGHT").andExpect(jsonPath("$.status").value("KNOWN"));
        item("LETTER", "a", "WRONG").andExpect(jsonPath("$.status").value("HARD"));
        item("DIGIT", "3", "RIGHT").andExpect(jsonPath("$.status").value("SEEN"));

        as(child, get("/api/v1/me/little"))
                .andExpect(jsonPath("$.items.length()").value(3))
                .andExpect(jsonPath("$.items[0].kind").value("DIGIT"))
                .andExpect(jsonPath("$.items[1].item").value("a"))
                .andExpect(jsonPath("$.items[2].item").value("b"))
                .andExpect(jsonPath("$.items[2].status").value("KNOWN"));
        as(parent, get("/api/v1/children/" + childId + "/little"))
                .andExpect(jsonPath("$.items.length()").value(3))
                .andExpect(jsonPath("$.items[1].status").value("HARD"));

        // back to the native language: English letters are kept but not shown
        saveSettings(childId, Map.of("area", "AUTO", "lettersLang", "ru", "dailyMinutes", 10,
                "games", List.of("NUMBERS")))
                .andExpect(jsonPath("$.lettersLang").value("ru"))
                .andExpect(jsonPath("$.items.length()").value(1));
        org.assertj.core.api.Assertions.assertThat(jdbc.queryForObject(
                "select letters_lang from toddler_settings where child_id = ?", String.class, childId))
                .as("the native language is stored as null").isNull();

        item("LETTER", "ab", "SEEN").andExpect(status().isBadRequest());
        item("LETTER", "7", "SEEN").andExpect(status().isBadRequest());
        item("DIGIT", "x", "SEEN").andExpect(status().isBadRequest());
    }

    @Test
    void playTimeCountsDownWithinTheParentsLimit() throws Exception {
        time(15).andExpect(jsonPath("$.secondsLeft").value(585));
        time(3600).andExpect(jsonPath("$.secondsLeft").value(525));
        as(parent, get("/api/v1/children/" + childId + "/little"))
                .andExpect(jsonPath("$.secondsPlayedToday").value(75))
                .andExpect(jsonPath("$.dailyMinutes").value(10));

        saveSettings(childId, Map.of("area", "AUTO", "dailyMinutes", 0, "games", List.of("NUMBERS")));
        time(15).andExpect(jsonPath("$.secondsLeft").doesNotExist());
        as(child, get("/api/v1/me/little")).andExpect(jsonPath("$.secondsLeft").doesNotExist());
    }

    @Test
    void theParentExtendsTodaysTime() throws Exception {
        time(60);
        as(parent, post("/api/v1/children/" + childId + "/little/extend")).andExpect(status().isOk())
                .andExpect(jsonPath("$.secondsPlayedToday").value(60))
                .andExpect(jsonPath("$.extraSecondsToday").value(600))
                .andExpect(jsonPath("$.secondsLeftToday").value(1140));

        as(child, post("/api/v1/me/little/extend"), Map.of("pin", "0000"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("INVALID_PIN"));
        as(child, post("/api/v1/me/little/extend"), Map.of("pin", PIN))
                .andExpect(status().isOk()).andExpect(jsonPath("$.secondsLeft").value(1740));
        as(child, get("/api/v1/me/little")).andExpect(jsonPath("$.secondsLeft").value(1740));

        as(child, post("/api/v1/children/" + childId + "/little/extend")).andExpect(status().isForbidden());
        as(parent, post("/api/v1/me/little/extend"), Map.of("pin", PIN)).andExpect(status().isForbidden());
    }

    @Test
    void finishedRoundsFillTheStickerAlbum() throws Exception {
        for (int i = 1; i <= 12; i++) {
            as(child, post("/api/v1/me/little/rounds"), Map.of("game", "NUMBERS"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.count").value(i))
                    .andExpect(jsonPath("$.pageComplete").value(i == 12));
        }
        as(child, get("/api/v1/me/little")).andExpect(jsonPath("$.stickers.length()").value(12));
        as(parent, get("/api/v1/children/" + childId + "/little")).andExpect(jsonPath("$.stickerCount").value(12));

        saveSettings(childId, Map.of("area", "AUTO", "dailyMinutes", 10, "games", List.of("LETTER_INTRO")));
        as(child, post("/api/v1/me/little/rounds"), Map.of("game", "NUMBERS")).andExpect(status().isConflict());
    }

    @Test
    void gamesForTheYoungestAreOnByDefaultAndCanBeSwitchedOff() throws Exception {
        List<String> youngest = List.of("SORTING", "COUNTING", "MEMORY", "PUZZLE", "SHADOWS");
        as(child, get("/api/v1/me/little"))
                .andExpect(jsonPath("$.games", org.hamcrest.Matchers.hasItems(youngest.toArray())));
        for (String game : youngest) {
            as(child, post("/api/v1/me/little/rounds"), Map.of("game", game)).andExpect(status().isOk());
        }

        saveSettings(childId, Map.of("area", "AUTO", "dailyMinutes", 10, "games", List.of("MEMORY")))
                .andExpect(status().isOk());
        as(child, get("/api/v1/me/little"))
                .andExpect(jsonPath("$.games.length()").value(1))
                .andExpect(jsonPath("$.games[0]").value("MEMORY"));
        as(child, post("/api/v1/me/little/rounds"), Map.of("game", "PUZZLE")).andExpect(status().isConflict());
    }

    @Test
    void findTheNumberIsOnByDefaultAndCountsForTheDigits() throws Exception {
        as(parent, get("/api/v1/children/" + childId + "/little"))
                .andExpect(jsonPath("$.games", org.hamcrest.Matchers.hasItem("FIND_NUMBER")));
        item("DIGIT", "7", "WRONG").andExpect(jsonPath("$.status").value("HARD"));
        item("DIGIT", "7", "RIGHT").andExpect(jsonPath("$.status").value("SEEN"));
        as(child, post("/api/v1/me/little/rounds"), Map.of("game", "FIND_NUMBER")).andExpect(status().isOk());
        as(parent, get("/api/v1/children/" + childId + "/little"))
                .andExpect(jsonPath("$.items[0].item").value("7"))
                .andExpect(jsonPath("$.items[0].status").value("SEEN"));
    }

    @Test
    void finishedColouringsGoIntoTheAlbumWithASticker() throws Exception {
        colouring("A", List.of(0, 3, 7)).andExpect(status().isOk()).andExpect(jsonPath("$.count").value(1));
        colouring("7", List.of(1, 1)).andExpect(status().isOk()).andExpect(jsonPath("$.count").value(2));
        as(child, get("/api/v1/me/little"))
                .andExpect(jsonPath("$.stickers.length()").value(2))
                .andExpect(jsonPath("$.colourings.length()").value(2))
                .andExpect(jsonPath("$.colourings[0].glyph").value("A"))
                .andExpect(jsonPath("$.colourings[0].colours[2]").value(7))
                .andExpect(jsonPath("$.colourings[1].glyph").value("7"));

        colouring("a", List.of(1)).andExpect(status().isBadRequest());
        colouring("A", List.of(8)).andExpect(status().isBadRequest());
        colouring("A", List.of()).andExpect(status().isBadRequest());
        as(child, get("/api/v1/me/little")).andExpect(jsonPath("$.colourings.length()").value(2));

        saveSettings(childId, Map.of("area", "AUTO", "dailyMinutes", 10, "games", List.of("TRACING")));
        colouring("A", List.of(1)).andExpect(status().isConflict());
        as(child, post("/api/v1/me/little/rounds"), Map.of("game", "TRACING")).andExpect(status().isOk());
        as(parent, post("/api/v1/me/little/colourings"), Map.of("glyph", "A", "colours", List.of(1)))
                .andExpect(status().isForbidden());
    }

    @Test
    void settingsAreChecked() throws Exception {
        saveSettings(childId, Map.of("area", "AUTO", "lettersLang", "fr", "dailyMinutes", 10, "games", List.of()))
                .andExpect(status().isBadRequest());
        saveSettings(childId, Map.of("area", "AUTO", "lettersLang", "et", "dailyMinutes", 10, "games", List.of()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lettersLang").value("et"));
        saveSettings(childId, Map.of("area", "AUTO", "dailyMinutes", 500, "games", List.of()))
                .andExpect(status().isBadRequest());
        Map<String, Object> blankLang = new HashMap<>(Map.of("area", "TODDLER", "dailyMinutes", 5,
                "games", List.of("FIND_LETTER")));
        blankLang.put("lettersLang", " ");
        saveSettings(childId, blankLang).andExpect(jsonPath("$.lettersLang").value("ru"))
                .andExpect(jsonPath("$.area").value("TODDLER"))
                .andExpect(jsonPath("$.dailyMinutes").value(5))
                .andExpect(jsonPath("$.games[0]").value("FIND_LETTER"));
    }

    @Test
    void eachModeSeesOnlyItsOwnSide() throws Exception {
        as(parent, get("/api/v1/me/little")).andExpect(status().isForbidden());
        as(child, get("/api/v1/children/" + childId + "/little")).andExpect(status().isForbidden());
        Session stranger = register();
        as(stranger, get("/api/v1/children/" + childId + "/little")).andExpect(status().isNotFound());
        as(stranger, put("/api/v1/children/" + childId + "/little"),
                Map.of("area", "AUTO", "dailyMinutes", 10, "games", List.of()))
                .andExpect(status().isNotFound());
    }

    // --- helpers ---------------------------------------------------------------------------------

    private long createChild(LocalDate birthDate) throws Exception {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Tim", "level", "A0", "nativeLang", "ru",
                "targetLang", "en"));
        if (birthDate != null) {
            body.put("birthDate", birthDate.toString());
        }
        String json = as(parent, post("/api/v1/children"), body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return this.json.readTree(json).get("id").asLong();
    }

    private Session childSession(long id) throws Exception {
        return session(mvc.perform(withAuth(post("/api/v1/auth/switch-to-child/" + id), parent)));
    }

    private ResultActions saveSettings(long id, Map<String, Object> body) throws Exception {
        return as(parent, put("/api/v1/children/" + id + "/little"), body);
    }

    private ResultActions item(String kind, String item, String result) throws Exception {
        return as(child, post("/api/v1/me/little/items"), Map.of("kind", kind, "item", item, "result", result));
    }

    private ResultActions colouring(String glyph, List<Integer> colours) throws Exception {
        return as(child, post("/api/v1/me/little/colourings"), Map.of("glyph", glyph, "colours", colours));
    }

    private ResultActions time(int seconds) throws Exception {
        return as(child, post("/api/v1/me/little/time"), Map.of("seconds", seconds));
    }

    private ResultActions as(Session who, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(withAuth(request, who));
    }

    private ResultActions as(Session who, MockHttpServletRequestBuilder request, Object body) throws Exception {
        return mvc.perform(withAuth(request, who).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }
}
