import { ObjectId } from 'mongodb'

import { ApiError } from './errors.ts'
import { getDb } from './mongodb.ts'

function withoutFields(
  value: Record<string, unknown>,
  fields: readonly string[]
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !fields.includes(key))
  )
}

export async function exportAccountData(userId: string) {
  if (!ObjectId.isValid(userId)) throw new ApiError(404, 'Account not found')

  const db = await getDb()
  const accountId = new ObjectId(userId)
  const [account, profile, events, completions, progress, habits, habitCheckins] =
    await Promise.all([
      db.collection('users').findOne({ _id: accountId }),
      db.collection('profiles').findOne({ userId }),
      db.collection('events').find({ ownerId: userId }).toArray(),
      db.collection('completions').find({ ownerId: userId }).toArray(),
      db.collection('progress').findOne({ userId }),
      db.collection('habits').find({ ownerId: userId }).toArray(),
      db.collection('habit_checkins').find({ ownerId: userId }).toArray(),
    ])

  if (!account) throw new ApiError(404, 'Account not found')

  return {
    format: 'daily-roadmap-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: {
      username: account.username,
      email: account.email ?? null,
      timezone: account.timezone ?? 'UTC',
      createdAt: account.createdAt ?? null,
    },
    profile: profile ? withoutFields(profile, ['_id', 'userId', 'essentials']) : null,
    scheduleBlocks: events.map((event) => {
      const scheduleBlock = withoutFields(event, ['_id', 'ownerId', 'essential'])
      if (Array.isArray(scheduleBlock.exceptions)) {
        scheduleBlock.exceptions = scheduleBlock.exceptions.map((exception) =>
          exception && typeof exception === 'object' && !Array.isArray(exception)
            ? withoutFields(exception, ['essential'])
            : exception
        )
      }
      return {
        ...scheduleBlock,
        id: String(event._id),
      }
    }),
    completions: completions.map((completion) => ({
      ...withoutFields(completion, ['_id', 'ownerId']),
      eventId: String(completion.eventId),
    })),
    progress: progress ? withoutFields(progress, ['_id', 'userId']) : null,
    habits: habits.map((habit) => ({
      ...withoutFields(habit, ['_id', 'ownerId']),
      id: String(habit._id),
    })),
    habitCheckIns: habitCheckins.map((checkin) => ({
      ...withoutFields(checkin, ['_id', 'ownerId']),
      habitId: String(checkin.habitId),
    })),
  }
}
