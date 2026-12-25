'use client'

import type { BlockView, DayBlock } from '@/lib/resolver'
import { BlockRow } from './BlockRow'
import { Ring } from './Ring'
import { HabitTracker } from './HabitTracker'

type EnergyLevel = 'low' | 'okay' | 'high'

type Props = {
    date: string
    blocks: BlockView[]
    completion: number
    /** The block happening now, the next to start, and minutes until now ends. */
    current: DayBlock | null
    next: DayBlock | null
    minutesLeft: number | null
    onToggle: (i: number) => void
    onEdit: (block: BlockView) => void
    /** Today's energy check-in, if it has been answered. */
    energyToday: EnergyLevel | null
    onEnergy: (level: EnergyLevel) => void
    habitRefreshToken: number
    /** Consecutive low days, ending today — two or more asks for a gentle day. */
    lowRun: number
    /** false during SSR + first client render — hides time-sensitive text */
    mounted?: boolean
}

/**
 * Today is a focus view, not a full timeline.
 *
 * A long list invites scrolling and guilt; the one thing that matters is what
 * is happening now and the next two things to do, with a plain tally of what is
 * done and what is not. The full list lives on the Week tab.
 */
export function TodayView({
    date, blocks, completion, current, next, minutesLeft, onToggle, onEdit,
    habitRefreshToken,
    lowRun,
    mounted = true,
}: Props) {
    const doneCount = blocks.filter((b) => b.done).length
    const remaining = blocks.length - doneCount
    const allDone = blocks.length > 0 && remaining === 0

    // Where the focus window starts: the block happening now, else the next one
    // still to do. Ticked rows stay in the window so a mis-tap can be undone.
    const startIndex = (() => {
        if (blocks.length === 0) return -1
        if (current) {
            const at = blocks.findIndex((b) => b.eventId === current.eventId)
            if (at >= 0) return at
        }
        const pending = blocks.findIndex((b) => !b.done)
        return pending >= 0 ? pending : 0
    })()
    const focus = startIndex >= 0 ? blocks.slice(startIndex, startIndex + 3) : []

    return (
        <main className="content">
            {/* One shared card: background image → progress ring → live "Now" strip */}
            <section className="today-hero" aria-label="Today's progress">
                <div className="today-hero-head">
                    <div className="today-hero-copy">
                        <h2>{allDone ? 'Day complete.' : 'One block at a time.'}</h2>
                        <p className="today-progress">
                            {allDone
                                ? `All ${blocks.length} blocks checked off`
                                : `${doneCount} of ${blocks.length} done · ${remaining} to go`}
                        </p>
                    </div>
                    <div className="today-ring">
                        <Ring value={completion} />
                    </div>
                </div>

                {/* Only render the time-sensitive strip after hydration to avoid mismatch */}
                {mounted && current && (
                    <div className="now-strip" suppressHydrationWarning>
                        <div className="live-dot" aria-hidden="true" />
                        <div className="now-strip-body">
                            <span className="now-strip-label">Happening now</span>
                            <strong className="now-strip-title">{current.title}</strong>
                            <span className="now-strip-next">
                                {next
                                    ? `Next: ${next.title}`
                                    : 'This is the last block of the day'}
                            </span>
                        </div>
                        {minutesLeft !== null && minutesLeft > 0 && (
                            <div className="now-strip-time">
                                <strong>{minutesLeft}</strong>
                                <span>min left</span>
                            </div>
                        )}
                    </div>
                )}
            </section>

            {/* A plain tally: what is done, what is not, and the share of the day. */}
            <section className="today-stats" aria-label="Today's tally">
                <div className="today-stat">
                    <strong>{doneCount}</strong>
                    <span>Done</span>
                </div>
                <div className="today-stat">
                    <strong>{remaining}</strong>
                    <span>To go</span>
                </div>
                <div className="today-stat">
                    <strong>{Math.round(completion * 100)}%</strong>
                    <span>Complete</span>
                </div>
            </section>

            {lowRun >= 2 && (
                <p className="wellbeing-note gentle">
                    <span>Two low days in a row. Take it gently today; rest is part of the plan.</span>
                </p>
            )}

            <h3 className="focus-head">
                {allDone ? 'All done for today' : current ? 'Happening now & next' : 'Up next'}
            </h3>

            {focus.length === 0 ? (
                <div className="empty-state">
                    <p>{allDone ? 'Nothing left to check off.' : 'No blocks to show.'}</p>
                    <p className="empty-hint">
                        {allDone ? 'Enjoy the rest of your evening.' : 'Nothing is scheduled for this day yet.'}
                    </p>
                </div>
            ) : (
                <div className="timeline">
                    {focus.map((block) => {
                        const i = blocks.indexOf(block)
                        return (
                            <BlockRow
                                key={block.eventId}
                                block={block}
                                done={block.done}
                                onToggle={() => onToggle(i)}
                                onEdit={() => onEdit(block)}
                                isNow={current?.eventId === block.eventId}
                            />
                        )
                    })}
                </div>
            )}

            <HabitTracker date={date} refreshToken={habitRefreshToken} />
        </main>
    )
}
