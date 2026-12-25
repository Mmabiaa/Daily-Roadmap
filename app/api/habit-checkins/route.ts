import { NextResponse } from 'next/server'

import { route } from '@/lib/api'
import { HabitCheckInSchema } from '@/lib/models'
import { setHabitCheckIn } from '@/lib/habits'

export const PATCH = route(
  { body: HabitCheckInSchema, invalidBody: 'Invalid habit check-in', failure: 'Failed to save habit check-in' },
  async ({ user, body }) => NextResponse.json(await setHabitCheckIn(user.id, body))
)
