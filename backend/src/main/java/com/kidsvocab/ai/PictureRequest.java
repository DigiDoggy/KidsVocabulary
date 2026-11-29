package com.kidsvocab.ai;

import java.util.List;

/**
 * One emoji for a word the parent typed in.
 *
 * @param word        the word in the target language
 * @param targetLang  its language
 * @param translation the same word in the child's native language, which settles the meaning
 * @param nativeLang  the translation's language
 * @param avoid       emoji not to repeat (the current picture when the parent asks for another one)
 */
public record PictureRequest(String word, String targetLang, String translation, String nativeLang,
                             List<String> avoid) {

    public PictureRequest {
        avoid = List.copyOf(avoid);
    }
}
