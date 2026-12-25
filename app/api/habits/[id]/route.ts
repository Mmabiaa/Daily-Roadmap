import { NextResponse } from 'next/server'

import { route } from '@/lib/api'
import { HabitUpdateSchema } from '@/lib/models'
import { deleteHabit, updateHabit } from '@/lib/habits'

export const PATCH = route(
  { body: HabitUpdateSchema, invalidBody: 'Invalid habit update', failure: 'Failed to update habit' },
  async ({ user, params, body }) =>
    NextResponse.json(await updateHabit(user.id, String(params.id), body))
)

export const DELETE = route(
  { failure: 'Failed to delete habit' },
  async ({ user, params }) =>
    NextResponse.json(await deleteHabit(user.id, String(params.id)))
)
