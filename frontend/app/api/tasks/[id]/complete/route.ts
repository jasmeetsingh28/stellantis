import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getAuthUser(request)
    
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const taskId = parseInt(params.id)

    // Get the task and verify it belongs to the technician
    const task = await db.task.findUnique({
      where: { id: taskId },
      include: {
        jobCard: {
          include: {
            tasks: {
              where: {
                technicianId: user.id,
                isCompleted: false
              },
              orderBy: {
                createdAt: 'asc'
              }
            }
          }
        }
      }
    })

    if (!task) {
      return NextResponse.json(
        { error: 'Task not found' },
        { status: 404 }
      )
    }

    if (task.technicianId !== user.id) {
      return NextResponse.json(
        { error: 'Not authorized to complete this task' },
        { status: 403 }
      )
    }

    // Check if this is the first task in the FIFO queue
    const firstTask = task.jobCard.tasks[0]
    if (!firstTask || firstTask.id !== taskId) {
      return NextResponse.json(
        { error: 'Can only complete the first task in queue' },
        { status: 400 }
      )
    }

    // Mark task as completed
    const completedTask = await db.task.update({
      where: { id: taskId },
      data: {
        isCompleted: true
      },
      include: {
        technician: {
          select: {
            id: true,
            name: true,
            username: true
          }
        },
        jobCard: true
      }
    })

    return NextResponse.json({ task: completedTask })
  } catch (error) {
    console.error('Complete task error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}