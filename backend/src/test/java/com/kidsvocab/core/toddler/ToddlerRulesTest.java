package com.kidsvocab.core.toddler;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ToddlerRulesTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 1, 13);

    @Test
    void autoAreaFollowsTheAgeAndTheParentCanOverrideIt() {
        LocalDate fourAndAHalf = TODAY.minusYears(4).minusMonths(6);
        LocalDate fiveToday = TODAY.minusYears(5);
        assertThat(ToddlerArea.AUTO.isToddler(fourAndAHalf, TODAY)).isTrue();
        assertThat(ToddlerArea.AUTO.isToddler(fiveToday.plusDays(1), TODAY)).isTrue();
        assertThat(ToddlerArea.AUTO.isToddler(fiveToday, TODAY)).isFalse();
        assertThat(ToddlerArea.AUTO.isToddler(null, TODAY)).as("no birth date: school").isFalse();
        assertThat(ToddlerArea.TODDLER.isToddler(TODAY.minusYears(8), TODAY)).isTrue();
        assertThat(ToddlerArea.SCHOOL.isToddler(fourAndAHalf, TODAY)).isFalse();
    }

    @Test
    void anItemIsKnownAfterThreeRightFirstTapsInARow() {
        ItemProgress p = ItemProgress.seen();
        assertThat(p.status()).isEqualTo(ItemStatus.SEEN);
        p = p.answered(true).answered(true);
        assertThat(p.status()).isEqualTo(ItemStatus.SEEN);
        p = p.answered(true);
        assertThat(p.lastResults()).isEqualTo("111");
        assertThat(p.status()).isEqualTo(ItemStatus.KNOWN);
        p = p.answered(false);
        assertThat(p.lastResults()).as("only the last three are kept").isEqualTo("110");
        assertThat(p.status()).as("the latest tap was wrong").isEqualTo(ItemStatus.HARD);
        p = p.answered(true);
        assertThat(p.status()).isEqualTo(ItemStatus.SEEN);
    }

    @Test
    void progressRejectsBadStoredValues() {
        assertThatThrownBy(() -> new ItemProgress(null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ItemProgress("1111")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ItemProgress("12")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void gamesAreStoredAsASortedListAndUnknownCodesAreSkipped() {
        assertThat(ToddlerGame.parse("NUMBERS, LETTER_INTRO,SOMETHING_NEW"))
                .containsExactlyInAnyOrder(ToddlerGame.NUMBERS, ToddlerGame.LETTER_INTRO);
        assertThat(ToddlerGame.parse("")).isEmpty();
        assertThat(ToddlerGame.format(EnumSet.of(ToddlerGame.NUMBERS, ToddlerGame.LETTER_INTRO)))
                .isEqualTo("LETTER_INTRO,NUMBERS");
    }

    @Test
    void playTimeCountsDownAndIgnoresHugeReports() {
        assertThat(PlayTime.secondsLeft(10, 0, 0)).isEqualTo(600);
        assertThat(PlayTime.secondsLeft(10, 0, 590)).isEqualTo(10);
        assertThat(PlayTime.secondsLeft(10, 0, 700)).isZero();
        assertThat(PlayTime.secondsLeft(10, PlayTime.EXTEND_SECONDS, 700)).as("extended").isEqualTo(500);
        assertThat(PlayTime.secondsLeft(0, 0, 5000)).as("no limit").isNull();
        assertThat(PlayTime.reported(15)).isEqualTo(15);
        assertThat(PlayTime.reported(3600)).isEqualTo(PlayTime.MAX_REPORT_SECONDS);
        assertThat(PlayTime.reported(-4)).isEqualTo(1);
    }

    @Test
    void stickersComeFromTheSetAndFillPagesOfTwelve() {
        assertThat(Stickers.SET).contains(Stickers.pick(new Random(7)));
        assertThat(Stickers.completesPage(0)).isFalse();
        assertThat(Stickers.completesPage(11)).isFalse();
        assertThat(Stickers.completesPage(12)).isTrue();
        assertThat(Stickers.completesPage(24)).isTrue();
    }
}
