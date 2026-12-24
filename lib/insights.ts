import { getDb } from './mongodb.ts'
import { DAY_NAMES, type CategoryName, type DayName, type EventDoc } from './models.ts'
import { normalizeEvents, resolveDay } from './resolver.ts'
import { addDays, minutesOf, weekdayOf } from './schedule-time.ts'
import { planFloor, progressSummary, timezoneFor } from './schedule-service.ts'
import { todayIn } from './timezone.ts'

/**
 * What the account keeps, and what slips — read from its own history.
 *
 * Every count here is deterministic arithmetic over rows the app already
 * stores: elapsed event occurrences and the completions against them. No
 * model, no guesswork, and no number that cannot be traced back to a tick the
 * person made themselves.
 */

const EVENTS = 'events'
const COMPLETIONS = 'completions'

/** How much history to walk, once the plan is older than that. */
const INSIGHT_DAYS = 42

/**
 * How many times an event must have come round before its rate means anything.
 * One occurrence is a coin toss, not a habit, so it is never judged.
 */
const MIN_OCCURRENCES = 2

/** How often a block has to be done to count as a strength, and as a slip. */
const STRENGTH_RATE = 0.7
const SLIP_RATE = 0.34

/** How many blocks each side of the review shows. */
const PER_LIST = 4

/** One block's record across the window. */
export type InsightItem = {
  eventId: string
  title: string
  category: CategoryName
  /** Elapsed days it was scheduled on. */
  occurred: number
  /** Of those, how many were ticked. */
  done: number
  /** `done / occurred`, from 0 to 1. */
  rate: number
}

/** How the account did on one weekday, across the window. */
export type WeekdayStat = {
  day: DayName
  /** Block-occurrences that fell on this weekday and have elapsed. */
  scheduled: number
  done: number
  /** `done / scheduled`, from 0 to 1 (`0` when nothing was scheduled). */
  rate: number
}

export type Insights = {
  timezone: string
  today: string
  /** How many days the analysis covers, before the plan's own floor. */
  windowDays: number
  streak: number
  comebacks: number
  /** The window's overall tally — every block occurrence, and the ticks on them. */
  totals: { scheduled: number; done: number; rate: number }
  /** Per weekday, in week order — the days the account usually shows up. */
  weekdays: WeekdayStat[]
  /** Blocks ticked most reliably — what the account keeps. */
  strengths: InsightItem[]
  /** Blocks ticked least — what slips. */
  slips: InsightItem[]
  /** How many blocks carried enough history to be judged. */
  tracked: number
}

export async function getInsights(ownerId: string, now = new Date()): Promise<Insights> {
  const db = await getDb()
  const timezone = await timezoneFor(ownerId)
  const today = todayIn(timezone, now)
  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const currentMinute =
    Number(timeParts.find((part) => part.type === 'hour')?.value ?? 0) * 60 +
    Number(timeParts.find((part) => part.type === 'minute')?.value ?? 0)

  const events: EventDoc[] = normalizeEvents(
    (await db.collection(EVENTS).find({ ownerId }).toArray()) as any
  )

  // Neither this walk nor the streak should reach back before the plan existed,
  // or a weekly event with no start date would look like a month of misses.
  const floor = planFloor(events, timezone)
  let from = addDays(today, -INSIGHT_DAYS)
  if (floor && floor > from) from = floor

  // Record every occurrence on a past day, then add today's blocks only after
  // their scheduled end. Future and in-progress blocks aren't misses.
  const scheduled = new Map<string, { title: string; category: CategoryName; dates: Set<string> }>()
  // The same walk, folded by weekday — how the account does on Mondays, and so on.
  const byWeekday = new Map<DayName, { scheduled: number; done: number }>(
    DAY_NAMES.map((day) => [day, { scheduled: 0, done: 0 }])
  )
  const addOccurrences = (date: string, elapsedOnly: boolean) => {
    for (const block of resolveDay(events, date)) {
      if (elapsedOnly) {
        const start = minutesOf(block.start)
        const end = minutesOf(block.end)
        const endOfOccurrence = end < start ? end + 1440 : end
        if (endOfOccurrence > currentMinute) continue
      }

      byWeekday.get(weekdayOf(date))!.scheduled += 1
      const entry = scheduled.get(block.eventId)
      if (entry) entry.dates.add(date)
      else
        scheduled.set(block.eventId, {
          title: block.title,
          category: block.category,
          dates: new Set([date]),
        })
    }
  }
  for (let date = from; date < today; date = addDays(date, 1)) {
    addOccurrences(date, false)
  }
  addOccurrences(today, true)

  const rows = await db
    .collection(COMPLETIONS)
    .find({ ownerId, date: { $gte: from, $lt: addDays(today, 1) } })
    .toArray()

  const doneByEvent = new Map<string, number>()
  for (const row of rows) {
    const id = String(row.eventId)
    const date = String(row.date)
    const entry = scheduled.get(id)
    // A completion counts only when the event actually occurred on that date.
    if (!entry?.dates.has(date)) continue
    doneByEvent.set(id, (doneByEvent.get(id) ?? 0) + 1)
    byWeekday.get(weekdayOf(date))!.done += 1
  }

  const items: InsightItem[] = []
  for (const [eventId, entry] of scheduled) {
    const occurred = entry.dates.size
    if (occurred < MIN_OCCURRENCES) continue
    // A completion can only be counted for a day the event came round.
    const done = Math.min(doneByEvent.get(eventId) ?? 0, occurred)
    items.push({
      eventId,
      title: entry.title,
      category: entry.category,
      occurred,
      done,
      rate: done / occurred,
    })
  }

  const { streak, comebacks } = await progressSummary(ownerId, timezone, today, events)

  const strengths = items
    .filter((item) => item.rate >= STRENGTH_RATE)
    .sort((a, b) => b.rate - a.rate || b.done - a.done)
    .slice(0, PER_LIST)
  const slips = items
    .filter((item) => item.rate <= SLIP_RATE)
    .sort((a, b) => a.rate - b.rate || b.occurred - a.occurred)
    .slice(0, PER_LIST)

  // The window in one line: everything that came round, and the ticks on it.
  // Blocks too rare to be judged still count here — the tally is about the
  // week, not about the ranking.
  const weekdays: WeekdayStat[] = DAY_NAMES.map((day) => {
    const stat = byWeekday.get(day)!
    return {
      day,
      scheduled: stat.scheduled,
      done: stat.done,
      rate: stat.scheduled > 0 ? stat.done / stat.scheduled : 0,
    }
  })
  const totalsScheduled = weekdays.reduce((n, day) => n + day.scheduled, 0)
  const totalsDone = weekdays.reduce((n, day) => n + day.done, 0)

  return {
    timezone,
    today,
    windowDays: INSIGHT_DAYS,
    streak,
    comebacks,
    totals: {
      scheduled: totalsScheduled,
      done: totalsDone,
      rate: totalsScheduled > 0 ? totalsDone / totalsScheduled : 0,
    },
    weekdays,
    strengths,
    slips,
    tracked: items.length,
  }
}
