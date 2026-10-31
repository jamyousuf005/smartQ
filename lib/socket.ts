/**
 * Helper to emit Socket.io broadcast events from Next.js API routes
 * to the Express Socket.io server running on process.env.NEXT_PUBLIC_API_URL or http://localhost:8001
 */
export async function broadcastSocketEvent(event: string, data: any, room?: string) {
  try {
    const socketServerUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001';
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    await fetch(`${socketServerUrl}/broadcast-event`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-internal-secret': internalSecret,
      },
      body: JSON.stringify({ event, data, room }),
    });
  } catch (err) {
    // Non-blocking catch so API route completes even if local socket server is offline during dev testing
    console.warn(`Socket broadcast skipped or failed (${event}):`, err);
  }
}
