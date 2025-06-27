import { NextRequest, NextResponse } from 'next/server'
import { updateJobCardTasks } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getAuthUser(request)
    console.log(user?.role)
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

    const { selectedTasks } = await request.json()
    
    if (!Array.isArray(selectedTasks)) {
      return NextResponse.json(
        { error: 'Selected tasks must be an array' },
        { status: 400 }
      )
    }
    console.log("selected tasks are : " + selectedTasks)
    const jobCard = await updateJobCardTasks(jobCardId, selectedTasks)
    
    return NextResponse.json({ jobCard })
  } catch (error) {
    console.error('PUT job card tasks API error:', error)
    
    return NextResponse.json(
      { error: 'Failed to update job card tasks' },
      { status: 500 }
    )
  }
}