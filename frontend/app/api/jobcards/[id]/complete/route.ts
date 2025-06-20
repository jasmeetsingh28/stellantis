import { NextRequest, NextResponse } from 'next/server'
import { completeJobCard } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'edge' // Optional

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      )
    }

    const jobCardId = parseInt(params.id)
    if (isNaN(jobCardId)) {
      return NextResponse.json(
        { error: 'Invalid job card ID' },
        { status: 400 }
      )
    }

    const jobCard = await completeJobCard(jobCardId)
    return NextResponse.json(jobCard)
  } catch (error) {
    console.error('PATCH complete job card API error:', error)
    return NextResponse.json(
      { error: 'Failed to complete job card' },
      { status: 500 }
    )
  }
}