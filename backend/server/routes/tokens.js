import express from 'express';
import { createAdminClient, requireAuth } from '../supabase.js';
import redisClient from '../redisClient.js';
import { walkInSchema, patientBookingSchema } from '../schemas.js';
import { format12HourTime } from '../utils/time.js';

export const tokensRouter = express.Router();

const isValidUUID = (str) => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
};

const validateBookingDate = (targetDate, doctorWorkingDays, maxAdvanceDays = 15) => {
  const target = new Date(targetDate);
  if (isNaN(target.getTime())) return 'Invalid date format.';

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffTime = target.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  // Allow a 1-day buffer for timezone differences between server and client
  if (diffDays < -1) {
    return 'Cannot book appointments in the past.';
  }

  if (diffDays > maxAdvanceDays) {
    return `Cannot book more than ${maxAdvanceDays} days in advance.`;
  }

  if (doctorWorkingDays && Array.isArray(doctorWorkingDays) && doctorWorkingDays.length > 0) {
    // The database stores 3-letter abbreviations: "Sun", "Mon", "Tue"
    const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const fullDaysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    
    const dayIndex = target.getUTCDay();
    const targetDbDayName = dbDaysOfWeek[dayIndex];
    const targetFullDayName = fullDaysOfWeek[dayIndex];
    
    // Convert the entire array to a single lowercase string for robust matching
    const allWorkingDaysString = JSON.stringify(doctorWorkingDays).toLowerCase();
    
    // Check if the 3-letter day abbreviation exists in the DB string
    if (!allWorkingDaysString.includes(targetDbDayName.toLowerCase())) {
      return `Doctor does not work on ${targetFullDayName}s.`;
    }
  }

  return null; // Valid
};

const generateAtomicTokenNumber = async (doctorId, targetDate, queryClient) => {
  if (redisClient && redisClient.status === 'ready') {
    const counterKey = `token_counter:${doctorId}:${targetDate}`;
    let tokenNumber = await redisClient.incr(counterKey);
    
    if (tokenNumber === 1) {
      // Sync with DB to be absolutely safe (in case Redis was flushed but DB has data)
      const { count } = await queryClient.from('tokens').select('id', { count: 'exact', head: true }).eq('doctor_id', doctorId).eq('appointment_date', targetDate);
      if (count > 0) {
        tokenNumber = count + 1;
        await redisClient.set(counterKey, tokenNumber);
      }
      await redisClient.expire(counterKey, 48 * 60 * 60); // 48-hour expiry
    }
    return tokenNumber;
  } else {
    // Fallback if Redis is unavailable (Race conditions possible here without RPC)
    const { data } = await queryClient.from('tokens').select('token_number').eq('doctor_id', doctorId).eq('appointment_date', targetDate).order('token_number', { ascending: false }).limit(1).maybeSingle();
    return (data?.token_number || 0) + 1;
  }
};

// POST /api/tokens/walk-in
tokensRouter.post('/walk-in', requireAuth, async (req, res) => {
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

    const { data: doctor, error: docErr } = await queryClient.from('doctors').select('*').eq('id', doctorId).single();
    if (docErr || !doctor) return res.status(404).json({ success: false, error: 'Doctor record not found' });

    // Validate that the admin's clinic matches the doctor's clinic
    if (clinicId && doctor.clinic_id !== clinicId) {
      return res.status(403).json({ success: false, error: 'Doctor not in your clinic.' });
    }

    const today = new Date().toISOString().split('T')[0];
    const targetDate = appointmentDate || today;

    const dateValidationError = validateBookingDate(targetDate, doctor.working_days);
    if (dateValidationError) {
      return res.status(400).json({ success: false, error: dateValidationError });
    }

    const tokenNumber = await generateAtomicTokenNumber(doctorId, targetDate, queryClient);

    if (doctor.max_tokens_per_day && tokenNumber > doctor.max_tokens_per_day) {
      return res.status(400).json({ success: false, error: `Daily appointment limit reached.` });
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
    const isFuture = targetDate !== today;
    const tokensAhead = isFuture ? null : (waitingAheadCount || 0);
    const estimatedWaitMinutes = isFuture ? null : ((waitingAheadCount || 0) * avgDurationMins);
    const estimatedTime = isFuture ? null : new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();

    const { data: token, error: insertErr } = await queryClient
      .from('tokens')
      .insert([{
        clinic_id: clinicId,
        doctor_id: doctorId,
        patient_id: null,
        walk_in_patient_name: patientName,
        walk_in_patient_phone: patientPhone || '',
        token_number: tokenNumber,
        status: initialStatus,
        estimated_time: estimatedTime,
        notes: notes || 'Walk-in Patient',
        appointment_date: targetDate,
      }])
      .select()
      .single();

    if (insertErr || !token) throw insertErr || new Error('Failed to insert walk-in token');

    const { data: existingQueue } = await queryClient.from('queues').select('id').eq('doctor_id', doctorId).eq('date', targetDate).maybeSingle();
    if (!existingQueue) {
      await queryClient.from('queues').insert([{
        clinic_id: clinicId,
        doctor_id: doctorId,
        is_active: true,
        is_paused: false,
        current_token_id: null,
        date: targetDate,
      }]);
    }

    const responsePayload = {
      id: token.id,
      tokenNumber: token.token_number,
      clinicId: token.clinic_id,
      doctorId: token.doctor_id,
      doctorName: doctor.name,
      doctorImage: doctor.image || '',
      patientName: token.walk_in_patient_name,
      patientPhone: token.walk_in_patient_phone,
      status: token.status,
      queueStatus: isFuture ? 'scheduled' : 'open',
      estimatedTime: estimatedTime ? format12HourTime(estimatedTime) : null,
      tokensAhead,
      estimatedWaitMinutes,
      tokenType: 'walk_in',
      isWalkIn: true,
      createdAt: token.created_at,
      appointmentDate: token.appointment_date,
    };

    const queueUpdatePayload = {
      doctorId,
      clinicId,
      tokenNumber,
      currentTokenNumber: shouldAutoServe ? token.token_number : null,
      currentTokenPatientName: shouldAutoServe ? token.walk_in_patient_name : null,
      activeTokenId: shouldAutoServe ? token.id : null,
      token: responsePayload,
      actionExecuted: shouldAutoServe ? 'auto-start-serving' : 'token-created',
    };

    io.to(`doctor:${doctorId}`).emit('token:created', responsePayload);
    io.to(`clinic:${clinicId}`).emit('token:created', responsePayload);
    io.to(`token:${token.id}`).emit('token:created', responsePayload);

    io.to(`doctor:${doctorId}`).emit('queue:updated', queueUpdatePayload);
    io.to(`clinic:${clinicId}`).emit('queue:updated', queueUpdatePayload);
    io.to(`token:${token.id}`).emit('queue:updated', queueUpdatePayload);

    if (shouldAutoServe) {
      io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', queueUpdatePayload);
      io.to(`clinic:${clinicId}`).emit('TOKEN_CALLED', queueUpdatePayload);
      io.to(`token:${token.id}`).emit('TOKEN_CALLED', queueUpdatePayload);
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
    console.error('Walk-in Token Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to issue walk-in token' });
  }
});

// POST /api/tokens
tokensRouter.post('/', requireAuth, async (req, res) => {
  try {
    const validation = patientBookingSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        success: false, 
        error: validation.error.errors.map(e => e.message).join(', ') 
      });
    }

    const { doctorId, clinicId, notes, appointmentDate, isFuture: bodyIsFuture } = validation.data;
    const io = req.app.get('io');
    const user = req.user;
    const targetUserId = user?.id;

    if (!targetUserId) return res.status(401).json({ success: false, error: 'Unauthorized: Patient login required' });

    const queryClient = createAdminClient();

    const { data: doctor, error: docErr } = await queryClient.from('doctors').select('*, clinics(clinic_name)').eq('id', doctorId).single();
    if (docErr || !doctor) return res.status(404).json({ success: false, error: 'Selected doctor profile not found', errorCode: 'DOCTOR_UNAVAILABLE' });

    const { data: patientProfile } = await queryClient.from('profiles').select('name, phone, email').eq('id', targetUserId).single();

    const today = new Date().toISOString().split('T')[0];
    const targetDate = appointmentDate || today;

    const dateValidationError = validateBookingDate(targetDate, doctor.working_days);
    if (dateValidationError) {
      return res.status(400).json({ success: false, error: dateValidationError, errorCode: 'DATE_OUT_OF_RANGE' });
    }

    if (targetDate === today && doctor.end_time) {
      const now = new Date();
      const currentHours = now.getHours();
      const currentMinutes = now.getMinutes();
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

    const tokenNumber = await generateAtomicTokenNumber(doctorId, targetDate, queryClient);

    if (doctor.max_tokens_per_day && tokenNumber > doctor.max_tokens_per_day) {
      return res.status(400).json({ success: false, error: `Daily appointment limit reached.`, errorCode: 'TOKEN_CAP_REACHED' });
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
    const isFuture = typeof bodyIsFuture === 'boolean' ? bodyIsFuture : (targetDate !== today);
    
    const tokensAhead = isFuture ? null : (waitingAheadCount || 0);
    const estimatedWaitMinutes = isFuture ? null : ((waitingAheadCount || 0) * avgDurationMins);
    const estimatedTime = isFuture ? null : new Date(Date.now() + estimatedWaitMinutes * 60 * 1000).toISOString();

    const { data: token, error: insertErr } = await queryClient
      .from('tokens')
      .insert([{
        clinic_id: clinicId,
        doctor_id: doctorId,
        patient_id: targetUserId,
        token_number: tokenNumber,
        status: initialStatus,
        estimated_time: estimatedTime,
        notes: notes || null,
        appointment_date: targetDate,
      }])
      .select()
      .single();

    if (insertErr || !token) throw insertErr || new Error('Failed to insert token');

    const { data: existingQueue } = await queryClient.from('queues').select('id').eq('doctor_id', doctorId).eq('date', targetDate).maybeSingle();
    if (!existingQueue) {
      await queryClient.from('queues').insert([{
        clinic_id: clinicId,
        doctor_id: doctorId,
        is_active: true,
        is_paused: false,
        current_token_id: null,
        date: targetDate,
      }]);
    }

    const responsePayload = {
      id: token.id,
      tokenNumber: token.token_number,
      clinicId: token.clinic_id,
      clinicName: doctor.clinics?.clinic_name || '',
      doctorId: token.doctor_id,
      doctorName: doctor.name,
      doctorImage: doctor.image || '',
      specialization: doctor.specialization,
      patientId: token.patient_id,
      patientName: patientProfile?.name || 'Patient',
      patientPhone: patientProfile?.phone || '',
      tokenType: 'online_app',
      isWalkIn: false,
      status: token.status,
      queueStatus: isFuture ? 'scheduled' : 'open',
      estimatedTime: estimatedTime ? format12HourTime(estimatedTime) : null,
      tokensAhead,
      estimatedWaitMinutes,
      createdAt: token.created_at,
      appointmentDate: token.appointment_date,
    };

    const queueUpdatePayload = {
      doctorId,
      clinicId,
      tokenNumber,
      currentTokenNumber: shouldAutoServe ? token.token_number : null,
      currentTokenPatientName: shouldAutoServe ? patientProfile?.name || 'Patient' : null,
      activeTokenId: shouldAutoServe ? token.id : null,
      token: responsePayload,
      actionExecuted: shouldAutoServe ? 'auto-start-serving' : 'token-created',
    };

    io.to(`doctor:${doctorId}`).emit('token:created', responsePayload);
    io.to(`clinic:${clinicId}`).emit('token:created', responsePayload);
    io.to(`token:${token.id}`).emit('token:created', responsePayload);

    io.to(`doctor:${doctorId}`).emit('queue:updated', queueUpdatePayload);
    io.to(`clinic:${clinicId}`).emit('queue:updated', queueUpdatePayload);
    io.to(`token:${token.id}`).emit('queue:updated', queueUpdatePayload);

    if (shouldAutoServe) {
      io.to(`doctor:${doctorId}`).emit('TOKEN_CALLED', queueUpdatePayload);
      io.to(`clinic:${clinicId}`).emit('TOKEN_CALLED', queueUpdatePayload);
      io.to(`token:${token.id}`).emit('TOKEN_CALLED', queueUpdatePayload);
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

    res.status(201).json({ success: true, message: `Token #${token.token_number} booked successfully!`, data: responsePayload });
  } catch (err) {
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
      if (userClinicId) {
        query = query.eq('clinic_id', userClinicId);
      }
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
        notes: t.notes || '',
        createdAt: t.created_at,
      };
    });

    res.json({ success: true, count: formattedTokens.length, data: formattedTokens });
  } catch (err) {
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
        },
        createdAt: token.created_at,
      },
    });
  } catch (err) {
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
    if (token.status === 'completed') return res.status(400).json({ success: false, error: 'Cannot cancel completed token' });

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
    console.error('Token Cancel Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Failed to cancel token' });
  }
});
