# KidsVocabulary

[![Tests](https://github.com/DigiDoggy/KidsVocabulary/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/DigiDoggy/KidsVocabulary/actions/workflows/tests.yml)
[![Build](https://github.com/DigiDoggy/KidsVocabulary/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/DigiDoggy/KidsVocabulary/actions/workflows/build.yml)

A web application that helps children learn foreign-language words, with a focus on spelling.

> **About this project.** KidsVocabulary is a personal project, made for my own family's use. It was built
> entirely with the help of AI: requirements, design, code, tests and documentation were written in
> conversation with an AI coding assistant, with me deciding what to build and checking the result.

A parent prepares a weekly word set (by hand, with AI suggestions, or both) and hands the tablet to the
child. The child spells each word until every word is right; points add up over a four-week "month" that
ends with a report and the reward agreed in advance. Words come with a picture and a spoken
pronunciation, answers get a playful reaction, the week's words can also be played in word games, and every
learned word grows as a plant in the child's word garden. The child learns English or German; the
native language can be Russian or Estonian. German has no built-in starter dictionary: its words come from
the parent and from the AI provider, so automatic filling for German needs `AI_PROVIDER` to be set.

Architecture, domain rules and the API are described in [docs/DESIGN.md](docs/DESIGN.md).

## Demo: Estonian → English

**The parent builds a week.** A new set for this week: one word typed by hand (*päike → sun*), the rest
filled up automatically on the topic "Animals", then the week is started.

![The parent prepares a weekly word set](docs/media/parent-week-builder.gif)

**The child trains.** The child mode speaks the child's native language (Estonian here). Each word comes
with a picture and is spelled in English; a right answer gets a thumbs-up or a wink. After a mistake the
right spelling stays on screen for a few seconds (with a button to hear it), and the word comes back in the
next round. A hint first shows the number of letters, then reveals letters one by one.

![The child trains the week's words](docs/media/child-training.gif)

**The child plays.** The same words in two of the games: *choose from 4* and a *word search* grid.
Games are just for fun and score no points.

![Choose from 4 and the word search](docs/media/child-games.gif)

**The word garden.** Every learned word is a plant. Watering means spelling the due words again; the
plants of the words spelled right grow one stage.

![The child waters the word garden](docs/media/child-garden.gif)

## Run with Docker

```bash
cp .env.example .env          # set JWT_SECRET (openssl rand -base64 48) so sign-ins survive a restart
docker compose up --build
```

- App: http://localhost:3000
- Backend API: http://localhost:8080/api/v1/info
- Health: http://localhost:8080/actuator/health

Stop: `docker compose down`. Stop and delete database data: `docker compose down -v`.
The database and backend ports are bound to `127.0.0.1` only; the app is reached through the frontend.

## Production

`docker-compose.prod.yml` adds [Caddy](https://caddyserver.com) in front of the app: it obtains a TLS
certificate for your domain, redirects HTTP to HTTPS and is the only published service (ports 80 and 443).

```bash
# .env: DOMAIN=vocab.example.com, a strong POSTGRES_PASSWORD, JWT_SECRET (openssl rand -base64 48),
#       AI_PROVIDER/AI_API_KEY if wanted, DEV_MODE unset or false
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

What the stack does for you:

- the refresh-token cookie is `Secure`; the backend refuses to start if `DEV_MODE=true` is set with it;
- nginx sends a Content-Security-Policy and the usual security headers, Caddy adds HSTS;
- sign-in and registration are limited to 10 requests per minute per client address (burst 20),
  the rest of the API to 20 per second; the backend caps AI provider calls per account
  (`AI_DAILY_LIMIT`, default 100 in 24 hours; past it the local dictionary is used);
- wrong PINs lock parent mode for 5 minutes, and every further lock in a row twice as long (up to 24 hours).

Still up to you: a firewall that allows only 22/80/443, regular `pg_dump` backups of the `pgdata` volume,
and updating the images from time to time (`docker compose pull` and rebuild).

## Using the app

1. **Register** with an e-mail, a password and a 4–6 digit parent PIN.
2. **Add a child**: name, birth date, level (A0–A2), native language, target language and the default
   number of words per week. Gender is optional; Russian texts for a girl then use the feminine forms.
3. **Prepare a week** on the child's page, for this week or from next Monday:
   add words by hand (with extra accepted spellings such as *color, colour*), let the app fill up the set
   (optionally on a ready-made or your own topic), replace or remove words. Every word gets an emoji picture
   where one fits; while the set is a draft you can change or clear it. Hard words from the previous month are added
   automatically and cannot be removed.
4. **Launch** the set. A set for this week starts at once; a set for next week starts on Monday.
5. **Hand over** the tablet ("Child mode" → pick the child). The child sees everything in their native
   language, trains, gets hints and sees the right spelling after a mistake. The word is spoken in the
   target language (Web Speech API, when the device has a voice for it), and each answer gets a short
   animation and sound; the child can switch the sound off. Leaving the child mode needs the PIN.
6. **Follow progress**: points per week, per-word statistics, and a monthly report with hard and unlearned
   words once the fourth week is closed. Set the month's reward on the child's page.

### Games and the word garden

These extras never change week points or the monthly result; only the typing training scores.

- **Play with words.** From the child's home screen the week's words can be played as *choose from 4*,
  *scrambled letters* or a *word search* grid. The parent can also prepare **game tasks**: pick a game,
  collect 3–12 words (typed in or suggested on a topic) and give the task to the child; the child page shows
  how often it was played.
- **Word garden.** When a week closes, every learned word is planted in the child's garden as a tree or a
  flower. "Water the garden" reviews the words that are due; a word spelled right at the first try without
  a hint grows one stage (seed → sprout → young plant → blossom → fruit) and waits twice as long for the
  next watering (1, 2, 4, 8, 16 weeks). An overdue plant looks thirsty but never dies or shrinks.

The parent interface is available in Russian, Estonian and English (language switcher in the header).

## AI word suggestions (optional)

Without configuration, weekly sets are filled from the built-in dictionary. To let an LLM propose words,
set in `.env`:

```bash
AI_PROVIDER=gemini            # or openai-compatible (Groq by default)
AI_API_KEY=your-key
# AI_MODEL=..., AI_BASE_URL=... to override the defaults
```

Generated words are validated, stored in the shared dictionary and reused. If the provider fails or
its quota runs out, the app falls back to the dictionary and retries the provider after 5 minutes.
Only the child's age, level, languages, topic and words to avoid are sent — never names or other personal data.
The provider also supplies the filler letters of word search grids, so they look like the target language;
without it, random letters of the alphabet are used.

## Local development (database in Docker)

Requires Java 21 and Node 22.

```bash
docker compose up -d postgres
cd backend && ./mvnw spring-boot:run
cd frontend && npm install && npm run dev     # http://localhost:5173, /api is proxied to :8080
```

### Dev mode

For local work without signing in every time, set `DEV_MODE=true` in `.env` (or the environment of the
backend). On start the backend creates the account `admin` / `123456` with the parent PIN `1234`, and the
frontend signs in to it automatically; after signing out, the login page has a button for it. Everything
else works as usual, including the PIN that guards parent mode. **Never enable dev mode on a server that
others can reach.**

## Tests

```bash
cd backend && ./mvnw test           # all tests, including integration tests (requires Docker / Testcontainers)
cd backend && ./mvnw test -Pfast    # without integration tests
cd frontend && npm test             # unit and component tests, accessibility checks (axe, colour contrast)
```

End-to-end smoke tests (Playwright) run against a running stack, on a tablet and a desktop viewport:

```bash
docker compose up -d --build
cd frontend && npx playwright install chromium   # once
npm run e2e                                      # E2E_BASE_URL=... to test another deployment
```

They register a fresh parent account (`e2e-…@example.test`) on every run, build and launch a week,
train it as the child and return to parent mode with the PIN.

The domain core (`com.kidsvocab.core`) is held at 100% line and branch coverage by a JaCoCo gate.

## Structure

```
backend/     Spring Boot 3, Java 21, Flyway, PostgreSQL
  core/      pure domain logic: answer checking, hints, scoring, rounds, week closing, monthly report,
             game grids and choices, plant growth
  app/       services, scheduling, AI orchestration
  web/       REST controllers (RFC 7807 errors), security/  JWT and parent/child modes
frontend/    React + TypeScript (Vite); served by nginx in Docker, /api proxied to the backend
  src/api/        HTTP client (in-memory access token, refresh cookie), DTO types
  src/features/   auth, parent (children, week builder, game tasks, reports), child (home, training, games, garden)
  src/i18n/       ru / et / en catalogs
  e2e/            Playwright smoke tests
docs/        design documentation
```

## Accessibility

The UI targets WCAG 2.1 AA: labelled form controls with linked hints and errors, keyboard navigation with a
skip link and focus moved to the content after navigation, dialogs that keep and return focus, page titles,
text contrast of at least 4.5:1 (checked by a test), large touch targets in the child mode and no animations
when the system asks for reduced motion.
