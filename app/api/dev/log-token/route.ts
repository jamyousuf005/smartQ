import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  // Completely disable in production to prevent leaking raw JWT credentials into logs
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ success: false, error: 'Not available in production' }, { status: 404 });
  }

  try {
    const { token, email } = await request.json();
    console.log('\n\n======================================================');
    console.log(`🔐 USER LOGGED IN: ${email}`);
    console.log(`🔑 JWT BEARER TOKEN (COPY THIS FOR SWAGGER UI):`);
    console.log(token);
    console.log('======================================================\n\n');
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
