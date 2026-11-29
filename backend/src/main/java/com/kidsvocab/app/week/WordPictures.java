package com.kidsvocab.app.week;

import com.kidsvocab.ai.AiProperties;
import com.kidsvocab.ai.AiRequestLog;
import com.kidsvocab.ai.PictureRequest;
import com.kidsvocab.ai.ProviderException;
import com.kidsvocab.ai.WordSuggestionProvider;
import com.kidsvocab.core.text.Emoji;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Asks the AI provider for the emoji of a word the parent typed in. Without a provider, or after a network
 * error or an exhausted quota (then for {@code app.ai.cooldown}), or past the account's daily AI limit, there is
 * no picture.
 */
@Component
public class WordPictures {

    private static final Logger log = LoggerFactory.getLogger(WordPictures.class);

    private final ObjectProvider<WordSuggestionProvider> provider;
    private final AiRequestLog requestLog;
    private final AiProperties properties;
    private final Clock clock;
    private final AtomicReference<Instant> skipUntil = new AtomicReference<>(Instant.MIN);

    public WordPictures(ObjectProvider<WordSuggestionProvider> provider, AiRequestLog requestLog,
                        AiProperties properties, Clock clock) {
        this.provider = provider;
        this.requestLog = requestLog;
        this.properties = properties;
        this.clock = clock;
    }

    /** What the provider gave: a valid emoji, an honest "no picture fits", or nothing because it is not available. */
    public enum Outcome { FOUND, NONE, UNAVAILABLE }

    /** @param emoji the picture when the outcome is {@link Outcome#FOUND}, otherwise {@code null} */
    public record Pick(Outcome outcome, String emoji) {
    }

    /**
     * @param parentId    the account asking (counts towards its daily AI limit)
     * @param word        the word in the target language
     * @param translation the word in the child's native language
     * @param avoid       emoji that must not come back (the current picture)
     */
    public Pick pick(long parentId, String word, String targetLang, String translation, String nativeLang, List<String> avoid) {
        WordSuggestionProvider ai = provider.getIfAvailable();
        if (ai == null || !clock.instant().isAfter(skipUntil.get()) || !requestLog.withinDailyLimit(parentId)) {
            return new Pick(Outcome.UNAVAILABLE, null);
        }
        long started = System.nanoTime();
        try {
            String answer = ai.picture(new PictureRequest(word, targetLang, translation, nativeLang, avoid));
            String emoji = Emoji.clean(answer);
            boolean usable = emoji != null && !avoid.contains(emoji);
            boolean blank = answer == null || answer.isBlank();
            requestLog.record(parentId, ai.id(), usable || blank ? AiRequestLog.Status.OK : AiRequestLog.Status.INVALID,
                    1, usable ? 1 : 0, millisSince(started), usable || blank ? null : "unusable picture");
            return usable ? new Pick(Outcome.FOUND, emoji) : new Pick(Outcome.NONE, null);
        } catch (ProviderException e) {
            AiRequestLog.Status status = switch (e.kind()) {
                case RATE_LIMITED -> AiRequestLog.Status.RATE_LIMIT;
                case INVALID_RESPONSE -> AiRequestLog.Status.INVALID;
                case UNAVAILABLE -> AiRequestLog.Status.ERROR;
            };
            requestLog.record(parentId, ai.id(), status, 1, 0, millisSince(started), e.getMessage());
            if (e.kind() != ProviderException.Kind.INVALID_RESPONSE) {
                skipUntil.set(clock.instant().plus(properties.cooldown()));
            }
            log.warn("AI provider {} gave no picture ({})", ai.id(), e.getMessage());
            return new Pick(Outcome.UNAVAILABLE, null);
        }
    }

    /** Ends a running cooldown (used by tests). */
    void resetCooldown() {
        skipUntil.set(Instant.MIN);
    }

    private static long millisSince(long startedNanos) {
        return (System.nanoTime() - startedNanos) / 1_000_000;
    }
}
