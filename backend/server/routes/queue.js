import express from 'express';
import { createAdminClient, requireAuth } from '../supabase.js';
import redisClient from '../redisClient.js';
import { queueControlSchema } from '../schemas.js';

export const queueRouter = express.Router();

queueRouter.patch('/control', requireAuth, async (req, res) => {
  try {
    const validation = queueControlSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        success: false, 
        error: validation.error.errors.map(e => e.message).join(', ') 
      });
    }

    const { doctorId, action, tokenId } = validation.data;
    const io = req.app.get('io');

    const user = req.user;
    const queryClient = createAdminClient();

    // Security Check: Only admins (receptionists/clinic managers) can manipulate the queue
    let clinicId;
    if (user) {
      const { data: profile } = await queryClient
        .from('profiles')
        .select('clinic_id, role')
        .eq('id', user.id)
        .single();
      
      if (!profile || profile.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Unauthorized: Only clinic administrators can control the queue' });
      }
      clinicId = profile.clinic_id;
    }

    const today = new Date().toISOString().split('T')[0];
    const startOfDay = `${today}T00:00:00.000Z`;
    const endOfDay = `${today}T23:59:59.999Z`;

    // 1. Fetch Doctor details
    const { data: doctor } = await queryClient
      .from('doctors')
      .select('id, name, clinic_id')
      .eq('id', doctorId)
      .single();

    if (!doctor) {
      return res.status(404).json({ success: false, error: 'Doctor record not found' });
    }

    clinicId = clinicId || doctor.clinic_id;

    // 2. Fetch or create active Queue row for doctor today
    let { data: queue } = await queryClient
      .from('queues')
      .select('id, is_paused, is_active')
      .eq('doctor_id', doctorId)
      .eq('date', today)
      .single();

    if (!queue) {
      const { data: newQueue } = await queryClient
        .from('queues')
        .insert([{
          clinic_id: clinicId,
          doctor_id: doctorId,
          is_active: true,
          is_paused: false,
          date: today,
        }])
        .select()
        .single();
      queue = newQueue;
    }

    let message = '';
    let updatedToken = null;

    if (action === 'pause-queue') {
      await queryClient.from('queues').update({ is_paused: true, updated_at: new Date().toISOString() }).eq('id', queue.id);
      message = `Queue for ${doctor.name} is now PAUSED`;
    }

    if (action === 'resume-queue') {
      await queryClient.from('queues').update({ is_paused: false, updated_at: new Date().toISOString() }).eq('id', queue.id);
      message = `Queue for ${doctor.name} has been RESUMED`;
    }

    if (action === 'start-queue') {
      await queryClient.from('queues').update({ is_active: true, is_paused: false, updated_at: new Date().toISOString() }).eq('id', queue.id);
      message = `Daily queue for ${doctor.name} STARTED`;
    }

    if (action === 'skip-patient') {
      let targetTokenId = tokenId;
      if (!targetTokenId) {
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

    if (action === 'next-patient') {
      await queryClient
        .from('tokens')
        .update({ status: 'completed', updated_at: new Date().toISOString() })
        .eq('doctor_id', doctorId)
        .eq('status', 'in_progress')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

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
        const { data: inProgress } = await queryClient
          .from('tokens')
          .update({ status: 'in_progress', updated_at: new Date().toISOString() })
          .eq('id', nextToken.id)
          .select()
          .single();

        await queryClient
          .from('queues')
          .update({ current_token_id: nextToken.id, updated_at: new Date().toISOString() })
          .eq('id', queue.id);

        updatedToken = inProgress;
        const patientName = nextToken.walk_in_patient_name || nextToken.profiles?.name || 'Patient';
        message = `Now serving Token #${nextToken.token_number} (${patientName})!`;

        io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', {
          tokenId: nextToken.id,
          tokenNumber: nextToken.token_number,
          patientName,
          doctorName: doctor.name,
        });
        io.to(`clinic:${clinicId}`).emit('TOKEN_CALLED', {
          tokenId: nextToken.id,
          tokenNumber: nextToken.token_number,
          patientName,
          doctorName: doctor.name,
        });
        console.log(`📢 Emitted 'TOKEN_CALLED' to room 'doctor:${doctorId}' and 'clinic:${clinicId}'`);
      } else {
        await queryClient
          .from('queues')
          .update({ current_token_id: null, updated_at: new Date().toISOString() })
          .eq('id', queue.id);
        message = `All queued patients completed for ${doctor.name}! Queue is empty.`;
      }
    }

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

    const currentTokenPatientName = currentToken?.walk_in_patient_name || (currentToken?.profiles)?.name || null;

    const queueState = {
      doctorId,
      doctorName: doctor.name,
      clinicId,
      actionExecuted: action,
      message,
      currentTokenNumber: currentToken?.token_number || null,
      currentTokenPatientName,
      tokensRemaining: remainingWaiting || 0,
      updatedToken,
    };

    io.to(`doctor:${doctorId}`).emit('queue:updated', queueState);
    io.to(`clinic:${clinicId}`).emit('queue:updated', queueState);
    if (updatedToken) {
      io.to(`token:${updatedToken.id}`).emit('token:updated', queueState);
      io.to(`token:${updatedToken.id}`).emit('queue:updated', queueState);
    }
    if (currentToken) {
      io.to(`token:${currentToken.id}`).emit('token:updated', queueState);
      io.to(`token:${currentToken.id}`).emit('queue:updated', queueState);
    }
    console.log(`📢 Emitted 'queue:updated' to rooms doctor:${doctorId}, clinic:${clinicId}, and active token rooms`);

    // SRS Specific Events
    let srsEvent = null;
    if (action === 'start-queue') srsEvent = 'QUEUE_STARTED';
    if (action === 'pause-queue') srsEvent = 'QUEUE_PAUSED';
    if (action === 'resume-queue') srsEvent = 'QUEUE_RESUMED';
    if (action === 'skip-patient') srsEvent = 'TOKEN_SKIPPED';
    if (action === 'next-patient') {
      if (updatedToken) {
        srsEvent = 'TOKEN_COMPLETED'; // The previous token was completed
      } else {
        srsEvent = 'QUEUE_COMPLETED'; // No tokens left to serve
      }
    }

    if (srsEvent) {
      io.to(`doctor:${doctorId}`).emit(srsEvent, queueState);
      io.to(`clinic:${clinicId}`).emit(srsEvent, queueState);
      if (updatedToken) io.to(`token:${updatedToken.id}`).emit(srsEvent, queueState);
      if (currentToken) io.to(`token:${currentToken.id}`).emit(srsEvent, queueState);
      console.log(`📢 Emitted SRS Event '${srsEvent}' to rooms doctor:${doctorId} and clinic:${clinicId}`);
    }

    if (redisClient && redisClient.status === 'ready') {
      const keysToDelete = [
        `tokens:doctor:${doctorId}:${today}`,
        `tokens:clinic:${clinicId}:${today}`,
        `stats:clinic:${clinicId}:${today}`
      ];
      await redisClient.del(...keysToDelete).catch(err => console.error('Redis invalidation error:', err));
    }

    return res.json({ success: true, data: queueState });
  } catch (err) {
    console.error('Error executing queue control:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to execute queue control' });
  }
});
