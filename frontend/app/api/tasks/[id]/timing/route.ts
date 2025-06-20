import { NextRequest, NextResponse } from 'next/server'
import { updateTaskTiming, getTaskById } from '@/lib/db'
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
    if (!startTime || !endTime || !duration) {
      return NextResponse.json(
        { error: 'Missing required timing data' },
        { status: 400 }
      )
    }

    const task = await updateTaskTiming(taskId, {
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      duration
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