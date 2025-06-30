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

    // Validate duration is a positive number
    const durationNumber = Number(duration)
    if (isNaN(durationNumber) || durationNumber <= 0) {
      return NextResponse.json(
        { error: 'Duration must be a positive number' },
        { status: 400 }
      )
    }

    // Convert string dates to Date objects
    const startDate = new Date(startTime)
    const endDate = new Date(endTime)

    // Validate dates
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return NextResponse.json(
        { error: 'Invalid date format' },
        { status: 400 }
      )
    }

    const task = await updateTaskTiming(taskId, {
      startTime: startDate,
      endTime: endDate,
      duration: durationNumber // Store as number (in minutes)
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