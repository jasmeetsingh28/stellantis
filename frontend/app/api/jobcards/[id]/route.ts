import { NextRequest, NextResponse } from 'next/server'
import { getJobCardById, updateJobCard } from '@/lib/db'
import { getAuthUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(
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

    const jobCardId = parseInt(params.id)
    if (isNaN(jobCardId)) {
      return NextResponse.json(
        { error: 'Invalid job card ID' },
        { status: 400 }
      )
    }

    const jobCard = await getJobCardById(jobCardId)
    return NextResponse.json({ jobCard })
  } catch (error) {
    console.error('GET job card API error:', error)
    
    if (error instanceof Error && error.message === 'Job card not found') {
      return NextResponse.json(
        { error: 'Job card not found' },
        { status: 404 }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to fetch job card' },
      { status: 500 }
    )
  }
}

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

    const jobCardId = parseInt(params.id)
    if (isNaN(jobCardId)) {
      return NextResponse.json(
        { error: 'Invalid job card ID' },
        { status: 400 }
      )
    }

    const data = await request.json()
    
    // Basic validation
    if (!data.customerName || !data.customerPhone || !data.carDetails || !data.carNumber) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    const jobCard = await updateJobCard(jobCardId, {
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      carDetails: data.carDetails,
      carNumber: data.carNumber
    })
    
    return NextResponse.json({ jobCard })
  } catch (error) {
    console.error('PUT job card API error:', error)
    
    if (error instanceof Error && error.message === 'Job card not found') {
      return NextResponse.json(
        { error: 'Job card not found' },
        { status: 404 }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to update job card' },
      { status: 500 }
    )
  }
}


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

    const jobCardId = parseInt(params.id)
    if (isNaN(jobCardId)) {
      return NextResponse.json(
        { error: 'Invalid job card ID' },
        { status: 400 }
      )
    }

    const { status } = await request.json()
    
    if (!status || !['Created', 'InProgress', 'Completed'].includes(status)) {
      return NextResponse.json(
        { error: 'Invalid status' },
        { status: 400 }
      )
    }

    // Update job card status using existing updateJobCard function
    const jobCard = await updateJobCard(jobCardId, { status })
    
    return NextResponse.json({ jobCard })
  } catch (error) {
    console.error('PATCH job card API error:', error)
    return NextResponse.json(
      { error: 'Failed to update job card status' },
      { status: 500 }
    )
  }
}