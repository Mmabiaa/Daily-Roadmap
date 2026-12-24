/**
 * Reading a timetable from a photo, a screenshot or a PDF — the AI half.
 *
 * The deterministic parser in `lib/onboarding.ts` reads *pasted text*, which is
 * what most people can copy from a registrar's page. A photo of a printed
 * timetable cannot be read that way, so this asks Google Gemini for the same
 * shape the parser produces (`TimetableClass[]`) and the caller stores the
 * result exactly as it would a paste — one code path for both.
 *
 * The same module drafts a person's week around that timetable: given the
 * answers from onboarding and the classes they already have, it returns blocks
 * in the shape `importBlocks()` stores, so a drafted week and an imported
 * timetable take the one path into the database.
 *
 * Nothing here trusts the model. Whatever it returns is validated against the
 * same rules the parser uses (a real `HH:MM` time range, known weekday codes,
 * a title), and unusable entries are dropped rather than stored. When
 * `GEMINI_API_KEY` is unset the features are simply off and the caller falls
 * back — to the paste, or to the fixed starter plan.
 */

import { ApiError } from './errors.ts'
import {
  CATEGORY_NAMES,
  DAY_NAMES,
  type CategoryName,
  type DayName,
  type MustDo,
  type Persona,
} from './models.ts'
import type { DraftBlock, TimetableClass } from './onboarding.ts'

/** Google's Generative Language API. */
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

/** Flash is the free-tier model, and more than enough to read a timetable. */
const DEFAULT_MODEL = 'gemini-2.5-flash'

/** A single read never runs longer than this before we ask for a paste instead. */
const TIMEOUT_MS = 45_000

/** Whether an uploaded timetable can be read at all — i.e. a key is configured. */
export function aiEnabled(): boolean {
  return Boolean(process.env.GEMINI_API_KEY)
}

/** The picked file, as it arrives in the request body (base64, prefix stripped). */
export type TimetableFileInput = { name: string; mimeType: string; data: string }

/** What the model is asked for. Kept strict so the reply parses without retries. */
const PROMPT = `You read a student's weekly class timetable, which is the attached image or PDF.

Return ONLY a JSON object, with no prose and no code fences, in exactly this shape:
{"classes":[{"title":"Programming I","days":["Mon","Wed"],"start":"08:30","end":"10:00"}]}

Rules:
- "days" are three-letter weekday codes from: Mon, Tue, Wed, Thu, Fri, Sat, Sun.
- "start" and "end" are 24-hour HH:MM times.
- One object per class; list every weekday that class meets on in "days".
- Use the course name (and its code if present) as "title"; keep it short.
- Skip anything without both a weekday and a time range (breaks, headings, totals).
- If no classes can be read, return {"classes":[]}.`

/** `8:30` / `08.30` normalised to `08:30`; `null` when it is not a real clock time. */
function normalizeClock(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const match = raw.trim().match(/^(\d{1,2})[:.](\d{2})$/)
  if (!match) return null
  const hours = Number(match[1])
  const mins = Number(match[2])
  if (hours > 23 || mins > 59) return null
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

/**
 * The model's reply read into the importer's shape, dropping anything unusable.
 *
 * Exported so it can be tested directly: it is the whole contract with the
 * model, and the only thing standing between an unpredictable reply and the
 * database.
 */
export function classesFromJson(raw: string): TimetableClass[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new ApiError(502, 'The timetable reader gave back something we could not read.')
  }

  const list = (parsed as { classes?: unknown })?.classes
  if (!Array.isArray(list)) return []

  const out: TimetableClass[] = []
  for (const entry of list) {
    const item = entry as { title?: unknown; days?: unknown; start?: unknown; end?: unknown }
    const start = normalizeClock(item.start)
    const end = normalizeClock(item.end)
    const sawDays: string[] = Array.isArray(item.days)
      ? item.days.filter((day): day is string => typeof day === 'string')
      : []
    const days = DAY_NAMES.filter((day) => sawDays.includes(day)) as DayName[]
    if (!start || !end || days.length === 0) continue

    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : ''
    out.push({ title: title || 'Class', days: [...days], start, end })
  }
  return out
}

/**
 * Reads an uploaded timetable into classes, via Google Gemini.
 *
 * Throws an `ApiError` with a status the caller can pass straight through: 503
 * when no key is configured, 502 when the service cannot be reached or answers
 * with something unusable. A readable reply with no classes is not an error —
 * it comes back as an empty list, and the caller decides what to say.
 */
export async function readTimetable(file: TimetableFileInput): Promise<TimetableClass[]> {
  const key = process.env.GEMINI_API_KEY
  if (!key) {
    throw new ApiError(503, 'Reading an uploaded timetable needs a Gemini API key. Paste the text instead.')
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL

  let response: Response
  try {
    response = await fetch(`${ENDPOINT}/${model}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: file.mimeType, data: file.data } },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new ApiError(502, 'We could not reach the timetable reader. Try again, or paste the text.')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error('Gemini timetable read failed', response.status, detail)
    throw new ApiError(502, 'We could not read that file. Try a clearer photo, or paste the text.')
  }

  const data = await response.json().catch(() => null)
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part: { text?: string }) => part.text ?? '')
    .join('')

  return classesFromJson(text)
}

// ─── Drafting a week ────────────────────────────────────────────────────────
// The starter plan in `lib/onboarding.ts` is one fixed day, the same for
// everyone. This asks the model for a week built around the person's own
// answers — and, for a student, around the class timetable they handed over.
// What it returns is a *draft*: validated, then stored exactly like an imported
// timetable, and editable from the screens afterwards.

/** What a drafted week is built from: the answers, and any class timetable. */
export type WeekDraftInput = {
  persona: Persona
  goals: string[]
  essentials: readonly MustDo[]
  wake: string
  sleep: string
  /** The student's class timetable — the fixed frame the week is built around. */
  classes: TimetableClass[]
}

/** The most blocks a drafted week may carry, so a runaway reply is capped. */
const MAX_DRAFT_BLOCKS = 40

/** The must-dos in words, so the prompt does not depend on the model knowing the ids. */
const MUST_DO_HINTS: Record<MustDo, string> = {
  wake: 'wake on time',
  study: 'one focused study block',
  move: 'move your body',
  project: 'one small step on a project',
  winddown: 'wind down before bed',
  sleep: 'lights out on time',
}

/** The prompt for one drafted week. Kept strict so the reply parses without a retry. */
function draftPrompt(input: WeekDraftInput): string {
  const goals = input.goals.length ? input.goals.join(', ') : 'none stated'
  const essentials = input.essentials.length
    ? input.essentials.map((id) => MUST_DO_HINTS[id]).join(', ')
    : 'none'

  const classes = input.classes.length
    ? input.classes
        .map((entry) => `- ${entry.title}: ${entry.days.join(', ')} ${entry.start}-${entry.end}`)
        .join('\n')
    : '- (no classes — build an ordinary day around the goals and the routine)'

  return `You are a study and life coach drafting ONE repeatable week for a person.

What they told you:
- Kind of day: ${input.persona}
- Wakes at ${input.wake}, sleeps at ${input.sleep}
- Goals: ${goals}
- Blocks that must be essential: ${essentials}

Their fixed class timetable (the frame you build around — these classes are already
on the calendar, so NEVER output them):
${classes}

Return ONLY a JSON object, no prose and no code fences, in exactly this shape:
{"blocks":[{"title":"Deep study: hardest course","category":"study","days":["Mon","Tue"],"start":"09:00","end":"10:00","essential":true}]}

Rules:
- "category" is one of: study, project, body, eat, people, rest, chores, sleep. Never "class".
- "days" are three-letter codes from: Mon, Tue, Wed, Thu, Fri, Sat, Sun.
- "start" and "end" are 24-hour HH:MM times and must differ.
- Build the routine AROUND the classes: a study block after a class, meals at sensible
  times, exercise and a project block where there is room, and a wind-down before sleep.
  Never overlap a routine block with a fixed class.
- "essential": true only for the blocks that satisfy the must-dos above, and keep essentials few.
- 8 to 20 blocks in total, each repeated on the days it belongs to.
- If you cannot build a week, return {"blocks":[]}.`
}

/** The model's week read into the importer's shape, dropping anything unusable. */
export function blocksFromJson(raw: string): DraftBlock[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new ApiError(502, 'The week drafter gave back something we could not read.')
  }

  const list = (parsed as { blocks?: unknown })?.blocks
  if (!Array.isArray(list)) return []

  // `class` is refused on purpose: classes are imported from the timetable the
  // person gave us, never invented by the model, so a stray one is dropped.
  const categories = new Set<string>(CATEGORY_NAMES.filter((name) => name !== 'class'))
  const out: DraftBlock[] = []
  for (const entry of list.slice(0, MAX_DRAFT_BLOCKS)) {
    const item = entry as Record<string, unknown>
    const start = normalizeClock(item.start)
    const end = normalizeClock(item.end)
    if (!start || !end || start === end) continue

    const sawDays = Array.isArray(item.days)
      ? item.days.filter((day): day is string => typeof day === 'string')
      : []
    const days = DAY_NAMES.filter((day) => sawDays.includes(day)) as DayName[]
    if (days.length === 0) continue

    const category = typeof item.category === 'string' ? item.category : ''
    if (!categories.has(category)) continue

    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : ''
    if (!title) continue

    out.push({
      title,
      category: category as CategoryName,
      kind: 'flexible',
      start,
      end,
      repeat: { type: 'weekly', days: [...days] },
      essential: item.essential === true,
    })
  }
  return out
}

/**
 * Drafts a week around the person's answers and class timetable, via Google Gemini.
 *
 * Throws an `ApiError` for the caller to fall back from: 503 when no key is
 * configured, 502 when the service cannot be reached or answers with something
 * unusable. An empty week is not an error — the caller falls back to the fixed
 * starter plan rather than storing nothing.
 */
export async function draftWeek(input: WeekDraftInput): Promise<DraftBlock[]> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new ApiError(503, 'Drafting a week needs a Gemini API key.')

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL

  let response: Response
  try {
    response = await fetch(`${ENDPOINT}/${model}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: draftPrompt(input) }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new ApiError(502, 'We could not reach the week drafter.')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error('Gemini week draft failed', response.status, detail)
    throw new ApiError(502, 'We could not draft your week.')
  }

  const data = await response.json().catch(() => null)
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part: { text?: string }) => part.text ?? '')
    .join('')

  return blocksFromJson(text)
}
