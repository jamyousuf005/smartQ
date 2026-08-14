import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/patient/tokens/{id}:
 *   get:
 *     summary: Live Token Queue Tracking (Patient App)
 *     description: Real-time tracking of single patient token showing position in line, count of patients ahead, current doctor token number, and updated estimated wait time.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Token UUID
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         required: false
 *         description: "Dev parameter: Override patient user UUID"
 *     responses:
 *       200:
 *         description: Live token tracking details retrieved successfully
 *       404:
 *         description: Token not found
 *       500:
 *         description: Internal server error
 */

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tokenId } = await params;
    const { searchParams } = new URL(request.url);
    const devUserId = searchParams.get('userId');

    const supabase = await createClient();
    const queryClient = devUserId ? createAdminClient() : supabase;

    // 1. Fetch token record
    const { data: token, error: tokenErr } = await queryClient
      .from('tokens')
      .select('*, doctors(name, specialization, avg_service_duration, image), clinics(clinic_name, address, city, phone)')
      .eq('id', tokenId)
      .single();

    if (tokenErr || !token) {
      return NextResponse.json(
        { success: false, error: 'Token record not found' },
        { status: 404 }
      );
    }

    const doctorId = token.doctor_id;
    const today = new Date(token.created_at).toISOString().split('T')[0];
    const startOfDay = `${today}T00:00:00.000Z`;

    // 2. Fetch current in_progress token for doctor today
    const { data: currentToken } = await queryClient
      .from('tokens')
      .select('token_number, status')
      .eq('doctor_id', doctorId)
      .eq('status', 'in_progress')
      .gte('created_at', startOfDay)
      .limit(1)
      .single();

    // 3. Count waiting tokens ahead of this token
    const { count: aheadCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .lt('token_number', token.token_number)
      .gte('created_at', startOfDay);

    const tokensAhead = aheadCount || 0;
    const avgDurationMins = token.doctors?.avg_service_duration || 15;
    const estimatedWaitMinutes = tokensAhead * avgDurationMins;

    return NextResponse.json({
      success: true,
      data: {
        id: token.id,
        tokenNumber: token.token_number,
        status: token.status,
        clinic: {
          id: token.clinic_id,
          name: token.clinics?.clinic_name || '',
          address: token.clinics?.address || '',
          city: token.clinics?.city || '',
          phone: token.clinics?.phone || '',
        },
        doctor: {
          id: token.doctor_id,
          name: token.doctors?.name || '',
          specialization: token.doctors?.specialization || '',
          image: token.doctors?.image || '',
        },
        queuePosition: {
          currentTokenServing: currentToken?.token_number || null,
          yourTokenNumber: token.token_number,
          patientsAhead: tokensAhead,
          estimatedWaitMinutes,
          estimatedTime: token.estimated_time,
        },
        createdAt: token.created_at,
      },
    });
  } catch (err: any) {
    console.error('Error fetching token tracking:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to track token' },
      { status: 500 }
    );
  }
}
