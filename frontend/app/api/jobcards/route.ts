import { NextRequest, NextResponse } from 'next/server'
import { createJobCard, getJobCards } from '@/lib/db'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { customerName, customerPhone, carDetails, carNumber, selectedTaskIds } = body

    // Validate required fields
    if (!customerName || !customerPhone || !carDetails || !carNumber || !selectedTaskIds) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    if (!Array.isArray(selectedTaskIds) || selectedTaskIds.length === 0) {
      return NextResponse.json(
        { error: 'At least one task must be selected' },
        { status: 400 }
      )
    }

    const jobCard = await createJobCard({
      customerName,
      customerPhone,
      carDetails,
      carNumber,
      selectedTaskIds
    })

    return NextResponse.json(jobCard, { status: 201 })
  } catch (error) {
    console.error('POST /api/jobcards error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create job card' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || undefined

    const jobCards = await getJobCards(search)
    return NextResponse.json(jobCards)
  } catch (error) {
    console.error('GET /api/jobcards error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch job cards' },
      { status: 500 }
    )
  }
}