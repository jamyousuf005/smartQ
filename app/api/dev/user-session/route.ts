import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/dev/user-session:
 *   get:
 *     summary: 🧪 Dev Helper — Test User Profile Record by User UID
 *     description: Pass any Supabase User UUID (from users / profiles table) to fetch that user's profile record (ID, name, email, phone, role, verification status) for instant testing on Swagger & Flutter.
 *     tags:
 *       - 0. Dev Testing & User Session
 *     parameters:
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: "Supabase User UUID (e.g. 0bcfee0d-eb67-4f07-9031-64c3cdfb329f)"
 *     responses:
 *       200:
 *         description: User profile record retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/Profile'
 *       400:
 *         description: Missing userId parameter
 *       404:
 *         description: User profile not found in database
 *       500:
 *         description: Internal server error
 */

export async function GET(request: Request) {
  // Completely disable in production to prevent unauthenticated data exposure
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ success: false, error: 'Not available in production' }, { status: 404 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required parameter: userId (Please supply a valid Supabase User UUID).',
        },
        { status: 400 }
      );
    }

    // Admin client to bypass RLS policies during dev testing
    const adminSupabase = createAdminClient();

    // Fetch User Profile strictly from profiles table
    const { data: profile, error: profileErr } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (profileErr || !profile) {
      return NextResponse.json(
        {
          success: false,
          error: `User profile with ID '${userId}' not found in Supabase database.`,
        },
        { status: 404 }
      );
    }

    const userRecord: Record<string, any> = {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      phone: profile.phone || '',
      role: profile.role,
      isAccountVerified: profile.is_account_verified || false,
      createdAt: profile.created_at,
      updatedAt: profile.updated_at,
    };

    if (profile.role === 'admin') {
      userRecord.clinicId = profile.clinic_id || null;
    }

    return NextResponse.json({
      success: true,
      message: `User record fetched for '${profile.name}' (${profile.role.toUpperCase()})`,
      data: userRecord,
    });
  } catch (err: any) {
    console.error('Error in dev user-session endpoint:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve test user record' },
      { status: 500 }
    );
  }
}
