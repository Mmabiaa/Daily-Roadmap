# Daily Roadmap — Feature Priorities

Last reviewed: 2026-12-25

## Product direction

Daily Roadmap is a time-aware daily plan for employed people, students, and
unemployed people. It should help fit meaningful goals around a person's fixed
commitments, then make it easy to continue after an imperfect day. It is not
intended to become a general-purpose project manager or social game.

## Redefinitions

- **Schedule block** remains a time-bound event: it has a start/end time and
  occurs once or on selected weekdays. Classes and appointments stay here.
- **Habit** is a separate, flexible goal with a weekly frequency target. It does
  not need a fixed time slot.
- **Goals** are the user's priorities that shape the plan. Do not duplicate them
  with a separate Minimum-day or essential-block layer.
- **Progress** distinguishes schedule adherence from habit-target progress.
  Open/future opportunities are not misses; a pause or skip is not a completion.
- **Review** remains statistics-first and read-only, per Phase 5. Do not restore
  reflection prompts without an explicit product decision.
- **Reminders** currently mean in-app nudges while the app is open. Do not
  describe them as background notifications.

## Ordered implementation

Status: `[x]` shipped · `[~]` in progress · `[ ]` not started · `[—]` deferred

| Priority | Status | Feature | Scope / acceptance |
| --- | --- | --- | --- |
| P0 | [x] | Flexible habits | Create a habit with a 1–7 completions/week target, separate from schedule blocks. Show today's check-in and this week's progress. |
| P0 | [x] | Neutral habit states | Allow a check-in to be completed or skipped; allow a habit to be paused/resumed. Paused habits are excluded from active progress. |
| P0 | [x] | Guided creation flow | Use three steps: choose fixed event, flexible event, or habit; enter details; set recurrence or a weekly habit target. Remove the separate habit-create control from Today. |
| P0 | [x] | Habit history in Review | Add a concise weekly target summary without mixing habit results into schedule-block rates or adding journaling prompts. |
| P1 | [x] | Data portability | Let a signed-in user download their own schedule, progress, profile, habits, and check-ins as JSON. Never export credentials or another user's records. |
| P1 | [x] | Simple onboarding | Keep timetable optional, present goals in compact cards, and use only Employed, Student, and Unemployed as situation choices. |
| P1 | [ ] | Account deletion | Add only after confirming the deletion/retention policy and providing an explicit confirmation flow. Delete owned records together. |
| P1 | [ ] | Background reminders | Opt-in reminders with quiet hours and per-habit timing. Requires deployment support for web push, VAPID secrets, and a reliable scheduler; current in-app nudges remain available. |
| P2 | [ ] | Calendar sync | Consider read-only calendar integration after validating demand; timetable text/photo/PDF import already exists for students. OAuth and provider-specific support are required. |
| P2 | [—] | Health automation | Defer Apple Health/Fitbit integrations until the target use cases and privacy/permission model are clear. |
| P2 | [—] | Social challenges / leaderboards | Defer; keep schedules private and avoid pressure or moderation burden. |
| P2 | [—] | AI habit coach / broad task manager | Defer; protect the focused roadmap experience and keep progress numbers deterministic. |

## Current implementation sequence

1. [x] Add the separate habit model, weekly target, check-in states, and pause/resume.
2. [x] Add a user-scoped JSON export and a simple Settings download action.
3. [x] Add weekly habit progress to the statistics-only Review screen.
4. [x] Validate with focused database tests, type-check, and the full test suite.
5. [x] Consolidate creation into a three-step fixed-event, flexible-event, or habit wizard.
6. [x] Clarify the onboarding review step.
7. [x] Remove the separate Minimum-day model and keep onboarding goals and situation choices simple.

Do not begin a deferred integration as part of this sequence. Revisit deferred
items only when required infrastructure or user evidence is available.
