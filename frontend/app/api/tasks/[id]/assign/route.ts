// /api/tasks/[id]/assign/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { assignTechnicianToTask } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

export async function PUT(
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

    const { technicianId } = await request.json()

    let assignedTechnicianId = null

    // If technicianId is provided and not "unassigned"
    if (technicianId && technicianId !== "unassigned") {
      // Check if it's a technician ID (like "T010") or a numeric ID
      if (typeof technicianId === 'string' && technicianId.startsWith('T')) {
        // Look up technician by userId field
        const technician = await prisma.user.findFirst({
          where: { userId: technicianId }
        })
        
        if (technician) {
          assignedTechnicianId = technician.id
        } else {
          return NextResponse.json(
            { error: 'Technician not found' },
            { status: 404 }
          )
        }
      } else {
        // Assume it's a numeric ID
        assignedTechnicianId = parseInt(technicianId)
      }
    }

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