package com.kidsvocab.core.toddler;

/** How well the child knows a letter or a digit. */
public enum ItemStatus {
    NOT_MET,
    /** The latest first tap was wrong: the child mixes it up. */
    HARD,
    SEEN,
    KNOWN
}
