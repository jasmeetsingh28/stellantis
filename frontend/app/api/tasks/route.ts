import { NextRequest, NextResponse } from 'next/server'
import { getTasksByTechnician, getAllTasks, getTaskByTaskId } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request)

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const technicianId = searchParams.get('technicianId')
    const includeCompleted = searchParams.get('includeCompleted') === 'true'
    const forTimesheet = searchParams.get('forTimesheet') === 'true'

    let tasks

    if (user.role === 'Technician') {
      // Technicians can only see their own tasks
      tasks = await getTasksByTechnician(user.id, includeCompleted)
    } else if (technicianId) {
      // Managers can filter by technician
      tasks = await getTasksByTechnician(parseInt(technicianId), includeCompleted)
    } else {
      // All tasks for managers
      tasks = await getAllTasks(includeCompleted, forTimesheet)
    }

    return NextResponse.json({ tasks })
  } catch (error) {
    console.error('Get tasks error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}