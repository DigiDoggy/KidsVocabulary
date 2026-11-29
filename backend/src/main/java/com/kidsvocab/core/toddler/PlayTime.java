package com.kidsvocab.core.toddler;

/** The parent's daily time limit for the toddler area. */
public final class PlayTime {

    /** The most one report from the screen may add, so a stuck tab cannot burn the whole day at once. */
    public static final int MAX_REPORT_SECONDS = 60;

    /** What one "extend" by the parent adds to today's limit. */
    public static final int EXTEND_SECONDS = 10 * 60;

    private PlayTime() {
    }

    /**
     * @param dailyMinutes the limit, 0 for none
     * @param extraSeconds time the parent added today
     * @param played       seconds already played today
     * @return seconds left today (never negative), or {@code null} when there is no limit
     */
    public static Integer secondsLeft(int dailyMinutes, int extraSeconds, int played) {
        return dailyMinutes == 0 ? null : Math.max(0, dailyMinutes * 60 + extraSeconds - played);
    }

    /** Clamps one report from the screen to 1..{@link #MAX_REPORT_SECONDS}. */
    public static int reported(int seconds) {
        return Math.clamp(seconds, 1, MAX_REPORT_SECONDS);
    }
}
