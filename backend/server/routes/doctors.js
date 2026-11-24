import express from 'express';
import { createAdminClient, requireAuth } from '../supabase.js';
import { captureRouteError } from '../observability.js';
import { listDoctorCapacity, requirePatient } from './payments.js';

export const doctorsRouter = express.Router();
doctorsRouter.get('/:id/slots', requireAuth, requirePatient, listDoctorCapacity);

// PATCH /api/doctors/:id/availability
doctorsRouter.patch('/:id/availability', requireAuth, async (req, res) => {
  try {
    const { id: doctorId } = req.params;
    const { isAvailable, reason } = req.body;
    const io = req.app.get('io');
    const user = req.user;

    if (typeof isAvailable !== 'boolean') {
      return res.status(400).json({ success: false, error: 'Missing boolean parameter: isAvailable' });
    }

    const queryClient = createAdminClient();

    let clinicId;
    if (user) {
      const { data: profile } = await queryClient.from('profiles').select('clinic_id, role').eq('id', user.id).single();
      if (!profile || profile.role !== 'admin' || !profile.clinic_id) {
        return res.status(403).json({ success: false, error: 'Unauthorized: Only clinic administrators can update doctor availability' });
      }
      clinicId = profile.clinic_id;
    } else {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { data: doctor, error: updateErr } = await queryClient
      .from('doctors')
      .update({ is_available: isAvailable, updated_at: new Date().toISOString() })
      .eq('id', doctorId)
      .eq('clinic_id', clinicId)
      .select()
      .single();

    if (updateErr || !doctor) {
      return res.status(404).json({ success: false, error: updateErr?.message || 'Doctor record not found' });
    }

    const statusMessage = isAvailable
      ? `${doctor.name} is now AVAILABLE for consultations.`
      : `${doctor.name} has been marked UNAVAILABLE (${reason || 'Temporary break'}).`;

    io.to(`doctor:${doctor.id}`).emit('doctor:availability', {
      doctorId: doctor.id,
      clinicId: doctor.clinic_id,
      doctorName: doctor.name,
      isAvailable,
      reason: reason || '',
      message: statusMessage,
    });
    io.to(`clinic:${doctor.clinic_id}`).emit('doctor:availability', {
      doctorId: doctor.id,
      clinicId: doctor.clinic_id,
      doctorName: doctor.name,
      isAvailable,
      reason: reason || '',
      message: statusMessage,
    });
    io.to(`clinic:${doctor.clinic_id}`).emit('queue:updated', {
      doctorId: doctor.id,
      clinicId: doctor.clinic_id,
      actionExecuted: 'doctor-availability-changed',
    });
    
    const srsEvent = isAvailable ? 'DOCTOR_AVAILABLE' : 'DOCTOR_UNAVAILABLE';
    io.to(`doctor:${doctor.id}`).emit(srsEvent, {
      doctorId: doctor.id,
      clinicId: doctor.clinic_id,
      doctorName: doctor.name,
      isAvailable,
      reason: reason || '',
      message: statusMessage,
    });
    io.to(`clinic:${doctor.clinic_id}`).emit(srsEvent, {
      doctorId: doctor.id,
      clinicId: doctor.clinic_id,
      doctorName: doctor.name,
      isAvailable,
      reason: reason || '',
      message: statusMessage,
    });

    res.json({
      success: true,
      message: statusMessage,
      data: {
        id: doctor.id,
        name: doctor.name,
        isAvailable: doctor.is_available,
        clinicId: doctor.clinic_id,
        reason: reason || '',
      },
    });
  } catch (err) {
    captureRouteError(req, err, '/api/admin/doctors/[id]/availability');
    console.error('Error updating doctor availability:', err);
    res.status(500).json({ success: false, error: err.message || 'Failed to update doctor availability' });
  }
});
