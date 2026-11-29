package com.kidsvocab.core.toddler;

import java.time.LocalDate;
import java.time.Period;

/** Which child area a profile opens: chosen by the parent, or by age. */
public enum ToddlerArea {
    /** Toddler area while the child is younger than {@link #TODDLER_AGE_LIMIT}; school area otherwise. */
    AUTO,
    TODDLER,
    SCHOOL;

    public static final int TODDLER_AGE_LIMIT = 5;

    /**
     * @param birthDate the child's birth date, or {@code null} if the parent did not give one
     * @param today     today in the family's time zone
     * @return whether the toddler area opens for this child
     */
    public boolean isToddler(LocalDate birthDate, LocalDate today) {
        return switch (this) {
            case TODDLER -> true;
            case SCHOOL -> false;
            case AUTO -> birthDate != null && Period.between(birthDate, today).getYears() < TODDLER_AGE_LIMIT;
        };
    }
}
