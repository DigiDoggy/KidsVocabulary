package com.kidsvocab.app.auth;

import com.kidsvocab.security.SecurityProperties;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Dev mode must never run in a real deployment, recognised by the secure (HTTPS-only) refresh cookie. */
class DevModeGuardTest {

    @Test
    void refusesToStartBehindHttps() {
        assertThatThrownBy(() -> new DevMode(true, null, null, null, null, security(true)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DEV_MODE");
    }

    @Test
    void startsOnPlainHttpOrWhenOff() {
        assertThatNoException().isThrownBy(() -> new DevMode(true, null, null, null, null, security(false)));
        assertThatNoException().isThrownBy(() -> new DevMode(false, null, null, null, null, security(true)));
    }

    private static SecurityProperties security(boolean secureCookie) {
        return new SecurityProperties("", Duration.ofMinutes(15), Duration.ofDays(30), secureCookie, 5,
                Duration.ofMinutes(5), Duration.ofHours(24));
    }
}
