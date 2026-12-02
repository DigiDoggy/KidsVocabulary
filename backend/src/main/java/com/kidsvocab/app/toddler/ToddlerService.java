package com.kidsvocab.app.toddler;

import com.kidsvocab.app.AppException;
import com.kidsvocab.app.AppException.Code;
import com.kidsvocab.app.auth.AuthService;
import com.kidsvocab.app.week.WeekLifecycleService;
import com.kidsvocab.core.toddler.Colouring;
import com.kidsvocab.core.toddler.ItemProgress;
import com.kidsvocab.core.toddler.ItemStatus;
import com.kidsvocab.core.toddler.PlayTime;
import com.kidsvocab.core.toddler.Stickers;
import com.kidsvocab.core.toddler.ToddlerGame;
import com.kidsvocab.domain.child.Child;
import com.kidsvocab.domain.child.ChildRepository;
import com.kidsvocab.domain.toddler.ToddlerRepository;
import com.kidsvocab.domain.toddler.ToddlerRepository.Day;
import com.kidsvocab.domain.toddler.ToddlerRepository.Kind;
import com.kidsvocab.domain.toddler.ToddlerRepository.ProgressRow;
import com.kidsvocab.domain.toddler.ToddlerRepository.Settings;
import com.kidsvocab.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * The toddler area (ages 2-4): which area a child opens, the parent's settings, letter and digit progress,
 * the daily time limit and the sticker album. Nothing here touches weeks, points or the monthly result.
 */
@Service
public class ToddlerService {

    /** What a first answer about a letter or digit was; {@code SEEN} = shown without a question. */
    public enum Result { SEEN, RIGHT, WRONG }

    /**
     * @param lettersLang the language letters are learned in (resolved: never {@code null})
     * @param secondsLeft seconds left today, {@code null} without a limit
     */
    public record LittleView(Child child, boolean toddler, String lettersLang, Settings settings, Integer secondsLeft,
                             List<String> stickers, List<ProgressRow> progress, List<Colouring> colourings) {
    }

    /**
     * What the parent sees on the child page.
     *
     * @param secondsLeftToday {@code null} without a limit
     */
    public record ParentView(boolean toddler, String lettersLang, Settings settings, int secondsPlayedToday,
                             int extraSecondsToday, Integer secondsLeftToday, int stickerCount,
                             List<ProgressRow> progress) {
    }

    public record NewSticker(String emoji, int count, boolean pageComplete) {
    }

    /** Languages with an alphabet in the toddler area; letters may be learned in any of them. */
    public static final Set<String> LETTER_LANGUAGES = Set.of("ru", "et", "en", "de");
    /** Colouring pictures the album shows (the newest ones). */
    public static final int ALBUM_PICTURES = 48;

    private final ToddlerRepository toddler;
    private final ChildRepository children;
    private final WeekLifecycleService lifecycle;
    private final AuthService auth;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ToddlerService(ToddlerRepository toddler, ChildRepository children, WeekLifecycleService lifecycle,
                          AuthService auth, Clock clock) {
        this.toddler = toddler;
        this.children = children;
        this.lifecycle = lifecycle;
        this.auth = auth;
        this.clock = clock;
    }

    /** Whether the child opens the toddler area instead of the school one. */
    @Transactional(readOnly = true)
    public boolean isToddler(Child child) {
        return toddler.settings(child.getId()).area().isToddler(child.getBirthDate(), lifecycle.today(child));
    }

    // --- child mode ------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public LittleView view(CurrentUser user) {
        Child child = childOf(user);
        Settings settings = toddler.settings(child.getId());
        LocalDate today = lifecycle.today(child);
        String lang = lettersLang(child, settings);
        return new LittleView(child, settings.area().isToddler(child.getBirthDate(), today), lang, settings,
                secondsLeft(settings, toddler.day(child.getId(), today)),
                toddler.stickers(child.getId()), toddler.progressOf(child.getId(), lang),
                toddler.colourings(child.getId(), ALBUM_PICTURES));
    }

    /** Adds time the toddler screen was open; returns the seconds left today ({@code null}: no limit). */
    @Transactional
    public Integer addTime(CurrentUser user, int seconds) {
        Child child = childOf(user);
        Day day = toddler.addPlayed(child.getId(), lifecycle.today(child), PlayTime.reported(seconds));
        return secondsLeft(toddler.settings(child.getId()), day);
    }

    /**
     * The parent gives more time from the child's screen: checked with the PIN, the child stays in child mode.
     * Returns the seconds left today.
     */
    @Transactional(noRollbackFor = AppException.class)
    public Integer extendWithPin(CurrentUser user, String pin) {
        Child child = childOf(user);
        auth.checkPin(user, pin);
        return secondsLeft(toddler.settings(child.getId()), extend(child));
    }

    /** Records that a letter or digit was shown or answered (first tap only); returns its new status. */
    @Transactional
    public ItemStatus record(CurrentUser user, Kind kind, String item, Result result) {
        Child child = childOf(user);
        String lang = kind == Kind.DIGIT ? ToddlerRepository.DIGITS : lettersLang(child, toddler.settings(child.getId()));
        String key = checkedItem(kind, item, lang);
        ItemProgress before = toddler.progress(child.getId(), kind, lang, key).orElseGet(ItemProgress::seen);
        ItemProgress after = result == Result.SEEN ? before : before.answered(result == Result.RIGHT);
        toddler.saveProgress(child.getId(), kind, lang, key, after, clock.instant());
        return after.status();
    }

    /** A finished round of a game earns a sticker. */
    @Transactional
    public NewSticker finishRound(CurrentUser user, ToddlerGame game) {
        return finishRound(childOf(user), game);
    }

    /** A finished colouring picture goes into the album and earns a sticker like a round. */
    @Transactional
    public NewSticker saveColouring(CurrentUser user, String glyph, List<Integer> colours) {
        Child child = childOf(user);
        Colouring colouring;
        try {
            colouring = new Colouring(glyph == null ? null : glyph.strip(), colours);
        } catch (IllegalArgumentException e) {
            throw new AppException(Code.VALIDATION, e.getMessage());
        }
        NewSticker sticker = finishRound(child, ToddlerGame.COLOURING);
        toddler.addColouring(child.getId(), colouring, clock.instant());
        return sticker;
    }

    private NewSticker finishRound(Child child, ToddlerGame game) {
        if (!toddler.settings(child.getId()).games().contains(game)) {
            throw new AppException(Code.CONFLICT, "This game is switched off");
        }
        String emoji = Stickers.pick(random);
        int count = toddler.addSticker(child.getId(), emoji, clock.instant());
        return new NewSticker(emoji, count, Stickers.completesPage(count));
    }

    // --- parent mode -----------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public ParentView parentView(CurrentUser user, long childId) {
        return parentViewOf(ownChild(user, childId));
    }

    @Transactional
    public ParentView updateSettings(CurrentUser user, long childId, Settings settings) {
        Child child = ownChild(user, childId);
        String lang = settings.lettersLang();
        if (lang != null && !LETTER_LANGUAGES.contains(lang)) {
            throw new AppException(Code.VALIDATION, "There is no alphabet for this language");
        }
        if (settings.dailyMinutes() < 0 || settings.dailyMinutes() > 120) {
            throw new AppException(Code.VALIDATION, "The daily limit is 0 to 120 minutes");
        }
        // the native language is stored as null, so it follows a later change of the profile
        String stored = child.getNativeLang().equals(lang) ? null : lang;
        toddler.saveSettings(child.getId(), new Settings(settings.area(), stored, settings.dailyMinutes(),
                settings.games()));
        return parentViewOf(child);
    }

    /** The parent gives the child more time today. */
    @Transactional
    public ParentView extend(CurrentUser user, long childId) {
        Child child = ownChild(user, childId);
        extend(child);
        return parentViewOf(child);
    }

    private Day extend(Child child) {
        return toddler.addExtra(child.getId(), lifecycle.today(child), PlayTime.EXTEND_SECONDS);
    }

    private ParentView parentViewOf(Child child) {
        Settings settings = toddler.settings(child.getId());
        LocalDate today = lifecycle.today(child);
        String lang = lettersLang(child, settings);
        Day day = toddler.day(child.getId(), today);
        return new ParentView(settings.area().isToddler(child.getBirthDate(), today), lang, settings,
                day.played(), day.extra(), secondsLeft(settings, day), toddler.stickerCount(child.getId()),
                toddler.progressOf(child.getId(), lang));
    }

    private static Integer secondsLeft(Settings settings, Day day) {
        return PlayTime.secondsLeft(settings.dailyMinutes(), day.extra(), day.played());
    }

    // --- helpers ---------------------------------------------------------------------------------

    /** The stored language (null = the native one, so it follows a profile change). */
    static String lettersLang(Child child, Settings settings) {
        String lang = settings.lettersLang();
        return lang != null && LETTER_LANGUAGES.contains(lang) ? lang : child.getNativeLang();
    }

    private static String checkedItem(Kind kind, String item, String lang) {
        String value = item == null ? "" : item.strip();
        boolean ok = kind == Kind.DIGIT
                ? value.length() == 1 && value.charAt(0) >= '0' && value.charAt(0) <= '9'
                : value.codePointCount(0, value.length()) == 1 && Character.isLetter(value.codePointAt(0));
        if (!ok) {
            throw new AppException(Code.VALIDATION, "Not a single " + kind.name().toLowerCase(Locale.ROOT));
        }
        return kind == Kind.DIGIT ? value : value.toLowerCase(Locale.forLanguageTag(lang));
    }

    private Child childOf(CurrentUser user) {
        if (user.isParent()) {
            throw new AppException(Code.FORBIDDEN, "Child mode required");
        }
        return children.findById(user.childId()).filter(c -> !c.isArchived())
                .orElseThrow(() -> AppException.notFound("Child"));
    }

    private Child ownChild(CurrentUser user, long childId) {
        if (!user.isParent()) {
            throw new AppException(Code.FORBIDDEN, "Parent mode required");
        }
        return children.findByIdAndParentIdAndArchivedFalse(childId, user.parentId())
                .orElseThrow(() -> AppException.notFound("Child"));
    }
}
