package com.kidsvocab.core.toddler;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ColouringTest {

    @Test
    void keepsTheColoursOfEveryRegion() {
        Colouring c = new Colouring("A", List.of(0, 7, 3));
        assertThat(c.stored()).isEqualTo("0,7,3");
        assertThat(Colouring.parse("A", "0,7,3")).isEqualTo(c);
        assertThat(new Colouring("7", List.of(1)).glyph()).isEqualTo("7");
        String cyrillicCapital = new String(new int[]{0x0416}, 0, 1);
        assertThat(new Colouring(cyrillicCapital, List.of(2)).colours()).containsExactly(2);
        assertThat(new Colouring("ẞ", List.of(2)).glyph()).as("capital sharp s").isEqualTo("ẞ");
    }

    @Test
    void rejectsAnythingButOneCapitalLetterOrDigit() {
        for (String glyph : new String[]{null, "", "AB", "a", "!", " "}) {
            assertThatThrownBy(() -> new Colouring(glyph, List.of(1)))
                    .as(String.valueOf(glyph)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void rejectsBadColours() {
        List<Integer> withNull = new ArrayList<>();
        withNull.add(null);
        for (List<Integer> colours : List.of(List.<Integer>of(), List.of(-1), List.of(Colouring.PALETTE),
                Collections.nCopies(Colouring.MAX_REGIONS + 1, 0), withNull)) {
            assertThatThrownBy(() -> new Colouring("A", colours))
                    .as(String.valueOf(colours)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> new Colouring("A", null)).isInstanceOf(IllegalArgumentException.class);
        assertThat(new Colouring("A", Collections.nCopies(Colouring.MAX_REGIONS, 0)).colours())
                .hasSize(Colouring.MAX_REGIONS);
    }
}
