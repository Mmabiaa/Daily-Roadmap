import { NextResponse } from 'next/server'

import { route } from '@/lib/api'
import { getInsights } from '@/lib/insights'

/**
 * Weekly activity progress for the signed-in account.
 *
 * Read-only and computed on demand: it resolves each scheduled occurrence in
 * the current Monday-Sunday week and counts matching completion ticks.
 */
export const GET = route({ failure: 'Failed to read your review' }, async ({ user }) =>
  NextResponse.json(await getInsights(user.id))
)
