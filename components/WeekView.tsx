'use client'

import { Day, days } from '@/lib/schedule'
import type { BlockView } from '@/lib/resolver'
import { BlockRow } from './BlockRow'

type Props = {
    blocks: BlockView[]
    selectedDay: Day
    setSelectedDay: (d: Day) => void
    headline: string
    classHours: number | null
    studyHours: number | null
    onToggle: (i: number) => void
    onEdit: (block: BlockView) => void
}

export function WeekView({
    blocks,
    selectedDay, setSelectedDay, headline, classHours, studyHours,
    onToggle, onEdit,
}: Props) {
    return (
        <main className="content">
            <div className="day-tabs" role="tablist" aria-label="Days of the week">
                {days.map((d) => (
                    <button
                        key={d}
                        role="tab"
                        aria-selected={d === selectedDay}
                        onClick={() => setSelectedDay(d)}
                        className={d === selectedDay ? 'selected' : ''}
                    >
                        <span>{d.slice(0, 1)}</span>
                        <small>{d}</small>
                    </button>
                ))}
            </div>

            {(classHours !== null || studyHours !== null) && (
                <div className="week-summary">
                    {classHours !== null && (
                        <div>
                            <span>Class hours</span>
                            <strong>{classHours}h</strong>
                        </div>
                    )}
                    {studyHours !== null && (
                        <div>
                            <span>Study hours</span>
                            <strong>{studyHours}h</strong>
                        </div>
                    )}
                </div>
            )}

            <section className="week-heading">
                <div>
                    <p className="section-kicker">{selectedDay}</p>
                    <h2 key={selectedDay} className="title-anim">{headline}</h2>
                </div>
            </section>

            {blocks.length === 0 ? (
                <div className="empty-state">
                    <p>No blocks to show.</p>
                    <p className="empty-hint">
                        Nothing is scheduled for {selectedDay} yet. Tap the + button to add one.
                    </p>
                </div>
            ) : (
                <div className="timeline" key={selectedDay}>
                    {blocks.map((block) => {
                        const i = blocks.indexOf(block)
                        return (
                            <BlockRow
                                key={block.eventId}
                                block={block}
                                done={block.done}
                                onToggle={() => onToggle(i)}
                                onEdit={() => onEdit(block)}
                                isNow={false}
                            />
                        )
                    })}
                </div>
            )}
        </main>
    )
}
