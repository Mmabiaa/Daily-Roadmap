import { getDb } from './mongodb.ts'
import { type CategoryName, type DayName, type EventDoc } from './models.ts'
import { normalizeEvents, resolveDay } from './resolver.ts'
import { addDays, minutesOf, weekdayOf, weekStartOf } from './schedule-time.ts'
import { planFloor, timezoneFor } from './schedule-service.ts'
import { todayIn } from './timezone.ts'
import { profileFor } from './profile.ts'
import { blocksForPersona } from './preferences.ts'

const EVENTS = 'events'
const COMPLETIONS = 'completions'
const STREAK_WINDOW_DAYS = 42

export type WeeklyActivity = {
  eventId: string
  title: string
  category: CategoryName
  scheduled: number
  done: number
  rate: number
}

export type WeeklyDay = {
  date: string
  day: DayName
  scheduled: number
  done: number
  rate: number
}

export type Insights = {
  timezone: string
  weekStart: string
  weekEnd: string
  totals: { scheduled: number; done: number; rate: number }
  days: WeeklyDay[]
  activities: WeeklyActivity[]
  activeDayStreak: number
  streakCapped: boolean
}

export async function getInsights(ownerId: string, now = new Date()): Promise<Insights> {
  const db = await getDb()
  const [timezone, profile] = await Promise.all([timezoneFor(ownerId), profileFor(ownerId)])
  const today = todayIn(timezone, now)
  const weekStart = weekStartOf(today)
  const weekEnd = addDays(weekStart, 6)
  const streakStart = addDays(today, -STREAK_WINDOW_DAYS + 1)
  const rangeStart = streakStart < weekStart ? streakStart : weekStart
  const dates: string[] = []
  for (let date = rangeStart; date <= weekEnd; date = addDays(date, 1)) dates.push(date)
  const weekDates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const weekDateSet = new Set(weekDates)
  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const currentMinute =
    Number(timeParts.find((part) => part.type === 'hour')?.value ?? 0) * 60 +
    Number(timeParts.find((part) => part.type === 'minute')?.value ?? 0)

  const allEvents: EventDoc[] = normalizeEvents(
    (await db.collection(EVENTS).find({ ownerId }).toArray()) as any
  )
  const events = blocksForPersona(allEvents, profile.persona)
  const floor = planFloor(events, timezone)
  const dayStats = new Map<string, Omit<WeeklyDay, 'rate'>>()
  const occurrencesByDate = new Map<string, Set<string>>()
  const activities = new Map<
    string,
    { title: string; category: CategoryName; dates: Set<string>; doneDates: Set<string> }
  >()

  for (const date of dates) {
    const day: Omit<WeeklyDay, 'rate'> = {
      date,
      day: weekdayOf(date),
      scheduled: 0,
      done: 0,
    }
    dayStats.set(date, day)

    const occurrenceIds = new Set<string>()
    occurrencesByDate.set(date, occurrenceIds)
    for (const block of resolveDay(events, date)) {
      occurrenceIds.add(block.eventId)
      day.scheduled += 1
      if (!weekDateSet.has(date)) continue

      const activity = activities.get(block.eventId)
      if (activity) {
        activity.dates.add(date)
      } else {
        activities.set(block.eventId, {
          title: block.title,
          category: block.category,
          dates: new Set([date]),
          doneDates: new Set(),
        })
      }
    }
  }

  const rows = await db
    .collection(COMPLETIONS)
    .find({ ownerId, date: { $gte: rangeStart, $lte: weekEnd } })
    .toArray()

  const countedCompletions = new Set<string>()
  for (const row of rows) {
    const eventId = String(row.eventId)
    const date = String(row.date)
    const key = `${eventId}:${date}`
    if (!occurrencesByDate.get(date)?.has(eventId) || countedCompletions.has(key)) continue

    countedCompletions.add(key)
    dayStats.get(date)!.done += 1
    if (weekDateSet.has(date)) activities.get(eventId)!.doneDates.add(date)
  }

  const days: WeeklyDay[] = weekDates.map((date) => {
    const day = dayStats.get(date)!
    return {
      ...day,
      rate: day.scheduled > 0 ? day.done / day.scheduled : 0,
    }
  })
  const activityStats: WeeklyActivity[] = [...activities].map(([eventId, activity]) => {
    const scheduled = activity.dates.size
    const done = activity.doneDates.size
    return {
      eventId,
      title: activity.title,
      category: activity.category,
      scheduled,
      done,
      rate: scheduled > 0 ? done / scheduled : 0,
    }
  })
  const totals = days.reduce(
    (result, day) => ({
      scheduled: result.scheduled + day.scheduled,
      done: result.done + day.done,
    }),
    { scheduled: 0, done: 0 }
  )
  const todayHasUnelapsedBlocks = resolveDay(events, today).some((block) => {
    const start = minutesOf(block.start)
    const end = minutesOf(block.end)
    const endOfOccurrence = end < start ? end + 1440 : end
    return endOfOccurrence > currentMinute
  })
  let activeDayStreak = 0
  for (let date = today; date >= streakStart; date = addDays(date, -1)) {
    if (floor && date < floor) break
    const daily = dayStats.get(date)
    if (!daily || daily.scheduled === 0) continue
    if (daily.done > 0) {
      activeDayStreak += 1
      continue
    }
    if (date === today && todayHasUnelapsedBlocks) continue
    break
  }

  return {
    timezone,
    weekStart,
    weekEnd,
    totals: {
      ...totals,
      rate: totals.scheduled > 0 ? totals.done / totals.scheduled : 0,
    },
    days,
    activities: activityStats,
    activeDayStreak,
    streakCapped:
      activeDayStreak === STREAK_WINDOW_DAYS && (!floor || floor < streakStart),
  }
}
