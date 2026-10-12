import express from 'express';
import { createAdminClient, requireAuth } from '../supabase.js';
import redisClient from '../redisClient.js';
import { queueControlSchema } from '../schemas.js';
import { format12HourTime } from '../utils/time.js';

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
      .select('id, name, clinic_id, start_time, end_time, is_available')
      .eq('id', doctorId)
      .single();

    if (!doctor) {
      return res.status(404).json({ success: false, error: 'Doctor record not found' });
    }

    clinicId = clinicId || doctor.clinic_id;

    // 2. Fetch or create active Queue row for doctor today
    let { data: queue } = await queryClient
      .from('queues')
      .select('id, is_paused, is_active, updated_at')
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

    if (doctor.is_available === false) {
      return res.status(400).json({ 
        success: false, 
        error: `Doctor is currently unavailable.` 
      });
    }

    const restrictedActions = ['start-queue', 'pause-queue', 'next-patient', 'skip-patient'];
    if (restrictedActions.includes(action)) {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMinutes = now.getMinutes();

      if (doctor.start_time) {
        const [startHours, startMinutes] = doctor.start_time.split(':').map(Number);
        if (currentHours < startHours || (currentHours === startHours && currentMinutes < startMinutes)) {
          return res.status(400).json({ 
            success: false, 
            error: `Shift has not started yet.` 
          });
        }
      }

      if (doctor.end_time) {
        const [endHours, endMinutes] = doctor.end_time.split(':').map(Number);
        
        // Handle overnight shifts (e.g. 10 PM to 2 AM)
        const isOvernight = doctor.start_time && (
          parseInt(doctor.start_time.split(':')[0]) > endHours
        );

        if (!isOvernight) {
          if (currentHours > endHours || (currentHours === endHours && currentMinutes > endMinutes)) {
            return res.status(400).json({ 
              success: false, 
              error: `Shift has already ended.` 
            });
          }
        } else {
          // Overnight shift logic: if we are before start time AND after end time, block it.
          const [startHours, startMinutes] = doctor.start_time.split(':').map(Number);
          const isBeforeStart = currentHours < startHours || (currentHours === startHours && currentMinutes < startMinutes);
          const isAfterEnd = currentHours > endHours || (currentHours === endHours && currentMinutes > endMinutes);
          
          if (isBeforeStart && isAfterEnd) {
             return res.status(400).json({ 
              success: false, 
              error: `Outside of working hours.` 
            });
          }
        }
      }
    }

    if (['next-patient', 'skip-patient'].includes(action) && queue.is_paused) {
      return res.status(400).json({ 
        success: false, 
        error: `Queue is currently paused.` 
      });
    }

    let message = '';
    let updatedToken = null;

    if (action === 'pause-queue') {
      await queryClient.from('queues').update({ is_paused: true, updated_at: new Date().toISOString() }).eq('id', queue.id);
      message = `Queue for ${doctor.name} is now PAUSED`;
    }

    if (action === 'resume-queue') {
      if (queue.is_paused && queue.updated_at) {
        const pauseTime = new Date(queue.updated_at).getTime();
        const resumeTime = new Date().getTime();
        const diffMs = resumeTime - pauseTime;

        if (diffMs > 0) {
          const { data: activeTokens } = await queryClient
            .from('tokens')
            .select('id, estimated_time')
            .eq('doctor_id', doctorId)
            .in('status', ['waiting', 'in_progress'])
            .eq('appointment_date', today);

          if (activeTokens && activeTokens.length > 0) {
            for (const token of activeTokens) {
              if (token.estimated_time) {
                const newEstimatedTime = new Date(new Date(token.estimated_time).getTime() + diffMs).toISOString();
                await queryClient
                  .from('tokens')
                  .update({ estimated_time: newEstimatedTime })
                  .eq('id', token.id);
              }
            }
          }
        }
      }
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
          .eq('appointment_date', today)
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
        .eq('appointment_date', today);

      const { data: nextToken } = await queryClient
        .from('tokens')
        .select('*, profiles(name, phone)')
        .eq('doctor_id', doctorId)
        .eq('status', 'waiting')
        .eq('appointment_date', today)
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

// GET /api/queue/live/:doctorId (or /api/patient/queue/live/:doctorId)
// Public / Patient endpoint to retrieve complete real-time queue snapshot for a doctor
queueRouter.get('/live/:doctorId', requireAuth, async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { date } = req.query; // e.g. ?date=2026-10-08
    
    // Default to today if date is not provided
    const targetDate = date ? new Date(date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    const serverTime = new Date().toISOString();
    
    const startOfDay = `${targetDate}T00:00:00.000Z`;
    const endOfDay = `${targetDate}T23:59:59.999Z`;

    const queryClient = createAdminClient();
    const userId = req.user?.id; // Could be null if not logged in

    // Fetch Doctor details
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('id, name, specialization, image, clinic_id, is_available, avg_service_duration, max_tokens_per_day, working_days, start_time, end_time')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return res.status(404).json({ success: false, error: 'Doctor record not found' });
    }

    // Fetch Queue state for target date
    const { data: queue } = await queryClient
      .from('queues')
      .select('*')
      .eq('doctor_id', doctorId)
      .eq('date', targetDate)
      .maybeSingle();

    // Check doctor schedule constraints
    let isScheduled = true;
    const targetDateObj = new Date(targetDate);
    const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const targetDbDayName = dbDaysOfWeek[targetDateObj.getUTCDay()];

    if (doctor.working_days && Array.isArray(doctor.working_days) && doctor.working_days.length > 0) {
      const allWorkingDaysString = JSON.stringify(doctor.working_days).toLowerCase();
      if (!allWorkingDaysString.includes(targetDbDayName.toLowerCase())) {
        isScheduled = false; // Doctor does not work on this day
      }
    }

    let isShiftEnded = false;
    const todayStr = new Date().toISOString().split('T')[0];
    if (targetDate === todayStr && doctor.end_time) {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMinutes = now.getMinutes();
      const [endHours, endMinutes] = doctor.end_time.split(':').map(Number);
      
      const isOvernight = doctor.start_time && (parseInt(doctor.start_time.split(':')[0]) > endHours);
      if (!isOvernight) {
        if (currentHours > endHours || (currentHours === endHours && currentMinutes > endMinutes)) {
          isShiftEnded = true;
        }
      } else {
        const [startHours, startMinutes] = doctor.start_time.split(':').map(Number);
        const isBeforeStart = currentHours < startHours || (currentHours === startHours && currentMinutes < startMinutes);
        const isAfterEnd = currentHours > endHours || (currentHours === endHours && currentMinutes > endMinutes);
        if (isBeforeStart && isAfterEnd) {
          isShiftEnded = true;
        }
      }
    }

    // Determine unified queue status
    let queueStatus = 'closed';
    if (queue) {
      if (queue.is_paused) {
        queueStatus = 'paused';
      } else if (queue.is_active) {
        queueStatus = 'active';
      } else {
        queueStatus = (doctor.is_available && isScheduled && !isShiftEnded) ? 'open' : 'closed';
      }
    } else {
      queueStatus = (doctor.is_available && isScheduled && !isShiftEnded) ? 'open' : 'closed';
    }

    // Fetch all tokens for this doctor on target date
    const { data: tokens } = await queryClient
      .from('tokens')
      .select('*, profiles(name)')
      .eq('doctor_id', doctorId)
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay)
      .order('token_number', { ascending: true });

    const tokenList = tokens || [];
    const currentToken = tokenList.find(t => t.status === 'in_progress');
    const waitingTokens = tokenList.filter(t => t.status === 'waiting');
    const completedTokens = tokenList.filter(t => t.status === 'completed');
    
    // Find the highest token number to determine the next token number
    const highestToken = tokenList.reduce((max, t) => (t.token_number > max ? t.token_number : max), 0);
    const nextTokenNumber = highestToken + 1;

    // Daily Token Cap & Remaining
    const dailyTokenCap = doctor.max_tokens_per_day || 0;
    const tokensRemaining = dailyTokenCap > 0 ? Math.max(0, dailyTokenCap - highestToken) : null;
    
    // Wait estimates
    const avgConsultationMinutes = doctor.avg_service_duration || 15;
    const tokensAheadIfBooked = waitingTokens.length;
    const estimatedWaitMinutes = tokensAheadIfBooked * avgConsultationMinutes;

    // Identify logged-in patient's token
    const patientToken = userId ? tokenList.find(t => t.patient_id === userId && (t.status === 'waiting' || t.status === 'in_progress')) : null;

    const formattedTokens = tokenList.map(t => {
      const isWalkIn = !t.patient_id && Boolean(t.walk_in_patient_name);
      const realPatientName = isWalkIn ? t.walk_in_patient_name : (t.profiles?.name || 'Patient');
      
      // Privacy masking: Only show real name if it's the current patient's token, or if it's currently serving
      let displayName = 'Masked Patient';
      if (t.status === 'in_progress' || (userId && t.patient_id === userId)) {
         displayName = realPatientName;
      } else if (isWalkIn) {
         // Optionally mask walk-ins if they are waiting, or show them. Let's mask them if waiting.
         displayName = '***';
      } else {
         displayName = '***';
      }

      // estimatedTime is null if paused
      const estimatedTime = queue?.is_paused ? null : format12HourTime(t.estimated_time);

      return {
        id: t.id,
        tokenNumber: t.token_number,
        patientName: displayName,
        status: t.status,
        estimatedTime: estimatedTime,
        tokenType: isWalkIn ? 'walk_in' : 'online_app',
        createdAt: t.created_at,
      };
    });

    return res.json({
      success: true,
      data: {
        serverTime,
        queueDate: targetDate,
        queueStatus,
        doctorId: doctor.id,
        doctorName: doctor.name,
        specialization: doctor.specialization,
        doctorImage: doctor.image || '',
        image: doctor.image || '',
        clinicId: doctor.clinic_id,
        isAvailable: doctor.is_available,
        startTime: format12HourTime(doctor.start_time),
        endTime: format12HourTime(doctor.end_time),
        isQueueActive: queue?.is_active ?? true,
        isQueuePaused: queue?.is_paused ?? false,
        currentTokenNumber: currentToken?.token_number || null,
        currentTokenPatientName: currentToken ? (currentToken.walk_in_patient_name || currentToken.profiles?.name || 'Patient') : null,
        activeTokenId: patientToken?.id || null, // the logged-in patient's active token
        nextTokenNumber,
        dailyTokenCap,
        tokensRemaining,
        avgConsultationMinutes,
        estimatedWaitMinutes,
        tokensAheadIfBooked,
        totalTokensToday: tokenList.length,
        totalWaiting: waitingTokens.length,
        totalServed: completedTokens.length,
        tokens: formattedTokens,
      }
    });
  } catch (err) {
    console.error('Error fetching live queue:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to fetch live queue' });
  }
});
