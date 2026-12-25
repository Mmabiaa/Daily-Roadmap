# Changelog — Daily Roadmap

A living record of what the app already does, what had to change to finish it, and
what is new. Kept deliberately short: one line per item, plain words.

**Legend:** `[x]` done · `[~]` needs modification · `[ ]` new to build

---

## Phase 0 — Accounts & safety (built)

- [x] Sign up, sign in, forgot PIN, reset PIN (`app/api/auth/*`)
- [x] Sessions as a signed JWT cookie with a `tokenVersion` for global sign-out
- [x] Sign-in throttling: account lock (5 failures) and IP lock (30 in 15 min), both capped at 1 h
- [x] PIN complexity rules for new PINs (6–8 digits, not guessable)
- [x] Per-account timezone stored on the user, IANA zones only
- [x] OpenAPI spec at `/api/openapi`, Swagger UI at `/api-docs`
- [x] Hidden scrollbars, app-like shell, dark mode

## Phase 1A — Events & progress (built)

- [x] v2 event model: explicit `start`/`end`, `repeat` (weekly | once), date window, exceptions
- [x] Server-resolved day and week views (`GET /api/events?date=` / `?week=`)
- [x] Completions in their own collection, keyed by `(ownerId, date, eventId)`
- [x] Atomic multi-document writes via transactions
- [x] Server-computed streak (forgiving: neutral days skipped, unfinished today not held against you)
- [x] Migration script `scripts/migrate-events-to-v2.ts` (dry-run by default)
- [x] Production handover `POST /api/handover` — claims the pre-account rows for one account and
      puts every other account through the new setup, run from the docs with `SEED_SECRET`
      (`?dryRun=true` to see what it would change without writing)

## Screens already wired

- [x] **Today** — hero card, progress ring, "happening now" strip, timeline, tick-off
- [x] **Week** — day tabs, class/study hours, timeline
- [x] **Review** — schedule statistics and separate weekly habit progress
- [x] **Focus mode** — full-screen block + 50-minute timer
- [x] **Event form** — add/edit one day or future days, delete

---

## Phase 2 — The rest of the product

### New to build

- [x] **Profile** — per-account settings kept in a `profiles` collection
      (wake/sleep, persona, goals, clock, reminders, own rules, `onboarded`)
- [x] **Onboarding flow** — a ~1-minute flow at `/onboarding`. Four steps for a
      student (Your day · Your classes · Goals & Minimum · Your week) and three for
      everyone else. The persona choice sits inside "Your day", and the goals and the
      3–5 must-dos share one step.
- [x] **Timetable import** — paste your timetable (one class per line, e.g.
      `Mon, Wed 08:30-10:00 Data Communication`), or upload a photo or PDF of it for
      the AI to read. Either way it becomes fixed class events, with an optional
      "replace my classes first". Students only.
- [x] **Classmate sharing** — share a short code for a class timetable snapshot,
      classmates import it and add their own plans on top
- [x] **Wellbeing** — energy check-in, gentle nudge after two low days,
      "times you came back" counter
- [x] **Reminders** — in-app nudge before a block starts (no push service needed)
- [x] **Settings screen** — wake/sleep, persona, goals, 12/24-hour clock, reminders,
      timetable tools, sign out (`components/Settings.tsx`)
- [x] **Account details** — name, username, email and time zone, read and saved
      with `GET`/`PATCH /api/account` (a taken email answers `409`)
- [x] **Review insights** — completion rate, per-weekday rates, and what the
      account keeps and what slips, read from its own last 42 days
      (`lib/insights.ts`, `GET /api/insights`), no AI
- [x] `app/styles/09-screens.css` — styles for the new screens, in the app's tokens
- [x] `lib/preferences.ts` — shared labels and small rules the screens read
- [x] **Email** — PIN reset codes and a welcome mail on sign-up, both rendered in
      the app's own palette and card layout with a plain-text twin (`lib/mailer.ts`)

### Modified

- [x] `lib/models.ts` — profile, onboarding and timetable schemas, plus an uploaded
      timetable file (`TimetableFileSchema`)
- [x] `lib/resolver.ts` — `comebacksFrom()` (how many times you returned after slipping)
- [x] `lib/schedule-service.ts` — day/week views now carry `comebacks`
- [x] `lib/mongodb.ts` — indexes for `profiles` and `timetable_shares`
- [x] `lib/openapi.ts` — documented the new endpoints
- [x] `app/api/auth/signup/route.ts` — a new account gets a profile with `onboarded: false`,
      and a welcome email; a send failure is logged and never fails the sign-up
- [x] `lib/mailer.ts` — one shared, themed layout behind every message, so a new
      email (reminders, security notices) is a heading plus a body away
- [x] `components/AppShell.tsx` — profile load, energy, reminders, settings view
- [x] `components/BottomNav.tsx` / `components/Topbar.tsx` — four tabs (Today, Week,
      Review, Settings)
- [x] `components/Settings.tsx` — an account card (name, username, email, time zone)
      above the focus settings, styled by `app/styles/settings.css` (`st-` classes)
- [x] `app/styles/settings.css` — the Settings screen's own stylesheet, imported from
      `globals.css`; the `.settings-*`, `.segmented`, `.share-code`, `.code-input`
      and `.import-row` rules it replaces are gone from `09-screens.css`
- [x] `components/WeekView.tsx` — the day's headline is passed in, not read from a template
- [x] `components/Review.tsx` — insights above the weekly prompts
- [x] `components/TodayView.tsx` — energy check-in and the day's own tally
- [x] `lib/preferences.ts` — `dayFocus()` writes the week headline from the day's own
      resolved blocks and the account's goals, so it no longer describes the seeded
      template ("Long class day. Protect the 1:15 to 3:30 PM gap." only when that
      class is really there)
- [x] `lib/schedule.ts` — the hard-coded per-day `focus` map is gone
- [x] `lib/schedule-service.ts` — exported `planFloor()`, so insights never look back
      before the account's plan began
- [x] `app/page.tsx` — sends a not-yet-onboarded account to `/signin` to resume setup
- [x] `app/globals.css` — imports the new screen stylesheet

---

## Fixes

- [x] `lib/profile.ts` — `saveProfile`'s upsert named the same field in `$set` and
      `$setOnInsert`, which MongoDB rejects outright (code 40), so onboarding could
      never finish. The insert defaults are now seeded by subtraction.
- [x] Local MongoDB runs as a **standalone** (`mongodb://127.0.0.1:27017/daily-roadmap`).
      It used to require a single-node replica set, because every series edit goes
      through `withTransaction` and a standalone answers code 20 — which made the
      setup heavier than the app it runs. A standalone is now enough: the writes fall
      back to a plain write. A replica set (Atlas, or a local `rs0`) still gets them
      as one atomic transaction.
- [x] `lib/mongodb.ts` — the throwing `assertTransactionsSupported()` became
      `supportsTransactions()`, a boolean. `withTransaction` in
      `lib/schedule-service.ts` checks it once and warns once when it falls back,
      instead of failing the request with a message about replica sets.
- [x] README and `.env.example` — both now say a standalone works locally and that a
      replica set is what makes the writes atomic, so the documented setup no longer
      asks for more than the app needs.
- [x] Setup flow is entered from the sign-in page, not on app load. `proxy.ts` no
      longer bounces a signed-in person away from `/signin`/`/signup` (which used
      to trap an unfinished account), `app/page.tsx` sends an unfinished account to
      `/signin`, and sign-in answers with `onboarded` so the client resumes the
      flow. A brand-new sign-up still goes straight to `/onboarding`, and an
      account that already used the app is never sent there.
- [x] Reset codes that never arrived: the mail was sent to the address stored on
      the account, which was misspelled. Gmail also accepts a `From:` it does not
      own with a `250 OK` and the recipient then drops it, so `.env.example` now
      says to keep `SMTP_FROM` on the authenticated account.

---

## Phase 3 — Simpler screens, and AI that reads a timetable

One round of work, kept atomic: each change below stands on its own and none of it
reaches into the parts next to it.

### Onboarding — five steps down to four

- [x] `components/Onboarding.tsx` — the persona ("Who you are") step is gone, and the
      choice now sits at the top of "Your day", next to wake and sleep. Goals and the
      minimum day were asking the same question from two sides, so they share one
      step: "Goals & Minimum".
- [x] Steps are now **Your day · Your classes · Goals & Minimum · Your week** for a
      student, and the same without "Your classes" for everyone else — four, not five.
- [x] `app/styles/09-screens.css` — `.onboard-steps` is a flex row with `li { flex: 1 }`
      instead of a fixed six-column grid, so the indicators follow the step count
      rather than the other way round. Added `.ob-lead-spaced` and `.ob-upload`.
- [x] `stepReady` still keys off the step label, so the guard moved with the fields
      and no other step changed.

### AI timetable import (students only)

- [x] `lib/ai.ts` — new. Reads an uploaded timetable photo or PDF with Google Gemini
      and returns the exact shape the text parser already produced (`TimetableClass[]`),
      so nothing downstream had to learn a second format. The reply is constrained to
      JSON (`responseMimeType: 'application/json'`, `temperature: 0`) and then
      validated row by row in `classesFromJson()` — times normalised to `HH:MM`, only
      known weekday codes kept, unusable rows dropped, an unparseable reply answered
      as `502`. Missing key is `503`, and pasted timetables keep working without one.
- [x] `lib/models.ts` — `TimetableFileSchema` (`name`, `mimeType`, base64 `data`) and a
      `TimetableSchema` that requires **either** `text` or `file`, not both.
- [x] `app/api/timetable/route.ts` — one import path for both: the file is read by the
      AI, the text by the parser, and both then go through the same `importBlocks()`.
- [x] `components/Settings.tsx` and the onboarding step — a `Paperclip` upload button
      beside the paste box; whichever one has content is sent, and both are cleared
      after a successful import.
- [x] The whole timetable block (import and classmate sharing) now renders only for
      `persona === 'student'`.
- [x] `.env` / `.env.example` — optional `GEMINI_API_KEY` (free tier from Google AI
      Studio) and `GEMINI_MODEL`; both documented in the README and OpenAPI.
- [x] `lib/openapi.ts` — `TimetableInput` documents `file`, the endpoint describes the
      AI path, and `502`/`503` are listed.

### Today — the block in front of you

- [x] `components/TodayView.tsx` — the full-day timeline is replaced by a **focus
      view**: the block happening now (or the next one), plus the next two. Three rows,
      not twenty.
- [x] The "Your week is full — about 50h of classes and study…" notice is gone, along
      with the `HEAVY_WEEK_HOURS` threshold and the `AlertTriangle` import behind it.
      `components/AppShell.tsx` no longer passes `weekLoad`, so the calculation is gone
      from there too.
- [x] Added a tally under the hero: **Done · To go · Complete**, counted from the
      resolved day, plus a heading that says what the three rows are ("Happening now &
      next", "Up next", or "All done for today").
- [x] `app/styles/05-components.css` — `.today-stats` / `.today-stat` and `.focus-head`,
      and `app/styles/09-screens.css` lost the now-unused `.wellbeing-note.warn` rules.
      The gentle low-run note is unchanged.

### Review — the numbers, not just the prompts

- [x] `lib/insights.ts` — the window now also returns `totals` (every block occurrence
      and the ticks on them, with a rate) and `weekdays` (one entry per weekday, same
      window, counted with `weekdayOf`). A tick is only counted towards a weekday if the
      block really came round that day, so a stray row cannot inflate the picture.
- [x] `components/Review.tsx` — the page leads with completion rate, streak and
      comebacks, then a day-by-day bar for each weekday with its `done/scheduled`, a
      line naming where the account shows up most and where it slips (each needs at
      least two occurrences before it is worth saying), and a footer line with the
      window and how many blocks were tracked. The three prompts stay where they were.
- [x] `app/styles/05-components.css` — `.review-stats` became a two-column grid with a
      full-width headline tile, and `.review-card`, `.weekday-*`, `.review-note` and
      `.review-foot` were added.

### Guide page — deleted

- [x] `components/Guide.tsx` — removed. The phone/study rules it edited were written
      nowhere else, so no other screen lost anything.
- [x] `components/AppShell.tsx` — the `Guide` import, the `'guide'` view, its render
      block and the now-unused `handleRules` are gone; `Rules` left the type import.
- [x] `components/BottomNav.tsx` / `components/Topbar.tsx` — the tab and the title are
      gone: three tabs and Settings.
- [x] `app/styles/05-components.css` / `09-screens.css` — the `.guide-*`,
      `.minimum-card` rules and the `.guide-intro` halves of the paired selectors are
      gone. The review rules that used to share `.guide-card` moved to `.review-card`,
      so the review page kept its look.
- [x] The stored `rules` field is left in the profile model and API. It is a stored
      field, not dead code in a render path, and dropping it would rewrite every
      account's profile for no gain.

### Docs

- [x] `README.md` — the feature list matches the screens again, the Guide tab is gone,
      the prerequisites explain standalone vs replica set, and `GEMINI_API_KEY` is in
      the environment table and the deployment steps.
- [x] `lib/openapi.ts` — `Insights` gained `totals` and a `WeekdayStat` schema, and
      `Rules` is described without referring to a screen that no longer exists.
- [x] `pnpm typecheck` clean.

---

## Phase 4 — A week drafted around your timetable

The starter plan used to be one fixed day, written for whoever signed up first:
everyone got the same nine blocks, only shifted by their wake and sleep, and the
goals and persona they picked never shaped it. This round makes the first week
theirs, and pins the one thing that was already personal — the class timetable —
as the frame it is built around. One round, kept atomic.

### AI drafts the week

- [x] `lib/ai.ts` — `draftWeek()` asks Gemini for a week built from the persona,
      goals, must-dos and wake/sleep, and around the classes the student handed
      over. The reply is constrained to JSON and validated row by row in
      `blocksFromJson()`: a real `HH:MM` range, known weekday codes, a known
      category (never `class` — those are imported, not invented), a non-empty
      title; anything else is dropped. An unparseable reply is `502`, a missing
      key is `503`, and at most 40 blocks are kept so a runaway reply cannot fill
      the calendar.
- [x] `draftStarterPlan()` in `lib/onboarding.ts` stays as the fallback: with no
      key, or when the model cannot be reached or answers with nothing usable,
      the fixed plan is used and the setup still finishes.
- [x] `app/api/onboarding/route.ts` — reads the class timetable first (pasted
      text via the parser, a photo/PDF via `readTimetable`), drafts the routine
      around it, then imports both the routine (flexible) and the classes
      (fixed). A timetable that cannot be read never fails the setup.
- [x] `lib/models.ts` — `OnboardingInput` now carries the optional `text`/`file`,
      so the timetable and the answers arrive in one request and the draft can
      see the classes it is built around. `TimetableFileSchema` moved above it.
- [x] `components/Onboarding.tsx` — the class timetable rides along with the
      answers in the single `POST /api/onboarding`; the separate import call is
      gone, so one request does the whole setup and the copy says the week is
      built around the timetable.

### Stats — unchanged on purpose

- [x] `lib/insights.ts` and the Review screen are left exactly as they were. The
      numbers stay deterministic arithmetic over the account's own ticks — no
      model, no guesswork — which is what makes them trustworthy.

### Docs

- [x] `lib/openapi.ts` — `OnboardingInput` documents `text`/`file`, the endpoint
      describes the AI draft and the fallback, and `OnboardingResult` carries
      `classes`.
- [x] `lib/ai.test.ts` — new; covers `blocksFromJson`: valid rows kept, unusable
      rows dropped, unparseable answered as `502`, an empty reply is not an
      error, and the cap holds.
- [x] `pnpm typecheck` and `npm test` clean.

---

## Phase 5 — Review, numbers only

The Review screen carried three free-text prompts and a "saved to your account"
line alongside the stats. It now shows nothing but the figures that come from the
account's own ticks.

- [x] `components/Review.tsx` — the three prompts, the save note and the
      writing-oriented intro are gone. In their place: a wider stat grid
      (completion rate, streak, comebacks, and the strongest / toughest weekday
      once there is enough history), the day-by-day bars, and the keep / slip
      lists. The two prose notes about the best and worst day became stat tiles,
      so the screen is figures and bars only.
- [x] `components/AppShell.tsx` — `<Review />` no longer takes `reviews`,
      `setReviews` or `onSaved`; the screen is read-only.
- [x] `app/styles/05-components.css` — the orphaned `.prompt-list`, `.saved-note`
      and `.review-note` rules were removed.
- [x] `pnpm typecheck` clean.

The `reviews` field is still saved and synced by `AppShell`, but nothing writes
to it now that the prompts are gone. It is left in place — dormant, not harmful
— and can be dropped from the client, the progress API and the model in a
separate pass if you want the journal gone for good.

---

## Phase 6 — Flexible habit goals and data portability

- [x] `lib/models.ts`, `lib/habits.ts` and the habit API routes — add flexible
      weekly goals with 1–7 targets, separate from time-bound schedule blocks.
      Habits can be marked done or skipped, paused/resumed, and deleted with
      their check-in history. Future check-ins and check-ins on paused habits
      are refused.
- [x] `components/HabitTracker.tsx` — add and track habits from Today, with
      weekly progress and clear actions for completion, skipping, pausing and
      deletion.
- [x] `components/Review.tsx` — show active habit targets separately from
      schedule statistics, including for accounts with no schedule history.
      The Review screen remains read-only and does not restore journaling.
- [x] `lib/account-export.ts` and `/api/account/export` — download the signed-in
      account’s profile, schedule, completions, progress, habits and check-ins
      as private JSON. Records are user-scoped; credentials and internal
      ownership fields are omitted.
- [x] `components/Settings.tsx` — add a JSON export download with visible
      success and error feedback.
- [x] `lib/openapi.ts`, `README.md` and `FEATURE_ROADMAP.md` — document the
      habit endpoints and data export; mark the delivered priorities.
- [x] `lib/integration.test.ts` — cover weekly habit tracking and export
      ownership/credential exclusion.
- [x] Review insights count today’s blocks only after their scheduled end time,
      so production progress reflects completed tasks without counting future
      or in-progress blocks.

---

## Phase 7 — A three-step creation flow

- [x] `components/EventFormModal.tsx` — guide creation through separate cards:
      choose **Fixed event**, **Flexible event**, or **Habit**; enter the title,
      category and (for events) time; then set event recurrence or the habit's
      weekly target. Existing event editing stays available.
- [x] `components/HabitTracker.tsx` / `TodayView.tsx` — remove habit creation
      from the home screen while keeping habit check-ins and weekly progress.
- [x] Remove the Note field from event create/edit forms without discarding
      notes already saved on existing events.
- [x] `components/AppShell.tsx` — refresh habit progress after creating one
      through the shared add flow.
- [x] `components/Review.tsx` — separate schedule-block statistics from weekly
      habit goals, show the week being reviewed, and keep Review read-only.

---

## Phase 8 — Clearer, lower-friction onboarding

- [x] `components/Onboarding.tsx` — label the final step as a setup review and
      explain that the week is drafted after starting the plan.
- [x] `lib/models.ts` and `lib/openapi.ts` — allow an empty Minimum day
      selection so people can mark essential blocks later.
- [x] `lib/models.test.ts` — verify skipped and valid Minimum day selections,
      and reject incomplete selections.

## Phase 9 — Goals without a Minimum-day layer

- [x] Keep timetable setup optional with short instructions and an always-available Continue action.
- [x] Show selectable goals in a compact two-column card grid.
- [x] Use only Employed, Student, and Unemployed for the situation choice; map older persona values to Employed.
- [x] Remove Minimum-day essentials, filtering, streaks, and comeback counters from the active product and API. Existing legacy database fields are ignored rather than destructively migrated.
- [x] Keep goals as the single priority concept across onboarding, settings, and plan generation.

## Phase 10 — Make schedules and habits visible

- [x] Render the habit check-in panel on Today; habits remain weekly goals, separate from timed schedule events.
- [x] Show an in-app Today prompt while any active habit is unchecked; no timed or background notification is sent.
- [x] Clarify that a habit has no time slot and that a flexible event is the choice for a scheduled activity.
- [x] Fall back to the starter schedule if a generated draft contains no valid blocks, and verify starter blocks resolve in the week view.

## Phase 11 — Persona-aware schedules and a fuller review

- [x] Keep study sessions in automatic schedules and the Week view for students only; hide study blocks and totals for employed and unemployed accounts.
- [x] Add a seven-day completion view and scheduled-day streak to Review, plus consecutive target weeks for each habit.
- [x] Improve Settings cards with a responsive two-column layout; show the username in Profile and remove the editable name field.
- [x] Test persona filtering, unfinished-day streak behavior, and weekly habit streaks.

---

## Deliberately left out

- Push notifications — reminders are shown in-app. Push needs a VAPID key pair and a
  server-side scheduler.
- Per-day exception UI beyond "save this day" — the API supports it; the form keeps it simple.
- A transaction-free path for the series edits themselves — with a standalone the write
  is no longer atomic, but the code stays one implementation. Two collections, one
  transaction when the deployment offers it, and no second code path to keep in step.
