import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const runtime = 'edge' // Optional: If you want to use edge runtime

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('GET /api/employees/[id] called with id:', params.id);

    // Dynamic imports to avoid build-time issues
    const { getAuthUser } = await import('@/lib/auth')
    const { getEmployeeByIdDetailed } = await import('@/lib/db')

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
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

    const employee = await getEmployeeByIdDetailed(employeeId)
    return NextResponse.json({ employee })
  } catch (error) {
    console.error('GET employee API error:', error)
    
    if (error instanceof Error && error.message === 'Employee not found') {
      return NextResponse.json(
        { error: 'Employee not found' },
        { status: 404 }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to fetch employee' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('PUT /api/employees/[id] called with id:', params.id);

    // Dynamic imports to avoid build-time issues
    const { getAuthUser } = await import('@/lib/auth')
    const { updateEmployee } = await import('@/lib/db')

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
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

    const data = await request.json()
    console.log('Received update data:', { ...data, password: data.password ? '***' : undefined });

    const employee = await updateEmployee(employeeId, {
      name: data.name,
      email: data.email,
      phone: data.phone,
      role: data.role,
      skillLevel: typeof data.skillLevel === 'string' ? parseInt(data.skillLevel) : data.skillLevel,
      availability: data.availability,
      expertise: data.expertise,
      password: data.password
    })

    return NextResponse.json({ employee })
  } catch (error) {
    console.error('PUT employee API error:', error)
    
    if (error instanceof Error) {
      const statusCode = error.message === 'Employee not found' ? 404 : 400
      return NextResponse.json(
        { error: error.message },
        { status: statusCode }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to update employee' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('DELETE /api/employees/[id] called with id:', params.id);

    // Dynamic imports to avoid build-time issues
    const { getAuthUser } = await import('@/lib/auth')
    const { deleteEmployee } = await import('@/lib/db')

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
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

    const result = await deleteEmployee(employeeId)
    return NextResponse.json(result)
  } catch (error) {
    console.error('DELETE employee API error:', error)
    
    if (error instanceof Error) {
      const statusCode = error.message === 'Employee not found' ? 404 : 400
      return NextResponse.json(
        { error: error.message },
        { status: statusCode }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to delete employee' },
      { status: 500 }
    )
  }
}