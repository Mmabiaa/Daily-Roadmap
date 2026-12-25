import { NextResponse } from 'next/server'

import { route } from '@/lib/api'
import { exportAccountData } from '@/lib/account-export'

export const GET = route(
  { failure: 'Failed to export your data' },
  async ({ user }) => {
    const data = await exportAccountData(user.id)
    const date = new Date().toISOString().slice(0, 10)
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename="daily-roadmap-${date}.json"`,
      },
    })
  }
)
