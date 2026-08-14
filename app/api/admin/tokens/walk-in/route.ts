import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { broadcastSocketEvent } from '@/lib/socket';

/**
 * @swagger
 * /api/admin/tokens/walk-in:
 *   post:
 *     summary: Issue Manual Walk-In Token (Admin Web Dashboard)
 *     description: Receptionist issues a manual walk-in token for a patient visiting the clinic physically without using the mobile app.
 *     tags:
 *       - Admin / Receptionist APIs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - doctorId
 *               - patientName
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *                 example: 'd3030303-0000-0000-0000-000000000003'
 *               patientName:
 *                 type: string
 *                 example: 'Tariq Mehmood'
 *               patientPhone:
 *                 type: string
 *                 example: '+92 300 1112233'
 *               notes:
 *                 type: string
 *                 example: 'Walk-in emergency checkup'
 *     responses:
 *       201:
 *         description: Walk-in token issued successfully
 *       400:
 *         description: Validation error or max daily limit reached
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { doctorId, patientName, patientPhone, notes } = body;

    if (!doctorId || !patientName) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: doctorId and patientName' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Check receptionist profile to get clinicId
    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user?.id || '')
      .single();

    const queryClient = profile?.clinic_id ? supabase : createAdminClient();

    // 1. Fetch Doctor details to verify clinic & max daily tokens limit
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('*')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return NextResponse.json(
        { success: false, error: 'Doctor record not found' },
        { status: 404 }
      );
    }

    const clinicId = doctor.clinic_id;
    const today = new Date().toISOString().split('T')[0];
    const startOfDay = `${today}T00:00:00.000Z`;
    const endOfDay = `${today}T23:59:59.999Z`;

    // 2. Count existing tokens today for sequential token_number
    const { count: existingTokensCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay);

    const tokenNumber = (existingTokensCount || 0) + 1;

    if (doctor.max_tokens_per_day && tokenNumber > doctor.max_tokens_per_day) {
      return NextResponse.json(
        {
          success: false,
          error: `Daily appointment limit reached for ${doctor.name} (Max ${doctor.max_tokens_per_day} tokens per day).`,
        },
        { status: 400 }
      );
    }

    // 3. Calculate initial estimated waiting time (ETA)
    const avgDurationMins = doctor.avg_service_duration || 15;
    const tokensAhead = Math.max(0, tokenNumber - 1);
    const estimatedWaitMinutes = tokensAhead * avgDurationMins;
    const estimatedTime = new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();

    // 4. Insert walk-in token record
    const { data: token, error: insertErr } = await queryClient
      .from('tokens')
      .insert([
        {
          clinic_id: clinicId,
          doctor_id: doctorId,
          patient_id: null,
          walk_in_patient_name: patientName,
          walk_in_patient_phone: patientPhone || '',
          token_number: tokenNumber,
          status: 'waiting',
          estimated_time: estimatedTime,
          notes: notes || 'Walk-in Patient',
        },
      ])
      .select()
      .single();

    if (insertErr || !token) {
      console.error('Error issuing walk-in token:', insertErr);
      return NextResponse.json(
        { success: false, error: insertErr?.message || 'Failed to issue walk-in token' },
        { status: 500 }
      );
    }

    // 5. Ensure active doctor queue record exists
    const { data: existingQueue } = await queryClient
      .from('queues')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('date', today)
      .single();

    if (!existingQueue) {
      await queryClient.from('queues').insert([
        {
          clinic_id: clinicId,
          doctor_id: doctorId,
          is_active: true,
          is_paused: false,
          current_token_id: token.id,
          date: today,
        },
      ]);
    }

    const responsePayload = {
      id: token.id,
      tokenNumber: token.token_number,
      clinicId: token.clinic_id,
      doctorId: token.doctor_id,
      patientName: token.walk_in_patient_name,
      patientPhone: token.walk_in_patient_phone,
      status: token.status,
      estimatedTime: token.estimated_time,
      tokensAhead,
      estimatedWaitMinutes,
      tokenType: 'walk_in',
      isWalkIn: true,
      createdAt: token.created_at,
    };

    // 6. Broadcast real-time Socket.io events
    broadcastSocketEvent('token:created', responsePayload, `doctor:${doctorId}`);
    broadcastSocketEvent('queue:updated', { doctorId, tokenNumber }, `clinic:${clinicId}`);

    return NextResponse.json(
      {
        success: true,
        message: `Walk-in Token #${token.token_number} issued successfully for ${patientName}!`,
        data: responsePayload,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Error issuing walk-in token:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to issue walk-in token' },
      { status: 500 }
    );
  }
}
