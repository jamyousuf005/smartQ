import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { broadcastSocketEvent } from '@/lib/socket';

/**
 * @swagger
 * /api/patient/tokens:
 *   post:
 *     summary: Book Patient Appointment Token (Patient App)
 *     description: Patient selects a doctor and books a sequential queue token for today's consultation. Calculates initial ETA and broadcasts real-time WebSocket event.
 *     tags:
 *       - Patient APIs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - doctorId
 *               - clinicId
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *                 example: 'd3030303-0000-0000-0000-000000000003'
 *               clinicId:
 *                 type: string
 *                 format: uuid
 *                 example: 'c1010101-0000-0000-0000-000000000001'
 *               userId:
 *                 type: string
 *                 format: uuid
 *                 description: "Dev parameter: Override patient user UUID"
 *               notes:
 *                 type: string
 *                 example: "Fever and mild chest congestion"
 *     responses:
 *       201:
 *         description: Token booked successfully
 *       400:
 *         description: Validation error or max token limit reached
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { doctorId, clinicId, userId: devUserId, notes } = body;

    if (!doctorId || !clinicId) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: doctorId and clinicId' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const targetUserId = devUserId || user?.id;

    if (!targetUserId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Patient login required' },
        { status: 401 }
      );
    }

    const queryClient = devUserId ? createAdminClient() : supabase;

    // 1. Fetch Doctor details to check max daily tokens & average consultation duration
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('*')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return NextResponse.json(
        { success: false, error: 'Selected doctor profile not found' },
        { status: 404 }
      );
    }

    // 2. Fetch Patient Profile details
    const { data: patientProfile } = await queryClient
      .from('profiles')
      .select('name, phone, email')
      .eq('id', targetUserId)
      .single();

    // 3. Count existing tokens booked for doctor today to get sequential token_number
    const today = new Date().toISOString().split('T')[0];
    const startOfDay = `${today}T00:00:00.000Z`;
    const endOfDay = `${today}T23:59:59.999Z`;

    const { count: existingTokensCount, error: countErr } = await queryClient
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

    // 4. Calculate initial estimated waiting time (ETA)
    const avgDurationMins = doctor.avg_service_duration || 15;
    const tokensAhead = Math.max(0, tokenNumber - 1);
    const estimatedWaitMinutes = tokensAhead * avgDurationMins;
    const estimatedTime = new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();

    // 5. Insert new token record
    const { data: token, error: insertErr } = await queryClient
      .from('tokens')
      .insert([
        {
          clinic_id: clinicId,
          doctor_id: doctorId,
          patient_id: targetUserId,
          token_number: tokenNumber,
          status: 'waiting',
          estimated_time: estimatedTime,
          notes: notes || null,
        },
      ])
      .select()
      .single();

    if (insertErr || !token) {
      console.error('Error booking token:', insertErr);
      return NextResponse.json(
        { success: false, error: insertErr?.message || 'Failed to book token' },
        { status: 500 }
      );
    }

    // 6. Ensure active doctor Queue record exists for today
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
      patientId: token.patient_id,
      patientName: patientProfile?.name || 'Patient',
      patientPhone: patientProfile?.phone || '',
      tokenType: 'online_app',
      isWalkIn: false,
      status: token.status,
      estimatedTime: token.estimated_time,
      tokensAhead,
      estimatedWaitMinutes,
      createdAt: token.created_at,
    };

    // 7. Emit real-time WebSocket event
    broadcastSocketEvent('token:created', responsePayload, `doctor:${doctorId}`);
    broadcastSocketEvent('queue:updated', { doctorId, tokenNumber }, `clinic:${clinicId}`);

    return NextResponse.json(
      {
        success: true,
        message: `Token #${token.token_number} booked successfully for ${doctor.name}!`,
        data: responsePayload,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Error booking token:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to book token' },
      { status: 500 }
    );
  }
}

/**
 * @swagger
 * /api/patient/tokens:
 *   get:
 *     summary: Retrieve Doctor, Clinic, or Patient Tokens List (Patient App)
 *     description: Patients can view tokens by specifying doctorId, clinicId, or userId.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: query
 *         name: doctorId
 *         required: false
 *         description: Filter tokens for a specific doctor UUID
 *         schema:
 *           type: string
 *       - in: query
 *         name: clinicId
 *         required: false
 *         description: Filter tokens for a specific clinic UUID
 *         schema:
 *           type: string
 *       - in: query
 *         name: userId
 *         required: false
 *         description: Filter tokens booked by a specific patient UUID
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Tokens retrieved successfully
 *       500:
 *         description: Internal server error
 */

const isValidUUID = (str: string | null): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawDoctorId = searchParams.get('doctorId');
    const rawClinicId = searchParams.get('clinicId');
    const rawUserId = searchParams.get('userId') || searchParams.get('patientId');

    const doctorId = isValidUUID(rawDoctorId) ? rawDoctorId!.trim() : null;
    const clinicId = isValidUUID(rawClinicId) ? rawClinicId!.trim() : null;
    const userId = isValidUUID(rawUserId) ? rawUserId!.trim() : null;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Use admin client so patients can view clinic/doctor token queues freely
    const queryClient = createAdminClient();

    let query = queryClient
      .from('tokens')
      .select('*, profiles(name, phone, email), doctors(name, specialization, image, avg_service_duration), clinics(clinic_name, address, city)')
      .order('token_number', { ascending: true });

    if (doctorId) {
      query = query.eq('doctor_id', doctorId);
    }

    if (clinicId) {
      query = query.eq('clinic_id', clinicId);
    }

    if (userId) {
      query = query.eq('patient_id', userId);
    } else if (!doctorId && !clinicId && user?.id) {
      // If no specific doctor or clinic requested, default to logged in patient's tokens
      query = query.eq('patient_id', user.id);
    }

    const { data: tokens, error } = await query;

    if (error) {
      console.error('Error fetching tokens:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const formattedTokens = (tokens || []).map((t: any) => {
      const profileObj = Array.isArray(t.profiles) ? t.profiles[0] : t.profiles;
      const doctorObj = Array.isArray(t.doctors) ? t.doctors[0] : t.doctors;
      const clinicObj = Array.isArray(t.clinics) ? t.clinics[0] : t.clinics;
      const isWalkIn = !t.patient_id && Boolean(t.walk_in_patient_name);

      return {
        id: t.id,
        tokenNumber: t.token_number,
        clinicId: t.clinic_id,
        clinicName: clinicObj?.clinic_name || '',
        clinicCity: clinicObj?.city || '',
        doctorId: t.doctor_id,
        doctorName: doctorObj?.name || '',
        doctorSpecialization: doctorObj?.specialization || '',
        doctorImage: doctorObj?.image || '',
        patientId: t.patient_id || null,
        patientName: isWalkIn ? t.walk_in_patient_name : (profileObj?.name || 'Patient'),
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
    console.error('Error fetching tokens:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve tokens' },
      { status: 500 }
    );
  }
}
