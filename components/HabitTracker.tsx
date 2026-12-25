'use client'

import { useCallback, useEffect, useState } from 'react'
import { categoryMeta, type Category } from '@/lib/schedule'

type Habit = {
    id: string
    title: string
    category: Category
    targetPerWeek: number
    paused: boolean
    doneThisWeek: number
    todayStatus: 'done' | 'skipped' | null
}

type HabitListResponse = {
    habits: Habit[]
    weekStart: string
    error?: string
}

export function HabitTracker({
    date,
    refreshToken,
}: {
    date: string
    refreshToken: number
}) {
    const [habits, setHabits] = useState<Habit[]>([])
    const [weekStart, setWeekStart] = useState('')
    const [loading, setLoading] = useState(true)
    const [busyId, setBusyId] = useState('')
    const [error, setError] = useState('')

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const response = await fetch(`/api/habits?date=${encodeURIComponent(date)}`, {
                cache: 'no-store',
            })
            const data: HabitListResponse = await response.json()
            if (!response.ok) throw new Error(data.error || 'Could not load habits')
            setHabits(data.habits)
            setWeekStart(data.weekStart)
            setError('')
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not load habits')
        } finally {
            setLoading(false)
        }
    }, [date])

    useEffect(() => {
        void load()
    }, [load, refreshToken])

    const uncheckedCount = habits.filter(
        (habit) => !habit.paused && habit.todayStatus === null
    ).length

    const checkIn = async (habit: Habit, status: 'done' | 'skipped') => {
        if (busyId) return
        setBusyId(habit.id)
        setError('')
        try {
            const response = await fetch('/api/habit-checkins', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    date,
                    habitId: habit.id,
                    status: habit.todayStatus === status ? 'clear' : status,
                }),
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Could not save habit')
            await load()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not save habit')
        } finally {
            setBusyId('')
        }
    }

    const togglePause = async (habit: Habit) => {
        if (busyId) return
        setBusyId(habit.id)
        setError('')
        try {
            const response = await fetch(`/api/habits/${habit.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paused: !habit.paused }),
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Could not update habit')
            await load()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not update habit')
        } finally {
            setBusyId('')
        }
    }

    const remove = async (habit: Habit) => {
        if (busyId || !window.confirm(`Delete “${habit.title}” and its check-in history?`)) return
        setBusyId(habit.id)
        setError('')
        try {
            const response = await fetch(`/api/habits/${habit.id}`, { method: 'DELETE' })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Could not delete habit')
            await load()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not delete habit')
        } finally {
            setBusyId('')
        }
    }

    return (
        <section className="habit-panel" aria-label="Flexible habits">
            <header className="habit-panel-head">
                <div>
                    <h3>Habits</h3>
                    <p>Weekly goals, checked in separately from your schedule.</p>
                </div>
            </header>

            {!loading && uncheckedCount > 0 && (
                <p className="habit-reminder" role="status">
                    Check in on {uncheckedCount} {uncheckedCount === 1 ? 'habit' : 'habits'} today.
                </p>
            )}

            {loading ? (
                <p className="habit-empty">Loading habits…</p>
            ) : habits.length === 0 ? (
                <p className="habit-empty">No habits yet. Add one from the creation flow.</p>
            ) : (
                <div className="habit-list">
                    {habits.map((habit) => (
                        <article className="habit-row" key={habit.id}>
                            <div className="habit-copy">
                                <strong>{habit.title}</strong>
                                <span>
                                    {habit.paused
                                        ? 'Paused'
                                        : `${habit.doneThisWeek}/${habit.targetPerWeek} this week · ${categoryMeta[habit.category].label}`}
                                </span>
                            </div>
                            <div className="habit-actions">
                                {habit.paused ? (
                                    <button
                                        type="button"
                                        onClick={() => void togglePause(habit)}
                                        disabled={busyId === habit.id}
                                    >
                                        Resume
                                    </button>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            className={habit.todayStatus === 'done' ? 'selected' : ''}
                                            aria-pressed={habit.todayStatus === 'done'}
                                            onClick={() => void checkIn(habit, 'done')}
                                            disabled={busyId === habit.id}
                                        >
                                            Done
                                        </button>
                                        <button
                                            type="button"
                                            className={habit.todayStatus === 'skipped' ? 'selected' : ''}
                                            aria-pressed={habit.todayStatus === 'skipped'}
                                            onClick={() => void checkIn(habit, 'skipped')}
                                            disabled={busyId === habit.id}
                                        >
                                            Skip
                                        </button>
                                        <button
                                            type="button"
                                            className="habit-quiet-action"
                                            onClick={() => void togglePause(habit)}
                                            disabled={busyId === habit.id}
                                        >
                                            Pause
                                        </button>
                                    </>
                                )}
                                <button
                                    type="button"
                                    className="habit-quiet-action"
                                    aria-label={`Delete ${habit.title}`}
                                    onClick={() => void remove(habit)}
                                    disabled={busyId === habit.id}
                                >
                                    Delete
                                </button>
                            </div>
                        </article>
                    ))}
                </div>
            )}
            {weekStart && !loading && (
                <p className="habit-week-label">Week of {weekStart}</p>
            )}
            {error && <p className="habit-error" role="alert">{error}</p>}
        </section>
    )
}
