import { test } from 'node:test'
import assert from 'node:assert/strict'

import { blocksFromJson } from './ai.ts'
import { ApiError } from './errors.ts'

/** One block in the shape the model is asked for, so a test states only its change. */
const block = (over: Record<string, unknown> = {}) => ({
  title: 'Deep study',
  category: 'study',
  days: ['Mon'],
  start: '09:00',
  end: '10:00',
  essential: false,
  ...over,
})

const reply = (blocks: unknown[]) => JSON.stringify({ blocks })

test('a usable reply becomes flexible weekly blocks', () => {
  const blocks = blocksFromJson(reply([block({ essential: true, days: ['Mon', 'Wed'] })]))
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].kind, 'flexible')
  assert.equal(blocks[0].category, 'study')
  assert.equal(blocks[0].essential, true)
  assert.deepEqual(blocks[0].repeat, { type: 'weekly', days: ['Mon', 'Wed'] })
})

test('a row missing a time, a day, a title or a known category is dropped', () => {
  const blocks = blocksFromJson(
    reply([
      block(), // kept
      block({ start: '25:00' }), // not a real clock time
      block({ start: '09:00', end: '09:00' }), // no length
      block({ days: [] }), // no weekday
      block({ days: ['Funday'] }), // unknown weekday
      block({ title: '   ' }), // no title
      block({ category: 'class' }), // classes are imported, never invented
      block({ category: 'nonsense' }), // unknown category
    ])
  )
  assert.equal(blocks.length, 1)
})

test('an unreadable reply is a 502', () => {
  assert.throws(
    () => blocksFromJson('not json at all'),
    (error: unknown) => error instanceof ApiError && error.status === 502
  )
})

test('a reply that names no blocks is empty, not an error', () => {
  assert.deepEqual(blocksFromJson('{}'), [])
  assert.deepEqual(blocksFromJson(reply([])), [])
})

test('a runaway reply is capped', () => {
  const many = Array.from({ length: 60 }, (_, index) => block({ title: `Block ${index}` }))
  assert.equal(blocksFromJson(reply(many)).length, 40)
})
