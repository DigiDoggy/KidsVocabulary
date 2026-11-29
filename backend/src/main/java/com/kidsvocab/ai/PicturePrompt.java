package com.kidsvocab.ai;

import java.util.List;
import java.util.Map;

/** The instructions for picking a word's emoji, the same for every provider. */
final class PicturePrompt {

    static final Map<String, Object> SCHEMA = Map.of(
            "type", "OBJECT",
            "properties", Map.of("emoji", Map.of("type", "STRING")),
            "required", List.of("emoji"));

    private PicturePrompt() {
    }

    static String system() {
        return """
                You pick a picture for a word in a vocabulary app for children.
                Reply with JSON only, exactly in this shape: {"emoji": "..."}
                Rules:
                - Exactly one emoji that a small child would recognise as this word, or "" if no emoji shows it
                  clearly (abstract words, most verbs and adjectives without an obvious picture).
                - Use the translation to tell which meaning is meant.
                - Never pick one of the emoji listed under "Not these"; give "" if no other one fits.
                - Nothing frightening, violent or rude.
                """;
    }

    static String user(PictureRequest r) {
        String text = "Word (" + SuggestionPrompt.name(r.targetLang()) + "): " + r.word() + '\n'
                + "Translation (" + SuggestionPrompt.name(r.nativeLang()) + "): " + r.translation() + '\n';
        return r.avoid().isEmpty() ? text : text + "Not these: " + String.join(" ", r.avoid()) + '\n';
    }
}
