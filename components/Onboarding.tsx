'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { ArrowLeft, ArrowRight, Check, Paperclip, Sparkles } from 'lucide-react'
import type { MustDo, Persona } from '@/lib/models'
import {
    GOAL_PRESETS,
    MUST_DO_MAX,
    MUST_DO_MIN,
    MUST_DO_OPTIONS,
    PERSONA_OPTIONS,
} from '@/lib/preferences'
import { haptic } from '@/lib/utils'

type Initial = {
    wake: string
    sleep: string
    persona: Persona
    goals: string[]
}

/** A picked file, held as base64 so it can ride along in the JSON body. */
type Upload = { name: string; mimeType: string; data: string }

/**
 * The step titles, in order — four at most.
 *
 * The classes step only makes sense for a student, so it is dropped for
 * everyone else. The wake-and-sleep frame and the kind-of-day choice share the
 * first step, and "Goals" and "Minimum day" share one too: a Minimum day is
 * just the goals you refuse to drop on a hard day.
 */
function stepsFor(persona: Persona): string[] {
    return persona === 'student'
        ? ['Your day', 'Your classes', 'Goals & Minimum', 'Your week']
        : ['Your day', 'Goals & Minimum', 'Your week']
}

/**
 * The one-minute setup: four small steps that end with a drafted week.
 *
 * The answers — and the class timetable, for a student — go up in a single
 * `POST /api/onboarding`, which writes the profile and drafts the first week
 * around those classes. One request, so the draft can see the timetable it is
 * built around; a failed read never costs the person their finished setup.
 */
export function Onboarding({ initial }: { initial: Initial }) {
    const [step, setStep] = useState(0)
    const [wake, setWake] = useState(initial.wake)
    const [sleep, setSleep] = useState(initial.sleep)
    const [persona, setPersona] = useState<Persona>(initial.persona)
    const [goals, setGoals] = useState<string[]>(initial.goals)
    const [table, setTable] = useState('')
    const [upload, setUpload] = useState<Upload | null>(null)
    const [essentials, setEssentials] = useState<MustDo[]>([])
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)

    const steps = stepsFor(persona)
    // Changing the persona can shorten the list under our feet; keep in range.
    const at = Math.min(step, steps.length - 1)

    const sameTimes = wake === sleep
    const picks = essentials.length
    const stepReady =
        steps[at] === 'Your day' ? !sameTimes
            : steps[at] === 'Goals & Minimum' ? picks >= MUST_DO_MIN && picks <= MUST_DO_MAX
                : true

    const toggleGoal = (goal: string) =>
        setGoals((list) => (list.includes(goal) ? list.filter((g) => g !== goal) : [...list, goal]))

    const toggleEssentials = (id: MustDo) =>
        setEssentials((list) =>
            list.includes(id)
                ? list.filter((x) => x !== id)
                : list.length < MUST_DO_MAX
                    ? [...list, id]
                    : list
        )

    /** Read a picked file into base64 so it can be analysed on the server. */
    const pickFile = (file: File | undefined) => {
        if (!file) return
        const reader = new FileReader()
        reader.onload = () => {
            const result = String(reader.result)
            const comma = result.indexOf(',')
            setUpload({
                name: file.name,
                mimeType: file.type || 'application/octet-stream',
                data: comma >= 0 ? result.slice(comma + 1) : result,
            })
            haptic(6)
        }
        reader.readAsDataURL(file)
    }

    const next = () => {
        haptic(5)
        setError('')
        setStep((s) => Math.min(s + 1, steps.length - 1))
    }

    const back = () => {
        haptic(4)
        setError('')
        setStep((s) => Math.max(s - 1, 0))
    }

    const finish = async () => {
        if (busy) return
        setBusy(true)
        setError('')
        haptic(8)

        try {
            const res = await fetch('/api/onboarding', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // The class timetable rides along, so the week is drafted around it.
                body: JSON.stringify({
                    wake,
                    sleep,
                    persona,
                    goals,
                    essentials,
                    ...(table.trim() ? { text: table } : {}),
                    ...(upload ? { file: upload } : {}),
                }),
            })
            if (!res.ok) {
                const data = await res.json().catch(() => ({}))
                setError(data.error || 'We could not set up your plan')
                setBusy(false)
                return
            }

            window.location.replace('/')
        } catch {
            setError('Something went wrong. Try again.')
            setBusy(false)
        }
    }

    return (
        <main className="onboard-page">
            <section className="onboard-card">
                <header className="onboard-head">
                    <div className="onboard-head-copy">
                        <p className="section-kicker">Set up in a minute</p>
                        <h1>{steps[at]}</h1>
                    </div>
                    <div className="onboard-logo">
                        <Image
                            src="https://i.pinimg.com/1200x/f8/98/bf/f898bfb34a80f0784e1417c86a096e13.jpg"
                            alt=""
                            width={44}
                            height={44}
                            priority
                        />
                    </div>
                </header>

                <ol className="onboard-steps" aria-label="Setup progress">
                    {steps.map((label, i) => (
                        <li
                            key={label}
                            className={i === at ? 'current' : i < at ? 'done' : ''}
                            aria-current={i === at ? 'step' : undefined}
                        />
                    ))}
                </ol>

                <div className="onboard-body">
                    {steps[at] === 'Your day' && (
                        <div className="onboard-step">
                            <p className="onboard-lead">
                                Your wake and sleep times are the frame the rest of the day is
                                built around.
                            </p>
                            <div className="time-row">
                                <label className="ob-field">
                                    <span>I wake up at</span>
                                    <input
                                        type="time"
                                        value={wake}
                                        onChange={(e) => setWake(e.target.value)}
                                    />
                                </label>
                                <label className="ob-field">
                                    <span>I go to sleep at</span>
                                    <input
                                        type="time"
                                        value={sleep}
                                        onChange={(e) => setSleep(e.target.value)}
                                    />
                                </label>
                            </div>
                            {sameTimes && (
                                <p className="onboard-error" role="alert">
                                    Wake and sleep need to be different times.
                                </p>
                            )}

                            <p className="onboard-lead ob-lead-spaced">
                                And what kind of day is it? This only shapes the plan we draft —
                                you can change it any time.
                            </p>
                            <div className="choice-list" role="radiogroup" aria-label="What kind of day">
                                {PERSONA_OPTIONS.map((option) => (
                                    <button
                                        key={option.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={persona === option.id}
                                        className={`choice compact ${persona === option.id ? 'selected' : ''}`}
                                        onClick={() => {
                                            haptic(4)
                                            setPersona(option.id)
                                        }}
                                    >
                                        <span className="choice-text">
                                            <strong>{option.label}</strong>
                                            <span>{option.blurb}</span>
                                        </span>
                                        {persona === option.id && <Check aria-hidden="true" />}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {steps[at] === 'Your classes' && (
                        <div className="onboard-step">
                            <p className="onboard-lead">
                                Add your timetable and we&apos;ll build your week around it — or
                                skip and add it later from Settings.
                            </p>
                            <label className="ob-field">
                                <span>Paste your timetable</span>
                                <textarea
                                    value={table}
                                    onChange={(e) => setTable(e.target.value)}
                                    rows={6}
                                    spellCheck={false}
                                    placeholder={'One line per class, for example:\nMon, Wed 08:30-10:00 Data Communication\nTue 13:00-15:00 Networks'}
                                />
                            </label>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*,.pdf,.txt,.csv"
                                hidden
                                onChange={(e) => pickFile(e.target.files?.[0])}
                            />
                            <button
                                type="button"
                                className="ob-upload"
                                onClick={() => fileRef.current?.click()}
                            >
                                <Paperclip aria-hidden="true" />
                                {upload ? upload.name : 'Or upload a photo or PDF — we read it for you'}
                            </button>
                            <p className="ob-hint">
                                Days and a time range on each line is all we need. Nothing to
                                add? Leave it blank and tap Continue.
                            </p>
                        </div>
                    )}

                    {steps[at] === 'Goals & Minimum' && (
                        <div className="onboard-step">
                            <p className="onboard-lead">
                                What do you want more of? Pick any.
                            </p>
                            <div className="chip-row" role="group" aria-label="Your goals">
                                {GOAL_PRESETS.map((goal) => (
                                    <button
                                        key={goal}
                                        type="button"
                                        aria-pressed={goals.includes(goal)}
                                        className={`chip ${goals.includes(goal) ? 'selected' : ''}`}
                                        onClick={() => {
                                            haptic(4)
                                            toggleGoal(goal)
                                        }}
                                    >
                                        {goal}
                                    </button>
                                ))}
                            </div>

                            <p className="onboard-lead ob-lead-spaced">
                                On a hard day these are the only things that count — your Minimum
                                day. Pick {MUST_DO_MIN} to {MUST_DO_MAX}.
                            </p>
                            <div className="choice-list">
                                {MUST_DO_OPTIONS.map((option) => (
                                    <button
                                        key={option.id}
                                        type="button"
                                        aria-pressed={essentials.includes(option.id)}
                                        className={`choice compact ${essentials.includes(option.id) ? 'selected' : ''}`}
                                        onClick={() => {
                                            haptic(4)
                                            toggleEssentials(option.id)
                                        }}
                                    >
                                        <span className="choice-text">
                                            <strong>{option.label}</strong>
                                            <span>{option.hint}</span>
                                        </span>
                                        {essentials.includes(option.id) && <Check aria-hidden="true" />}
                                    </button>
                                ))}
                            </div>
                            <p className="ob-hint">{picks} of {MUST_DO_MAX} picked</p>
                        </div>
                    )}

                    {steps[at] === 'Your week' && (
                        <div className="onboard-step">
                            <div className="onboard-done">
                                <Sparkles aria-hidden="true" />
                                <p>Your week is ready — and everything in it can be changed.</p>
                            </div>
                            <dl className="summary-list">
                                <div>
                                    <dt>Awake</dt>
                                    <dd>{wake} – {sleep}</dd>
                                </div>
                                <div>
                                    <dt>Kind of day</dt>
                                    <dd>{PERSONA_OPTIONS.find((p) => p.id === persona)?.label}</dd>
                                </div>
                                {persona === 'student' && (
                                    <div>
                                        <dt>Classes</dt>
                                        <dd>
                                            {table.trim() || upload ? 'Added with your setup' : 'None yet'}
                                        </dd>
                                    </div>
                                )}
                                <div>
                                    <dt>Goals</dt>
                                    <dd>{goals.length ? goals.join(', ') : 'None picked'}</dd>
                                </div>
                                <div>
                                    <dt>Minimum day</dt>
                                    <dd>
                                        {essentials
                                            .map((id) => MUST_DO_OPTIONS.find((o) => o.id === id)?.label)
                                            .join(' · ')}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    )}
                </div>

                {error && (
                    <p className="onboard-error" role="alert">
                        {error}
                    </p>
                )}

                <div className="onboard-actions">
                    {at > 0 && (
                        <button type="button" className="onboard-back" onClick={back} disabled={busy}>
                            <ArrowLeft aria-hidden="true" />
                            Back
                        </button>
                    )}
                    {at < steps.length - 1 ? (
                        <button
                            type="button"
                            className="onboard-next"
                            onClick={next}
                            disabled={!stepReady}
                        >
                            Continue
                            <ArrowRight aria-hidden="true" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="onboard-next"
                            onClick={finish}
                            disabled={busy}
                        >
                            {busy && <span className="signin-spinner" aria-hidden="true" />}
                            {busy ? 'Building your week…' : 'Start my plan'}
                        </button>
                    )}
                </div>
            </section>
        </main>
    )
}
