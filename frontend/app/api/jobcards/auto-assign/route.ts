import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const jobCards = await request.json()
    
    // Simulate some processing time
    await new Promise(resolve => setTimeout(resolve, 1000))
    
    console.log('Dummy auto-assign called with job cards:', jobCards?.length || 0)
    
    // Just return success response - no database operations
    return NextResponse.json({ 
      message: 'Job cards auto-assigned successfully',
      assignedCount: jobCards?.length || 0
    })
    
  } catch (error) {
    console.error('Auto-assign error:', error)
    return NextResponse.json(
      { error: 'Failed to auto-assign job cards' },
      { status: 500 }
    )
  }
}