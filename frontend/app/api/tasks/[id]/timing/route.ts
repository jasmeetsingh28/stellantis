// /api/tasks/[id]/timing/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { updateTaskTiming } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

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

    const taskId = parseInt(params.id)
    if (isNaN(taskId)) {
      return NextResponse.json(
        { error: 'Invalid task ID' },
        { status: 400 }
      )
    }

    const { startTime, endTime, duration } = await request.json()

    // Validate required data
    if (!startTime || !endTime || duration === undefined) {
      return NextResponse.json(
        { error: 'Missing required timing data' },
        { status: 400 }
      )
    }

    // Convert string dates to Date objects if needed
    const startDate = new Date(startTime)
    const endDate = new Date(endTime)

    const task = await updateTaskTiming(taskId, {
      startTime: startDate,
      endTime: endDate,
      duration: Number(duration)
    })

    return NextResponse.json({ task })
  } catch (error) {
    console.error('Update task timing error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update task timing' },
      { status: 500 }
    )
  }
}