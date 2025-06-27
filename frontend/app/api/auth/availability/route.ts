import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth'
import { updateEmployee } from '@/lib/db'

export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthUser(request)
    
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { availability } = await request.json()

    if (!availability || !['Available', 'Busy', 'Unavailable'].includes(availability)) {
      return NextResponse.json(
        { error: 'Invalid availability status' },
        { status: 400 }
      )
    }

    const updatedUser = await updateEmployee(user.id, { availability })

    return NextResponse.json(updatedUser)
  } catch (error) {
    console.error('Update availability error:', error)
    return NextResponse.json(
      { error: 'Failed to update availability' },
      { status: 500 }
    )
  }
}