import { NextResponse } from 'next/server'

import { route } from '@/lib/api'
import { HabitInputSchema } from '@/lib/models'
import { listHabits, createHabit } from '@/lib/habits'

export const GET = route({ failure: 'Failed to fetch habits' }, async ({ request, user }) => {
  const date = new URL(request.url).searchParams.get('date') ?? undefined
  return NextResponse.json(await listHabits(user.id, date))
})

export const POST = route(
  { body: HabitInputSchema, invalidBody: 'Invalid habit', failure: 'Failed to create habit' },
  async ({ user, body }) => NextResponse.json(await createHabit(user.id, body), { status: 201 })
)
