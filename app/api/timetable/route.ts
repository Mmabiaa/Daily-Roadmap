import { NextResponse } from 'next/server'

import { readTimetable } from '@/lib/ai'
import { route } from '@/lib/api'
import { TimetableSchema } from '@/lib/models'
import { parseTimetable, timetableBlocks, type TimetableClass } from '@/lib/onboarding'
import { importBlocks } from '@/lib/schedule-service'

/**
 * Turns a timetable into fixed class events.
 *
 * Pasted text is read by the deterministic parser — a line per class such as
 * `Mon, Wed 08:30-10:00 CE 481 Data Communication`, with the weekdays anywhere
 * on the line. An uploaded photo or PDF is read by the AI instead (`lib/ai.ts`)
 * and arrives in the same shape, so both take the one import path below. With
 * `replace`, the account's existing classes (and their ticks) are cleared
 * first, so a corrected timetable does not stack on the old one.
 */
export const POST = route(
  {
    body: TimetableSchema,
    invalidBody: 'Paste your timetable or attach a photo or PDF',
    failure: 'Failed to read your timetable',
  },
  async ({ user, body }) => {
    const classes: TimetableClass[] = body.file
      ? await readTimetable(body.file)
      : parseTimetable(body.text ?? '')

    if (classes.length === 0) {
      return NextResponse.json(
        {
          error: body.file
            ? 'We could not find any classes in that file. Try a clearer photo, or paste one class per line.'
            : 'No classes found. Use one line per class, e.g. "Mon 08:30-10:00 Networks".',
        },
        { status: 400 }
      )
    }

    const result = await importBlocks(user.id, timetableBlocks(classes), {
      ...(body.replace ? { replaceCategory: 'class' as const } : {}),
    })

    return NextResponse.json({ ...result, found: classes.length }, { status: 201 })
  }
)
