'use client'

import { useState, useEffect, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { categoryMeta, Category, Day, days } from '@/lib/schedule'
import type { Kind, Repeat } from '@/lib/models'
import { haptic } from '@/lib/utils'

/** The event behind a block, as the form needs it: what it says, and how it repeats. */
export type EditTarget = {
  id: string
  /** The date the block was opened from — the point a series edit splits at. */
  date: string
  title: string
  category: Category
  kind: Kind
  start: string
  end: string
  note?: string
  repeat: Repeat
  startDate?: string
  endDate?: string
}

type CreationType = Kind | 'habit'

interface EventFormModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (kind: 'event' | 'habit') => void
  /** The event being edited, or nothing for a new one. */
  event?: EditTarget | null
  /** The weekday a new event starts on. */
  defaultDay?: Day
  /** The date a new event starts on, used as the one-off date. */
  defaultDate?: string
}

const categories: Category[] = ['class', 'study', 'project', 'body', 'eat', 'people', 'rest', 'chores', 'sleep']

/** What the form holds while it is open, whichever shape it opened in. */
type Draft = {
  title: string
  category: Category
  kind: Kind
  start: string
  end: string
  mode: 'weekly' | 'once'
  days: Day[]
  date: string
  endDate: string
  note: string
}

type HabitDraft = {
  title: string
  category: Category
  targetPerWeek: number
}

const emptyDraft = (day: Day, date: string): Draft => ({
  title: '',
  category: 'study',
  kind: 'fixed',
  start: '',
  end: '',
  mode: 'weekly',
  days: [day],
  date,
  endDate: '',
  note: '',
})

const emptyHabitDraft = (): HabitDraft => ({
  title: '',
  category: 'body',
  targetPerWeek: 3,
})

const draftOf = (event: EditTarget): Draft => ({
  title: event.title,
  category: event.category,
  kind: event.kind,
  start: event.start,
  end: event.end,
  mode: event.repeat.type,
  days: event.repeat.type === 'weekly' ? ([...event.repeat.days] as Day[]) : [],
  date: event.repeat.type === 'once' ? event.repeat.date : event.date,
  endDate: event.endDate ?? '',
  note: event.note ?? '',
})

/** The request body both create and edit send. */
const bodyOf = (draft: Draft) => ({
  title: draft.title.trim(),
  category: draft.category,
  kind: draft.kind,
  start: draft.start,
  end: draft.end,
  repeat:
    draft.mode === 'once'
      ? { type: 'once' as const, date: draft.date }
      : { type: 'weekly' as const, days: draft.days },
  // A one-off is dated by its own `repeat.date`, so it carries no window.
  ...(draft.mode === 'weekly' && draft.endDate ? { endDate: draft.endDate } : {}),
  ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
})

/** The first thing wrong with the draft, or `null`. The server re-checks all of it. */
function problemWith(draft: Draft): string | null {
  if (!draft.title.trim()) return 'Give the block a title.'
  if (!draft.start || !draft.end) return 'Set a start and an end time.'
  if (draft.start === draft.end) return 'The end time must differ from the start time.'
  if (draft.mode === 'weekly' && draft.days.length === 0) return 'Pick at least one weekday.'
  if (draft.mode === 'once' && !draft.date) return 'Pick a date for the one-off.'
  return null
}

function detailsProblemWith(
  title: string,
  start: string,
  end: string,
  type: CreationType
): string | null {
  if (!title.trim()) return type === 'habit' ? 'Give the habit a name.' : 'Give the block a title.'
  if (type === 'habit') return null
  if (!start || !end) return 'Set a start and an end time.'
  if (start === end) return 'The end time must differ from the start time.'
  return null
}

async function messageFrom(res: Response): Promise<string> {
  try {
    const data = await res.json()
    return typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`
  } catch {
    return `Request failed (${res.status})`
  }
}

export default function EventFormModal({
  isOpen,
  onClose,
  onSave,
  event,
  defaultDay = 'Mon',
  defaultDate = '',
}: EventFormModalProps) {
  const [draft, setDraft] = useState<Draft>(emptyDraft(defaultDay, defaultDate))
  const [habitDraft, setHabitDraft] = useState<HabitDraft>(emptyHabitDraft)
  const [creationType, setCreationType] = useState<CreationType | null>(null)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Reset the form each time it opens so a previous edit never leaks into a new event.
  useEffect(() => {
    if (!isOpen) return
    setError('')
    setLoading(false)
    setStep(1)
    setCreationType(event ? event.kind : null)
    setDraft(event ? draftOf(event) : emptyDraft(defaultDay, defaultDate))
    setHabitDraft(emptyHabitDraft())
  }, [isOpen, event, defaultDay, defaultDate])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  const toggleDay = (day: Day) =>
    setDraft((current) => ({
      ...current,
      days: current.days.includes(day)
        ? current.days.filter((d) => d !== day)
        : [...current.days, day],
    }))

  const submit = async (scope: 'this' | 'future' = 'future') => {
    const problem = problemWith(draft)
    if (problem) {
      setError(problem)
      return
    }

    setError('')
    setLoading(true)
    try {
      // An edit always names the date it was opened from: it is the split point
      // for a series, and replacing a one-off needs a date too.
      const body = event ? { ...bodyOf(draft), scope, date: event.date } : bodyOf(draft)
      const res = await fetch(event ? `/api/events/${event.id}` : '/api/events', {
        method: event ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(await messageFrom(res))

      onSave('event')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the event')
    } finally {
      setLoading(false)
    }
  }

  const advance = () => {
    setError('')
    if (step === 1) {
      if (!creationType) {
        setError('Choose what you want to add.')
        return
      }
      setStep(2)
      return
    }
    if (step === 2) {
      if (!creationType) {
        setError('Choose what you want to add.')
        setStep(1)
        return
      }
      const problem = detailsProblemWith(
        creationType === 'habit' ? habitDraft.title : draft.title,
        draft.start,
        draft.end,
        creationType
      )
      if (problem) {
        setError(problem)
        return
      }
      setStep(3)
    }
  }

  const goBack = () => {
    setError('')
    setStep((current) => (current === 3 ? 2 : 1))
  }

  const createHabit = async () => {
    if (!habitDraft.title.trim()) {
      setError('Give the habit a name.')
      return
    }

    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: habitDraft.title,
          category: habitDraft.category,
          targetPerWeek: habitDraft.targetPerWeek,
        }),
      })
      if (!res.ok) throw new Error(await messageFrom(res))

      onSave('habit')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the habit')
    } finally {
      setLoading(false)
    }
  }

  const finishCreation = (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault()
    if (step < 3) {
      advance()
      return
    }
    if (creationType === 'habit') {
      void createHabit()
    } else if (creationType) {
      void submit()
    } else {
      setError('Choose what you want to add.')
      setStep(1)
    }
  }

  const remove = async (scope?: 'this' | 'future') => {
    if (!event) return
    if (scope === 'future' && !confirm('Remove every future day of this event?')) return

    setError('')
    setLoading(true)
    try {
      const query = scope ? `?scope=${scope}&date=${event.date}` : ''
      const res = await fetch(`/api/events/${event.id}${query}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(await messageFrom(res))

      onSave('event')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the event')
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  // A stored series is edited day-by-day or from today on; a one-off has one form.
  const repeats = draft.mode === 'weekly'

  return (
    <div className="event-backdrop" role="presentation" onClick={onClose}>
      <div
        className="event-modal"
        role="dialog"
        aria-modal="true"
        aria-label={event ? 'Edit event' : 'Add to your plan'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="event-modal-head">
          <h2>{event ? 'Edit event' : 'Add to your plan'}</h2>
          <button
            type="button"
            className="event-close"
            aria-label="Close"
            onClick={() => {
              haptic(5)
              onClose()
            }}
          >
            <X aria-hidden="true" />
          </button>
        </div>

        {!event && (
          <form className="event-wizard" onSubmit={finishCreation}>
            {step === 1 && (
              <section className="event-step-card">
                <header className="event-step-head">
                  <span>Step 1 of 3</span>
                  <h3>What are you adding?</h3>
                </header>
                <div className="event-type-grid">
                  {([
                    ['fixed', 'Fixed event', 'A commitment at a set time.'],
                    ['flexible', 'Flexible event', 'A timed block you can move.'],
                    ['habit', 'Habit', 'A weekly goal checked in separately from the schedule.'],
                  ] as const).map(([type, title, description]) => (
                    <button
                      key={type}
                      type="button"
                      className={`event-type-card ${creationType === type ? 'selected' : ''}`}
                      aria-pressed={creationType === type}
                      onClick={() => {
                        setCreationType(type)
                        setError('')
                        if (type !== 'habit') set('kind', type)
                      }}
                    >
                      <strong>{title}</strong>
                      <small>{description}</small>
                    </button>
                  ))}
                </div>
                {error && <p className="event-error" role="alert">{error}</p>}
                <div className="event-actions">
                  <button type="button" className="event-save" onClick={advance}>
                    Continue
                  </button>
                </div>
              </section>
            )}

            {step === 2 && creationType && (
              <section className="event-step-card">
                <header className="event-step-head">
                  <span>Step 2 of 3</span>
                  <h3>Details</h3>
                </header>
                <div className="event-field">
                  <label htmlFor="create-title">{creationType === 'habit' ? 'Habit' : 'Title'}</label>
                  <input
                    id="create-title"
                    type="text"
                    value={creationType === 'habit' ? habitDraft.title : draft.title}
                    onChange={(e) =>
                      creationType === 'habit'
                        ? setHabitDraft((current) => ({ ...current, title: e.target.value }))
                        : set('title', e.target.value)
                    }
                    maxLength={120}
                    placeholder={creationType === 'habit' ? 'e.g. Go for a walk' : 'e.g. Study session'}
                    required
                  />
                </div>
                <div className="event-field">
                  <label htmlFor="create-category">Category</label>
                  <select
                    id="create-category"
                    value={creationType === 'habit' ? habitDraft.category : draft.category}
                    onChange={(e) =>
                      creationType === 'habit'
                        ? setHabitDraft((current) => ({
                            ...current,
                            category: e.target.value as Category,
                          }))
                        : set('category', e.target.value as Category)
                    }
                    required
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {categoryMeta[category].label}
                      </option>
                    ))}
                  </select>
                </div>
                {creationType === 'habit' ? (
                  <p className="event-create-hint">
                    Habits are weekly goals, not timed events. Choose a flexible event if it needs a time on your schedule.
                  </p>
                ) : (
                  <div className="event-row">
                    <div className="event-field">
                      <label htmlFor="create-start">Start time</label>
                      <input
                        id="create-start"
                        type="time"
                        value={draft.start}
                        onChange={(e) => set('start', e.target.value)}
                        required
                      />
                    </div>
                    <div className="event-field">
                      <label htmlFor="create-end">End time</label>
                      <input
                        id="create-end"
                        type="time"
                        value={draft.end}
                        onChange={(e) => set('end', e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}
                {error && <p className="event-error" role="alert">{error}</p>}
                <div className="event-actions">
                  <button type="button" className="event-back" onClick={goBack}>
                    Back
                  </button>
                  <button type="button" className="event-save" onClick={advance}>
                    Continue
                  </button>
                </div>
              </section>
            )}

            {step === 3 && creationType && (
              <section className="event-step-card">
                <header className="event-step-head">
                  <span>Step 3 of 3</span>
                  <h3>{creationType === 'habit' ? 'Weekly target' : 'Repeat'}</h3>
                </header>
                {creationType === 'habit' ? (
                  <div className="event-field">
                    <label htmlFor="habit-target">How many times per week?</label>
                    <select
                      id="habit-target"
                      value={habitDraft.targetPerWeek}
                      onChange={(e) =>
                        setHabitDraft((current) => ({
                          ...current,
                          targetPerWeek: Number(e.target.value),
                        }))
                      }
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((target) => (
                        <option key={target} value={target}>
                          {target} {target === 1 ? 'time' : 'times'}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div className="event-field">
                      <span>Repeats</span>
                      <div className="mode-toggle" role="group" aria-label="How the event repeats">
                        <button
                          type="button"
                          aria-pressed={draft.mode === 'weekly'}
                          onClick={() => set('mode', 'weekly')}
                        >
                          Every week
                        </button>
                        <button
                          type="button"
                          aria-pressed={draft.mode === 'once'}
                          onClick={() => set('mode', 'once')}
                        >
                          Once
                        </button>
                      </div>
                    </div>
                    {draft.mode === 'weekly' ? (
                      <>
                        <div className="event-field">
                          <span>On these days</span>
                          <div className="day-tabs" role="group" aria-label="Days the event repeats on">
                            {days.map((day) => (
                              <button
                                key={day}
                                type="button"
                                aria-pressed={draft.days.includes(day)}
                                onClick={() => toggleDay(day)}
                                className={draft.days.includes(day) ? 'selected' : ''}
                              >
                                <span>{day.slice(0, 1)}</span>
                                <small>{day}</small>
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="event-field">
                          <label htmlFor="create-end-date">Repeat until (optional)</label>
                          <input
                            id="create-end-date"
                            type="date"
                            value={draft.endDate}
                            onChange={(e) => set('endDate', e.target.value)}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="event-field">
                        <label htmlFor="create-date">Date</label>
                        <input
                          id="create-date"
                          type="date"
                          value={draft.date}
                          onChange={(e) => set('date', e.target.value)}
                          required
                        />
                      </div>
                    )}
                  </>
                )}
                {error && <p className="event-error" role="alert">{error}</p>}
                <div className="event-actions">
                  <button type="button" className="event-back" onClick={goBack}>
                    Back
                  </button>
                  <button type="submit" className="event-save" disabled={loading}>
                    {loading
                      ? 'Saving…'
                      : creationType === 'habit'
                        ? 'Add habit'
                        : 'Add event'}
                  </button>
                </div>
              </section>
            )}
          </form>
        )}

        {event && (
        <form
          className="event-form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="event-field">
            <label htmlFor="event-title">Title</label>
            <input
              id="event-title"
              type="text"
              value={draft.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Study session"
              required
            />
          </div>

          <div className={event ? 'event-row' : undefined}>
            <div className="event-field">
              <label htmlFor="event-category">Category</label>
              <select
                id="event-category"
                value={draft.category}
                onChange={(e) => set('category', e.target.value as Category)}
                required
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {event && (
              <div className="event-field">
                <label htmlFor="event-kind">Type</label>
                <select
                  id="event-kind"
                  value={draft.kind}
                  onChange={(e) => set('kind', e.target.value as Kind)}
                  required
                >
                  <option value="fixed">Fixed — set time</option>
                  <option value="flexible">Flexible — can move</option>
                </select>
              </div>
            )}
          </div>

          <div className="event-row">
            <div className="event-field">
              <label htmlFor="event-start">Start time</label>
              <input
                id="event-start"
                type="time"
                value={draft.start}
                onChange={(e) => set('start', e.target.value)}
                required
              />
            </div>

            <div className="event-field">
              <label htmlFor="event-end">End time</label>
              <input
                id="event-end"
                type="time"
                value={draft.end}
                onChange={(e) => set('end', e.target.value)}
                required
              />
            </div>
          </div>

          {repeats ? (
            <>
              <div className="event-field">
                <span>On these days</span>
                <div className="day-tabs" role="group" aria-label="Days the event repeats on">
                  {days.map((day) => (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={draft.days.includes(day)}
                      onClick={() => toggleDay(day)}
                      className={draft.days.includes(day) ? 'selected' : ''}
                    >
                      <span>{day.slice(0, 1)}</span>
                      <small>{day}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="event-field">
                <label htmlFor="event-end-date">Repeats until (optional)</label>
                <input
                  id="event-end-date"
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => set('endDate', e.target.value)}
                />
              </div>
            </>
          ) : (
            <div className="event-field">
              <label htmlFor="event-date">Date</label>
              <input
                id="event-date"
                type="date"
                value={draft.date}
                onChange={(e) => set('date', e.target.value)}
                required
              />
            </div>
          )}

          {error && <p className="event-error">{error}</p>}

          {event ? (
            <>
              <div className="event-actions">
                {repeats ? (
                  <>
                    <button type="button" className="event-save" disabled={loading} onClick={() => submit('this')}>
                      Save this day
                    </button>
                    <button type="button" className="event-save" disabled={loading} onClick={() => submit('future')}>
                      Save future days
                    </button>
                  </>
                ) : (
                  <button type="button" className="event-save" disabled={loading} onClick={() => submit()}>
                    {loading ? 'Saving...' : 'Save changes'}
                  </button>
                )}
              </div>

              <div className="event-actions">
                {repeats ? (
                  <>
                    <button type="button" className="event-delete" disabled={loading} onClick={() => remove('this')}>
                      Remove this day
                    </button>
                    <button type="button" className="event-delete" disabled={loading} onClick={() => remove('future')}>
                      Remove future days
                    </button>
                  </>
                ) : (
                  <button type="button" className="event-delete" disabled={loading} onClick={() => remove()}>
                    Delete
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="event-actions">
              <button type="submit" className="event-save" disabled={loading}>
                {loading ? 'Adding...' : 'Add event'}
              </button>
            </div>
          )}
        </form>
        )}
      </div>
    </div>
  )
}
