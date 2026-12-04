package com.kidsvocab.core.toddler;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.Set;
import java.util.stream.Collectors;

/** The toddler games; the parent switches each one on or off. */
public enum ToddlerGame {
    LETTER_INTRO,
    FIND_LETTER,
    NUMBERS,
    FIND_NUMBER,
    TRACING,
    FIRST_SOUND,
    COLOURING,
    SORTING,
    COUNTING,
    MEMORY,
    PUZZLE,
    SHADOWS;

    /** Reads a stored comma-separated list; unknown codes (from a newer version) are skipped. */
    public static Set<ToddlerGame> parse(String stored) {
        Set<ToddlerGame> games = EnumSet.noneOf(ToddlerGame.class);
        for (String code : stored.split(",")) {
            Arrays.stream(values()).filter(g -> g.name().equals(code.strip())).forEach(games::add);
        }
        return games;
    }

    public static String format(Set<ToddlerGame> games) {
        return games.stream().sorted().map(Enum::name).collect(Collectors.joining(","));
    }
}
