import { NextRequest, NextResponse } from 'next/server';

// Prevent this route from being statically analyzed during build
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    // Import authenticateEmployee dynamically to avoid build-time issues
    const { authenticateEmployee } = await import('@/lib/db');
    
    const body = await request.json();
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json(
        { message: 'Username and password are required' },
        { status: 400 }
      );
    }

    const user = await authenticateEmployee(username, password);

    if (!user) {
      return NextResponse.json(
        { message: 'Invalid credentials' },
        { status: 401 }
      );
    }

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

    const response = NextResponse.json(userData);

    response.cookies.set('userId', user.id.toString(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
      path: '/'
    });

    return response;
    
  } catch (error) {
    console.error('Login API error:', error);
    
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Handle other methods
export async function GET() {
  return NextResponse.json({ message: 'Method not allowed' }, { status: 405 });
}