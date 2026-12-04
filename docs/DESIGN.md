# KidsVocabulary — Design Document

A web application that helps a child learn foreign-language words and, above all, how to spell them.
A parent prepares a weekly word set (manually, with AI suggestions, or both); the child practises
until every word is spelled correctly; points accumulate over a 4-week cycle that ends with a report
and an agreed reward.

Target languages are English and German; native languages are Russian and Estonian. The data model
supports adding more language pairs without changing the business logic.

**Adding a target language** (done for German): a migration with a row in `language`, the language's
alphabet in `SuggestionValidator`, its English name in `SuggestionPrompt`, stop words in
`ai/stop-words.txt`, and the option plus its name in the frontend (`TARGET_LANGS`, i18n catalogs). A seed
dictionary is optional: German has none, so its words come from the parent's entries and from validated
AI suggestions, which are stored and reused; without an AI provider, "Fill up" finds no German words.
Answers are checked case-insensitively, but the stored spelling keeps its capitals (German nouns), and
letters such as ä, ö, ü, ß must be typed as such.

## 0. Product rules

| # | Rule |
|---|------|
| 1 | A week is a calendar week, Mon–Sun, in the parent's time zone (default `Europe/Tallinn`). |
| 2 | A "month" is a cycle of 4 consecutive study weeks, independent of calendar months. |
| 3 | A week without a launched word set does not count: the cycle is paused. |
| 4 | Hard words from the previous month count towards the weekly limit and are spread across the 4 weeks, at most ½ of the limit per week. |
| 5 | Within a round, problematic words are never first or last and never adjacent to each other. |
| 6 | If rule 5 cannot be satisfied (too few words), it is relaxed. |
| 7 | Training progress is stored on the server; the child can stop and resume. One attempt = one round. |
| 8 | If the first pass is not finished by the end of the week (Sun 23:59), words **not yet spelled correctly** (wrong or unanswered) get 0 points and the "unlearned" status. Words already spelled correctly keep their points. |
| 9 | A word may have several accepted answers (synonyms, colour/color). |
| 10 | Hints come in steps: the first shows only how many letters the word has (the length is not shown before), each further step reveals one more letter at a random position, at most `length − 1` letters. Any hint step (any number of presses) lowers the word's score by one level, minimum 0.5. |
| 11 | Hint steps reset in the next round (the length is hidden again, letter positions are drawn anew); the "hint used" flag sticks to the word. |
| 12 | Hard word = final score 0.5 (includes every "problematic" word). Unlearned = 0. |
| 13 | One parent login; switch to a child profile; returning to parent mode requires a PIN. |
| 14 | A word set is frozen when the week is launched. |
| 15 | A child profile has a birth date and a level (A0/A1/A2). |
| 16 | "Child-appropriate vocabulary" = stop list + length + alphabet + topic whitelist + language-pair check. |
| 17 | Runs locally with Docker Compose; no decisions that would block internet deployment later. |
| 18 | The child UI uses the child's native language (ru/et); the parent UI is localised as well. i18n from day one. |

**Additional rules:**

- **A1.** A set can be launched mid-week; it still ends on that Sunday (a shorter week). Alternatively the parent picks "from next Monday" (status `SCHEDULED`).
- **A2.** The parent can prepare next week's set in advance (draft → `SCHEDULED`, becomes `ACTIVE` on Monday). If there is no set by Monday, the system creates a **draft** (carried-over words + AI/dictionary suggestions). A draft is never launched automatically (that would break rule 3); the parent reviews it and presses "Launch".
- **A3.** The monthly report is produced as soon as week 4 is closed (first pass finished or week expired).
- **A4.** After a wrong answer the correct spelling is shown for **5 seconds** (setting `app.training.show-correct-answer-seconds=5`).
- **A5.** An empty answer (accidental tap) is not counted as an attempt.
- **A6.** Backend build: Maven; frontend: Vite + React + TypeScript.

---

## 1. Domain model and database schema

### 1.1 Multilingual core idea

A word is stored as a **concept** (`concept`) with a set of **word forms** in different languages (`word_form`). For a "native → target" pair, the primary native form is the prompt and all target forms are accepted answers. Adding German = new rows in `language` and `word_form`; the logic does not change. Answer normalisation is a per-language strategy (`AnswerNormalizer`); prompt templates are per language pair.

### 1.2 Entities

```mermaid
erDiagram
    PARENT_ACCOUNT ||--o{ CHILD : has
    CHILD ||--o{ STUDY_MONTH : has
    STUDY_MONTH ||--|{ STUDY_WEEK : "1..4"
    STUDY_WEEK ||--|{ WEEK_WORD : contains
    WEEK_WORD }o--|| CONCEPT : refers
    CONCEPT ||--|{ WORD_FORM : "forms per language"
    STUDY_WEEK ||--o{ TRAINING_SESSION : has
    TRAINING_SESSION ||--|{ SESSION_WORD : tracks
    TRAINING_SESSION ||--|{ ROUND_ITEM : "order per round"
    TRAINING_SESSION ||--o{ ATTEMPT : logs
    CHILD ||--o{ CHILD_WORD : "word history"
    CHILD ||--o{ CARRY_OVER : "hard words queue"
```

| Entity | Purpose |
|---|---|
| `ParentAccount` | Account, parent-mode PIN, time zone |
| `Child` | Profile: name, native/target language, level, birth date, default week size |
| `Concept` / `WordForm` | Shared dictionary (seed + AI) and the parent's own words |
| `StudyMonth` | 4-week cycle, reward, results (report snapshot) |
| `StudyWeek` | Word set for a calendar week, status, points |
| `WeekWord` | Frozen word of the week (prompt, accepted answers) + first-pass result |
| `TrainingSession` | A run through the week: `FIRST_PASS` (one per week, scores points) or `PRACTICE` |
| `SessionWord` | Per-word state in a session: mistakes, hint, problematic, round solved in |
| `RoundItem` | Word order within a round (to resume at the same place) |
| `Attempt` | Answer log (statistics, idempotency) |
| `ChildWord` | The child's history per word: learned/hard/unlearned → avoids repeats in AI suggestions |
| `CarryOver` | Queue of hard/unlearned words for the next month |

### 1.3 Statuses

- `StudyWeek.status`: `DRAFT → SCHEDULED → ACTIVE → COMPLETED | EXPIRED`
  - `COMPLETED` — first pass finished; `EXPIRED` — week ended before the first pass was finished (rule 8).
  - A `DRAFT` can be created for the current or any future week (A2).
- `StudyMonth.status`: `ACTIVE → COMPLETED`; `result`: `REWARD (≥80%) | GOOD (60–79.99%) | REPEAT (<60%)`.
- `WeekWord.outcome`: `LEARNED | HARD | UNLEARNED`.
- `TrainingSession.status`: `IN_PROGRESS | COMPLETED | CLOSED` (closed by week expiry).

### 1.4 Database schema (PostgreSQL, Flyway)

The authoritative schema lives in the Flyway migrations under `backend/src/main/resources/db/migration/`:

- `V1__language.sql` — language reference table (`ru`, `et`, `en`).
- `V2__schema.sql` — accounts, children, refresh tokens, dictionary (`concept`, `word_form`), months, weeks, week words, training sessions, rounds, attempts, word history, carry-over queue, AI request log.
- `V4__week_planning.sql` — week month/index assigned on activation, one prepared week per child, carry-over placement tracking, automatic draft marker.
- `V5__training_events.sql` — training sessions as an event log (`training_event`), replacing the unused per-round snapshot tables.
- `V6__german.sql` — German as a target language (no seed words).
- `V7__word_emoji.sql`, `V8__game_tasks.sql`, `V9__child_gender.sql` — word pictures, game tasks and
  week word search grids, optional child gender (milestones 9–10).
- `V10__word_garden.sql` — plant columns on `child_word`, garden review sessions (`review_word`) (milestone 11).
- `V3__seed_dictionary.sql` — a starter dictionary of ~275 concepts with primary forms in en/ru/et and accepted English variants (mum/mom, grey/gray), grouped by topic (animals, food, family, school, colours, numbers, home, clothes, body, nature, transport, toys, actions, describing words). Prompts are unambiguous within each native language; words spelled the same in the native language and English are excluded. These rules are checked by `SeedDictionaryIntegrationTest`.

Notable details:

- `parent_account` stores BCrypt hashes of the password and the parent-mode PIN, plus `failed_pin_attempts` / `pin_locked_until` for PIN lockout.
- `refresh_token` stores only the SHA-256 hash of the opaque token and the `mode`/`child_id` it was issued for, so refreshing a child session can never turn it into a parent session.
- Counters are `int`, money-like values (`points`) are `numeric`, timestamps are `timestamptz`.
- Partial unique indexes enforce one active month per child, one first pass per week and one non-draft week per calendar week.

---

## 2. REST API

Prefix `/api/v1`. JSON. Errors use `application/problem+json` (RFC 7807).

### 2.1 Authentication and modes

JWT access token (15 min) + refresh token (30 days, httpOnly cookie). The access token carries a `mode` claim:
- `PARENT` — full access to the account;
- `CHILD` + `childId` — only training and progress of that child.

Access tokens are HS256-signed JWTs (`JWT_SECRET`, at least 32 bytes). Refresh tokens are opaque, single-use and rotated on every refresh; presenting an already used refresh token revokes all refresh tokens of the account. Switching modes revokes the current refresh token and issues a new pair for the new mode. Five wrong PINs in a row lock parent mode for 5 minutes (`429`); every further lock in a row lasts twice as long, up to 24 hours, until a correct PIN resets it. AI provider calls are capped per parent account (`AI_DAILY_LIMIT` in 24 hours, counted in `ai_request_log`); past the cap the local dictionary and random filler letters are used. Production runs behind Caddy (TLS, HSTS) and nginx (CSP and security headers, rate limits on sign-in and registration); see the README.

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | email, password, PIN |
| POST | `/auth/login` | → access token (`PARENT`) + refresh cookie |
| POST | `/auth/refresh` | refresh the access token |
| POST | `/auth/logout` | revoke the refresh token |
| POST | `/auth/switch-to-child/{childId}` | (PARENT) → `CHILD` token |
| POST | `/auth/switch-to-parent` | `{pin}` → `PARENT` token; rate-limited |
| POST | `/auth/dev-login` | dev mode only (`DEV_MODE=true`, local development): tokens of the `admin` account without a password; `404` otherwise |
| GET | `/account/me` | e-mail, time zone, current mode and child |
| PUT | `/account/pin` | (PARENT) `{currentPassword, newPin}` change the PIN |

### 2.2 Parent (mode = PARENT)

| Method | Path | Description |
|---|---|---|
| GET/POST | `/children` | list / create a child |
| GET/PUT/DELETE | `/children/{id}` | profile (DELETE = archive); optional `gender` `BOY`/`GIRL` for the grammar of the child's texts (V9) |
| GET | `/children/{id}/weeks` | weeks, newest first |
| POST | `/children/{id}/weeks` | `{startDate?, wordCount?}` → draft for this or next Monday (default: this week if it has no set); carried-over words are added immediately |
| GET | `/weeks/{weekId}` | set + status + per-word results once closed |
| PUT | `/weeks/{weekId}` | `{startDate?, wordCount}` (DRAFT only; word count not below the words already in the set) |
| DELETE | `/weeks/{weekId}` | delete a draft |
| POST | `/weeks/{weekId}/words` | add manually `{source, target, extraAnswers[], emoji?}`; reuses a dictionary concept when the pair is known |
| DELETE | `/weeks/{weekId}/words/{wordId}` | remove a word (not a carried-over one) |
| PUT | `/weeks/{weekId}/words/{wordId}/emoji` | `{emoji}` → set or clear (blank) the word's picture (DRAFT only) |
| POST | `/weeks/{weekId}/words/{wordId}/emoji/suggest` | ask the AI for another picture (DRAFT only); 422 `NO_PICTURE`, 503 `AI_UNAVAILABLE` |
| POST | `/weeks/{weekId}/words/{wordId}/replace` | `{topic?}` → replace with another suggestion |
| POST | `/weeks/{weekId}/suggest` | `{topic?}` fill up to `wordCount` (AI → dictionary fallback) |
| POST | `/weeks/{weekId}/launch` | full set required; a week for this Monday → `ACTIVE`, for next Monday → `SCHEDULED` |
| POST | `/weeks/{weekId}/unschedule` | `SCHEDULED` → `DRAFT` |
| GET | `/children/{id}/home` | the child's home view (same as `/me/home`) |
| GET | `/children/{id}/months` | list of months with status, result and reward |
| PUT | `/children/{id}/months/current/reward` | `{reward}` for the current month (creates it if the child has not started yet) |
| GET | `/months/{monthId}` | month progress: weeks, points of closed weeks |
| GET | `/months/{monthId}/report` | final report (after closing): totals, result, reward if earned, weekly stats, hard and unlearned words with texts |
| GET | `/weeks/{weekId}/stats` | per word: wrong rounds, solved round, hint, problematic, points, outcome |
| GET | `/dictionary/topics` | topics for suggestions |
| GET/POST | `/children/{id}/game-tasks` | game tasks of the child, newest first / `{mode}` → new draft task (§5.1, milestone 10) |
| GET/DELETE | `/game-tasks/{taskId}` | task with its words (`minWords`, `maxWords`) / delete (also a given one) |
| POST | `/game-tasks/{taskId}/words` | `{source, target}` add a word (DRAFT only; word search: 2–10 letters) |
| DELETE | `/game-tasks/{taskId}/words/{wordId}` | remove a word (DRAFT only) |
| POST | `/game-tasks/{taskId}/suggest` | `{topic?, count?}` add suggested words (AI → dictionary), at most up to `maxWords` |
| POST | `/game-tasks/{taskId}/give` | at least 3 words; DRAFT → GIVEN, a word search gets its grid now |

**Week planning rules** (implemented in `WeekService` / `WeekLifecycleService`):

- A child has at most one prepared week (`DRAFT` or `SCHEDULED`); it may start this Monday or next Monday.
- A week joins a month and gets its index only when it becomes `ACTIVE`, so a set prepared during week 4 becomes week 1 of the next month.
- Carried-over words are placed when the draft is created (quota from `CarryOverPlanner`) and cannot be removed. If a month closes after next week's draft was prepared, its carry-overs go into the remaining weeks of the new month.
- Suggestions never repeat the child's word history, words of open weeks, words queued for carry-over or words of the current month; prompts and primary answers stay unique within a set. Level A0 gets difficulty ≤ 2.
- The set is frozen on launch; manual words of a draft are copied with their accepted answers.
- Lifecycle runs on every week request for that child and every 15 minutes (`app.scheduling.*`): expire overdue weeks, activate scheduled ones, close the month after week 4 (report snapshot + carry-over queue). An expired week keeps the points of words already solved in the first pass; the rest get 0 (rule 8).
- Automatic draft: once per calendar week, only for children who have studied before, only if nothing is prepared or running this week (`child.last_auto_draft` prevents re-creating a deleted draft).
- A child's languages cannot change while a week is prepared or running.

### 2.3 Training (mode = CHILD, or PARENT of the child)

| Method | Path | Description |
|---|---|---|
| GET | `/me/home` | (CHILD) child info, this week's set with points (final or so far), current month: closed weeks, points, reward |
| POST | `/weeks/{weekId}/sessions` | start or resume: the first pass while the week is active and not passed, otherwise practice (`counts=false`) |
| GET | `/sessions/{id}` | session state: `current` item `{wordId, round, position, prompt, hintMask, hintAvailable, roundSize, remainingInRound}` (`hintMask` is null until the first hint, so the length stays secret), points so far, per-word states |
| POST | `/sessions/{id}/answers` | `{weekWordId, round, answer}` → `{verdict, correctAnswer, showCorrectAnswerFor, becameProblematic, roundFinished, sessionFinished, next, points}` |
| POST | `/sessions/{id}/hint` | `{weekWordId, round}` → `{hintMask, hintAvailable}` |

- Answers are idempotent on `(session, weekWord, round)`: a retried request returns the stored result, even after the session finished. Answering a word that is not current → `409 CONFLICT`; a finished or expired session → `409 SESSION_CLOSED`; a blank answer → `IGNORED`.
- Sessions are stored as an append-only event log (`training_event`: answers and hints). The engine is deterministic for a stored seed, so replaying the events restores the exact state, including revealed hint letters. A unique `(session, seq)` stops two tabs from writing at once.
- Finishing the first pass closes the week immediately (`COMPLETED`); after week 4 the month report is built at once.
- The response never contains the answer of the current word or its length, only its hint mask once a hint was taken.

**Games (CHILD only, unscored, milestone 10):**

| Method | Path | Description |
|---|---|---|
| GET | `/me/games` | `{week: {id, wordCount} \| null, tasks: [{id, mode, wordCount}]}`: this calendar week's set (running or closed) and the given tasks |
| GET | `/me/games/week/{mode}` | this week's words in `CHOICE`, `SCRAMBLE` or `WORD_SEARCH`; `409` without a set this week |
| GET | `/me/games/tasks/{taskId}` | a given task in its mode |
| POST | `/me/games/tasks/{taskId}/played` | the child finished the task once more (`timesPlayed` for the parent) |

A game is `{mode, taskId, words: [{id, prompt, answer, options}], grid: {size, rows} | null}`. Games are checked
on the client (nothing is scored, so the answers may be sent); they never touch points, outcomes or word history.

---

## 3. Algorithms (pseudocode)

The core is plain Java without Spring (`core/training`, `core/scoring`, `core/month`); randomness and time are injected → deterministic tests.

### 3.1 Answer normalisation and checking

```
normalize(s, lang):
    s = NFC(s)
    s = replace ’ ‘ ` → '   ;  – — → -
    s = trim(s)
    s = collapseInnerSpaces(s)          // "ice  cream" → "ice cream"
    s = toLowerCase(s, locale(lang))
    return s

isCorrect(answer, weekWord):
    return normalize(answer) ∈ weekWord.acceptedAnswers   // normalised at launch
```

### 3.2 Scoring

```
basePoints(attemptNo):            // attemptNo = round in which the word was solved (1..)
    if attemptNo == 1: return 2
    if attemptNo == 2: return 1
    return 0.5

points(attemptNo, hintUsed):
    p = basePoints(attemptNo)
    if hintUsed: p = lowerLevel(p)  // 2→1, 1→0.5, 0.5→0.5
    return p

outcome(word):
    if not solved: return UNLEARNED         // 0 points
    if points == 0.5: return HARD            // includes all problematic words
    return LEARNED
```

| Round | no hint | with hint |
|---|---|---|
| 1 | 2 | 1 |
| 2 | 1 | 0.5 |
| ≥3 | 0.5 | 0.5 |
| not solved | 0 | 0 |

### 3.3 Training (rounds)

```
startSession(week, kind):
    if kind == FIRST_PASS and week.status != ACTIVE: error
    session = new(round=1, seed=random)
    for w in week.words: sessionWord[w] = {wrong=0, hint=false, problematic=false, solved=null}
    round_items(1) = shuffle(week.words, rnd(seed, 1))      // no problematic words in round 1
    return session

currentItem(session):
    return first round_item of session.currentRound where not answered

submitAnswer(session, weekWordId, roundNo, answer):
    if week expired and session.kind == FIRST_PASS: closeAsExpired(); error WEEK_EXPIRED
    if attempt exists (session, weekWordId, roundNo): return previous result   // idempotency
    item = currentItem(session)
    if item.weekWordId != weekWordId or roundNo != session.currentRound: error 409
    if isBlank(answer): return {ignored}                       // A5
    sw = sessionWord[weekWordId]
    correct = isCorrect(answer, word)
    save attempt
    item.answered = true
    if correct:
        sw.solved = roundNo
    else:
        sw.wrong += 1
        if sw.wrong == 3: sw.problematic = true                // 3 failed rounds
    if round has unanswered items: return result + next
    return finishRound(session)

finishRound(session):
    pending = [w for w in words if sessionWord[w].solved == null]
    if pending is empty:
        session.status = COMPLETED
        if session.kind == FIRST_PASS: finalizeWeek(week, session)
        return sessionFinished
    session.currentRound += 1
    round_items(session.currentRound) = arrange(pending, rnd(seed, currentRound))
    return roundFinished

hint(session, weekWordId, roundNo):
    item = currentItem; check that it is this word
    maxSteps = 1 + (letterCount(word.primaryAnswer) - 1)   // the length step + at most len − 1 letters
    if item.hintSteps < maxSteps:
        item.hintSteps += 1
        sessionWord.hint = true              // sticks until the end of the session (rule 11)
    return mask(item)

mask(item):                                  // shown to the child; null before the first hint
    if item.hintSteps == 0: return null      // the length is a hint too
    order = shuffle(letter indices, rnd(seed ^ wordId ^ round))   // random, but replayable
    return primaryAnswer with the first (hintSteps − 1) letters of `order` shown, the rest as "_";
           spaces and hyphens always visible: "_ c _   _ _ _ a _"
```

### 3.4 Placing problematic words within a round

```
arrange(words, rnd):
    P = shuffle([w for w in words if problematic], rnd)
    N = shuffle([w for w in words if not problematic], rnd)
    if P is empty: return N
    if N is empty: return P                                  // constraint impossible (rule 6)

    innerGaps = N.size - 1                                   // gaps between regular words
    if P.size <= innerGaps:
        gaps = randomDistinct(1..innerGaps, P.size, rnd)     // not first, not last, not adjacent
    else if P.size <= N.size + 1:
        gaps = randomDistinct(0..N.size, P.size, rnd)        // edges allowed, still not adjacent
    else:
        gaps = distributeEvenly(P.size over 0..N.size)       // minimise adjacency
    return interleave(N, P, gaps)
```

Round 1 uses a Fisher–Yates shuffle with `Random(seed ^ round)`, so the order can be reproduced after a server restart (and `round_item` stores it explicitly).

### 3.5 Closing a week

```
finalizeWeek(week, firstPassSession):         // first pass finished
    for w in week.words:
        sw = sessionWord[w]
        w.attemptNo = sw.solved; w.hintUsed = sw.hint; w.problematic = sw.problematic
        w.points = points(sw.solved, sw.hint); w.outcome = outcome(w)
        upsert childWord(child, w.concept, w.outcome)
    week.points = Σ w.points; week.maxPoints = 2 × week.wordCount
    week.status = COMPLETED
    if week.weekIndex == 4: closeMonth(week.month)

expireWeeks(now):                              // @Scheduled every 15 min + lazy check on request
    for week in ACTIVE where now > endOfDay(week.endDate, parent.timezone):
        sessionWords = FIRST_PASS session words (empty if never started)
        for w in week.words:                                          // rule 8
            sw = sessionWords[w]
            if sw != null and sw.solved != null:                      // already spelled correctly
                w.points = points(sw.solved, sw.hint); w.outcome = outcome(w)
            else:                                                     // wrong or unanswered
                w.points = 0; w.outcome = UNLEARNED
            upsert childWord(child, w.concept, w.outcome)
        close FIRST_PASS session (CLOSED), if any
        week.points = Σ w.points; week.maxPoints = 2 × week.wordCount
        week.status = EXPIRED
        if week.weekIndex == 4: closeMonth(week.month)
    for week in SCHEDULED where today >= week.startDate: activate(week)
```

### 3.6 Monthly report and carry-over

```
closeMonth(month):
    weeks = month.weeks (4, COMPLETED|EXPIRED)
    total = Σ week.points ; max = Σ week.maxPoints
    percent = total / max × 100                // exact (BigDecimal), rounded for display only
    result = percent ≥ 80 ? REWARD : percent ≥ 60 ? GOOD : REPEAT
    hard      = words with outcome HARD
    unlearned = words with outcome UNLEARNED
    report = {total, max, percent, result, reward: month.rewardText if REWARD,
              weeks: [{index, dates, points, max, percent, learned, hard, unlearned}],
              hardWords, unlearnedWords}
    for c in distinct(hard ∪ unlearned by concept): insert carry_over(c, reason)
    month.status = COMPLETED
    create next month (seq+1, ACTIVE)

planCarryOver(month, weekLimit):               // when a week draft is created
    queue = carry_over where target_month is null or == month, not yet placed
    cap = floor(weekLimit / 2)
    weeksLeft = 4 - launchedWeeksInMonth
    if queue.size > cap × weeksLeft: cap = min(weekLimit, ceil(queue.size / weeksLeft))
    take = min(cap, ceil(queue.size / weeksLeft))  // spread evenly
    add first `take` words (UNLEARNED before HARD) to the draft with source CARRY_OVER
    // if there are more words than 4 × limit, the rest moves on to the following month
```

### 3.7 Edge cases

| Case | Behaviour |
|---|---|
| Empty answer | Not counted as an attempt (A5) |
| Double submit / two tabs | Unique key on `attempt` + optimistic locking on the session; a repeat returns the stored result |
| Answer for a word that is not current | `409 Conflict`; the client re-fetches `current` |
| Week expires during training | Next answer → `WEEK_EXPIRED`, session `CLOSED`, week `EXPIRED`; solved words keep their points, the rest get 0 and "unlearned" (rule 8) |
| Child never started training | All words get 0 and "unlearned" |
| Re-training a completed week | `PRACTICE` session; points and `child_word` are not changed |
| Training an expired week | Allowed as `PRACTICE` |
| One-letter word (`I`, `a`) | Only the length hint (one box); no letter is ever revealed (max = 0) |
| Two-word answer (`ice cream`) | Spaces are visible in the mask; inner spaces are collapsed when checking |
| Synonyms | Any form in `accepted_answers` is accepted; the hint uses the primary form |
| One word left and it is problematic | A one-word round (constraint relaxed) |
| Child keeps getting it wrong | Training continues; hints reveal up to `len − 1` letters and the correct answer is shown after a mistake (A4) |
| Week launched on Wednesday | Ends on Sunday (A1) |
| Launching a week that overlaps an active one | `409` |
| Fewer words than `wordCount` | Launch is rejected (`422`), "Fill up" is suggested |
| Duplicate concept in a set / in the current month | Rejected when adding |
| Child's native language changed mid-month | Rejected while a week is active |
| Time zone / DST | Week boundaries use `parent.timezone`; storage in `timestamptz` |
| Carry-over > 4 × limit | The remainder waits for the following month |
| No reward set and the result is ≥ 80% | The report shows "No reward set"; the parent gets a reminder |

### 3.8 Unit test coverage (core — 100% lines and branches, JaCoCo gate)

Implemented in `com.kidsvocab.core` (`text`, `scoring`, `training`, `week`, `month`); `mvn test` fails if coverage drops below 100%.

- `ScoringPolicyTest` — the whole table in 3.2, parameterised.
- `AnswerNormalizerTest`, `WordCardTest` — case, whitespace, apostrophes, dashes, Unicode, synonyms.
- `HintMaskTest` — mask in a given reveal order, separators, reproducible random order, `len − 1` limit.
- `TrainingSessionTest` — everything right in round 1; mistakes → rounds; "problematic" exactly on the 3rd mistake; length step then random letters, reproducible per seed; hints reset per round with a sticky flag; idempotency; empty answer; conflicts; closing.
- `RoundArrangerTest` — "not at the edges and not adjacent" property (property-based, jqwik) + every relaxation branch.
- `WeekSummarizerTest` — rule 8: solved words keep points, unsolved and unanswered get 0; session never started. Completed and expired weeks share one rule.
- `WeekCalendarTest` — Mon–Sun boundaries, deadline in the parent's zone, DST.
- `MonthReportCalculatorTest` — boundaries 59.99/60/79.99/80, exact vs displayed percentage, carry-over precedence.
- `CarryOverPlannerTest` — distribution, cap, overflow.

---

## 4. Free AI API for word suggestions

The load is tiny: 1–3 requests per child per week, ~1–2 KB per response, so any free tier is enough. The key criterion is **Estonian language quality**.

> Free-tier limits change often and are shown per project in the provider's console (Google AI Studio, Groq console); Google no longer publishes a fixed table. The figures below are orders of magnitude only — check the console before relying on them.

| Provider | Models | Limits (order of magnitude) | Pros | Cons |
|---|---|---|---|---|
| **Google Gemini API** (AI Studio) | Gemini Flash / Flash-Lite | ~10–15 req/min, hundreds–1000+ per day | Best ru/et quality among free options; native structured output (JSON Schema); OpenAI-compatible endpoint | Free-tier data may be used for training; free access is region-restricted |
| **Groq** | Llama, Qwen, GPT-OSS, etc. | ~30 req/min, ~1000+ per day | Very fast; OpenAI-compatible API; JSON mode | Noticeably weaker Estonian; model list changes |
| **OpenRouter** (`:free` models) | various open models | ~20 req/min, ~50 per day (more after a one-off top-up) | One key, many models; handy for experiments | Low daily limit; free models are unstable |
| **Mistral** (free tier) | Mistral Small, etc. | low RPS, large monthly token budget | OpenAI-like API, EU provider | Average Estonian |
| **Cloudflare Workers AI** | Llama, etc. | daily "neuron" quota | Free with an account | Weaker on small languages; its own API format |

**Recommendation:** primary provider **Gemini Flash** (structured output + best Estonian), fallback **Groq**.

Implementation (package `com.kidsvocab.ai`, orchestration in `AiFirstWordSource`):

```java
public interface WordSuggestionProvider {
    String id();
    List<SuggestedWord> suggest(SuggestionRequest request);   // throws ProviderException
}
record SuggestionRequest(Integer childAge, Level level, String topic, List<String> topics, int count,
                         String nativeLang, String targetLang, Set<String> excludeTargetWords) {}
```

- `GeminiWordSuggestionProvider` (`generateContent` with a response JSON schema) and `OpenAiCompatibleWordSuggestionProvider` (`/chat/completions` in JSON mode; Groq by default, OpenRouter/Mistral via `AI_BASE_URL`). Both share one prompt (`SuggestionPrompt`) and one parser that accepts `{"words": [...]}`, a bare array or a fenced code block.
- Configuration: `AI_PROVIDER=none|gemini|openai-compatible`, `AI_API_KEY`, optional `AI_BASE_URL`, `AI_MODEL`. Defaults: `gemini-flash-lite-latest` (an alias that follows the current Flash-Lite model, since model names change often; it answers in 1–3 s, while the full Flash model took 30–60 s on the free tier) and `openai/gpt-oss-120b` on Groq. A provider without a key fails at startup; `none` uses the dictionary only.
- Errors: HTTP 429 → `RATE_LIMITED`, network/timeout/other HTTP errors → `UNAVAILABLE`, unusable answer → `INVALID_RESPONSE`. 20 s timeout. After `UNAVAILABLE`/`RATE_LIMITED` the provider is skipped for 5 minutes (`app.ai.cooldown`); an invalid answer is retried once.
- Flow: ask for the missing count plus a margin → validate (`core.suggestion.SuggestionValidator`) → store → ask once more if still short → fill the rest from `DictionaryWordSource`.
- **Validation:** both parts present; only letters of the language's alphabet (ru — Cyrillic; et — Latin + õäöüšž; en — a–z; de — a–z + äöüß) plus space/hyphen/apostrophe; ≤ 20 characters and ≤ 2 words; translation ≠ word, and the translation is not the native word in other letters: both are reduced to a rough sound shape (Cyrillic spelled in Latin, accents dropped, c/k, z/s, w/v, y/i and similar merged, doubled letters collapsed) and must differ, which drops a German noun written in Cyrillic and also true look-alikes such as taxi — too easy to be worth a slot; stop list (`ai/stop-words.txt`); no duplicates within the answer; nothing the child studied, has queued or has in the set. A topic outside the whitelist (dictionary topics) is dropped, not the word.
- **Own topic:** besides the dictionary topics the parent may type a topic of their own ("Own topic…" in the week builder, e.g. "space"). It is at most 40 characters of letters, spaces, hyphens and apostrophes (anything else is refused with 400, so no instructions can reach the prompt), stripped and lower-cased, and sent to the provider as the requested topic. The dictionary has no words for such a topic, so without an AI provider (or when it fails) the set stays short. Words found for it are stored without a topic, so the parent's text is never shown to other users.
- **Storage:** a known pair reuses its concept; otherwise a shared `AI` concept is created — unless its native word is already the primary form of another shared concept (that would make prompts ambiguous).
- **Completing concepts:** every suggestion also carries `english` (the English word for the meaning). If the native word already names a shared concept that has no word in the target language yet, and `english` is one of that concept's English forms, the suggested word is added to that concept instead of being dropped — this is how a target language without seed words (German) gets words for the existing concepts. A homonym with another meaning ("tee" = tea / road) does not match the English form and is dropped.
- Only age (a number), level, languages, topic(s), count and an exclusion list of target words are sent — **no names or personal data**. Every call is logged in `ai_request_log` (status, counts, latency, error) without prompts.
- Tests: providers against a mocked HTTP server (`MockRestServiceServer`: request shape, parsing, 429/500/timeout, invalid JSON); `AiFirstWordSource` end to end with a mocked provider (storage, reuse, ambiguity, top-up, cooldown, retry, request contents).

---

## 5. MVP milestones

Each milestone ends in a working state with green tests and a demo.

| Milestone | Scope | Outcome |
|---|---|---|
| **0. Skeleton** | Repo with `backend/` (Maven, Spring Boot 3, Java 21) + `frontend/` (Vite, React, TS); `docker-compose.yml` (postgres, backend, frontend/nginx); `.env.example`; Flyway baseline; health checks | `docker compose up` starts an empty app |
| **1. Domain core** | Plain Java: normalisation, checking, hints, scoring, rounds, placement, week closing, monthly report, carry-over; JaCoCo gate 100% on `core` | Fully tested core, no database |
| **2. Database and auth** | Migrations V1–V3 (languages, schema, seed dictionary ~275 words); JPA entities; register/login/refresh; PIN and mode switching; Testcontainers | Parent login, child profiles |
| **3. Weekly sets (API)** | Week CRUD, manual words, dictionary-based suggestions, carry-over, launch/scheduling, Monday auto-draft, expiry scheduler | A week can be built and launched via the API |
| **4. AI provider** | Interface, Gemini + OpenAI-compatible, validation, saving to the dictionary, fallback, request log, WireMock/mock tests | "Fill with AI" works; without a key — dictionary |
| **5. Training and reports (API)** | Sessions, answers, hints, resuming, week/month closing, report, statistics | Full cycle via the API |
| **6. Parent UI** | Login, children, week builder (manual entry + "Fill up" + "Replace"), reward, progress, monthly report | The parent works in the browser |
| **7. Child UI** | Profile picker, home screen (points, progress), training screen: large word, large input, visual feedback (colour/icon/animation), hint, summary; tablet-first | The child trains on a tablet |
| **8. Polish** | ru/et i18n, accessibility, error handling/offline retry, e2e smoke (Playwright), README | MVP done |

Out of MVP scope (later): PWA/offline, more target languages, separate child login, parent notifications.
Pronunciation, pictures and game modes are planned in §5.1.

### 5.1 Post-MVP milestones: making practice fun

Goal: keep the child coming back because training is fun, not only because of the monthly reward.
The scoring rules (§3.2) and the monthly result stay unchanged in these milestones.

| Milestone | Scope | Outcome |
|---|---|---|
| **9. Sound, pictures, reactions** | Pronunciation, an emoji per word, playful feedback animations and sounds | Every word is heard and seen, every answer gets a funny reaction |
| **10. Game modes** | Mode menu, parent game tasks; choose from 4, scrambled letters, word search grid (unscored demo) | The child can play with words in other ways |
| **11. Word garden** | One plant per learned word that grows with reviews; review session from the garden | The child collects and looks after words |

#### Milestone 9 — sound, pictures, reactions

Pronunciation and emoji belong to the scored typing mode (the current training) only; the demo game
modes of milestone 10 do not use them.

- **Pronunciation.** Browser Web Speech API (`speechSynthesis`), target language only (en/de), no backend.
  The word is spoken automatically after a correct answer and after the "wrong" sound; the correct-answer
  panel shown after a mistake has a "Listen" button. If the device has no voice for the language, the
  button is hidden and nothing is spoken.
- **Emoji per word.** New nullable `concept.emoji` and `week_word.emoji` columns (V7). An emoji is exactly
  one grapheme cluster drawn as a picture (`core.text.Emoji`). V7 fills emoji for the seed dictionary where
  one picture clearly means the word (animals, food, transport, ...); abstract words stay without.
  AI suggestions return an optional emoji (invalid ones are dropped); a new AI concept keeps it, and a seed
  concept completed with a German word gets it only if it had none. A week word copies the concept's
  emoji and is frozen with the set; while the week is a draft the parent can set or clear it
  (`PUT /weeks/{weekId}/words/{wordId}/emoji {emoji}`) or give one when typing a word in. This changes the
  shared dictionary never, the parent's own words always.
  A typed-in word with no picture given and none in the dictionary asks the AI for one emoji (target word
  plus its translation; an empty answer means "nothing fits"). In a draft the parent can also ask the AI
  for another picture (`POST .../emoji/suggest`, the current one is excluded). Both go through the
  provider cooldown and `ai_request_log`, which is written in its own transaction. The child sees the emoji above the prompt in the
  typing mode (`current.emoji` in the session API).
- **Reactions.** Pure CSS/SVG animations, no image assets per reaction:
  - correct: a thumbs-up pops out of the word and slides back, or a winking smiley (picked at random);
  - wrong: a short "sad trombone" sound and a wagging index finger ("no-no"), then the correct answer
    as today (5 s). The reaction stays gentle: funny, never mocking.
  - Sounds are synthesised with the Web Audio API (no third-party audio files, no licensing questions).
  - Sound toggle on the training screen, controlled by the child: one icon button that shows the action
    it will do — while sound is on it shows "mute", while sound is off it shows "sound on"; tapping it
    switches the state and the icon. The choice is remembered per device. There is no parent setting.
  - Animations follow `prefers-reduced-motion`.

#### Milestone 10 — game modes

All game modes are **demo modes**: unscored, they never change week points, the monthly result or the
word history. The goal is to build them, let the child play and see what works. Only the current typing
mode scores points (§3.2). Pictures and pronunciation stay in the typing mode; the games use the reactions
of milestone 9 (and its sound switch) only.

- **Mode menu (child).** The child home screen gets a "Play with words" card: the three modes with this
  week's words (when there is a set this week, running or closed) and the tasks from the parent.
  Finishing a game shows a "Well played!" screen with "Play again".
- **Game tasks (parent).** The child page gets a "Game tasks" card: create a task for a mode, collect words
  (typed in, or suggested by AI → dictionary with a topic and a count; already known words are fine here),
  then give it to the child. 3 to 12 words, a word search at most 8 words of 2–10 letters. A given task is
  frozen (texts are copied like week words) and can be deleted; the parent sees how often it was played.
  Tables `game_task` and `game_task_word` (V8).
- **Choose from 4:** the prompt with four target-language words (`core.game.Choices`); distractors come
  from the same word list, then from the child's learned words, then from the word's dictionary topic,
  then from anywhere in the dictionary. A wrong pick is crossed out with the finger and the trombone; the
  child picks again.
- **Scrambled letters:** the letters of the word as tiles (lower case); each tap puts a tile into the next
  empty letter box, a tap on a filled box takes the letter back. The word is checked only when every box is
  filled: right → reaction and the next word; wrong → the boxes turn red with the finger and the trombone,
  and after a moment all letters go back to the tiles. Spaces, hyphens and apostrophes are fixed.
- **Word search grid (filword):** `core.game.WordSearch` places the words, longest first, at random
  positions from a seed: left to right and top to bottom, plus diagonally down-right for level A2. The grid
  is square, 6x6 to 10x10: big enough for the longest word and about twice as many cells as letters.
  Letters only (spaces and hyphens dropped), lower case; shown in capitals except ß. The free cells are
  filled with letters from the AI provider (`WordSuggestionProvider.fillerLetters`, so the grid looks like
  the language); without a provider, after an error or during the provider's cool-down, random letters of
  the target alphabet are used. Afterwards no hidden word can be read anywhere else (forwards or
  backwards). The child sees the native prompts and picks letters one by one (selected letters light up) or
  swipes over them; a tap further along the line fills the letters in between, tapping the last letter
  again takes it back, a tap off the line starts a new selection. Any straight line counts, in either
  direction. A word is found as soon as the selection spells it: it gets its colour and a reaction. A
  selection that is not a word and gets no new letter for 2 seconds is a miss: the finger wags (no sound)
  and the selection is cleared.
  Hints: the child presses "Hint", then taps a word in the list. Each hint for a word goes one step
  further: 1 — the number of letters next to the word, 2 — its first letter blinks in the grid, 3 — the
  whole word is outlined (the child still picks it to find it). The grid is searched on the client.
  A week's grid takes up to 8 random words of the week and is built once, on first opening
  (`week_word_search`); a task's grid is built when the task is given.

#### Milestone 11 — word garden

- Every learned word becomes a plant in the child's garden. Kinds: tree with fruit (apple, cherry, pear),
  sunflower, tulip, cactus, ... — the kind is picked at random when the word is first learned and stays.
- Growth stages: `SEED` (seed in the soil) → `SPROUT` → `YOUNG` → `BLOOMING` → `FRUIT`. The word enters
  as `SEED` when learned in a week (a `HARD` word too); each successful review after a growing interval
  (about 1, 2, 4, 8 weeks) moves it up one stage. A word that is overdue looks thirsty (drooping leaves)
  but never dies or loses a stage; a successful review perks it up.
- Review session: "Water the garden" picks due words (overdue first, at most one week's size), trains
  them like a practice session and moves plants up. It does not change week points.
- Garden screen: plants grouped in beds by study month; tap a plant to see the word and its emoji.
  Within a bed plants of one kind stand together, youngest first, so a row reads as real growth and
  never as a tree turning into a flower. A tree grows seed → sprout → sapling twig → tree in blossom →
  tree with fruit; a flower grows seed → sprout → leafy stem → bud → open flower.
- Storage: `child_word` gets `plant_kind smallint`, `growth_stage smallint`, `next_review_on date`
  (a few bytes per word; even 1000 words is tens of kilobytes). Pictures are not stored per word:
  one shared set of SVG drawings (about 8 kinds x 5 stages = 40 small SVGs, ~100-150 KB in total,
  cached by the browser), so the garden costs the same whatever the number of words.

Implementation details (decided 2026-11-24):

- **Success and failure.** A review succeeds when the word is spelled right in round 1 without a hint
  (the session still runs all rounds like practice). Success: one stage up (FRUIT stays FRUIT) and the
  next wait doubles. Failure: the stage stays, the word is due again tomorrow, and the wait after the next
  success is back to 1 week. `child_word.review_interval_weeks` holds the current wait: a new plant waits
  1 week; on success the wait becomes `max(1, min(2 × wait, 16))`, on failure 0. So the waits are
  1 → 2 → 4 → 8 → 16 weeks, and a FRUIT plant keeps a rare upkeep review every 16 weeks.
- **Due and thirsty.** A plant is due when `next_review_on ≤ today`, thirsty (drooping) when
  `next_review_on < today`. "Water the garden" takes the due plants, the most overdue first, at most the
  child's default week size; an unfinished watering is resumed. Nothing due → nothing to water.
- **Planting.** When a week closes, every `LEARNED` or `HARD` word without a plant gets one: a random
  kind out of 8 (apple, cherry and pear trees, sunflower, tulip, cactus, rose, daisy), `SEED`, due one
  week after closing. A word that already has a plant keeps it, whatever the new outcome.
  `child_word.planted_week_id` remembers the week; its study month is the plant's bed. V10 plants the
  already learned words the same way.
- **Review sessions.** A `REVIEW` training session belongs to the child, not to a week
  (`training_session.week_id` null, `child_id` set); `review_word` lists its words. Each word is trained
  with its latest frozen week word (texts, accepted answers, emoji). Reviews never touch week points,
  the monthly result or `child_word.status`.
- **API (CHILD only):** `GET /me/garden` (beds with plants, due count, open watering) and
  `POST /me/garden/reviews` (start or resume watering; 409 when nothing is due). Answers and hints use the
  usual `/sessions/{id}/...` endpoints.
- The garden is shown in the child area only; the parent UI does not change.
- The plant drawings are one SVG component in the frontend bundle (kind x stage), not 40 files: the same
  cost for any number of words, cached with the bundle.

#### Decisions (2026-11-24)

- Points are scored only in the current typing mode; pronunciation and emoji are added to that mode only.
- Choose from 4, scrambled letters and the word search are unscored demo modes, picked by the child from a
  mode menu or given by the parent as tasks with their own word lists (manual or AI).
- Sound is switched on and off by the child with one toggle icon on the training screen; no parent setting.

### 5.2 Toddler area (ages 2–4)

Goal: short, playful sessions for children who cannot read or type yet: letters, sounds and digits for
ages 3–4, shapes, colours and counting for ages 2–3. Nothing here is scored the way weeks are (§3.2):
there are no week points, no monthly result and no "wrong". Ideally a parent sits next to the child.

| Milestone | Scope | Outcome |
|---|---|---|
| **12. Toddler shell, letters and numbers** | Toddler home, parent settings (mode, letters language, sections, time limit), recorded letter sounds, letter intro, find the letter, numbers as amounts, stickers, simple report | A 3–4 year old can meet letters and digits and the parent sees what is known |
| **13. Tracing, first sound, colouring** | Tracing letters and digits with a finger, first sound of a word, letter colouring | The child draws letters and hears how words start |
| **14. Shapes, colours, counting (ages 2–3)** | Sorting, counting objects, memory pairs, puzzle, shadows | The youngest children have their own games |

#### Shared rules for every toddler game

- **Who gets the toddler area.** The child profile gets `area`: `AUTO` (default), `TODDLER` or `SCHOOL`.
  `AUTO` means toddler while the child is younger than 5 by the birth date; without a birth date `AUTO`
  means school. After the profile is picked, a toddler goes to `/child/little` instead of `/child`.
  The school area (weeks, games, garden) stays as it is.
- **Screen.** No text the child must read: big pictures, every instruction is spoken, targets at least
  64 px, one task on the screen at a time. Portrait and landscape tablets.
- **Feedback.** A right answer gets a cheer (the reactions of milestone 9). A wrong tap gets a gentle
  "try again" sound and the right answer wiggles after the second miss; nothing is crossed out, no
  trombone and no finger. There is no timer on an answer.
- **Session.** A game round is short (5 tasks, about 2–3 minutes) and ends with a sticker (see below).
- **Time limit.** The parent sets daily minutes (default 10, off possible). When the time is up, the
  current round finishes and a calm "That's all for today" screen appears; leaving it needs the parent PIN.
  Minutes are counted on the server per child and day (in the family's time zone). The parent can add
  10 minutes for today: on the child page, or on the "That's all for today" screen with the PIN.
- **Sections.** The parent switches each game on or off for the child; all are on by default.
- **Stickers.** Every finished round adds one sticker (an emoji from a fixed child-friendly set) to the
  child's album; a full page (12) gives a big animated "page complete". Stickers are only for fun and
  never convert into points or the monthly reward.
- **Report (parent).** Per letter and digit: not met yet / seen / known. "Known" means the last three
  answers about it were right on the first tap. Shown on the child page as a letter grid.
- **Sound.** Prompts are spoken with the Web Speech API in the child's UI language (the native one),
  letters, words and digit names in the letters language. Letter sounds
  (the phoneme "m", not the name "em") come from recorded audio files (see "Letter sounds").
- Everything the toddler area adds is shown in the child area and the parent child page only.

#### Letters language and alphabet data

- The parent picks the **letters language** per child: any language with an alphabet (ru, et, en, de), not only
  the child's native or target one; default native.
- Each language has a fixed, checked alphabet file in the frontend bundle (not AI): per letter the
  upper and lower case form, the sound file, whether it has a sound of its own (the Russian hard and soft signs do not:
  they appear in the intro but never in sound games), and 1–3 example words with an emoji, each starting
  with that sound (Russian "a — arbuz 🍉", watermelon). Russian 33 letters, Estonian 27 (with š, ž, õ, ä, ö, ü;
  letters used only in loanwords are left out of sound games), English 26, German 30 (with ä, ö, ü, ß).
- Digits 0–9 are shared; their names are spoken in the letters language.

#### Letter sounds (recorded)

- One short audio file per letter sound and language under `frontend/public/sounds/{lang}/`
  (about 30 files per language, Opus or MP3, a few KB each, cached by the browser).
- Open question: where the recordings come from (a parent records them in the app, existing freely
  licensed recordings, or recorded once for the project). Until the files exist, a letter without a
  recording falls back to its example word ("m … mjach").
- **Generated clips for languages without a browser voice (decided 2026-11-25, voice changed 2026-11-29).**
  Browsers on macOS, iOS and most Android devices have no Estonian voice, so the toddler area would be silent
  in Estonian. The Estonian letter names (32, with c, q, w, x, y) and the numbers 0–20 come from Google Gemini
  3.8 Flash TTS (`gemini-3.8-flash-tts` through the Agent Platform `generateContent` method, voice Leda,
  one request per set with a short "teacher speaks clearly to children" instruction). The answer (WAV, 24 kHz)
  is cut at the pauses (a letter ends after more than 0.3 s of silence, so the closure before a final t/k
  stays inside "jott", "zett", "igrek"; 60 ms of silence kept on each side). The model speaks a short
  introduction before the list; it is cut off. Other voices were compared (TartuNLP Neurokone, Piper
  `et_EE-news-medium`, Google Chirp 3 HD) and not used: Chirp 3 HD mispronounced single letters such as "ii",
  and Piper's espeak phonemes are wrong for some Estonian words.
- **Files.** `frontend/public/sounds/et/letters/NN-name.wav` and `numbers/NN.wav`, WAV without compression (the
  user chose quality over size; about 25 KB per clip), listed in `manifest.json` (`{"j": "letters/10-j.wav",
  "7": "numbers/07.wav"}`, texts in lower case). `speakAll` plays a clip when the manifest has one and the
  browser voice otherwise, part after part. Example words and prompts have no clips yet;
  `frontend/scripts/generate-clips.mjs` (TartuNLP or Azure) can add them and keeps existing entries.
- **Clips are not in git** (`frontend/public/sounds/` is ignored). Missing clips never break the app: a
  missing manifest (404, or the SPA page that nginx serves for unknown paths) counts as "no clips"; a
  language with neither clips nor a browser voice stays silent and logs one console error, and the parent's
  toddler card shows a warning (`useSoundMissing`).
- **Paid requests.** Gemini TTS has no free tier (about EUR 0.015 per set of 21–32 short clips); new requests
  are made only after the user agrees.

#### Milestone 12 games

- **Letter intro.** A big letter, its sound, then the example words with pictures; arrows to the next or
  previous letter. It opens at the first letter the child has not met yet, in alphabet order.
- **Find the letter (changed 2026-11-29).** Three letters to pick from; the asked letter is only heard, never shown (the prompt reads "Kus on … täht?"). The prompt is spoken from clips in
  the child's language around the letter name: Estonian "Kus on" + letter + "täht?" (`little.whereIs` and
  `little.whereIsAfter`, empty in languages that need no word after the letter). Which letter is asked is a
  weighted random choice (`letterWeights`): a letter the child is learning (seen, not known) counts 3, a known
  one 1 (it still comes back now and then), the next two letters never met 2, every other letter 0 until its
  turn; each recent first-tap miss adds 3 (at most 3 misses). A miss counts one up, a right first tap one down;
  the counts live while the game is open, across rounds. The previous letter is never asked twice in a row.
  Letters that look alike (Russian sha/shcha, b/d, O/Q) are not offered together until both are "known".
- **Find the number (added 2026-11-29).** Works like "find the letter" with digits 0-9: the digit is only
  heard (Estonian "Kus on" + digit, reusing the existing clips; `little.whereIsNumber`), three digits to pick
  from. Digits are weighted like letters (`digitTask`): new ones in the order 1-9, then 0; 6 and 9 are not
  offered together until both are known. First taps count for the same digit progress as the numbers game.
- **Parent report: "mixes up" (added 2026-11-29).** `ItemStatus.HARD` when the latest first tap on a letter
  or digit was wrong; the parent card shows it in red next to "seen" and "knows". V12 switches the new game
  on for every child that already has settings.
- **Numbers as amounts.** A digit and two or three groups of dots or objects; the child taps the group
  that matches (and the reverse: a group and two digits). Up to 3 first, then up to 5, then up to 10.

#### Milestone 12 implementation details (2026-11-25)

- **Storage (V11).** `toddler_settings(child_id, area, letters_lang, daily_minutes, games)`: a missing row
  means the defaults (AUTO, native, 10 minutes, all games); the native language is stored as null so it
  follows a later profile change. `toddler_progress(child_id, kind, lang, item, last_results)` with
  `lang = '*'` for digits; `toddler_day(child_id, day, seconds_played, extra_seconds)`;
  `sticker(child_id, emoji, earned_at)`.
- **Rules (`core.toddler`).** `ToddlerArea.isToddler(birthDate, today)`; `ItemProgress` keeps the last
  three first-tap results (known = three right); `PlayTime` (seconds left, one report counts 1–60 s);
  `Stickers` (a fixed set of friendly emoji, a page of 12).
- **API.** Child mode: `GET /me/little` (games, letters language, seconds left, stickers, met items),
  `POST /me/little/time {seconds}` (every 15 s while the screen is visible), `POST /me/little/items
  {kind, item, result: SEEN|RIGHT|WRONG}` (only the first tap of a task), `POST /me/little/rounds {game}`
  (a sticker; 409 for a switched-off game), `POST /me/little/extend {pin}` (10 more minutes today; the PIN is
  checked like the switch to parent mode and counts towards the same lock, the device stays in child mode).
  Parent mode: `GET/PUT /children/{id}/little` (settings plus report: played, added and left today),
  `POST /children/{id}/little/extend` (10 more minutes today). `GET /me/home` tells the child UI whether to open the toddler area (`child.toddler`).
- **Time limit.** The server only counts; the screen shows "That's all for today" once nothing is left,
  after the current round. The parent button (PIN) at the top stays, as everywhere in child mode; the screen
  also has "Add 10 minutes" (PIN). Added time is kept apart from played time (`extra_seconds`), so the
  report still shows how long the child really played.
- **Alphabets.** `frontend/src/i18n/locales/alphabet/{ru,et,en,de}.json`; the Estonian and German example
  words were not checked by a native speaker. A letter gets `"recorded": true` once its sound file exists
  (`/sounds/{lang}/u{code point}.mp3`); until then the letter and its first example word are spoken.
- **Parent UI.** A "Toddler area" card on the child page: area, letters language, minutes a day, games,
  and a letter and digit grid coloured by status, with minutes played today and the sticker count.

#### Milestone 13 games

- **Tracing.** A big letter or digit drawn as a dotted outline with numbered stroke arrows. The child drags
  a finger along each stroke; the stroke counts when it passes its checkpoints in order within a tolerance
  (no image comparison, no AI). A finished glyph sparkles and gets a star. Stroke data (paths and
  checkpoints) is a hand-made data file per glyph; capital print letters and digits first.
- **First sound.** A picture and its word are spoken ("ball"); the child picks the first sound out of two
  letters (each letter plays its sound when tapped).
- **Colouring.** A big letter whose inside holds a picture for it; tapping a region fills it with the
  picked colour (tap-to-fill, no freehand drawing). Finished pictures go into the album.

#### Milestone 13 implementation details (2026-11-29)

- **Scope (user's choice).** Tracing covers every capital of the four alphabets (Latin A–Z with Ä Ö Ü Õ Š Ž ẞ,
  the 33 Russian capitals) and the digits 0–9. Colouring uses the same glyphs split into parts, not drawn
  pictures. Finished pictures are kept on the server.
- **Stroke data.** `frontend/src/features/little/glyphs.ts`: one hand-made entry per glyph, strokes in writing
  order built from lines and elliptic arcs (x 0–100, cap height y 10, baseline y 110, accents above). Letters
  that look the same share data (Latin A and Russian A, digit 3 and Russian Ze). A one-point stroke is a dot
  (diaeresis): touching it is enough.
- **Tracing check.** Checkpoints every 10 units along the stroke; the finger has to start at the first one and
  pass all of them in order within 13 units. Going far off (more than 3 × the tolerance from the next checkpoint)
  or lifting the finger starts the stroke again. A traced glyph counts as SEEN for its letter or digit. A round
  is 3 glyphs.
- **Glyph choice (tracing and colouring).** Letters and digits the child has met plus the next two new letters
  (alphabet order) and digits (1–9, then 0).
- **First sound.** The picture (emoji) of an example word and the spoken word; two letters to pick from, picked
  like "find the letter" among letters that have their own sound and start an example word. First taps count
  as RIGHT/WRONG for the letter. Every tapped letter is spoken. Example words have no clips yet, so in Estonian
  the word is silent where the browser has no Estonian voice.
- **Colouring.** Regions: a large oval and two stars behind the glyph, then every stroke (at most 9 + 3). Eight
  fixed colours; "Ready" appears once every region is filled. `POST /me/little/colourings {glyph, colours}`
  (palette indexes in region order, checked by `core.toddler.Colouring`) stores the picture (V15 table
  `colouring`) and gives a sticker; `GET /me/little` returns the newest 48 (`colourings`), shown in the album
  under "My pictures".
- **Games.** `TRACING`, `FIRST_SOUND`, `COLOURING`; V15 switches them on for every child that has settings.

#### Milestone 14 games (ages 2–3)

- **Sorting.** Drag objects into two baskets by colour, then by size (big/small), then by shape.
- **Counting objects.** "How many apples?": each object lights up and is counted aloud, then the child
  picks the number of dots (up to 3, then 5).
- **Memory pairs.** 4, then 6 cards; a pair stays open and its word is spoken.
- **Puzzle.** One picture cut into 2, 3 or 4 pieces; pieces snap into place near their spot.
- **Shadows.** A picture and two or three silhouettes; the child taps the matching shadow.
- Pictures come from the emoji set and the shared SVG drawings; no per-item image files.

#### Milestone 14 implementation details (2026-12-02)

- **Scope (user's choice).** All five games, for every child in the toddler area: they are on by default like
  the other games (V16 switches them on for children that already have settings) and the parent turns off what
  does not fit. Game codes `SORTING`, `COUNTING`, `MEMORY`, `PUZZLE`, `SHADOWS`. No letter or digit progress is
  recorded; a finished round gives a sticker (`POST /me/little/rounds`).
- **Pictures and words.** Memory pairs, puzzle and shadows use the emoji of the example words in the child's
  own language (`alphabet/{native}.json`), each emoji once; their words are spoken in that language. Estonian
  example words have no clips yet, so they are silent where the browser has no Estonian voice.
- **Drag or tap.** Sorting and puzzle pieces can be dragged onto their target (pointer events; the target is
  the element with `data-drop` under the finger), or tapped and then the target tapped: small fingers often
  cannot drag, and taps work from the keyboard too. A wrong target sends the thing back with a gentle
  "try again"; after two misses with one thing its right target wiggles (unless hints are off).
- **Sorting.** A round is three tasks: colour (two of red, yellow, green, blue), size (one emoji big and small),
  shape (two of circle, square, triangle in one colour); four things, two per basket.
- **Counting.** Five tasks; each thing lights up and its number is spoken in the letters language, then "How
  many?"; the child picks the group of dots (two groups up to 3, three groups up to 5 once 1-3 are known).
- **Memory pairs.** Two boards: 4 cards, then 6. Every turned card speaks its word; a pair stays open, two
  different cards turn back after 1.2 s.
- **Puzzle.** Three pictures cut into 2 and 3 strips, then 2 x 2. The board shows a faint grey picture as a
  guide; the tray is never already in the right order.
- **Shadows.** Five tasks; the picture and two silhouettes (the emoji drawn black), three from the third task.
  The right shadow turns into the picture.

#### Storage (all milestones)

- `child`: `area`, `letters_lang`, `daily_minutes`, `toddler_sections` (a small set of game codes).
- `toddler_item_progress(child_id, kind LETTER|DIGIT, item, lang, last_results)`: the last three
  first-tap results; a few bytes per letter.
- `toddler_day(child_id, day, seconds_played)` for the time limit; `sticker(child_id, emoji, earned_at)`.

#### Decisions (2026-11-25)

- Scope as above: the 2–3 and 3–4 year games the user picked, split into milestones 12–14.
- The parent picks the letters language per child (native or target; since 2026-11-25 any of ru/et/en/de).
- Letter sounds (phonemes) are recorded audio, not speech synthesis; the source of the recordings is still open.
  Letter names, words, digits and prompts are synthesised clips (see above).
- The toddler area opens by age (younger than 5) and the parent can switch it by hand.
- Parent tools: daily time limit, sections on/off, a simple "known letters" report and a sticker album.

### 5.3 Future: mobile app (open item)

A mobile version (native app or installable PWA) must keep its on-device database small. The approach is
not designed yet; ideas to weigh when the time comes:

- The server stays the source of truth; the device keeps only what the child needs offline: the current
  and next week, plus the words already learned (for reviews and the garden), not the whole shared dictionary.
- Dictionary data comes on demand, per language pair and topic, and can be evicted again.
- Old training history is compacted: once a month is reported, raw attempts are folded into per-word
  totals (attempts, errors, last seen) and the raw rows are dropped from the device.
- Pictures stay emoji and the garden uses the one shared SVG set, so no per-word images are stored.
- Measure first: estimate bytes per word and per training session, and set a size budget per child.

### Project layout

```
KidsVocabulary/
  docker-compose.yml  .env.example  README.md
  docs/DESIGN.md
  backend/
    pom.xml
    src/main/java/com/kidsvocab/
      core/        # pure domain logic (no Spring): training, scoring, month, text
      domain/      # JPA entities, repositories
      app/         # orchestration services, scheduler
      ai/          # WordSuggestionProvider + implementations
      web/         # controllers, DTOs, error handling
      security/    # JWT, PARENT/CHILD modes
    src/main/resources/db/migration/
  frontend/
    src/{api, auth, features/{auth,parent,child}, i18n/locales, components, lib, a11y}
    e2e/               # Playwright smoke tests against a running stack
```
