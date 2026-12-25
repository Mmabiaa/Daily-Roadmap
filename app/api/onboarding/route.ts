import { NextResponse } from 'next/server'

import { aiEnabled, draftWeek, readTimetable } from '@/lib/ai'
import { route } from '@/lib/api'
import { OnboardingSchema, type OnboardingInput } from '@/lib/models'
import { blocksForPersona } from '@/lib/preferences'
import {
  draftStarterPlan,
  parseTimetable,
  timetableBlocks,
  type DraftBlock,
  type TimetableClass,
} from '@/lib/onboarding'
import { markOnboarded, profileFor, saveProfile } from '@/lib/profile'
import { importBlocks, listEvents } from '@/lib/schedule-service'

/**
 * Finishes onboarding: saves the answers, drafts the first week, and marks the
 * account onboarded.
 *
 * The class timetable a student handed over is read first, so the week can be
 * drafted *around* it rather than around a template everyone shares — the AI
 * path in `lib/ai.ts` gets the classes as the fixed frame. With no key (or an
 * unreadable file) the fixed starter plan stands in, and the classes are still
 * imported, so the setup never depends on the model answering.
 *
 * The week is drafted only when the account has no events of its own, so
 * running the flow again (or a double submit) cannot pile a second plan on top
 * of the first.
 */
export const POST = route(
  {
    body: OnboardingSchema,
    invalidBody: 'Check your answers and try again',
    failure: 'Failed to set up your plan',
  },
  async ({ user, body }) => {
    await saveProfile(user.id, {
      wake: body.wake,
      sleep: body.sleep,
      persona: body.persona,
      goals: body.goals,
    })

    let created = 0
    let classes = 0
    if ((await listEvents(user.id)).length === 0) {
      const timetable = await readClasses(body)
      const routine = await draftRoutine(body, timetable)

      let routineResult = await importBlocks(user.id, routine)
      if (routineResult.created === 0) {
        routineResult = await importBlocks(user.id, draftStarterPlan(body))
      }
      if (routineResult.created === 0) {
        throw new Error('The starter plan did not contain any valid schedule blocks')
      }
      created += routineResult.created
      if (timetable.length > 0) {
        classes = (
          await importBlocks(user.id, timetableBlocks(timetable), { replaceCategory: 'class' })
        ).created
      }
    }

    await markOnboarded(user.id)
    return NextResponse.json(
      { ...(await profileFor(user.id)), created: created + classes, classes },
      { status: 201 }
    )
  }
)

/** The classes in the request: an uploaded file read by the AI, or pasted text. */
async function readClasses(body: OnboardingInput): Promise<TimetableClass[]> {
  // A timetable we cannot read must not cost the person their finished setup.
  if (body.file) return readTimetable(body.file).catch(() => [])
  return parseTimetable(body.text ?? '')
}

/**
 * The drafted routine: an AI week when a key is configured, the fixed starter
 * plan otherwise — and the same fallback when the model cannot be reached or
 * answers with nothing usable. Either way it is a draft the person edits.
 */
async function draftRoutine(
  body: OnboardingInput,
  classes: TimetableClass[]
): Promise<DraftBlock[]> {
  if (aiEnabled()) {
    try {
      const drafted = await draftWeek({
        persona: body.persona,
        goals: body.goals,
        wake: body.wake,
        sleep: body.sleep,
        classes,
      })
      const eligible = blocksForPersona(drafted, body.persona)
      if (eligible.length > 0) return eligible
    } catch (error) {
      console.error('Falling back to the fixed starter plan', error)
    }
  }
  return draftStarterPlan(body)
}
