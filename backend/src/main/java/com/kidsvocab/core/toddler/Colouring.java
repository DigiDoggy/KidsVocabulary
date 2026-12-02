package com.kidsvocab.core.toddler;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/**
 * A finished colouring picture: a capital letter or a digit split into regions, each filled with one colour of
 * a fixed palette. The shapes live in the frontend; only the glyph and the colours are kept.
 *
 * @param colours the palette index of every region, in region order
 */
public record Colouring(String glyph, List<Integer> colours) {

    /** Colours in the child's palette. */
    public static final int PALETTE = 8;
    /** Regions in one picture at most (letter strokes plus the background shapes). */
    public static final int MAX_REGIONS = 12;

    public Colouring {
        if (glyph == null || glyph.codePointCount(0, glyph.length()) != 1) {
            throw new IllegalArgumentException("Not a single glyph: " + glyph);
        }
        int cp = glyph.codePointAt(0);
        if (!Character.isDigit(cp) && !(Character.isLetter(cp) && !Character.isLowerCase(cp))) {
            throw new IllegalArgumentException("Not a capital letter or a digit: " + glyph);
        }
        if (colours == null || colours.isEmpty() || colours.size() > MAX_REGIONS) {
            throw new IllegalArgumentException("1 to " + MAX_REGIONS + " regions expected");
        }
        if (colours.stream().anyMatch(c -> c == null || c < 0 || c >= PALETTE)) {
            throw new IllegalArgumentException("Unknown colour in " + colours);
        }
        colours = List.copyOf(colours);
    }

    /** Reads the stored comma-separated colours. */
    public static Colouring parse(String glyph, String stored) {
        return new Colouring(glyph, Arrays.stream(stored.split(",")).map(Integer::valueOf).toList());
    }

    public String stored() {
        return colours.stream().map(String::valueOf).collect(Collectors.joining(","));
    }
}
