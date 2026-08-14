import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/admin/tokens:
 *   get:
 *     summary: Retrieve Doctor / Clinic Token Roster (Admin Web Dashboard)
 *     description: Fetch all patient tokens (waiting, in-progress, completed, skipped) for a doctor or clinic roster sorted sequentially by token number.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: query
 *         name: doctorId
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter tokens by doctor UUID
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [waiting, in_progress, completed, skipped, cancelled]
 *         required: false
 *         description: Filter tokens by current queue status
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *           format: date
 *         required: false
 *         description: Filter tokens by date (YYYY-MM-DD, defaults to today)
 *     responses:
 *       200:
 *         description: Doctor token roster retrieved successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const doctorId = searchParams.get('doctorId');
    const status = searchParams.get('status');
    const dateStr = searchParams.get('date') || new Date().toISOString().split('T')[0];

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Check if receptionist clinic profile exists
    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user?.id || '')
      .single();

    // Use admin client if explicit parameter or server side
    const queryClient = profile?.clinic_id ? supabase : createAdminClient();

    const startOfDay = `${dateStr}T00:00:00.000Z`;
    const endOfDay = `${dateStr}T23:59:59.999Z`;

    let query = queryClient
      .from('tokens')
      .select('*, profiles(name, phone, email), doctors(name, specialization)')
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay)
      .order('token_number', { ascending: true });

    if (doctorId) {
      query = query.eq('doctor_id', doctorId);
    } else if (profile?.clinic_id) {
      query = query.eq('clinic_id', profile.clinic_id);
    }

    if (status) {
      query = query.eq('status', status);
    }

    const { data: tokens, error } = await query;

    if (error) {
      console.error('Error fetching admin tokens:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const formattedTokens = (tokens || []).map((t: any) => {
      const profileObj = Array.isArray(t.profiles) ? t.profiles[0] : t.profiles;
      const isWalkIn = !t.patient_id && Boolean(t.walk_in_patient_name);
      const doctorObj = Array.isArray(t.doctors) ? t.doctors[0] : t.doctors;

      return {
        id: t.id,
        tokenNumber: t.token_number,
        clinicId: t.clinic_id,
        doctorId: t.doctor_id,
        doctorName: doctorObj?.name || '',
        patientId: t.patient_id || null,
        patientName: isWalkIn ? t.walk_in_patient_name : (profileObj?.name || 'Patient'),
        patientPhone: isWalkIn ? (t.walk_in_patient_phone || '') : (profileObj?.phone || ''),
        tokenType: isWalkIn ? 'walk_in' : 'online_app',
        isWalkIn,
        status: t.status,
        estimatedTime: t.estimated_time,
        notes: t.notes || '',
        createdAt: t.created_at,
      };
    });

    return NextResponse.json({
      success: true,
      count: formattedTokens.length,
      data: formattedTokens,
    });
  } catch (err: any) {
    console.error('Error fetching admin tokens:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve clinic tokens' },
      { status: 500 }
    );
  }
}
