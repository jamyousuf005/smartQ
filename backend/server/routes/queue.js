import express from 'express';
import { createAdminClient, requireAuth, requireAdmin, optionalAuth } from '../supabase.js';
import { captureRouteError } from '../observability.js';
import redisClient from '../redisClient.js';
import { queueControlSchema } from '../schemas.js';
import { format12HourTime, toIsoTimestamp, getLocalDate, getLocalTimeParts, to24HourTime, getActiveShiftDate } from '../utils/time.js';

export const queueRouter = express.Router();

queueRouter.patch('/control', requireAuth, requireAdmin, async (req, res) => {
  try {
    const validation = queueControlSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        success: false, 
        error: validation.error.errors.map(e => e.message).join(', ') 
      });
    }

    const { doctorId, action, tokenId, appointmentDate, timeZone } = validation.data;
    const io = req.app.get('io');

    const profile = req.profile;
    const clinicId = profile?.clinic_id;
    if (!clinicId) {
      return res.status(403).json({ success: false, error: 'Unauthorized: Admin has no clinic assigned' });
    }

    const queryClient = createAdminClient();

    // Determine today in the local clinic/client timezone
    const today = getLocalDate(timeZone);

    let queueDate = appointmentDate || today;

    // 1. Fetch Doctor details
    const { data: doctor } = await queryClient
      .from('doctors')
      .select('id, name, clinic_id, start_time, end_time, is_available, working_days')
      .eq('id', doctorId)
      .single();

    if (!doctor) {
      return res.status(404).json({ success: false, error: 'Doctor record not found' });
    }

    const activeShiftDate = getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days, timeZone);
    if (queueDate === today) queueDate = activeShiftDate;
    const isTargetingToday = queueDate === activeShiftDate;

    // Verify tenant isolation: admin's clinic must match the doctor's clinic
    if (doctor.clinic_id !== clinicId) {
      return res.status(403).json({ success: false, error: 'Unauthorized: Doctor does not belong to your clinic' });
    }

    // 2. Fetch or create active Queue row for doctor on the target date
    let { data: queueRow } = await queryClient
      .from('queues')
      .select('id, current_token_id, is_paused, is_active, updated_at')
      .eq('doctor_id', doctorId)
      .eq('date', queueDate)
      .single();

    if (!queueRow) {
      const { data: newQueue } = await queryClient
        .from('queues')
        .insert([{
          clinic_id: clinicId,
          doctor_id: doctorId,
          is_active: true,
          is_paused: false,
          date: queueDate,
        }])
        .select()
        .single();
      queueRow = newQueue;
    }
    let queue = queueRow;

    // Check if an active consultation is currently in progress
    // Check tokenId, queue.current_token_id, AND fallback query in database
    let activeServingToken = null;
    if (tokenId) {
      const { data: directToken } = await queryClient
        .from('tokens')
        .select('id, token_number, status')
        .eq('id', tokenId)
        .eq('status', 'in_progress')
        .maybeSingle();
      activeServingToken = directToken;
    }
    if (!activeServingToken && queue?.current_token_id) {
      const { data: ct } = await queryClient
        .from('tokens')
        .select('id, token_number, status')
        .eq('id', queue.current_token_id)
        .eq('status', 'in_progress')
        .maybeSingle();
      activeServingToken = ct;
    }
    if (!activeServingToken) {
      const { data: fallbackToken } = await queryClient
        .from('tokens')
        .select('id, token_number, status')
        .eq('doctor_id', doctorId)
        .eq('status', 'in_progress')
        .eq('appointment_date', queueDate)
        .limit(1)
        .maybeSingle();
      activeServingToken = fallbackToken;
      if (fallbackToken && queue && !queue.current_token_id) {
        queue.current_token_id = fallbackToken.id;
        await queryClient
          .from('queues')
          .update({ current_token_id: fallbackToken.id })
          .eq('id', queue.id);
      }
    }

    const isCurrentlyServing = Boolean(activeServingToken);

    // Live execution actions (next-patient, skip-patient, start-queue) are strictly for today's live shift
    // EXCEPTION: if a consultation was left in_progress on a past shift/workday, allow next-patient to cleanly complete it
    const liveExecutionActions = ['next-patient', 'skip-patient', 'start-queue'];
    if (appointmentDate && queueDate !== activeShiftDate && liveExecutionActions.includes(action)) {
      if (action === 'next-patient' && isCurrentlyServing) {
        // Allow finishing consultation from a past shift / workday
      } else {
        return res.status(400).json({
          success: false,
          error: `Live queue controls cannot be operated on ${appointmentDate}. Actions can only be performed on today's active shift (${today}).`
        });
      }
    }

    // Doctor availability only blocks today's live queue execution actions
    // But if a token is ALREADY in progress, allow next-patient / completing it!
    if (isTargetingToday && doctor.is_available === false && action !== 'pause-queue') {
      if (action === 'next-patient' && isCurrentlyServing) {
        // Allow finishing consultation even if doctor is toggled unavailable
      } else {
        return res.status(400).json({ 
          success: false, 
          error: isCurrentlyServing
            ? `Doctor is unavailable. Please complete the ongoing consultation.`
            : `Doctor is currently unavailable.` 
        });
      }
    }

    const restrictedActions = ['start-queue', 'pause-queue', 'next-patient', 'skip-patient'];
    let isShiftEnded = !isTargetingToday; // If targeting a past date/workday, shift is already ended

    // Shift boundary checks only apply to today's current wall-clock execution
    if (isTargetingToday && restrictedActions.includes(action)) {
      const { currentHours, currentMinutes } = getLocalTimeParts(timeZone);
      const currentTotal = currentHours * 60 + currentMinutes;

      const parsedStart = to24HourTime(doctor.start_time);
      const parsedEnd = to24HourTime(doctor.end_time);

      let startTotal = null;
      let endTotal = null;
      if (parsedStart && parsedStart.includes(':')) {
        const [sh, sm] = parsedStart.split(':').map(Number);
        startTotal = sh * 60 + (sm || 0);
      }
      if (parsedEnd && parsedEnd.includes(':')) {
        const [eh, em] = parsedEnd.split(':').map(Number);
        endTotal = eh * 60 + (em || 0);
      }

      if (startTotal !== null && endTotal !== null) {
        const isOvernight = startTotal > endTotal;
        if (!isOvernight) {
          if (currentTotal > endTotal) {
            isShiftEnded = true;
          }
        } else {
          if (currentTotal > endTotal && currentTotal < startTotal) {
            isShiftEnded = true;
          }
        }
      } else if (endTotal !== null && currentTotal > endTotal) {
        isShiftEnded = true;
      }

      // If shift has not started yet (before opening hour):
      // If a patient is already in progress, ALLOW wrapping up/completing them!
      const isOvernight = startTotal !== null && endTotal !== null && startTotal > endTotal;
      const isBeforeShift = startTotal !== null && currentTotal < startTotal && (!isOvernight || (endTotal !== null && currentTotal > endTotal));
      if (isBeforeShift) {
        if (action === 'next-patient' && isCurrentlyServing) {
          // Allow wrapping up early consultation
        } else {
          return res.status(400).json({ 
            success: false, 
            error: isCurrentlyServing
              ? `Shift has not started yet. Please complete the current consultation.`
              : `Shift has not started yet.` 
          });
        }
      }

      // If shift ended (after closing hour):
      // If a patient is in progress, ALLOW wrapping up/completing them!
      if (isShiftEnded) {
        if (action === 'next-patient' && isCurrentlyServing) {
          // Proceed into action execution to complete the current token and close the queue
        } else {
          return res.status(400).json({ 
            success: false, 
            error: isCurrentlyServing 
              ? `Shift has ended. Please finish the ongoing consultation.` 
              : `Shift has already ended for today.` 
          });
        }
      }
    }

    // Ensure queue row is loaded for non-restricted actions (e.g. resume-queue)
    if (!queue) {
      let { data: queueRow } = await queryClient
        .from('queues')
        .select('id, current_token_id, is_paused, is_active, updated_at')
        .eq('doctor_id', doctorId)
        .eq('date', queueDate)
        .single();

      if (!queueRow) {
        const { data: newQueue } = await queryClient
          .from('queues')
          .insert([{
            clinic_id: clinicId,
            doctor_id: doctorId,
            is_active: true,
            is_paused: false,
            date: queueDate,
          }])
          .select()
          .single();
        queueRow = newQueue;
      }
      queue = queueRow;
    }

    if (['next-patient', 'skip-patient'].includes(action) && queue.is_paused) {
      if (action === 'next-patient' && isCurrentlyServing) {
        // Allow completing the active consultation even when paused
      } else {
        return res.status(400).json({ 
          success: false, 
          error: `Queue is currently paused.` 
        });
      }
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
            .eq('appointment_date', queueDate);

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
          .eq('appointment_date', queueDate)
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
          .eq('doctor_id', doctorId)
          .eq('clinic_id', clinicId)
          .eq('appointment_date', queueDate)
          .select()
          .maybeSingle();
        updatedToken = skipped;
        message = skipped ? `Token #${skipped.token_number} marked as SKIPPED` : 'Token not found in this doctor queue for today';
      } else {
        message = 'No active waiting token to skip';
      }
    }

    if (action === 'next-patient') {
      // Complete specifically the current active token if one is being served
      const tokenToCompleteId = activeServingToken?.id || queue.current_token_id;
      if (tokenToCompleteId) {
        await queryClient
          .from('tokens')
          .update({ status: 'completed', updated_at: new Date().toISOString() })
          .eq('id', tokenToCompleteId)
          .eq('status', 'in_progress');
      } else {
        // Fallback: If current_token_id wasn't set, complete at most one in_progress token
        const { data: activeToken } = await queryClient
          .from('tokens')
          .select('id')
          .eq('doctor_id', doctorId)
          .eq('status', 'in_progress')
          .eq('appointment_date', queueDate)
          .limit(1)
          .maybeSingle();

        if (activeToken) {
          await queryClient
            .from('tokens')
            .update({ status: 'completed', updated_at: new Date().toISOString() })
            .eq('id', activeToken.id);
        }
      }

      // If shift has ended or workday is over, do NOT pull in any new waiting patients (Zero Accidental Overtime)
      // Cleanly complete the ongoing consultation and close the queue.
      if (isShiftEnded) {
        await queryClient
          .from('queues')
          .update({ current_token_id: null, is_active: false, updated_at: new Date().toISOString() })
          .eq('id', queue.id);
        message = `Consultation completed for ${doctor.name}. Doctor's shift has ended.`;
      } else {
        const { data: nextToken } = await queryClient
          .from('tokens')
          .select('*, profiles(name, phone)')
          .eq('doctor_id', doctorId)
          .eq('status', 'waiting')
          .eq('appointment_date', queueDate)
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
          message = `Now serving Token #${nextToken.token_number}`;

          io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', {
            tokenNumber: nextToken.token_number,
            doctorName: doctor.name,
          });
          io.to(`clinic:${clinicId}`).emit('TOKEN_CALLED', {
            tokenNumber: nextToken.token_number,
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
    }

    const { count: remainingWaiting } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .eq('appointment_date', queueDate);

    const { data: currentToken } = await queryClient
      .from('tokens')
      .select('id, token_number, walk_in_patient_name, status, profiles(name)')
      .eq('doctor_id', doctorId)
      .in('status', ['in_progress', 'waiting'])
      .eq('appointment_date', queueDate)
      .order('token_number', { ascending: true })
      .limit(1)
      .single();

    const currentTokenPatientName = currentToken?.walk_in_patient_name || (currentToken?.profiles)?.name || null;

    const sanitizedUpdatedToken = updatedToken ? {
      id: updatedToken.id,
      tokenNumber: updatedToken.token_number,
      status: updatedToken.status,
      doctorId: updatedToken.doctor_id,
      clinicId: updatedToken.clinic_id,
      estimatedTime: updatedToken.estimated_time,
      appointmentDate: updatedToken.appointment_date,
    } : null;

    const publicQueueState = {
      doctorId,
      doctorName: doctor.name,
      clinicId,
      actionExecuted: action,
      message,
      currentTokenNumber: currentToken?.token_number || null,
      tokensRemaining: remainingWaiting || 0,
      updatedToken: sanitizedUpdatedToken,
    };

    const privateQueueState = {
      ...publicQueueState,
      currentTokenPatientName,
      updatedToken,
    };

    io.to(`doctor:${doctorId}`).emit('queue:updated', publicQueueState);
    io.to(`clinic:${clinicId}`).emit('queue:updated', publicQueueState);
    if (updatedToken?.id) {
      io.to(`token:${updatedToken.id}`).emit('token:updated', privateQueueState);
      io.to(`token:${updatedToken.id}`).emit('queue:updated', privateQueueState);
    }
    if (currentToken?.id) {
      io.to(`token:${currentToken.id}`).emit('token:updated', privateQueueState);
      io.to(`token:${currentToken.id}`).emit('queue:updated', privateQueueState);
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
      io.to(`doctor:${doctorId}`).emit(srsEvent, publicQueueState);
      io.to(`clinic:${clinicId}`).emit(srsEvent, publicQueueState);
      if (updatedToken?.id) io.to(`token:${updatedToken.id}`).emit(srsEvent, privateQueueState);
      if (currentToken?.id) io.to(`token:${currentToken.id}`).emit(srsEvent, privateQueueState);
      console.log(`📢 Emitted SRS Event '${srsEvent}' to rooms doctor:${doctorId} and clinic:${clinicId}`);
    }

    if (redisClient && redisClient.status === 'ready') {
      const keysToDelete = [
        `tokens:doctor:${doctorId}:${queueDate}`,
        `tokens:clinic:${clinicId}:${queueDate}`,
        `stats:clinic:${clinicId}:${queueDate}`,
        `tokens:doctor:${doctorId}:${today}`,
        `tokens:clinic:${clinicId}:${today}`,
        `stats:clinic:${clinicId}:${today}`
      ];
      await redisClient.del(...keysToDelete).catch(err => console.error('Redis invalidation error:', err));
    }

    return res.json({ success: true, data: privateQueueState });
  } catch (err) {
    captureRouteError(req, err, '/api/admin/queue/control');
    console.error('Error executing queue control:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to execute queue control' });
  }
});

// GET /api/queue/live/:doctorId (or /api/patient/queue/live/:doctorId)
// Public / Patient endpoint to retrieve complete real-time queue snapshot for a doctor
queueRouter.get('/live/:doctorId', optionalAuth, async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { date } = req.query; // e.g. ?date=2026-10-08

    if (date && typeof date === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    
    // Default to today if date is not provided
    let targetDate = date ? String(date).split('T')[0] : getLocalDate();
    const serverTime = new Date().toISOString();

    const queryClient = createAdminClient();
    const userId = req.user?.id; // Could be null if not logged in

    // Check if requester is a verified clinic admin
    let isClinicAdmin = false;
    if (userId) {
      const { data: userProfile } = await queryClient
        .from('profiles')
        .select('role, clinic_id')
        .eq('id', userId)
        .maybeSingle();

      if (userProfile && userProfile.role === 'admin') {
        // Will be verified against doctor.clinic_id once doctor is fetched below
        isClinicAdmin = (docClinicId) => userProfile.clinic_id === docClinicId;
      }
    }

    // Fetch Doctor details
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('id, name, specialization, image, clinic_id, is_available, avg_service_duration, max_tokens_per_day, working_days, start_time, end_time')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return res.status(404).json({ success: false, error: 'Doctor record not found' });
    }

    const todayStr = getLocalDate();
    const activeShiftDate = getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days);
    if (targetDate === todayStr) targetDate = activeShiftDate;

    const hasAdminAccess = typeof isClinicAdmin === 'function' ? isClinicAdmin(doctor.clinic_id) : false;

    // Fetch Queue state for target date
    const { data: queue } = await queryClient
      .from('queues')
      .select('*')
      .eq('doctor_id', doctorId)
      .eq('date', targetDate)
      .maybeSingle();

    // Check doctor schedule constraints
    let isScheduled = true;
    const targetDateObj = new Date(`${targetDate}T12:00:00Z`);
    const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const targetDbDayName = dbDaysOfWeek[targetDateObj.getUTCDay()];

    if (doctor.working_days && Array.isArray(doctor.working_days) && doctor.working_days.length > 0) {
      const allWorkingDaysString = JSON.stringify(doctor.working_days).toLowerCase();
      if (!allWorkingDaysString.includes(targetDbDayName.toLowerCase())) {
        isScheduled = false; // Doctor does not work on this day
      }
    }

    let isShiftEnded = false;
    if (targetDate === activeShiftDate && doctor.end_time) {
      const { currentHours, currentMinutes } = getLocalTimeParts();
      const currentTotal = currentHours * 60 + currentMinutes;
      const parsedStart = to24HourTime(doctor.start_time);
      const parsedEnd = to24HourTime(doctor.end_time);
      const [startHours, startMinutes] = (parsedStart || '00:00').split(':').map(Number);
      const [endHours, endMinutes] = parsedEnd.split(':').map(Number);
      const startTotal = startHours * 60 + (startMinutes || 0);
      const endTotal = endHours * 60 + (endMinutes || 0);
      isShiftEnded = startTotal > endTotal
        ? currentTotal > endTotal && currentTotal < startTotal
        : currentTotal > endTotal;
    }

    // Determine unified queue status
    let queueStatus = 'closed';
    if (!doctor.is_available) {
      queueStatus = 'unavailable';
    } else if (queue) {
      if (queue.is_paused) {
        queueStatus = 'paused';
      } else if (queue.is_active) {
        queueStatus = isScheduled && !isShiftEnded ? 'active' : 'closed';
      } else {
        queueStatus = (isScheduled && !isShiftEnded) ? 'open' : 'closed';
      }
    } else {
      queueStatus = (isScheduled && !isShiftEnded) ? 'open' : 'closed';
    }

    // Fetch all tokens for this doctor on target date
    const { data: tokens } = await queryClient
      .from('tokens')
      .select('id, token_number, patient_id, walk_in_patient_name, walk_in_patient_phone, status, estimated_time, created_at, profiles(name), payments(status, provider)')
      .eq('doctor_id', doctorId)
      .eq('appointment_date', targetDate)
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
      
      // Strict Privacy Masking:
      // Real patient name is visible ONLY to:
      // 1. Verified clinic administrator
      // 2. The patient who owns this token
      // Anonymous / other users see generic masked placeholder
      const isOwner = Boolean(userId && t.patient_id === userId);
      const canSeeName = hasAdminAccess || isOwner;
      const displayName = canSeeName ? realPatientName : (isWalkIn ? 'Walk-in' : 'Patient');

      // estimatedTime is null if paused
      const estimatedTime = queue?.is_paused ? null : format12HourTime(t.estimated_time);
      const estimatedAt = queue?.is_paused ? null : toIsoTimestamp(t.estimated_time);

      return {
        id: t.id,
        tokenNumber: t.token_number,
        payment: t.payments?.find(p => p.status === 'paid') || t.payments?.[0] || null,
        patientName: displayName,
        status: t.status,
        estimatedTime: estimatedTime,
        estimatedAt,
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
        isAvailable: Boolean(doctor.is_available && isScheduled),
        isScheduled,
        startTime: format12HourTime(doctor.start_time),
        endTime: format12HourTime(doctor.end_time),
        isQueueActive: queue?.is_active ?? true,
        isQueuePaused: queue?.is_paused ?? false,
        currentTokenNumber: currentToken?.token_number || null,
        // Privacy protection: expose full patient name only to clinic admin or the patient who owns the current token
        currentTokenPatientName: (() => {
          if (!currentToken) return null;
          const isServingRequester = Boolean(userId && currentToken.patient_id === userId);
          if (hasAdminAccess || isServingRequester) {
            return currentToken.walk_in_patient_name || currentToken.profiles?.name || 'Patient';
          }
          return 'Patient';
        })(),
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
    captureRouteError(req, err, '/api/patient/queue/live/[doctorId]');
    console.error('Error fetching live queue:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to fetch live queue' });
  }
});
