package com.kidsvocab.web.toddler;

import com.kidsvocab.app.toddler.ToddlerService;
import com.kidsvocab.app.toddler.ToddlerService.LittleView;
import com.kidsvocab.app.toddler.ToddlerService.NewSticker;
import com.kidsvocab.app.toddler.ToddlerService.ParentView;
import com.kidsvocab.app.toddler.ToddlerService.Result;
import com.kidsvocab.core.toddler.ItemStatus;
import com.kidsvocab.core.toddler.ToddlerArea;
import com.kidsvocab.core.toddler.ToddlerGame;
import com.kidsvocab.domain.toddler.ToddlerRepository.Kind;
import com.kidsvocab.domain.toddler.ToddlerRepository.ProgressRow;
import com.kidsvocab.domain.toddler.ToddlerRepository.Settings;
import com.kidsvocab.security.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** The toddler area: the child's games and stickers, the parent's settings and report. */
@RestController
@RequestMapping("/api/v1")
public class ToddlerController {

    private final ToddlerService toddler;

    public ToddlerController(ToddlerService toddler) {
        this.toddler = toddler;
    }

    public record ItemView(Kind kind, String item, ItemStatus status) {

        static List<ItemView> of(List<ProgressRow> rows) {
            return rows.stream().map(r -> new ItemView(r.kind(), r.item(), r.progress().status())).toList();
        }
    }

    /**
     * @param secondsLeft seconds of play left today, {@code null} without a limit
     * @param items       letters (of {@code lettersLang}) and digits the child has met
     * @param hints       whether the right answer wiggles after two misses
     * @param colourings  the newest finished colouring pictures, oldest of them first
     */
    public record LittleResponse(boolean toddler, String nativeLang, String lettersLang, Set<ToddlerGame> games,
                                 Integer secondsLeft, List<String> stickers, List<ItemView> items, boolean hints,
                                 List<ColouringView> colourings) {

        static LittleResponse of(LittleView v) {
            return new LittleResponse(v.toddler(), v.child().getNativeLang(), v.lettersLang(), v.settings().games(),
                    v.secondsLeft(), v.stickers(), ItemView.of(v.progress()), v.child().getHints().toddler(),
                    v.colourings().stream().map(c -> new ColouringView(c.glyph(), c.colours())).toList());
        }
    }

    /** @param colours the palette index of every region, in region order */
    public record ColouringView(String glyph, List<Integer> colours) {
    }

    public record ColouringRequest(@NotNull @Size(min = 1, max = 4) String glyph,
                                   @NotNull @Size(min = 1, max = 12) List<Integer> colours) {
    }

    public record TimeRequest(int seconds) {
    }

    public record TimeResponse(Integer secondsLeft) {
    }

    public record ExtendRequest(@NotBlank String pin) {
    }

    public record ItemRequest(@NotNull Kind kind, @NotNull @Size(min = 1, max = 4) String item,
                              @NotNull Result result) {
    }

    public record ItemResponse(ItemStatus status) {
    }

    public record RoundRequest(@NotNull ToddlerGame game) {
    }

    public record SettingsRequest(@NotNull ToddlerArea area, @Size(max = 5) String lettersLang,
                                  @Min(0) @Max(120) int dailyMinutes, @NotNull Set<ToddlerGame> games) {
    }

    /**
     * @param lettersLang         the language letters are learned in now
     * @param secondsPlayedToday  time spent in the toddler area today
     * @param extraSecondsToday   time the parent added to today's limit
     * @param secondsLeftToday    {@code null} without a limit
     */
    public record ParentResponse(boolean toddler, ToddlerArea area, String lettersLang, int dailyMinutes,
                                 Set<ToddlerGame> games, int secondsPlayedToday, int extraSecondsToday,
                                 Integer secondsLeftToday, int stickerCount, List<ItemView> items) {

        static ParentResponse of(ParentView v) {
            return new ParentResponse(v.toddler(), v.settings().area(), v.lettersLang(), v.settings().dailyMinutes(),
                    v.settings().games(), v.secondsPlayedToday(), v.extraSecondsToday(), v.secondsLeftToday(),
                    v.stickerCount(), ItemView.of(v.progress()));
        }
    }

    // --- child mode ------------------------------------------------------------------------------

    @GetMapping("/me/little")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public LittleResponse little(CurrentUser user) {
        return LittleResponse.of(toddler.view(user));
    }

    @PostMapping("/me/little/time")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public TimeResponse time(CurrentUser user, @RequestBody TimeRequest request) {
        return new TimeResponse(toddler.addTime(user, request.seconds()));
    }

    /** The parent adds time from the child's screen with the PIN; the device stays in child mode. */
    @PostMapping("/me/little/extend")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public TimeResponse extendWithPin(CurrentUser user, @Valid @RequestBody ExtendRequest request) {
        return new TimeResponse(toddler.extendWithPin(user, request.pin()));
    }

    @PostMapping("/me/little/items")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public ItemResponse item(CurrentUser user, @Valid @RequestBody ItemRequest request) {
        return new ItemResponse(toddler.record(user, request.kind(), request.item(), request.result()));
    }

    @PostMapping("/me/little/rounds")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public NewSticker round(CurrentUser user, @Valid @RequestBody RoundRequest request) {
        return toddler.finishRound(user, request.game());
    }

    @PostMapping("/me/little/colourings")
    @PreAuthorize("hasAuthority('MODE_CHILD')")
    public NewSticker colouring(CurrentUser user, @Valid @RequestBody ColouringRequest request) {
        return toddler.saveColouring(user, request.glyph(), request.colours());
    }

    // --- parent mode -----------------------------------------------------------------------------

    @GetMapping("/children/{id}/little")
    @PreAuthorize("hasAuthority('MODE_PARENT')")
    public ParentResponse settings(CurrentUser user, @PathVariable long id) {
        return ParentResponse.of(toddler.parentView(user, id));
    }

    @PostMapping("/children/{id}/little/extend")
    @PreAuthorize("hasAuthority('MODE_PARENT')")
    public ParentResponse extend(CurrentUser user, @PathVariable long id) {
        return ParentResponse.of(toddler.extend(user, id));
    }

    @PutMapping("/children/{id}/little")
    @PreAuthorize("hasAuthority('MODE_PARENT')")
    public ParentResponse updateSettings(CurrentUser user, @PathVariable long id,
                                         @Valid @RequestBody SettingsRequest request) {
        Set<ToddlerGame> games = request.games().isEmpty() ? EnumSet.noneOf(ToddlerGame.class)
                : EnumSet.copyOf(request.games());
        String lang = request.lettersLang() == null || request.lettersLang().isBlank() ? null : request.lettersLang();
        return ParentResponse.of(toddler.updateSettings(user, id,
                new Settings(request.area(), lang, request.dailyMinutes(), games)));
    }
}
