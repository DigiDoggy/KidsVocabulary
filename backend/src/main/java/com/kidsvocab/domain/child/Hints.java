package com.kidsvocab.domain.child;

/**
 * Which exercises offer hints to a child.
 *
 * @param training   spelling hints in the weekly training
 * @param garden     spelling hints while watering the word garden
 * @param wordSearch the hint button of the word search game
 * @param toddler    the right answer wiggles after two misses in the toddler games
 */
public record Hints(boolean training, boolean garden, boolean wordSearch, boolean toddler) {

    public static final Hints ALL = new Hints(true, true, true, true);
}
