package com.kidsvocab.app.week;

import com.fasterxml.jackson.databind.JsonNode;
import com.kidsvocab.IntegrationTest;
import com.kidsvocab.ai.PictureRequest;
import com.kidsvocab.ai.ProviderException;
import com.kidsvocab.ai.WordSuggestionProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Pictures from the AI provider (a mock) for words the parent types in, and "another picture" on request. */
class WordPictureIntegrationTest extends IntegrationTest {

    private static final String DOG = new String(Character.toChars(0x1F415));
    private static final String SNOWFLAKE = new String(Character.toChars(0x2744)) + "️";
    private static final String SNOWMAN = new String(Character.toChars(0x26C4));

    @MockitoBean
    WordSuggestionProvider provider;
    @Autowired
    WordPictures pictures;

    private Session parent;
    private long weekId;

    @BeforeEach
    void setUp() throws Exception {
        clock.set(Instant.parse("2027-01-13T10:00:00Z"));
        reset(provider);
        when(provider.id()).thenReturn("fake");
        pictures.resetCooldown();
        parent = register();
        String child = mvc.perform(withAuth(post("/api/v1/children"), parent)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("name", "Mia", "level", "A1",
                                "nativeLang", "et", "targetLang", "en"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        weekId = read(call(post("/api/v1/children/" + json.readTree(child).get("id").asLong() + "/weeks"),
                Map.of("wordCount", 3))).get("id").asLong();
    }

    @Test
    void aNewWordWithoutAPictureGetsOneFromTheProvider() throws Exception {
        when(provider.picture(any())).thenReturn(" " + SNOWFLAKE + " ");

        JsonNode own = read(addWord("lumehelves", "snowflake", null)).get("words").get(0);

        assertThat(own.get("emoji").asText()).isEqualTo(SNOWFLAKE);
        ArgumentCaptor<PictureRequest> request = ArgumentCaptor.forClass(PictureRequest.class);
        verify(provider).picture(request.capture());
        assertThat(request.getValue()).isEqualTo(new PictureRequest("snowflake", "en", "lumehelves", "et", List.of()));
        assertThat(jdbc.queryForObject("select emoji from concept where id = ?", String.class,
                own.get("conceptId").asLong())).as("kept in the parent's dictionary").isEqualTo(SNOWFLAKE);
        assertThat(lastLog()).containsEntry("provider", "fake").containsEntry("status", "OK");
    }

    @Test
    void theProviderIsNotAskedWhenThePictureIsKnownOrGiven() throws Exception {
        assertThat(read(addWord("koer", "dog", null)).get("words").get(0).get("emoji").asText()).isEqualTo(DOG);
        assertThat(read(addWord("lumehelves", "snowflake", SNOWMAN)).get("words").get(1).get("emoji").asText())
                .isEqualTo(SNOWMAN);
        verify(provider, never()).picture(any());
    }

    @Test
    void noPictureWhenNoneFitsOrTheAnswerIsJunkOrTheProviderFails() throws Exception {
        when(provider.picture(any()))
                .thenReturn("")
                .thenReturn("snow")
                .thenThrow(new ProviderException(ProviderException.Kind.UNAVAILABLE, "down", null));

        assertThat(read(addWord("headus", "kindness", null)).get("words").get(0).get("emoji").isNull()).isTrue();
        assertThat(lastLog()).containsEntry("status", "OK");
        assertThat(read(addWord("julgus", "courage", null)).get("words").get(1).get("emoji").isNull()).isTrue();
        assertThat(lastLog()).containsEntry("status", "INVALID");
        assertThat(read(addWord("lumehelves", "snowflake", null)).get("words").get(2).get("emoji").isNull()).isTrue();
        assertThat(lastLog()).containsEntry("status", "ERROR");
    }

    @Test
    void theParentCanAskForAnotherPicture() throws Exception {
        when(provider.picture(any())).thenReturn(SNOWFLAKE).thenReturn(SNOWMAN).thenReturn(SNOWMAN).thenReturn("");
        JsonNode own = read(addWord("lumehelves", "snowflake", null)).get("words").get(0);
        String url = "/api/v1/weeks/" + weekId + "/words/" + own.get("id").asLong() + "/emoji/suggest";

        JsonNode week = read(call(post(url)).andExpect(status().isOk()));

        assertThat(week.get("words").get(0).get("emoji").asText()).isEqualTo(SNOWMAN);
        ArgumentCaptor<PictureRequest> request = ArgumentCaptor.forClass(PictureRequest.class);
        verify(provider, times(2)).picture(request.capture());
        assertThat(request.getValue().avoid()).containsExactly(SNOWFLAKE);
        assertThat(jdbc.queryForObject("select emoji from concept where id = ?", String.class,
                own.get("conceptId").asLong())).isEqualTo(SNOWMAN);

        call(post(url)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("NO_PICTURE"));
        call(post(url)).andExpect(status().isUnprocessableEntity());
        assertThat(read(call(post("/api/v1/weeks/" + weekId + "/words/999999/emoji/suggest"))
                .andExpect(status().isNotFound())).get("code").asText()).isEqualTo("NOT_FOUND");
    }

    @Test
    void anotherPictureNeedsAWorkingProvider() throws Exception {
        JsonNode dog = read(addWord("koer", "dog", null)).get("words").get(0);
        when(provider.picture(any())).thenThrow(new ProviderException(ProviderException.Kind.RATE_LIMITED, "quota", null));
        String url = "/api/v1/weeks/" + weekId + "/words/" + dog.get("id").asLong() + "/emoji/suggest";

        call(post(url)).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("AI_UNAVAILABLE"));
        call(post(url)).andExpect(status().isServiceUnavailable());

        verify(provider, times(1)).picture(any());
        assertThat(lastLog()).containsEntry("status", "RATE_LIMIT");
    }

    private ResultActions addWord(String source, String target, String emoji) throws Exception {
        Map<String, Object> body = emoji == null
                ? Map.of("source", source, "target", target, "extraAnswers", List.of())
                : Map.of("source", source, "target", target, "extraAnswers", List.of(), "emoji", emoji);
        return call(post("/api/v1/weeks/" + weekId + "/words"), body).andExpect(status().isOk());
    }

    private ResultActions call(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(withAuth(request, parent));
    }

    private ResultActions call(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return mvc.perform(withAuth(request, parent)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private Map<String, Object> lastLog() {
        return jdbc.queryForMap("select provider, status from ai_request_log order by id desc limit 1");
    }
}
