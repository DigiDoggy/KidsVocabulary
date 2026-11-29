package com.kidsvocab.core.toddler;

/**
 * The child's latest first-tap results for one letter or digit, oldest first, at most {@link #KEPT}.
 * A row exists once the child has met the item; it is known when the last {@link #KEPT} answers were right and
 * hard when the latest answer was wrong.
 *
 * @param lastResults '1' for a right first tap, '0' for a wrong one
 */
public record ItemProgress(String lastResults) {

    public static final int KEPT = 3;

    public ItemProgress {
        if (lastResults == null || lastResults.length() > KEPT || !lastResults.matches("[01]*")) {
            throw new IllegalArgumentException("Bad results: " + lastResults);
        }
    }

    /** Met in the letter intro (or anywhere else) without an answer yet. */
    public static ItemProgress seen() {
        return new ItemProgress("");
    }

    public ItemProgress answered(boolean right) {
        String all = lastResults + (right ? '1' : '0');
        return new ItemProgress(all.substring(Math.max(0, all.length() - KEPT)));
    }

    public ItemStatus status() {
        if (lastResults.equals("1".repeat(KEPT))) {
            return ItemStatus.KNOWN;
        }
        return lastResults.endsWith("0") ? ItemStatus.HARD : ItemStatus.SEEN;
    }
}
