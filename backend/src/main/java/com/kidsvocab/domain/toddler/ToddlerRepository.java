package com.kidsvocab.domain.toddler;

import com.kidsvocab.core.toddler.Colouring;
import com.kidsvocab.core.toddler.ItemProgress;
import com.kidsvocab.core.toddler.ToddlerArea;
import com.kidsvocab.core.toddler.ToddlerGame;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Toddler area storage: settings, letter and digit progress, play time and stickers. */
@Repository
public class ToddlerRepository {

    /** The language column of digit rows: digits are the same in every language. */
    public static final String DIGITS = "*";

    public enum Kind { LETTER, DIGIT }

    /**
     * @param lettersLang the language the child learns letters in; {@code null} = the native language
     * @param dailyMinutes the daily limit, 0 for none
     */
    public record Settings(ToddlerArea area, String lettersLang, int dailyMinutes, Set<ToddlerGame> games) {

        public static final int DEFAULT_MINUTES = 10;

        public static Settings defaults() {
            return new Settings(ToddlerArea.AUTO, null, DEFAULT_MINUTES, Set.of(ToddlerGame.values()));
        }
    }

    public record ProgressRow(Kind kind, String lang, String item, ItemProgress progress) {
    }

    private final JdbcTemplate jdbc;

    public ToddlerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Settings settings(long childId) {
        return jdbc.query("select area, letters_lang, daily_minutes, games from toddler_settings where child_id = ?",
                        (rs, i) -> new Settings(ToddlerArea.valueOf(rs.getString("area")), rs.getString("letters_lang"),
                                rs.getInt("daily_minutes"), ToddlerGame.parse(rs.getString("games"))), childId)
                .stream().findFirst().orElseGet(Settings::defaults);
    }

    public void saveSettings(long childId, Settings s) {
        jdbc.update("""
                insert into toddler_settings (child_id, area, letters_lang, daily_minutes, games)
                values (?, ?, ?, ?, ?)
                on conflict (child_id) do update set area = excluded.area, letters_lang = excluded.letters_lang,
                    daily_minutes = excluded.daily_minutes, games = excluded.games""",
                childId, s.area().name(), s.lettersLang(), s.dailyMinutes(), ToddlerGame.format(s.games()));
    }

    public Optional<ItemProgress> progress(long childId, Kind kind, String lang, String item) {
        return jdbc.query("select last_results from toddler_progress where child_id = ? and kind = ? and lang = ? "
                        + "and item = ?", (rs, i) -> new ItemProgress(rs.getString(1)), childId, kind.name(), lang, item)
                .stream().findFirst();
    }

    public void saveProgress(long childId, Kind kind, String lang, String item, ItemProgress progress, Instant now) {
        jdbc.update("""
                insert into toddler_progress (child_id, kind, lang, item, last_results, updated_at)
                values (?, ?, ?, ?, ?, ?)
                on conflict (child_id, kind, lang, item) do update
                    set last_results = excluded.last_results, updated_at = excluded.updated_at""",
                childId, kind.name(), lang, item, progress.lastResults(), Timestamp.from(now));
    }

    /** Letters of one language and all digits, in a stable order. */
    public List<ProgressRow> progressOf(long childId, String lettersLang) {
        return jdbc.query("""
                        select kind, lang, item, last_results from toddler_progress
                        where child_id = ? and (lang = ? or kind = 'DIGIT') order by kind, item""",
                (rs, i) -> new ProgressRow(Kind.valueOf(rs.getString("kind")), rs.getString("lang"),
                        rs.getString("item"), new ItemProgress(rs.getString("last_results"))),
                childId, lettersLang);
    }

    /** One day in the toddler area: seconds played and seconds the parent added to the limit. */
    public record Day(int played, int extra) {
    }

    /** Adds played seconds atomically and returns the day. */
    public Day addPlayed(long childId, LocalDate day, int seconds) {
        return jdbc.queryForObject("""
                insert into toddler_day (child_id, day, seconds_played) values (?, ?, ?)
                on conflict (child_id, day) do update set seconds_played = toddler_day.seconds_played + excluded.seconds_played
                returning seconds_played, extra_seconds""", DAY, childId, day, seconds);
    }

    /** Adds time to the day's limit atomically and returns the day. */
    public Day addExtra(long childId, LocalDate day, int seconds) {
        return jdbc.queryForObject("""
                insert into toddler_day (child_id, day, extra_seconds) values (?, ?, ?)
                on conflict (child_id, day) do update set extra_seconds = toddler_day.extra_seconds + excluded.extra_seconds
                returning seconds_played, extra_seconds""", DAY, childId, day, seconds);
    }

    public Day day(long childId, LocalDate day) {
        return jdbc.query("select seconds_played, extra_seconds from toddler_day where child_id = ? and day = ?",
                DAY, childId, day).stream().findFirst().orElse(new Day(0, 0));
    }

    private static final RowMapper<Day> DAY = (rs, i) -> new Day(rs.getInt(1), rs.getInt(2));

    public int addSticker(long childId, String emoji, Instant now) {
        jdbc.update("insert into sticker (child_id, emoji, earned_at) values (?, ?, ?)", childId, emoji,
                Timestamp.from(now));
        return stickerCount(childId);
    }

    public int stickerCount(long childId) {
        return jdbc.queryForObject("select count(*) from sticker where child_id = ?", Integer.class, childId);
    }

    /** All stickers, oldest first (a few bytes each; a busy year is a few hundred). */
    public List<String> stickers(long childId) {
        return jdbc.queryForList("select emoji from sticker where child_id = ? order by id", String.class, childId);
    }

    public void addColouring(long childId, Colouring colouring, Instant now) {
        jdbc.update("insert into colouring (child_id, glyph, colours, made_at) values (?, ?, ?, ?)", childId,
                colouring.glyph(), colouring.stored(), Timestamp.from(now));
    }

    /** The newest finished pictures, oldest of them first. */
    public List<Colouring> colourings(long childId, int limit) {
        return jdbc.query("""
                        select glyph, colours from (
                            select id, glyph, colours from colouring where child_id = ? order by id desc limit ?
                        ) newest order by id""",
                (rs, i) -> Colouring.parse(rs.getString(1), rs.getString(2)), childId, limit);
    }
}
