package com.kidsvocab.core.toddler;

import java.util.List;
import java.util.random.RandomGenerator;

/** The sticker album: one sticker per finished round, twelve to a page. */
public final class Stickers {

    public static final int PAGE = 12;

    /** Friendly pictures only: animals, fruit, sky and toys. */
    static final List<String> SET = List.of(
            "🐱", "🐶", "🐰", "🦊", "🐻", "🐼",
            "🐨", "🦁", "🐸", "🐥", "🦄", "🐞",
            "🦋", "🐠", "🐢", "🍎", "🍓", "🍌",
            "🍉", "⭐", "🌈", "🌞", "🎈", "🪁",
            "🚗", "🚀", "🌸", "🌻");

    private Stickers() {
    }

    public static String pick(RandomGenerator random) {
        return SET.get(random.nextInt(SET.size()));
    }

    /** Whether this sticker (1-based count) completes a page. */
    public static boolean completesPage(int count) {
        return count > 0 && count % PAGE == 0;
    }
}
