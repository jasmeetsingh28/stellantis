import { NextRequest, NextResponse } from 'next/server'
import { assignTechnicianToTask } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export const dynamic = 'force-dynamic';

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('PUT /api/tasks/[id]/assign called with id:', params.id);

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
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

    const { technicianId } = await request.json()
    console.log('Assigning technician:', technicianId, 'to task:', taskId);

    // Handle unassigned case
    const assignedTechnicianId = technicianId === "unassigned" || !technicianId ? null : parseInt(technicianId)

    const task = await assignTechnicianToTask(taskId, assignedTechnicianId)
    return NextResponse.json({ task })
  } catch (error) {
    console.error('PUT task assign API error:', error)
    
    return NextResponse.json(
      { error: 'Failed to assign task' },
      { status: 500 }
    )
  }
}