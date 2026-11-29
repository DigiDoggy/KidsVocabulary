package com.kidsvocab.ai;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * One row per provider call, for monitoring quality and quota (no prompts or personal data). The row names the
 * account that caused the call, which caps calls per account: {@code app.ai.daily-limit-per-account}.
 */
@Repository
public class AiRequestLog {

    public enum Status { OK, INVALID, ERROR, RATE_LIMIT }

    private static final int MAX_ERROR_LENGTH = 500;

    private final JdbcTemplate jdbc;
    private final AiProperties properties;

    public AiRequestLog(JdbcTemplate jdbc, AiProperties properties) {
        this.jdbc = jdbc;
        this.properties = properties;
    }

    /**
     * Runs in its own transaction, so the row stays even when the caller's work is rolled back.
     *
     * @param parentId the account that caused the call, {@code null} if none
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(Long parentId, String provider, Status status, Integer wordsIn, Integer wordsValid,
                       long latencyMs, String error) {
        String trimmed = error == null || error.length() <= MAX_ERROR_LENGTH ? error : error.substring(0, MAX_ERROR_LENGTH);
        jdbc.update("""
                insert into ai_request_log (parent_id, provider, status, words_in, words_valid, latency_ms, error)
                values (?, ?, ?, ?, ?, ?, ?)
                """, parentId, provider, status.name(), wordsIn, wordsValid, (int) latencyMs, trimmed);
    }

    /** Whether the account may cause one more provider call (calls of the last 24 hours, failed ones too). */
    public boolean withinDailyLimit(long parentId) {
        Integer calls = jdbc.queryForObject("""
                select count(*) from ai_request_log
                where parent_id = ? and created_at > now() - interval '24 hours'
                """, Integer.class, parentId);
        return calls == null || calls < properties.dailyLimitPerAccount();
    }
}
