import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { broadcastSocketEvent } from '@/lib/socket';

/**
 * @swagger
 * /api/admin/queue/control:
 *   patch:
 *     summary: Live Queue Control Operations (Admin Web Dashboard)
 *     description: Receptionist queue management operations (next-patient, skip-patient, pause-queue, resume-queue, start-queue). Automatically advances active patient token, recalculates ETAs, and broadcasts Socket.io events.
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
 *               - action
 *             properties:
 *               doctorId:
 *                 type: string
 *                 format: uuid
 *                 example: 'd3030303-0000-0000-0000-000000000003'
 *               action:
 *                 type: string
 *                 enum: [next-patient, skip-patient, pause-queue, resume-queue, start-queue]
 *                 example: 'next-patient'
 *               tokenId:
 *                 type: string
 *                 format: uuid
 *                 description: "Optional specific token ID for skip-patient action"
 *     responses:
 *       200:
 *         description: Queue control operation executed successfully
 *       400:
 *         description: Invalid action or missing parameters
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { doctorId, action, tokenId } = body;

    if (!doctorId || !action) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters: doctorId and action' },
        { status: 400 }
      );
    }

    const validActions = ['next-patient', 'skip-patient', 'pause-queue', 'resume-queue', 'start-queue'];
    if (!validActions.includes(action)) {
      return NextResponse.json(
        { success: false, error: `Invalid action '${action}'. Must be one of: ${validActions.join(', ')}` },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user?.id || '')
      .single();

    const queryClient = profile?.clinic_id ? supabase : createAdminClient();

    const today = new Date().toISOString().split('T')[0];
    const startOfDay = `${today}T00:00:00.000Z`;
    const endOfDay = `${today}T23:59:59.999Z`;

    // 1. Fetch Doctor details
    const { data: doctor } = await queryClient
      .from('doctors')
      .select('*')
      .eq('id', doctorId)
      .single();

    if (!doctor) {
      return NextResponse.json(
        { success: false, error: 'Doctor record not found' },
        { status: 404 }
      );
    }

    const clinicId = doctor.clinic_id;

    // 2. Fetch or create active Queue row for doctor today
    let { data: queue } = await queryClient
      .from('queues')
      .select('*')
      .eq('doctor_id', doctorId)
      .eq('date', today)
      .single();

    if (!queue) {
      const { data: newQueue } = await queryClient
        .from('queues')
        .insert([
          {
            clinic_id: clinicId,
            doctor_id: doctorId,
            is_active: true,
            is_paused: false,
            date: today,
          },
        ])
        .select()
        .single();
      queue = newQueue;
    }

    let message = '';
    let updatedToken = null;

    // Action 1: PAUSE QUEUE
    if (action === 'pause-queue') {
      await queryClient
        .from('queues')
        .update({ is_paused: true, updated_at: new Date().toISOString() })
        .eq('id', queue.id);
      message = `Queue for ${doctor.name} is now PAUSED`;
    }

    // Action 2: RESUME QUEUE
    if (action === 'resume-queue') {
      await queryClient
        .from('queues')
        .update({ is_paused: false, updated_at: new Date().toISOString() })
        .eq('id', queue.id);
      message = `Queue for ${doctor.name} has been RESUMED`;
    }

    // Action 3: START QUEUE
    if (action === 'start-queue') {
      await queryClient
        .from('queues')
        .update({ is_active: true, is_paused: false, updated_at: new Date().toISOString() })
        .eq('id', queue.id);
      message = `Daily queue for ${doctor.name} STARTED`;
    }

    // Action 4: SKIP PATIENT
    if (action === 'skip-patient') {
      let targetTokenId = tokenId;

      if (!targetTokenId) {
        // Find current waiting token to skip
        const { data: waitingToken } = await queryClient
          .from('tokens')
          .select('id')
          .eq('doctor_id', doctorId)
          .eq('status', 'waiting')
          .gte('created_at', startOfDay)
          .lte('created_at', endOfDay)
          .order('token_number', { ascending: true })
          .limit(1)
          .single();

        targetTokenId = waitingToken?.id;
      }

      if (targetTokenId) {
        const { data: skipped } = await queryClient
          .from('tokens')
          .update({ status: 'skipped', updated_at: new Date().toISOString() })
          .eq('id', targetTokenId)
          .select()
          .single();
        updatedToken = skipped;
        message = `Token #${skipped?.token_number || ''} marked as SKIPPED`;
      } else {
        message = 'No active waiting token to skip';
      }
    }

    // Action 5: NEXT PATIENT (Advances Queue)
    if (action === 'next-patient') {
      // Step A: Mark current in_progress token as completed
      await queryClient
        .from('tokens')
        .update({ status: 'completed', updated_at: new Date().toISOString() })
        .eq('doctor_id', doctorId)
        .eq('status', 'in_progress')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

      // Step B: Find next waiting token
      const { data: nextToken } = await queryClient
        .from('tokens')
        .select('*, profiles(name, phone)')
        .eq('doctor_id', doctorId)
        .eq('status', 'waiting')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay)
        .order('token_number', { ascending: true })
        .limit(1)
        .single();

      if (nextToken) {
        // Update next token to in_progress
        const { data: inProgress } = await queryClient
          .from('tokens')
          .update({ status: 'in_progress', updated_at: new Date().toISOString() })
          .eq('id', nextToken.id)
          .select()
          .single();

        // Update queue current_token_id
        await queryClient
          .from('queues')
          .update({ current_token_id: nextToken.id, updated_at: new Date().toISOString() })
          .eq('id', queue.id);

        updatedToken = inProgress;
        message = `Now serving Token #${nextToken.token_number} (${nextToken.walk_in_patient_name || nextToken.profiles?.name || 'Patient'})!`;

        // Broadcast specific patient call event
        broadcastSocketEvent('patient:called', {
          tokenId: nextToken.id,
          tokenNumber: nextToken.token_number,
          patientName: nextToken.walk_in_patient_name || nextToken.profiles?.name || 'Patient',
          doctorName: doctor.name,
        }, `doctor:${doctorId}`);
      } else {
        // No remaining waiting tokens
        await queryClient
          .from('queues')
          .update({ current_token_id: null, updated_at: new Date().toISOString() })
          .eq('id', queue.id);
        message = `All queued patients completed for ${doctor.name}! Queue is empty.`;
      }
    }

    // Fetch refreshed queue & tokens summary
    const { count: remainingWaiting } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay);

    const { data: currentToken } = await queryClient
      .from('tokens')
      .select('token_number, walk_in_patient_name, status, profiles(name)')
      .eq('doctor_id', doctorId)
      .in('status', ['in_progress', 'waiting'])
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay)
      .order('token_number', { ascending: true })
      .limit(1)
      .single();

    const queueState = {
      doctorId,
      doctorName: doctor.name,
      clinicId,
      actionExecuted: action,
      message,
      currentTokenNumber: currentToken?.token_number || null,
      currentTokenPatientName: currentToken?.walk_in_patient_name || (currentToken?.profiles as any)?.name || null,
      tokensRemaining: remainingWaiting || 0,
      updatedToken,
    };

    // Broadcast real-time Socket.io update to Web Display & Mobile App
    broadcastSocketEvent('queue:updated', queueState, `doctor:${doctorId}`);
    broadcastSocketEvent('queue:updated', queueState, `clinic:${clinicId}`);

    return NextResponse.json({
      success: true,
      data: queueState,
    });
  } catch (err: any) {
    console.error('Error executing queue control:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to execute queue control' },
      { status: 500 }
    );
  }
}
