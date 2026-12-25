'use client'

import { CalendarDays, Flame, Target } from 'lucide-react'
import { useEffect, useState } from 'react'

import { categoryMeta, type Category } from '@/lib/schedule'

type WeeklyActivity = {
    eventId: string
    title: string
    category: Category
    scheduled: number
    done: number
    rate: number
}

type WeeklyDay = {
    date: string
    day: string
    scheduled: number
    done: number
    rate: number
}

type Insights = {
    timezone: string
    weekStart: string
    weekEnd: string
    totals: { scheduled: number; done: number; rate: number }
    days: WeeklyDay[]
    activities: WeeklyActivity[]
    activeDayStreak: number
    streakCapped: boolean
}

type HabitProgress = {
    id: string
    title: string
    category: Category
    targetPerWeek: number
    paused: boolean
    doneThisWeek: number
    streakWeeks: number
    todayStatus: 'done' | 'skipped' | null
}

/** `0.42` -> `42`. */
const pct = (rate: number) => Math.round(rate * 100)

export function Review() {
    const [insights, setInsights] = useState<Insights | null>(null)
    const [habits, setHabits] = useState<HabitProgress[] | null>(null)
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
                const data: { habits: HabitProgress[] } = await res.json()
                if (!cancelled) {
                    setHabits(data.habits)
                }
            } catch {
                if (!cancelled) setHabitError(true)
            }
        })()
        return () => {
            cancelled = true
        }
    }, [])

    const activeHabits = habits?.filter((habit) => !habit.paused) ?? []
    const habitsMet = activeHabits.filter((habit) => habit.doneThisWeek >= habit.targetPerWeek).length

    return (
        <main className="content review-page">
            <section className="review-intro">
                <h2>Weekly review</h2>
                {insights && (
                    <p className="section-kicker">
                        {insights.weekStart} – {insights.weekEnd}
                    </p>
                )}
            </section>

            {!insights && <p className="review-hint">Gathering your numbers…</p>}

            {insights && (
                <>
                    <h3 className="review-section-title">Weekly progress</h3>
                    <section className="review-stats" aria-label="Weekly progress statistics">
                        <div className="review-stat-wide">
                            <span>Activity completion</span>
                            <strong>
                                {insights.totals.scheduled > 0 ? `${pct(insights.totals.rate)}%` : '—'}
                            </strong>
                            <small>
                                {insights.totals.scheduled > 0
                                    ? `${insights.totals.done} of ${insights.totals.scheduled} planned activities completed this week`
                                    : 'No activities scheduled this week'}
                            </small>
                        </div>
                        <div>
                            <span className="review-stat-label">
                                <Flame aria-hidden="true" />
                                Active-day streak
                            </span>
                            <strong>
                                {insights.activeDayStreak}
                                {insights.streakCapped ? '+' : ''} days
                            </strong>
                            <small>Consecutive scheduled days with a completion</small>
                        </div>
                        {activeHabits.length > 0 && (
                            <div>
                                <span>Weekly habit goals met</span>
                                <strong>{habitsMet}/{activeHabits.length}</strong>
                                <small>Weekly targets reached</small>
                            </div>
                        )}
                    </section>

                    <section className="review-card" aria-label="Activities this week">
                        <h3>
                            <CalendarDays /> Activities this week
                        </h3>
                        {insights.activities.length > 0 ? (
                            <div className="insight-list">
                                {insights.activities.map((activity) => (
                                    <div className="insight-row" key={activity.eventId}>
                                        <div className="insight-head">
                                            <span className="insight-title">{activity.title}</span>
                                            <span className="insight-count">
                                                {activity.done}/{activity.scheduled}
                                            </span>
                                        </div>
                                        <div
                                            className="insight-bar"
                                            style={
                                                { '--bar': `var(${categoryMeta[activity.category].color})` } as React.CSSProperties
                                            }
                                        >
                                            <span style={{ width: `${pct(activity.rate)}%` }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="review-hint">No activities scheduled this week.</p>
                        )}
                    </section>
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
                                                {habit.streakWeeks > 0 &&
                                                    ` · ${habit.streakWeeks >= 52 ? '52+' : habit.streakWeeks} wk streak`}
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
