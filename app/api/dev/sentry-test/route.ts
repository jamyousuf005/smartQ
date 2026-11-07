import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';

export async function GET() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Endpoint disabled in production' }, { status: 404 });
  }

  // Record an explicit test exception to Sentry
  const testError = new Error('Verification: Sentry Next.js test error');
  Sentry.captureException(testError, {
    tags: { layer: 'nextjs-api', test: 'verification' },
    extra: { timestamp: new Date().toISOString() },
  });

  return NextResponse.json({
    status: 'ok',
    message: 'Next.js test error sent to Sentry (dev only). Check your Sentry Issues dashboard.',
  });
}

