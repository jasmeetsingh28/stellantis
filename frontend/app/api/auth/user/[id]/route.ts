import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic'
export const runtime = 'edge' // Optional: If you want to use edge runtime

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  console.log('GET request received at /api/auth/user/[id] with id:', params.id);
  
  try {
    // Dynamic import to avoid build-time issues
    const { getEmployeeById } = await import('@/lib/db');
    
    const user = await getEmployeeById(params.id);

    if (!user) {
      console.log('User not found with id:', params.id);
      return NextResponse.json(
        { message: 'User not found' },
        { status: 404 }
      );
    }

    console.log('User found:', user.username);

    // Return user data without password
    const userData = {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      email: user.email,
      phone: user.phone,
      skillLevel: user.skillLevel,
      availability: user.availability,
      expertise: user.expertise,
    };

    return NextResponse.json(userData);
  } catch (error) {
    console.error('Get user error:', error);
    return NextResponse.json(
      { message: 'Internal server error', error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}