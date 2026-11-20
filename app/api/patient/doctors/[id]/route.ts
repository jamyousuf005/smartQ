import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime, isDoctorWorkingOnDate } from '@/lib/utils/time';
import { captureApiError } from '@/lib/observability/api-error';

/**
 * @swagger
 * /api/patient/doctors/{id}:
 *   get:
 *     summary: Retrieve single doctor by ID (Patient App) [Updated 2026-10-31]
 *     description: Fetch detailed information for a specific doctor in Flutter Mobile App with working days schedule validation.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique UUID of the doctor
 *     responses:
 *       200:
 *         description: Doctor profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/Doctor'
 *       404:
 *         description: Doctor not found
 *       500:
 *         description: Internal server error
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();

    const { data: doc, error } = await supabase
      .from('doctors')
      .select('*, clinics(clinic_name, address)')
      .eq('id', id)
      .single();

    if (error || !doc) {
      return NextResponse.json(
        { success: false, error: 'Doctor not found' },
        { status: 404 }
      );
    }

    const isWorkingToday = isDoctorWorkingOnDate(doc.working_days);
    const isAvailable = isWorkingToday && doc.is_available !== false;

    return NextResponse.json({
      success: true,
      data: {
        id: doc.id,
        clinicId: doc.clinic_id,
        clinicName: doc.clinics?.clinic_name || '',
        clinicAddress: doc.clinics?.address || '',
        name: doc.name,
        qualification: doc.qualification,
        experience: doc.experience,
        specialization: doc.specialization,
        consultationFee: doc.consultation_fee,
        avgServiceDuration: doc.avg_service_duration,
        workingDays: doc.working_days || [],
        startTime: format12HourTime(doc.start_time),
        endTime: format12HourTime(doc.end_time),
        maxTokensPerDay: doc.max_tokens_per_day,
        rating: doc.rating || 0,
        image: doc.image || '',
        isAvailable,
        is_available: isAvailable,
        isWorkingToday,
        createdAt: doc.created_at,
        updatedAt: doc.updated_at,
      },
    });
  } catch (err: any) {
    captureApiError(err, '/api/patient/doctors/[id]', 'GET');
    console.error('Error fetching doctor details for patient:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve doctor' },
      { status: 500 }
    );
  }
}
