import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/patient/profile:
 *   get:
 *     summary: Retrieve patient profile (Patient App)
 *     description: Fetch profile details (Name, Email, Phone, Role) for the authenticated patient user.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         required: false
 *         description: "(Dev Testing Only) Optional user UUID to fetch specific profile"
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profile retrieved successfully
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
 *       401:
 *         description: Unauthorized - Authentication required
 *       404:
 *         description: Profile not found
 *       500:
 *         description: Internal server error
 *
 *   patch:
 *     summary: Update patient profile (Patient App)
 *     description: Update name or phone number for the authenticated patient.
 *     tags:
 *       - Patient APIs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Jane Doe"
 *               phone:
 *                 type: string
 *                 example: "+92 300 9876543"
 *               gender:
 *                 type: string
 *                 example: "female"
 *               dob:
 *                 type: string
 *                 format: date
 *                 example: "1990-05-15"
 *               email:
 *                 type: string
 *                 format: email
 *                 example: "jane@example.com"
 *               userId:
 *                 type: string
 *                 description: "(Dev Testing Only) Optional user UUID to update specific profile"
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profile updated successfully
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
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Profile not found
 *       500:
 *         description: Internal server error
 */

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const devUserId = searchParams.get('userId');

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const queryClient = createAdminClient();

    let targetProfile = null;

    if (devUserId) {
      // 1. Explicit userId parameter provided
      const { data } = await queryClient
        .from('profiles')
        .select('*')
        .eq('id', devUserId)
        .single();
      targetProfile = data;
    } else if (user?.id) {
      // 2. Check logged-in user profile
      const { data: userProf } = await queryClient
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (userProf?.role === 'patient') {
        targetProfile = userProf;
      } else {
        // Logged-in session is admin (e.g. testing Swagger in browser while admin dashboard is open)
        // Fallback to fetch patient profile
        const { data: patientProf } = await queryClient
          .from('profiles')
          .select('*')
          .eq('role', 'patient')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        targetProfile = patientProf;
      }
    } else {
      // 3. Unauthenticated request: Return 401 instead of fetching a default patient profile
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Please pass a valid Bearer token.' },
        { status: 401 }
      );
    }

    if (!targetProfile) {
      return NextResponse.json(
        { success: false, error: 'Patient profile not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: targetProfile.id,
        name: targetProfile.name,
        email: targetProfile.email,
        phone: targetProfile.phone || '',
        gender: targetProfile.gender || null,
        dob: targetProfile.dob || null,
        role: 'patient',
        isAccountVerified: targetProfile.is_account_verified || false,
        createdAt: targetProfile.created_at,
        updatedAt: targetProfile.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error fetching patient profile:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch patient profile' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { name, phone, gender, dob, email, userId: devUserId } = body;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const targetUserId = devUserId || user?.id;

    if (!targetUserId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized: Please log in or provide a valid session / userId for testing.',
        },
        { status: 401 }
      );
    }

    const updatePayload: Record<string, any> = {};
    if (name) updatePayload.name = name;
    if (phone !== undefined) updatePayload.phone = phone;
    if (gender !== undefined) updatePayload.gender = gender;
    if (dob !== undefined) updatePayload.dob = dob;
    if (email !== undefined) updatePayload.email = email;

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { success: false, error: 'No fields provided to update' },
        { status: 400 }
      );
    }

    // If explicit devUserId is passed, use admin client to bypass RLS for testing any UID
    const queryClient = devUserId ? createAdminClient() : supabase;

    const { data: updatedProfile, error } = await queryClient
      .from('profiles')
      .update(updatePayload)
      .eq('id', targetUserId)
      .select()
      .single();

    if (error || !updatedProfile) {
      console.error('Error updating profile:', error);
      return NextResponse.json(
        { success: false, error: error?.message || 'Profile not found or failed to update' },
        { status: 404 }
      );
    }

    const updatedProfileData: Record<string, any> = {
      id: updatedProfile.id,
      name: updatedProfile.name,
      email: updatedProfile.email,
      phone: updatedProfile.phone || '',
      gender: updatedProfile.gender || null,
      dob: updatedProfile.dob || null,
      role: updatedProfile.role,
      isAccountVerified: updatedProfile.is_account_verified || false,
      createdAt: updatedProfile.created_at,
      updatedAt: updatedProfile.updated_at,
    };

    if (updatedProfile.role === 'admin') {
      updatedProfileData.clinicId = updatedProfile.clinic_id || null;
    }

    return NextResponse.json({
      success: true,
      data: updatedProfileData,
    });
  } catch (err: any) {
    console.error('Error updating patient profile:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update profile' },
      { status: 500 }
    );
  }
}
