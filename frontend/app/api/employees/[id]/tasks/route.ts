import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth'
import { getTasksByTechnician } from '@/lib/db'

export async function GET(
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

    const employeeId = parseInt(params.id)
    if (isNaN(employeeId)) {
      return NextResponse.json(
        { error: 'Invalid employee ID' },
        { status: 400 }
      )
    }

    const tasks = await getTasksByTechnician(employeeId, true) // Include completed tasks
    return NextResponse.json({ tasks })
  } catch (error) {
    console.error('GET employee tasks API error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch employee tasks' },
      { status: 500 }
    )
  }
}