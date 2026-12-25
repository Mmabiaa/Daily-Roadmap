'use client'

import { CalendarDays, Target, ThumbsUp, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

import { categoryMeta, type Category, type Day } from '@/lib/schedule'

/** One block's record, as `GET /api/insights` counts it. */
type Insight = {
    eventId: string
    title: string
    category: Category
    occurred: number
    done: number
    rate: number
}

/** How the account did on one weekday across the window. */
type WeekdayStat = {
    day: Day
    scheduled: number
    done: number
    rate: number
}

type Insights = {
    timezone: string
    today: string
    windowDays: number
    /** The window's overall tally — every block occurrence, and the ticks on it. */
    totals: { scheduled: number; done: number; rate: number }
    weekdays: WeekdayStat[]
    strengths: Insight[]
    slips: Insight[]
    tracked: number
}

type HabitProgress = {
    id: string
    title: string
    category: Category
    targetPerWeek: number
    paused: boolean
    doneThisWeek: number
    todayStatus: 'done' | 'skipped' | null
}

/** A weekday needs this many occurrences before it is worth calling a habit. */
const JUDGEABLE = 2

/** `0.42` → `42`. */
const pct = (rate: number) => Math.round(rate * 100)

const dayNames: Record<Day, string> = {
    Mon: 'Mondays',
    Tue: 'Tuesdays',
    Wed: 'Wednesdays',
    Thu: 'Thursdays',
    Fri: 'Fridays',
    Sat: 'Saturdays',
    Sun: 'Sundays',
}

export function Review() {
    // What the account's own history says. Loaded once, and only read — every
    // figure below is counted from the ticks the person made themselves.
    const [insights, setInsights] = useState<Insights | null>(null)
    const [habits, setHabits] = useState<HabitProgress[] | null>(null)
    const [habitWeekStart, setHabitWeekStart] = useState('')
    const [habitError, setHabitError] = useState(false)

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            try {
                const res = await fetch('/api/insights', { cache: 'no-store' })
                if (!res.ok) return
                const data: Insights = await res.json()
                if (!cancelled) setInsights(data)
            } catch {
                /* offline — the page simply has nothing to show yet */
            }
        })()
        return () => {
            cancelled = true
        }
    }, [])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            try {
                const res = await fetch('/api/habits', { cache: 'no-store' })
                if (!res.ok) throw new Error('Could not fetch habits')
                const data: { habits: HabitProgress[]; weekStart: string } = await res.json()
                if (!cancelled) {
                    setHabits(data.habits)
                    setHabitWeekStart(data.weekStart)
                }
            } catch {
                if (!cancelled) setHabitError(true)
            }
        })()
        return () => {
            cancelled = true
        }
    }, [])

    // The days worth talking about: enough history to mean something, and the
    // best / weakest of them. One day alone is not a pattern, so it stays quiet.
    const judged = (insights?.weekdays ?? []).filter((day) => day.scheduled >= JUDGEABLE)
    const best = judged.length > 1 ? judged.reduce((a, b) => (b.rate > a.rate ? b : a)) : null
    const worst = judged.length > 1 ? judged.reduce((a, b) => (b.rate < a.rate ? b : a)) : null

    /** One block, with how often it was kept as a bar in its own colour. */
    const rows = (items: Insight[]) => (
        <div className="insight-list">
            {items.map((item) => (
                <div className="insight-row" key={item.eventId}>
                    <div className="insight-head">
                        <span className="insight-title">{item.title}</span>
                        <span className="insight-count">
                            {item.done}/{item.occurred}
                        </span>
                    </div>
                    <div
                        className="insight-bar"
                        style={
                            { '--bar': `var(${categoryMeta[item.category].color})` } as React.CSSProperties
                        }
                    >
                        <span style={{ width: `${pct(item.rate)}%` }} />
                    </div>
                </div>
            ))}
        </div>
    )

    // Nothing has come round yet — a fresh plan has no history to show.
    const early = insights && insights.totals.scheduled === 0
    const activeHabits = habits?.filter((habit) => !habit.paused) ?? []

    return (
        <main className="content review-page">
            <section className="review-intro">
                <p className="section-kicker">
                    {new Intl.DateTimeFormat('en', {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                    }).format(new Date())}
                </p>
                <h2>Your progress, counted.</h2>
            </section>

            {!insights && <p className="review-hint">Gathering your numbers…</p>}

            {insights && early && (
                <p className="review-hint">
                    Schedule stats appear after blocks have come around. Habit goals are reviewed separately.
                </p>
            )}

            {insights && !early && (
                <>
                    <h3 className="review-section-title">Schedule block progress</h3>
                    <section className="review-stats" aria-label="Completion statistics">
                        <div className="review-stat-wide">
                            <span>Completion rate</span>
                            <strong>{pct(insights.totals.rate)}%</strong>
                            <small>
                                {insights.totals.done} of {insights.totals.scheduled} blocks kept
                            </small>
                        </div>
                        {best && (
                            <div>
                                <span>Strongest day</span>
                                <strong>{dayNames[best.day]}</strong>
                            </div>
                        )}
                        {best && worst && worst.rate < best.rate && (
                            <div>
                                <span>Toughest day</span>
                                <strong>{dayNames[worst.day]}</strong>
                            </div>
                        )}
                    </section>

                    <section className="review-card">
                        <h3>
                            <CalendarDays /> Your week, day by day
                        </h3>
                        <div className="weekday-list">
                            {insights.weekdays.map((day) => (
                                <div className="weekday-row" key={day.day}>
                                    <span className="weekday-name">{day.day}</span>
                                    <div className="weekday-bar">
                                        <span style={{ width: `${pct(day.rate)}%` }} />
                                    </div>
                                    <span className="weekday-count">
                                        {day.scheduled > 0
                                            ? `${day.done}/${day.scheduled}`
                                            : '—'}
                                    </span>
                                </div>
                            ))}
                        </div>
                        <p className="review-foot">
                            Last {insights.windowDays} days · {insights.tracked}{' '}
                            {insights.tracked === 1 ? 'block' : 'blocks'} tracked
                        </p>
                    </section>

                    {insights.strengths.length > 0 && (
                        <section className="review-card">
                            <h3>
                                <ThumbsUp /> What you keep
                            </h3>
                            {rows(insights.strengths)}
                        </section>
                    )}

                    {insights.slips.length > 0 && (
                        <section className="review-card">
                            <h3>
                                <TriangleAlert /> What slips
                            </h3>
                            {rows(insights.slips)}
                        </section>
                    )}
                </>
            )}

            {habits !== null && (
                <section className="review-card" aria-label="Weekly habit progress">
                    <h3>
                        <Target /> Habit goals this week
                    </h3>
                    {activeHabits.length > 0 ? (
                        <div className="insight-list">
                            {activeHabits.map((habit) => {
                                const rate = Math.min(habit.doneThisWeek / habit.targetPerWeek, 1)
                                return (
                                    <div className="insight-row" key={habit.id}>
                                        <div className="insight-head">
                                            <span className="insight-title">{habit.title}</span>
                                            <span className="insight-count">
                                                {habit.doneThisWeek}/{habit.targetPerWeek}
                                            </span>
                                        </div>
                                        <div
                                            className="insight-bar"
                                            style={
                                                { '--bar': `var(${categoryMeta[habit.category].color})` } as React.CSSProperties
                                            }
                                        >
                                            <span style={{ width: `${pct(rate)}%` }} />
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        <p className="review-hint">No active habit goals to review this week.</p>
                    )}
                    <p className="review-foot">
                        Week of {habitWeekStart} · weekly targets are separate from schedule statistics
                    </p>
                </section>
            )}
            {habitError && (
                <p className="review-hint" role="status">
                    Habit progress could not load.
                </p>
            )}
        </main>
    )
}
