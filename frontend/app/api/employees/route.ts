import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    console.log('GET /api/employees called');

    // Dynamic imports to avoid build-time issues
    const { getAuthUser } = await import('@/lib/auth')
    const { getEmployees } = await import('@/lib/db')

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      )
    }

    const employees = await getEmployees()
    return NextResponse.json({ employees })
  } catch (error) {
    console.error('GET employees API error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch employees' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    console.log('POST /api/employees called');

    // Dynamic imports to avoid build-time issues
    const { getAuthUser } = await import('@/lib/auth')
    const { createEmployee } = await import('@/lib/db')

    const user = await getAuthUser(request)
    
    if (!user || user.role !== 'Manager') {
      console.log('Unauthorized access attempt');
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      )
    }

    const data = await request.json()
    console.log('Received employee data:', { ...data, password: '***' });

    const employee = await createEmployee({
      name: data.name,
      username: data.username,
      password: data.password,
      email: data.email,
      phone: data.phone,
      role: data.role,
      skillLevel: parseInt(data.skillLevel) || 1,
      availability: data.availability,
      expertise: data.expertise
    })

    return NextResponse.json({ employee }, { status: 201 })
  } catch (error) {
    console.error('POST employees API error:', error)
    
    // Return specific error messages
    if (error instanceof Error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to create employee' },
      { status: 500 }
    )
  }
}