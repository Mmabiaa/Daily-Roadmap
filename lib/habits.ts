import { ObjectId, type ClientSession } from 'mongodb'

import { ApiError } from './errors.ts'
import {
  type HabitCheckIn,
  type HabitDoc,
  type HabitInput,
  type HabitUpdate,
} from './models.ts'
import getClientPromise, { ensureIndexes, getDb, supportsTransactions } from './mongodb.ts'
import { addDays, isDate, weekStartOf } from './schedule-time.ts'
import { todayIn } from './timezone.ts'
import { timezoneFor } from './schedule-service.ts'

const HABITS = 'habits'
const CHECKINS = 'habit_checkins'

export const MAX_HABITS = 50
const STREAK_HISTORY_WEEKS = 52
type StoredHabit = Omit<HabitDoc, '_id'> & { _id: ObjectId }

export type HabitSummary = {
  id: string
  title: string
  category: HabitDoc['category']
  targetPerWeek: number
  paused: boolean
  doneThisWeek: number
  streakWeeks: number
  todayStatus: 'done' | 'skipped' | null
}

let warnedNoTransactions = false

async function withTransaction(work: (session?: ClientSession) => Promise<void>) {
  if (!(await supportsTransactions())) {
    if (!warnedNoTransactions) {
      warnedNoTransactions = true
      console.warn('MongoDB is not a replica set: deleting a habit and its check-ins is not atomic.')
    }
    await work()
    return
  }

  const client = await getClientPromise()
  const session = client.startSession()
  try {
    await session.withTransaction(() => work(session))
  } finally {
    await session.endSession()
  }
}

function habitFilter(ownerId: string, id: string) {
  if (!ObjectId.isValid(id)) throw new ApiError(404, 'Habit not found')
  return { _id: new ObjectId(id), ownerId }
}

function serializeHabit(habit: StoredHabit): HabitDoc & { _id: string } {
  return { ...habit, _id: String(habit._id ?? '') }
}

export async function listHabits(ownerId: string, date?: string): Promise<{
  date: string
  weekStart: string
  habits: HabitSummary[]
}> {
  const timezone = await timezoneFor(ownerId)
  const anchor = date ?? todayIn(timezone)
  if (!isDate(anchor)) throw new ApiError(400, 'Use a real YYYY-MM-DD date')

  const weekStart = weekStartOf(anchor)
  const historyStart = addDays(weekStart, -STREAK_HISTORY_WEEKS * 7)
  const db = await getDb()
  const [habits, checkins] = await Promise.all([
    db.collection<StoredHabit>(HABITS).find({ ownerId }).sort({ createdAt: 1 }).toArray(),
    db
      .collection(CHECKINS)
      .find({ ownerId, date: { $gte: historyStart, $lte: anchor } })
      .toArray(),
  ])

  const doneByHabitWeek = new Map<string, number>()
  const statusByHabit = new Map<string, 'done' | 'skipped'>()
  for (const checkin of checkins) {
    const id = String(checkin.habitId)
    if (checkin.status === 'done') {
      const key = `${id}:${weekStartOf(String(checkin.date))}`
      doneByHabitWeek.set(key, (doneByHabitWeek.get(key) ?? 0) + 1)
    }
    if (checkin.date === anchor) {
      statusByHabit.set(id, checkin.status)
    }
  }

  return {
    date: anchor,
    weekStart,
    habits: habits.map((habit) => {
      const id = String(habit._id ?? '')
      const currentWeekDone = doneByHabitWeek.get(`${id}:${weekStart}`) ?? 0
      let streakWeek =
        currentWeekDone >= habit.targetPerWeek ? weekStart : addDays(weekStart, -7)
      let streakWeeks = 0
      for (let i = 0; i < STREAK_HISTORY_WEEKS && streakWeek >= historyStart; i += 1) {
        if ((doneByHabitWeek.get(`${id}:${streakWeek}`) ?? 0) < habit.targetPerWeek) break
        streakWeeks += 1
        streakWeek = addDays(streakWeek, -7)
      }
      return {
        id,
        title: habit.title,
        category: habit.category,
        targetPerWeek: habit.targetPerWeek,
        paused: habit.paused,
        doneThisWeek: currentWeekDone,
        streakWeeks,
        todayStatus: statusByHabit.get(id) ?? null,
      }
    }),
  }
}

export async function createHabit(ownerId: string, input: HabitInput): Promise<HabitDoc & { _id: string }> {
  const db = await getDb()
  await ensureIndexes()
  if (await db.collection(HABITS).countDocuments({ ownerId }) >= MAX_HABITS) {
    throw new ApiError(400, `You can keep at most ${MAX_HABITS} habits`)
  }

  const now = new Date()
  const habit: Omit<HabitDoc, '_id'> = {
    ownerId,
    title: input.title,
    category: input.category,
    targetPerWeek: input.targetPerWeek,
    paused: false,
    createdAt: now,
    updatedAt: now,
  }
  const { insertedId } = await db.collection<Omit<HabitDoc, '_id'>>(HABITS).insertOne(habit)
  return serializeHabit({ ...habit, _id: insertedId })
}

export async function updateHabit(
  ownerId: string,
  id: string,
  patch: HabitUpdate
): Promise<HabitDoc & { _id: string }> {
  const db = await getDb()
  const filter = habitFilter(ownerId, id)
  const result = await db.collection<StoredHabit>(HABITS).updateOne(
    filter,
    { $set: { ...patch, updatedAt: new Date() } }
  )
  if (!result.matchedCount) throw new ApiError(404, 'Habit not found')

  const habit = await db.collection<StoredHabit>(HABITS).findOne(filter)
  if (!habit) throw new ApiError(404, 'Habit not found')
  return serializeHabit(habit)
}

export async function setHabitCheckIn(ownerId: string, input: HabitCheckIn): Promise<{
  habitId: string
  date: string
  status: 'done' | 'skipped' | null
}> {
  const db = await getDb()
  const filter = habitFilter(ownerId, input.habitId)
  const habit = await db.collection<StoredHabit>(HABITS).findOne(filter)
  if (!habit) throw new ApiError(404, 'Habit not found')
  if (habit.paused && input.status !== 'clear') {
    throw new ApiError(409, 'Resume this habit before checking it in')
  }

  const timezone = await timezoneFor(ownerId)
  if (input.date > todayIn(timezone)) {
    throw new ApiError(400, 'A habit cannot be checked in for a future date')
  }

  const checkinFilter = { ownerId, habitId: input.habitId, date: input.date }
  if (input.status === 'clear') {
    await db.collection(CHECKINS).deleteOne(checkinFilter)
    return { habitId: input.habitId, date: input.date, status: null }
  }

  await db.collection(CHECKINS).updateOne(
    checkinFilter,
    { $set: { status: input.status, updatedAt: new Date() } },
    { upsert: true }
  )
  return { habitId: input.habitId, date: input.date, status: input.status }
}

export async function deleteHabit(ownerId: string, id: string): Promise<{ deleted: true }> {
  const db = await getDb()
  const filter = habitFilter(ownerId, id)
  if (!(await db.collection<StoredHabit>(HABITS).findOne(filter))) {
    throw new ApiError(404, 'Habit not found')
  }

  await withTransaction(async (session) => {
    await db.collection(CHECKINS).deleteMany({ ownerId, habitId: id }, { session })
    await db.collection<StoredHabit>(HABITS).deleteOne(filter, { session })
  })
  return { deleted: true }
}
