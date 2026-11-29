package com.kidsvocab.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kidsvocab.core.suggestion.SuggestedWord;
import com.kidsvocab.domain.child.Level;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GeminiWordSuggestionProviderTest {

    private static final String URL = "https://ai.test/models/test-model:generateContent";
    private static final SuggestionRequest REQUEST = new SuggestionRequest(8, Level.A1, "food",
            List.of("animals", "food"), 3, "et", "en", Set.of("apple"));

    private MockRestServiceServer server;
    private GeminiWordSuggestionProvider provider;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://ai.test")
                .defaultHeader("x-goog-api-key", "secret");
        server = MockRestServiceServer.bindTo(builder).build();
        provider = new GeminiWordSuggestionProvider(builder.build(), new ObjectMapper(), "test-model");
    }

    @Test
    void sendsAStructuredRequestAndParsesTheWords() {
        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "secret"))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.words.type").value("ARRAY"))
                .andExpect(jsonPath("$.generationConfig.maxOutputTokens").value(GeminiWordSuggestionProvider.MAX_OUTPUT_TOKENS))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.words.items.properties.topic").doesNotExist())
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.words.items.properties.english").doesNotExist())
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(
                        org.hamcrest.Matchers.containsString("Reply with JSON only")))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("Native language: Estonian"),
                        org.hamcrest.Matchers.containsString("Number of words: 3"),
                        org.hamcrest.Matchers.containsString("Topic: food"),
                        org.hamcrest.Matchers.containsString("Do not suggest these English words: apple"))))
                .andRespond(withSuccess(geminiAnswer(
                        "{\\\"words\\\": [{\\\"source\\\": \\\"leib\\\", \\\"target\\\": \\\"bread\\\"}]}"),
                        MediaType.APPLICATION_JSON));

        List<SuggestedWord> words = provider.suggest(REQUEST);

        assertThat(words).as("topic and English meaning come from the request")
                .containsExactly(new SuggestedWord("leib", "bread", "food", "bread"));
        assertThat(provider.id()).isEqualTo("gemini");
        server.verify();
    }

    @Test
    void asksForTopicAndEnglishMeaningOnlyWhenTheRequestDoesNotGiveThem() {
        SuggestionRequest open = new SuggestionRequest(8, Level.A1, null, List.of("animals", "food"), 3,
                "et", "de", Set.of());
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.words.items.properties.topic.type")
                        .value("STRING"))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.words.items.properties.english.type")
                        .value("STRING"))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("\"topic\" is one of the topics"),
                        org.hamcrest.Matchers.containsString("\"english\" is the English word"))))
                .andRespond(withSuccess(geminiAnswer(
                        "{\\\"words\\\": [{\\\"source\\\": \\\"koer\\\", \\\"target\\\": \\\"Hund\\\"}]}"),
                        MediaType.APPLICATION_JSON));

        assertThat(provider.suggest(open)).as("nothing is made up when the model leaves them out")
                .containsExactly(new SuggestedWord("koer", "Hund", null, null));
        server.verify();
    }

    @Test
    void asksForFillerLetters() {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.letters.type").value("STRING"))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(
                        org.hamcrest.Matchers.containsString("word search")))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("Language: German"),
                        org.hamcrest.Matchers.containsString("Number of letters: 30"),
                        org.hamcrest.Matchers.containsString("Hidden words: hund, katze"))))
                .andRespond(withSuccess(geminiAnswer("```json\\n{\\\"letters\\\": \\\"enrstah\\\"}\\n```"),
                        MediaType.APPLICATION_JSON));

        assertThat(provider.fillerLetters(new FillerRequest("de", 30, List.of("hund", "katze")))).isEqualTo("enrstah");
        server.verify();

        server.reset();
        server.expect(requestTo(URL)).andRespond(withSuccess(geminiAnswer("{\\\"words\\\": []}"),
                MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> provider.fillerLetters(new FillerRequest("de", 30, List.of())))
                .isInstanceOfSatisfying(ProviderException.class,
                        e -> assertThat(e.kind()).isEqualTo(ProviderException.Kind.INVALID_RESPONSE));
    }

    @Test
    void asksForAPicture() {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.generationConfig.responseSchema.properties.emoji.type").value("STRING"))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(
                        org.hamcrest.Matchers.containsString("picture for a word")))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("Word (German): Hund"),
                        org.hamcrest.Matchers.containsString("Translation (Estonian): koer"),
                        org.hamcrest.Matchers.containsString("Not these: X"))))
                .andRespond(withSuccess(geminiAnswer("{\\\"emoji\\\": \\\"Y\\\"}"), MediaType.APPLICATION_JSON));

        assertThat(provider.picture(new PictureRequest("Hund", "de", "koer", "et", List.of("X")))).isEqualTo("Y");
        server.verify();

        server.reset();
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value(
                        org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("Not these"))))
                .andRespond(withSuccess(geminiAnswer("{\\\"letters\\\": \\\"abc\\\"}"), MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> provider.picture(new PictureRequest("Hund", "de", "koer", "et", List.of())))
                .isInstanceOfSatisfying(ProviderException.class,
                        e -> assertThat(e.kind()).isEqualTo(ProviderException.Kind.INVALID_RESPONSE));
    }

    @Test
    void mapsRateLimitAndServerErrors() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        assertKind(ProviderException.Kind.RATE_LIMITED);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));
        assertKind(ProviderException.Kind.UNAVAILABLE);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withException(new IOException("read timed out")));
        assertKind(ProviderException.Kind.UNAVAILABLE);
    }

    @Test
    void rejectsResponsesWithoutUsableText() {
        server.expect(requestTo(URL)).andRespond(withSuccess("{\"candidates\": []}", MediaType.APPLICATION_JSON));
        assertKind(ProviderException.Kind.INVALID_RESPONSE);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withSuccess("not json", MediaType.APPLICATION_JSON));
        assertKind(ProviderException.Kind.INVALID_RESPONSE);

        server.reset();
        server.expect(requestTo(URL)).andRespond(withSuccess("", MediaType.APPLICATION_JSON));
        assertKind(ProviderException.Kind.INVALID_RESPONSE);
    }

    private void assertKind(ProviderException.Kind kind) {
        assertThatThrownBy(() -> provider.suggest(REQUEST))
                .isInstanceOfSatisfying(ProviderException.class, e -> assertThat(e.kind()).isEqualTo(kind));
    }

    static String geminiAnswer(String escapedText) {
        return "{\"candidates\": [{\"content\": {\"parts\": [{\"text\": \"" + escapedText + "\"}]}}]}";
    }
}
