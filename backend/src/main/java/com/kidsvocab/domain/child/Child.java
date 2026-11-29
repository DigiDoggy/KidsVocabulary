package com.kidsvocab.domain.child;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "child")
public class Child {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "parent_id", nullable = false)
    private Long parentId;

    @Column(nullable = false)
    private String name;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Level level;

    /** Optional; {@code null} if the parent did not say. */
    @Enumerated(EnumType.STRING)
    private Gender gender;

    @Column(name = "native_lang", nullable = false)
    private String nativeLang;

    @Column(name = "target_lang", nullable = false)
    private String targetLang;

    @Column(name = "default_week_size", nullable = false)
    private int defaultWeekSize;

    @Column(nullable = false)
    private boolean archived;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "last_auto_draft")
    private LocalDate lastAutoDraft;

    @Column(name = "hints_training", nullable = false)
    private boolean hintsTraining = true;

    @Column(name = "hints_garden", nullable = false)
    private boolean hintsGarden = true;

    @Column(name = "hints_word_search", nullable = false)
    private boolean hintsWordSearch = true;

    @Column(name = "hints_toddler", nullable = false)
    private boolean hintsToddler = true;

    protected Child() {
    }

    public Child(Long parentId, Instant createdAt) {
        this.parentId = parentId;
        this.createdAt = createdAt;
    }

    public void update(String name, LocalDate birthDate, Level level, Gender gender, String nativeLang,
                       String targetLang, int defaultWeekSize) {
        this.name = name;
        this.birthDate = birthDate;
        this.level = level;
        this.gender = gender;
        this.nativeLang = nativeLang;
        this.targetLang = targetLang;
        this.defaultWeekSize = defaultWeekSize;
    }

    public Gender getGender() {
        return gender;
    }

    public Hints getHints() {
        return new Hints(hintsTraining, hintsGarden, hintsWordSearch, hintsToddler);
    }

    public void setHints(Hints hints) {
        this.hintsTraining = hints.training();
        this.hintsGarden = hints.garden();
        this.hintsWordSearch = hints.wordSearch();
        this.hintsToddler = hints.toddler();
    }

    public void archive() {
        archived = true;
    }

    public void markAutoDraft(LocalDate monday) {
        this.lastAutoDraft = monday;
    }

    public LocalDate getLastAutoDraft() {
        return lastAutoDraft;
    }

    public Long getId() {
        return id;
    }

    public Long getParentId() {
        return parentId;
    }

    public String getName() {
        return name;
    }

    public LocalDate getBirthDate() {
        return birthDate;
    }

    public Level getLevel() {
        return level;
    }

    public String getNativeLang() {
        return nativeLang;
    }

    public String getTargetLang() {
        return targetLang;
    }

    public int getDefaultWeekSize() {
        return defaultWeekSize;
    }

    public boolean isArchived() {
        return archived;
    }
}
