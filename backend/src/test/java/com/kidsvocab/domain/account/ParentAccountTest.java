package com.kidsvocab.domain.account;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class ParentAccountTest {

    private static final Instant NOW = Instant.parse("2026-11-20T10:00:00Z");
    private static final Duration LOCK = Duration.ofMinutes(5);
    private static final Duration MAX_LOCK = Duration.ofHours(24);

    @Test
    void locksAfterTooManyWrongPinsAndUnlocksLater() {
        ParentAccount account = account();

        for (int i = 0; i < 4; i++) {
            account.registerFailedPin(NOW, 5, LOCK, MAX_LOCK);
        }
        assertThat(account.isPinLocked(NOW)).isFalse();
        assertThat(account.getFailedPinAttempts()).isEqualTo(4);

        account.registerFailedPin(NOW, 5, LOCK, MAX_LOCK);
        assertThat(account.isPinLocked(NOW)).isTrue();
        assertThat(account.isPinLocked(NOW.plus(LOCK).minusSeconds(1))).isTrue();
        assertThat(account.isPinLocked(NOW.plus(LOCK))).isFalse();
        assertThat(account.getFailedPinAttempts()).isZero();
    }

    @Test
    void correctPinOrNewPinResetsTheCounter() {
        ParentAccount account = account();
        account.registerFailedPin(NOW, 5, LOCK, MAX_LOCK);

        account.resetPinAttempts();
        assertThat(account.getFailedPinAttempts()).isZero();

        account.registerFailedPin(NOW, 1, LOCK, MAX_LOCK);
        account.changePin("new-hash");
        assertThat(account.isPinLocked(NOW)).isFalse();
        assertThat(account.getPinHash()).isEqualTo("new-hash");
    }

    @Test
    void everyFurtherLockInARowLastsTwiceAsLongUpToTheMaximum() {
        ParentAccount account = account();
        Instant at = NOW;
        Duration expected = LOCK;
        for (int lock = 0; lock < 12; lock++) {
            account.registerFailedPin(at, 1, LOCK, MAX_LOCK);
            assertThat(Duration.between(at, account.getPinLockedUntil())).isEqualTo(expected);
            at = account.getPinLockedUntil();
            expected = expected.multipliedBy(2).compareTo(MAX_LOCK) < 0 ? expected.multipliedBy(2) : MAX_LOCK;
        }
        assertThat(account.getPinLockCount()).isEqualTo(12);

        account.resetPinAttempts();
        account.registerFailedPin(at, 1, LOCK, MAX_LOCK);
        assertThat(Duration.between(at, account.getPinLockedUntil())).isEqualTo(LOCK);
    }

    private static ParentAccount account() {
        return new ParentAccount("a@example.com", "pw", "pin", "Europe/Tallinn", NOW);
    }
}
