import express from 'express';
import { createAdminClient, requireAuth } from '../supabase.js';
import redisClient from '../redisClient.js';
import { executeMonitoredRpc, captureRouteError } from '../observability.js';
import { walkInSchema, patientBookingSchema } from '../schemas.js';
import { format12HourTime, toIsoTimestamp, getLocalDate, getLocalTimeParts, getActiveShiftDate, isDoctorWorkingOnDate, isShiftCurrentlyActive, computeScheduledSlotTime, DEFAULT_CLINIC_TIMEZONE } from '../utils/time.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';

export const tokensRouter = express.Router();

// Rate limiter: Max 6 booking attempts per user / IP per minute to prevent exhaustion & race scripts
const bookingRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 6,
  message: 'Too many booking attempts. Please slow down and try again in a minute.',
  errorCode: 'RATE_LIMIT_EXCEEDED',
  keyGenerator: (req) => `booking:${req.user?.id || req.ip || 'anon'}`
});

// Admin-tier rate limiter for walk-in issuance (e.g. 30 tokens/min) to prevent flood if admin token is compromised
const walkInRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many walk-in tokens issued. Please wait a moment.',
  errorCode: 'RATE_LIMIT_EXCEEDED',
  keyGenerator: (req) => `walkin:${req.user?.id || req.ip || 'admin'}`
});

const isValidUUID = (str) => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
};

const validateBookingDate = (targetDate, doctorWorkingDays, clinicWorkingDays = [], maxAdvanceDays = 15, timeZone, activeShiftDate) => {
  if (!targetDate || typeof targetDate !== 'string') return 'Invalid date format.';

  const todayStr = getLocalDate(timeZone);
  if (targetDate < todayStr && targetDate !== activeShiftDate) {
    return 'Cannot book appointments in the past.';
  }

  const [tY, tM, tD] = targetDate.split('-').map(Number);
  const [cY, cM, cD] = todayStr.split('-').map(Number);
  if (!tY || !tM || !tD) return 'Invalid date format.';

  const targetUtc = Date.UTC(tY, tM - 1, tD);
  const currentUtc = Date.UTC(cY, cM - 1, cD);
  const diffDays = Math.round((targetUtc - currentUtc) / (1000 * 60 * 60 * 24));

  if (diffDays > maxAdvanceDays) {
    return `Cannot book more than ${maxAdvanceDays} days in advance.`;
  }

  const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const fullDaysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayIndex = new Date(targetUtc).getUTCDay();
  const targetDbDayName = dbDaysOfWeek[dayIndex];
  const targetFullDayName = fullDaysOfWeek[dayIndex];

  // 1. Check clinic operating working days
  if (clinicWorkingDays && Array.isArray(clinicWorkingDays) && clinicWorkingDays.length > 0) {
    const allClinicDays = JSON.stringify(clinicWorkingDays).toLowerCase();
    if (!allClinicDays.includes(targetDbDayName.toLowerCase())) {
      return `Clinic is closed on ${targetFullDayName}s.`;
    }
  }

  // 2. Check doctor schedule working days
  if (doctorWorkingDays && Array.isArray(doctorWorkingDays) && doctorWorkingDays.length > 0) {
    const allWorkingDaysString = JSON.stringify(doctorWorkingDays).toLowerCase();
    if (!allWorkingDaysString.includes(targetDbDayName.toLowerCase())) {
      return `Doctor does not work on ${targetFullDayName}s.`;
    }
  }

  return null; // Valid
};

const bookTokenAtomically = async (queryClient, payload) => {
  const { data, error } = await executeMonitoredRpc(queryClient, 'book_token', {
    p_clinic_id: payload.clinicId,
    p_doctor_id: payload.doctorId,
    p_patient_id: payload.patientId ?? null,
    p_walk_in_patient_name: payload.walkInPatientName ?? null,
    p_walk_in_patient_phone: payload.walkInPatientPhone ?? null,
    p_status: payload.status,
    p_estimated_time: payload.estimatedTime ?? null,
    p_notes: payload.notes ?? null,
    p_appointment_date: payload.appointmentDate,
    p_set_queue_current: payload.setQueueCurrent ?? false,
  });

  if (error) {
    const message = error.message || '';
    if (message.includes('DAILY_CAP_REACHED')) {
      const capError = new Error('Daily appointment limit reached.');
      capError.errorCode = 'TOKEN_CAP_REACHED';
      throw capError;
    }
    if (message.includes('CLINIC_CLOSED_ON_DAY')) {
      const closedError = new Error('Clinic is closed on the selected date.');
      closedError.errorCode = 'CLINIC_CLOSED';
      throw closedError;
    }
    if (message.includes('DOCTOR_OR_CLINIC_ON_LEAVE')) {
      const leaveError = new Error('Doctor or clinic is scheduled on leave/holiday for this date.');
      leaveError.errorCode = 'DOCTOR_ON_LEAVE';
      throw leaveError;
    }
    if (message.includes('DOCTOR_UNAVAILABLE')) {
      const unavailError = new Error('Doctor is currently unavailable for bookings.');
      unavailError.errorCode = 'DOCTOR_ON_BREAK';
      throw unavailError;
    }
    if (message.includes('QUEUE_PAUSED')) {
      const pausedError = new Error('The queue for this date is currently paused or closed.');
      pausedError.errorCode = 'QUEUE_PAUSED';
      throw pausedError;
    }
    if (message.includes('ALREADY_BOOKED')) {
      const duplicateError = new Error('You already have an active token.');
      duplicateError.errorCode = 'ALREADY_BOOKED';
      throw duplicateError;
    }
    if (message.includes('PAST_DATE_NOT_ALLOWED')) {
      const pastError = new Error('Cannot book appointments in the past.');
      pastError.errorCode = 'DATE_OUT_OF_RANGE';
      throw pastError;
    }
    if (message.includes('DATE_EXCEEDS_MAX_ADVANCE')) {
      const futureError = new Error('Selected date exceeds the clinic advance booking limit.');
      futureError.errorCode = 'DATE_OUT_OF_RANGE';
      throw futureError;
    }
    if (message.includes('DOCTOR_NOT_WORKING_ON_DAY')) {
      const docDayError = new Error('Doctor does not work on the selected day.');
      docDayError.errorCode = 'DOCTOR_NOT_WORKING_ON_DAY';
      throw docDayError;
    }
    if (message.includes('PATIENT_DOCTOR_LIMIT_REACHED')) {
      const limitError = new Error('You already have an active or upcoming appointment with this doctor.');
      limitError.errorCode = 'PATIENT_DOCTOR_LIMIT_REACHED';
      throw limitError;
    }
    if (message.includes('PATIENT_TOTAL_LIMIT_REACHED')) {
      const limitError = new Error('You have reached the maximum allowed upcoming appointments (3). Please complete or cancel an existing appointment first.');
      limitError.errorCode = 'PATIENT_TOTAL_LIMIT_REACHED';
      throw limitError;
    }
    throw error;
  }

  return Array.isArray(data) ? data[0] : data;
};

// POST /api/tokens/walk-in
tokensRouter.post('/walk-in', requireAuth, walkInRateLimiter, async (req, res) => {
  try {
    const validation = walkInSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        success: false, 
        error: validation.error.errors.map(e => e.message).join(', ') 
      });
    }

    const { doctorId, patientName, patientPhone, notes, appointmentDate } = validation.data;
    const io = req.app.get('io');
    const user = req.user;

    const queryClient = createAdminClient();

    // Security Check: Only admins can issue walk-in tokens
    if (!user) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Admin login required' });
    }

    const { data: profile } = await queryClient.from('profiles').select('clinic_id, role').eq('id', user.id).single();
    if (!profile || profile.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Unauthorized.' });
    }
    
    const clinicId = profile.clinic_id;
    if (!clinicId) {
      return res.status(400).json({ success: false, error: 'No clinic assigned.' });
    }

    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('*, clinics(clinic_name, working_days, open_time, close_time, advance_booking_days)')
      .eq('id', doctorId)
      .single();
    if (docErr || !doctor) return res.status(404).json({ success: false, error: 'Doctor record not found' });

    // Validate that the admin's clinic matches the doctor's clinic
    if (clinicId && doctor.clinic_id !== clinicId) {
      return res.status(403).json({ success: false, error: 'Doctor not in your clinic.' });
    }

    const today = getLocalDate();
    const activeShiftDate = getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days);
    const requestedDate = appointmentDate || today;
    const targetDate = requestedDate === today ? activeShiftDate : requestedDate;

    const clinicWorkingDays = doctor.clinics?.working_days || [];
    const advanceBookingLimit = doctor.clinics?.advance_booking_days ?? 15;
    const dateValidationError = validateBookingDate(targetDate, doctor.working_days, clinicWorkingDays, advanceBookingLimit, undefined, activeShiftDate);
    if (dateValidationError) {
      return res.status(400).json({ success: false, error: dateValidationError });
    }

    // Check clinic holidays or doctor leaves
    const { data: existingLeave } = await queryClient
      .from('clinic_leaves')
      .select('id, reason')
      .eq('clinic_id', doctor.clinic_id)
      .or(`doctor_id.is.null,doctor_id.eq.${doctorId}`)
      .eq('date', targetDate)
      .limit(1)
      .maybeSingle();

    if (existingLeave) {
      return res.status(400).json({
        success: false,
        error: existingLeave.reason ? `Clinic or doctor unavailable: ${existingLeave.reason}` : 'Doctor or clinic is scheduled on leave/holiday on this date.',
        errorCode: 'DOCTOR_ON_LEAVE'
      });
    }

    // Availability & Queue Pause Check for same-day walk-in tokens
    if (targetDate === activeShiftDate) {
      if (doctor.is_available === false) {
        return res.status(400).json({
          success: false,
          error: `Dr. ${doctor.name} is temporarily unavailable. Live queue booking will resume shortly.`,
          errorCode: 'DOCTOR_ON_BREAK',
        });
      }

      const { data: queue } = await queryClient
        .from('queues')
        .select('is_paused, is_active')
        .eq('doctor_id', doctorId)
        .eq('date', today)
        .maybeSingle();

      if (queue && (queue.is_paused || queue.is_active === false)) {
        return res.status(400).json({
          success: false,
          error: `Dr. ${doctor.name}'s queue is currently paused. Walk-in tokens cannot be issued right now.`,
          errorCode: 'QUEUE_PAUSED',
        });
      }
    }

    const isFuture = targetDate > today;

    const { count: waitingAheadCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .eq('appointment_date', targetDate);

    // Check if doctor is already serving an active in-progress patient today
    const { data: activeInProgressToken } = await queryClient
      .from('tokens')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('status', 'in_progress')
      .eq('appointment_date', targetDate)
      .limit(1)
      .maybeSingle();

    // Walk-ins automatically start serving immediately only if:
    // 1. It is today and within the doctor's scheduled working day
    // 2. The doctor's shift is currently active (start_time <= now <= end_time)
    // 3. The doctor is marked available and not serving another active patient
    // 4. There are no other patients waiting ahead
    const shiftDate = new Date(`${targetDate}T12:00:00Z`);
    const isShiftActive = isDoctorWorkingOnDate(doctor.working_days, shiftDate) && isShiftCurrentlyActive(doctor.start_time, doctor.end_time);
    const shouldAutoServe = !isFuture && isShiftActive && doctor.is_available !== false && !activeInProgressToken && (waitingAheadCount || 0) === 0;
    const initialStatus = shouldAutoServe ? 'in_progress' : 'waiting';

    const avgDurationMins = doctor.avg_service_duration || 15;
    const tokensAhead = isFuture ? null : (waitingAheadCount || 0);
    const estimatedWaitMinutes = isFuture ? null : ((waitingAheadCount || 0) * avgDurationMins);
    
    let estimatedTime = null;
    if (!isFuture) {
      estimatedTime = new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();
    } else {
      const scheduledSlot = computeScheduledSlotTime(
        targetDate,
        (waitingAheadCount || 0) + 1,
        doctor.start_time,
        avgDurationMins,
        DEFAULT_CLINIC_TIMEZONE,
        doctor.end_time
      );
      if (scheduledSlot?.exceedsShift) {
        return res.status(400).json({
          success: false,
          error: `Dr. ${doctor.name}'s schedule for this date is full (shift ends at ${format12HourTime(doctor.end_time)}).`,
          errorCode: 'SHIFT_LIMIT_REACHED'
        });
      }
      estimatedTime = scheduledSlot?.isoSlot || null;
    }

    let token;
    try {
      token = await bookTokenAtomically(queryClient, {
        clinicId,
        doctorId,
        patientId: null,
        walkInPatientName: patientName,
        walkInPatientPhone: patientPhone || '',
        status: initialStatus,
        estimatedTime,
        notes: notes || 'Walk-in Patient',
        appointmentDate: targetDate,
        setQueueCurrent: shouldAutoServe,
      });
    } catch (err) {
      if (err?.errorCode === 'TOKEN_CAP_REACHED') {
        return res.status(400).json({ success: false, error: 'Daily appointment limit reached.', errorCode: 'TOKEN_CAP_REACHED' });
      }
      if (err?.errorCode === 'DATE_OUT_OF_RANGE') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'DATE_OUT_OF_RANGE' });
      }
      if (err?.errorCode === 'DOCTOR_NOT_WORKING_ON_DAY') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'DOCTOR_NOT_WORKING_ON_DAY' });
      }
      if (err?.errorCode === 'CLINIC_CLOSED') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'CLINIC_CLOSED' });
      }
      if (err?.errorCode === 'DOCTOR_ON_LEAVE') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'DOCTOR_ON_LEAVE' });
      }
      if (err?.errorCode === 'QUEUE_PAUSED') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'QUEUE_PAUSED' });
      }
      throw err;
    }

    if (!token) throw new Error('Failed to insert walk-in token');

    // Public payload for broad broadcasts (omits sensitive PII)
    const publicTokenPayload = {
      id: token.id,
      tokenNumber: token.token_number,
      clinicId: token.clinic_id,
      doctorId: token.doctor_id,
      doctorName: doctor.name,
      doctorImage: doctor.image || '',
      status: token.status,
      queueStatus: isFuture ? 'scheduled' : 'open',
      estimatedTime: estimatedTime ? format12HourTime(estimatedTime) : null,
      estimatedAt: toIsoTimestamp(estimatedTime),
      tokensAhead,
      estimatedWaitMinutes,
      tokenType: 'walk_in',
      isWalkIn: true,
      createdAt: token.created_at,
      appointmentDate: token.appointment_date,
    };

    // Full payload containing patient contact details
    const responsePayload = {
      ...publicTokenPayload,
      patientName: token.walk_in_patient_name,
      patientPhone: token.walk_in_patient_phone,
    };

    const publicQueueUpdatePayload = {
      doctorId,
      clinicId,
      tokenNumber: token.token_number,
      currentTokenNumber: shouldAutoServe ? token.token_number : null,
      activeTokenId: shouldAutoServe ? token.id : null,
      token: publicTokenPayload,
      actionExecuted: shouldAutoServe ? 'auto-start-serving' : 'token-created',
    };

    const privateQueueUpdatePayload = {
      ...publicQueueUpdatePayload,
      currentTokenPatientName: shouldAutoServe ? token.walk_in_patient_name : null,
    };

    io.to(`doctor:${doctorId}`).emit('token:created', {
      tokenNumber: publicTokenPayload.tokenNumber,
      status: publicTokenPayload.status,
      doctorId: publicTokenPayload.doctorId,
      clinicId: publicTokenPayload.clinicId,
      estimatedTime: publicTokenPayload.estimatedTime,
      appointmentDate: publicTokenPayload.appointmentDate,
      tokensAhead: publicTokenPayload.tokensAhead,
    });
    io.to(`clinic:${clinicId}`).emit('token:created', {
      tokenNumber: publicTokenPayload.tokenNumber,
      status: publicTokenPayload.status,
      doctorId: publicTokenPayload.doctorId,
      clinicId: publicTokenPayload.clinicId,
      estimatedTime: publicTokenPayload.estimatedTime,
      appointmentDate: publicTokenPayload.appointmentDate,
      tokensAhead: publicTokenPayload.tokensAhead,
    });
    io.to(`token:${token.id}`).emit('token:created', responsePayload);

    io.to(`doctor:${doctorId}`).emit('queue:updated', publicQueueUpdatePayload);
    io.to(`clinic:${clinicId}`).emit('queue:updated', publicQueueUpdatePayload);
    io.to(`token:${token.id}`).emit('queue:updated', privateQueueUpdatePayload);

    if (shouldAutoServe) {
      io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', publicQueueUpdatePayload);
      io.to(`clinic:${clinicId}`).emit('TOKEN_CALLED', publicQueueUpdatePayload);
      io.to(`token:${token.id}`).emit('TOKEN_CALLED', privateQueueUpdatePayload);
    }

    io.to(`doctor:${doctorId}`).emit('ETA_UPDATED', { doctorId, clinicId });
    io.to(`clinic:${clinicId}`).emit('ETA_UPDATED', { doctorId, clinicId });

    if (redisClient && redisClient.status === 'ready') {
      const keysToDelete = [
        `tokens:doctor:${doctorId}:${targetDate}`,
        `tokens:clinic:${clinicId}:${targetDate}`,
        `stats:clinic:${clinicId}:${targetDate}`
      ];
      await redisClient.del(...keysToDelete).catch(err => console.error('Redis invalidation error:', err));
    }

    res.status(201).json({ success: true, message: `Walk-in Token #${token.token_number} issued successfully!`, data: responsePayload });
  } catch (err) {
    captureRouteError(req, err, '/api/admin/tokens/walk-in');
    console.error('Walk-in Token Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to issue walk-in token' });
  }
});

// POST /api/tokens
tokensRouter.post('/', requireAuth, bookingRateLimiter, async (req, res) => {
  try {
    const validation = patientBookingSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        success: false, 
        error: validation.error.errors.map(e => e.message).join(', ') 
      });
    }

    const { doctorId, clinicId, notes, appointmentDate } = validation.data;
    const io = req.app.get('io');
    const user = req.user;
    const targetUserId = user?.id;

    if (!targetUserId) return res.status(401).json({ success: false, error: 'Unauthorized: Patient login required' });

    const queryClient = createAdminClient();

    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('*, clinics(clinic_name, working_days, open_time, close_time, advance_booking_days)')
      .eq('id', doctorId)
      .single();
    if (docErr || !doctor) return res.status(404).json({ success: false, error: 'Selected doctor profile not found', errorCode: 'DOCTOR_UNAVAILABLE' });

    // Validate and enforce tenant consistency: doctor's clinic must match supplied clinicId (if provided)
    if (clinicId && doctor.clinic_id && doctor.clinic_id !== clinicId) {
      return res.status(400).json({ success: false, error: 'Doctor does not belong to the selected clinic' });
    }
    const actualClinicId = doctor.clinic_id || clinicId;

    const { data: patientProfile } = await queryClient.from('profiles').select('name, phone, email').eq('id', targetUserId).single();

    const today = getLocalDate();
    const activeShiftDate = getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days);
    const requestedDate = appointmentDate || today;
    const targetDate = requestedDate === today ? activeShiftDate : requestedDate;

    const clinicWorkingDays = doctor.clinics?.working_days || [];
    const advanceBookingLimit = doctor.clinics?.advance_booking_days ?? 15;
    const dateValidationError = validateBookingDate(targetDate, doctor.working_days, clinicWorkingDays, advanceBookingLimit, undefined, activeShiftDate);
    if (dateValidationError) {
      return res.status(400).json({ success: false, error: dateValidationError, errorCode: 'DATE_OUT_OF_RANGE' });
    }

    // Check clinic holidays or doctor leaves
    const { data: existingLeave } = await queryClient
      .from('clinic_leaves')
      .select('id, reason')
      .eq('clinic_id', actualClinicId)
      .or(`doctor_id.is.null,doctor_id.eq.${doctorId}`)
      .eq('date', targetDate)
      .limit(1)
      .maybeSingle();

    if (existingLeave) {
      return res.status(400).json({
        success: false,
        error: existingLeave.reason ? `Clinic or doctor unavailable: ${existingLeave.reason}` : 'Doctor or clinic is scheduled on leave/holiday on this date.',
        errorCode: 'DOCTOR_ON_LEAVE'
      });
    }

    if (targetDate === activeShiftDate && doctor.end_time) {
      const { currentHours, currentMinutes } = getLocalTimeParts();
      const [endHours, endMinutes] = doctor.end_time.split(':').map(Number);
      
      const isOvernight = doctor.start_time && (parseInt(doctor.start_time.split(':')[0]) > endHours);
      let isShiftEnded = false;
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
      
      if (isShiftEnded) {
        return res.status(400).json({ success: false, error: 'The queue is closed for today.', errorCode: 'QUEUE_CLOSED' });
      }
    }

    // Availability & Queue Pause Check for both same-day and future patient bookings
    if (doctor.is_available === false) {
      return res.status(400).json({
        success: false,
        error: `Dr. ${doctor.name} is currently unavailable for bookings.`,
        errorCode: 'DOCTOR_ON_BREAK',
      });
    }

    const { data: queue } = await queryClient
      .from('queues')
      .select('is_paused, is_active')
      .eq('doctor_id', doctorId)
      .eq('date', targetDate)
      .maybeSingle();

    if (queue && (queue.is_paused || queue.is_active === false)) {
      return res.status(400).json({
        success: false,
        error: targetDate === activeShiftDate
          ? `Dr. ${doctor.name}'s queue is currently paused. Live queue booking will resume shortly.`
          : `Dr. ${doctor.name}'s queue for this date is currently paused or closed.`,
        errorCode: 'QUEUE_PAUSED',
      });
    }

    const { data: activePatientToken } = await queryClient
      .from('tokens')
      .select('id')
      .eq('patient_id', targetUserId)
      .eq('doctor_id', doctorId) // Ensure they can still book DIFFERENT doctors on the same day
      .in('status', ['waiting', 'in_progress'])
      .eq('appointment_date', targetDate)
      .limit(1)
      .maybeSingle();

    if (activePatientToken) {
      return res.status(400).json({ success: false, error: 'You already have an active token.', errorCode: 'ALREADY_BOOKED' });
    }

    // Capacity abuse guard 1: Patient cannot hold multiple active bookings with the same doctor
    const { count: activeSameDoctorFutureCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', targetUserId)
      .eq('doctor_id', doctorId)
      .gte('appointment_date', today)
      .in('status', ['waiting', 'in_progress']);

    if (activeSameDoctorFutureCount && activeSameDoctorFutureCount >= 1) {
      return res.status(400).json({
        success: false,
        error: 'You already have an active or upcoming appointment with this doctor.',
        errorCode: 'PATIENT_DOCTOR_LIMIT_REACHED'
      });
    }

    // Capacity abuse guard 2: Patient cannot hold more than 3 active bookings across all doctors
    const { count: activeTotalFutureCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', targetUserId)
      .gte('appointment_date', today)
      .in('status', ['waiting', 'in_progress']);

    if (activeTotalFutureCount && activeTotalFutureCount >= 3) {
      return res.status(400).json({
        success: false,
        error: 'You have reached the maximum allowed upcoming appointments (3). Please complete or cancel an existing appointment first.',
        errorCode: 'PATIENT_TOTAL_LIMIT_REACHED'
      });
    }

    const initialStatus = 'waiting';
    const shouldAutoServe = false;

    const { count: waitingAheadCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .eq('appointment_date', targetDate);

    const avgDurationMins = doctor.avg_service_duration || 15;
    // Derive isFuture authoritatively from target calendar date vs today in clinic timezone
    const isFuture = targetDate > today;
    
    const tokensAhead = isFuture ? null : (waitingAheadCount || 0);
    const estimatedWaitMinutes = isFuture ? null : ((waitingAheadCount || 0) * avgDurationMins);
    
    // For today: dynamic wait calculation from current moment
    // For future dates: scheduled time slot based on doctor's shift start_time + tokens ahead
    let estimatedTime = null;
    if (!isFuture) {
      estimatedTime = new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();
    } else {
      const scheduledSlot = computeScheduledSlotTime(
        targetDate,
        (waitingAheadCount || 0) + 1,
        doctor.start_time,
        avgDurationMins,
        DEFAULT_CLINIC_TIMEZONE,
        doctor.end_time
      );
      if (scheduledSlot?.exceedsShift) {
        return res.status(400).json({
          success: false,
          error: `Dr. ${doctor.name}'s schedule for this date is full (shift ends at ${format12HourTime(doctor.end_time)}).`,
          errorCode: 'SHIFT_LIMIT_REACHED'
        });
      }
      estimatedTime = scheduledSlot?.isoSlot || null;
    }

    let token;
    try {
      token = await bookTokenAtomically(queryClient, {
        clinicId: actualClinicId,
        doctorId,
        patientId: targetUserId,
        status: initialStatus,
        estimatedTime,
        notes: notes || null,
        appointmentDate: targetDate,
        setQueueCurrent: shouldAutoServe,
      });
    } catch (err) {
      if (err?.errorCode === 'TOKEN_CAP_REACHED') {
        return res.status(400).json({ success: false, error: 'Daily appointment limit reached.', errorCode: 'TOKEN_CAP_REACHED' });
      }
      if (err?.errorCode === 'ALREADY_BOOKED') {
        return res.status(400).json({ success: false, error: 'You already have an active token.', errorCode: 'ALREADY_BOOKED' });
      }
      if (err?.errorCode === 'DATE_OUT_OF_RANGE') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'DATE_OUT_OF_RANGE' });
      }
      if (err?.errorCode === 'DOCTOR_NOT_WORKING_ON_DAY') {
        return res.status(400).json({ success: false, error: err.message, errorCode: 'DOCTOR_NOT_WORKING_ON_DAY' });
      }
      if (err?.errorCode === 'PATIENT_DOCTOR_LIMIT_REACHED') {
        return res.status(400).json({ success: false, error: 'You already have an active or upcoming appointment with this doctor.', errorCode: 'PATIENT_DOCTOR_LIMIT_REACHED' });
      }
      if (err?.errorCode === 'PATIENT_TOTAL_LIMIT_REACHED') {
        return res.status(400).json({ success: false, error: 'You have reached the maximum allowed upcoming appointments (3). Please complete or cancel an existing appointment first.', errorCode: 'PATIENT_TOTAL_LIMIT_REACHED' });
      }
      throw err;
    }

    if (!token) throw new Error('Failed to insert token');

    // Public payload for broadcasts (omits sensitive PII)
    const publicTokenPayload = {
      id: token.id,
      tokenNumber: token.token_number,
      clinicId: token.clinic_id,
      clinicName: doctor.clinics?.clinic_name || '',
      doctorId: token.doctor_id,
      doctorName: doctor.name,
      doctorImage: doctor.image || '',
      specialization: doctor.specialization,
      tokenType: 'online_app',
      isWalkIn: false,
      status: token.status,
      queueStatus: isFuture ? 'scheduled' : 'open',
      estimatedTime: estimatedTime ? format12HourTime(estimatedTime) : null,
      estimatedAt: toIsoTimestamp(estimatedTime),
      tokensAhead,
      estimatedWaitMinutes,
      createdAt: token.created_at,
      appointmentDate: token.appointment_date,
    };

    const responsePayload = {
      ...publicTokenPayload,
      patientId: token.patient_id,
      patientName: patientProfile?.name || 'Patient',
      patientPhone: patientProfile?.phone || '',
    };

    const publicQueueUpdatePayload = {
      doctorId,
      clinicId: actualClinicId,
      tokenNumber: token.token_number,
      currentTokenNumber: shouldAutoServe ? token.token_number : null,
      activeTokenId: shouldAutoServe ? token.id : null,
      token: publicTokenPayload,
      actionExecuted: shouldAutoServe ? 'auto-start-serving' : 'token-created',
    };

    const privateQueueUpdatePayload = {
      ...publicQueueUpdatePayload,
      currentTokenPatientName: shouldAutoServe ? patientProfile?.name || 'Patient' : null,
    };

    io.to(`doctor:${doctorId}`).emit('token:created', {
      tokenNumber: publicTokenPayload.tokenNumber,
      status: publicTokenPayload.status,
      doctorId: publicTokenPayload.doctorId,
      clinicId: publicTokenPayload.clinicId,
      estimatedTime: publicTokenPayload.estimatedTime,
      appointmentDate: publicTokenPayload.appointmentDate,
      tokensAhead: publicTokenPayload.tokensAhead,
    });
    io.to(`clinic:${actualClinicId}`).emit('token:created', {
      tokenNumber: publicTokenPayload.tokenNumber,
      status: publicTokenPayload.status,
      doctorId: publicTokenPayload.doctorId,
      clinicId: publicTokenPayload.clinicId,
      estimatedTime: publicTokenPayload.estimatedTime,
      appointmentDate: publicTokenPayload.appointmentDate,
      tokensAhead: publicTokenPayload.tokensAhead,
    });
    io.to(`token:${token.id}`).emit('token:created', responsePayload);

    io.to(`doctor:${doctorId}`).emit('queue:updated', publicQueueUpdatePayload);
    io.to(`clinic:${actualClinicId}`).emit('queue:updated', publicQueueUpdatePayload);
    io.to(`token:${token.id}`).emit('queue:updated', privateQueueUpdatePayload);

    if (shouldAutoServe) {
      io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', publicQueueUpdatePayload);
      io.to(`clinic:${actualClinicId}`).emit('TOKEN_CALLED', publicQueueUpdatePayload);
      io.to(`token:${token.id}`).emit('TOKEN_CALLED', privateQueueUpdatePayload);
    }

    io.to(`doctor:${doctorId}`).emit('ETA_UPDATED', { doctorId, clinicId: actualClinicId });
    io.to(`clinic:${actualClinicId}`).emit('ETA_UPDATED', { doctorId, clinicId: actualClinicId });

    if (redisClient && redisClient.status === 'ready') {
      const keysToDelete = [
        `tokens:doctor:${doctorId}:${targetDate}`,
        `tokens:clinic:${actualClinicId}:${targetDate}`,
        `stats:clinic:${actualClinicId}:${targetDate}`
      ];
      await redisClient.del(...keysToDelete).catch(err => console.error('Redis invalidation error:', err));
    }

    res.status(201).json({ success: true, message: `Token #${token.token_number} booked successfully!`, data: responsePayload });
  } catch (err) {
    captureRouteError(req, err, '/api/patient/tokens');
    console.error('Token Booking Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to book token' });
  }
});

// GET /api/tokens
tokensRouter.get('/', requireAuth, async (req, res) => {
  try {
    const { doctorId: rawDoctorId, clinicId: rawClinicId, userId: rawUserId, patientId: rawPatientId } = req.query;
    const user = req.user;

    const doctorId = isValidUUID(rawDoctorId) ? rawDoctorId.trim() : null;
    const clinicId = isValidUUID(rawClinicId) ? rawClinicId.trim() : null;
    const userId = isValidUUID(rawUserId || rawPatientId) ? (rawUserId || rawPatientId).trim() : null;

    const queryClient = createAdminClient();
    let query = queryClient
      .from('tokens')
      .select('*, profiles(name, phone, email), doctors(name, specialization, image, avg_service_duration), clinics(clinic_name, address, city)')
      .order('token_number', { ascending: true });

    // Security Check: Enforce data isolation
    let isAdmin = false;
    let userClinicId = null;
    if (user) {
      const { data: profile } = await queryClient.from('profiles').select('clinic_id, role').eq('id', user.id).single();
      if (profile && profile.role === 'admin') {
        isAdmin = true;
        userClinicId = profile.clinic_id;
      }
    }

    if (doctorId) query = query.eq('doctor_id', doctorId);
    if (clinicId) query = query.eq('clinic_id', clinicId);

    if (isAdmin) {
      if (!userClinicId) {
        return res.status(403).json({ success: false, error: 'Unauthorized: Admin has no clinic assigned' });
      }
      query = query.eq('clinic_id', userClinicId);
    } else if (user?.id) {
      // SECURITY FIX: Must always enforce patient isolation for non-admins
      query = query.eq('patient_id', user.id);
    }

    const { data: tokens, error } = await query;
    if (error) throw error;

    const formattedTokens = (tokens || []).map((t) => {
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
        estimatedTime: format12HourTime(t.estimated_time),
        estimatedAt: toIsoTimestamp(t.estimated_time),
        notes: t.notes || '',
        createdAt: t.created_at,
      };
    });

    res.json({ success: true, count: formattedTokens.length, data: formattedTokens });
  } catch (err) {
    captureRouteError(req, err, '/api/patient/tokens');
    console.error('Token GET Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to retrieve tokens' });
  }
});

// GET /api/tokens/:id
tokensRouter.get('/:id', requireAuth, async (req, res) => {
  try {
    const { id: tokenId } = req.params;
    const queryClient = createAdminClient();

    const { data: token, error: tokenErr } = await queryClient
      .from('tokens')
      .select('*, doctors(name, specialization, avg_service_duration, image), clinics(clinic_name, address, city, phone)')
      .eq('id', tokenId)
      .single();

    if (tokenErr || !token) return res.status(404).json({ success: false, error: 'Token record not found' });

    // Authorization Check: Only token owner or admin of the clinic can view details
    let isAuthorized = false;
    if (req.user) {
      if (token.patient_id === req.user.id) {
        isAuthorized = true;
      } else {
        const { data: profile } = await queryClient.from('profiles').select('clinic_id, role').eq('id', req.user.id).single();
        if (profile?.role === 'admin' && profile?.clinic_id === token.clinic_id) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ success: false, error: 'Unauthorized: You do not have permission to view this token' });
    }

    const doctorId = token.doctor_id;
    const targetDate = token.appointment_date;

    const { data: currentToken } = await queryClient
      .from('tokens')
      .select('token_number, status')
      .eq('doctor_id', doctorId)
      .eq('status', 'in_progress')
      .eq('appointment_date', targetDate)
      .limit(1)
      .single();

    const { count: aheadCount } = await queryClient
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'waiting')
      .lt('token_number', token.token_number)
      .eq('appointment_date', targetDate);

    const tokensAhead = aheadCount || 0;
    const avgDurationMins = token.doctors?.avg_service_duration || 15;
    const estimatedWaitMinutes = tokensAhead * avgDurationMins;

    res.json({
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
          estimatedTime: format12HourTime(token.estimated_time),
          estimatedAt: toIsoTimestamp(token.estimated_time),
        },
        createdAt: token.created_at,
      },
    });
  } catch (err) {
    captureRouteError(req, err, '/api/patient/tokens/[id]');
    console.error('Token GET /:id Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to track token' });
  }
});

// PATCH /api/tokens/:id/cancel
tokensRouter.patch('/:id/cancel', requireAuth, async (req, res) => {
  try {
    const { id: tokenId } = req.params;
    const io = req.app.get('io');
    const queryClient = createAdminClient();

    const { data: token } = await queryClient.from('tokens').select('*').eq('id', tokenId).single();
    if (!token) return res.status(404).json({ success: false, error: 'Token record not found' });
    
    // Strict status control: Cannot cancel completed OR in-progress tokens
    if (token.status === 'completed') {
      return res.status(400).json({ success: false, error: 'Cannot cancel a completed token' });
    }
    if (token.status === 'in_progress') {
      return res.status(400).json({ success: false, error: 'Cannot cancel a token that is currently in progress.' });
    }
    if (token.status === 'cancelled') {
      return res.status(400).json({ success: false, error: 'Token is already cancelled.' });
    }

    // Security Check: Only the patient who owns the token, or an admin of the clinic, can cancel it.
    let isAuthorized = false;
    if (req.user) {
      if (token.patient_id === req.user.id) {
        isAuthorized = true; // Patient owns token
      } else {
        const { data: profile } = await queryClient.from('profiles').select('clinic_id, role').eq('id', req.user.id).single();
        if (profile && profile.role === 'admin' && profile.clinic_id === token.clinic_id) {
          isAuthorized = true; // Admin of the clinic
        }
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ success: false, error: 'Cannot cancel this token.' });
    }

    const { data: updatedToken, error: updateErr } = await queryClient
      .from('tokens')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', tokenId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    // Sync cancelled status with appointments table if linked
    await queryClient
      .from('appointments')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('token_id', tokenId);

    // Defense-in-depth: If queue.current_token_id pointed to this token, clear it to avoid queue corruption
    await queryClient
      .from('queues')
      .update({ current_token_id: null, updated_at: new Date().toISOString() })
      .eq('current_token_id', tokenId);

    io.to(`doctor:${token.doctor_id}`).emit('queue:updated', {
      doctorId: token.doctor_id,
      clinicId: token.clinic_id,
      cancelledTokenNumber: token.token_number,
    });
    io.to(`clinic:${token.clinic_id}`).emit('queue:updated', {
      doctorId: token.doctor_id,
      clinicId: token.clinic_id,
      cancelledTokenNumber: token.token_number,
    });
    io.to(`token:${tokenId}`).emit('token:updated', { id: updatedToken.id, status: updatedToken.status });
    io.to(`doctor:${token.doctor_id}`).emit('ETA_UPDATED', { doctorId: token.doctor_id, clinicId: token.clinic_id });
    io.to(`clinic:${token.clinic_id}`).emit('ETA_UPDATED', { doctorId: token.doctor_id, clinicId: token.clinic_id });

    const targetDate = token.appointment_date;
    if (redisClient && redisClient.status === 'ready') {
      const keysToDelete = [
        `tokens:doctor:${token.doctor_id}:${targetDate}`,
        `tokens:clinic:${token.clinic_id}:${targetDate}`,
        `stats:clinic:${token.clinic_id}:${targetDate}`
      ];
      await redisClient.del(...keysToDelete).catch(err => console.error('Redis invalidation error:', err));
    }

    res.json({
      success: true,
      message: `Token #${token.token_number} has been cancelled successfully.`,
      data: { id: updatedToken.id, tokenNumber: updatedToken.token_number, status: updatedToken.status },
    });
  } catch (err) {
    captureRouteError(req, err, '/api/patient/tokens/[id]/cancel');
    console.error('Token Cancel Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to cancel token' });
  }
});
