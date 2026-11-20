import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime, isDoctorWorkingOnDate } from '@/lib/utils/time';
import { captureApiError } from '@/lib/observability/api-error';

/**
 * @swagger
 * /api/patient/doctors:
 *   get:
 *     summary: Retrieve doctors (Patient App) [Updated 2026-10-31]
 *     description: Fetch active doctors for patients to browse in Flutter Mobile App. Supports filtering by clinicId, specialization, or search term with accurate working day availability checks.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: query
 *         name: clinicId
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter doctors by clinic UUID
 *       - in: query
 *         name: specialization
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter doctors by medical specialization (e.g. Cardiology, Dermatology)
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         required: false
 *         description: Search doctor by name or qualification
 *     responses:
 *       200:
 *         description: List of doctors retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 count:
 *                   type: integer
 *                   example: 2
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Doctor'
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const clinicId = searchParams.get('clinicId');
    const specialization = searchParams.get('specialization');
    const search = searchParams.get('search');

    const supabase = await createClient();

    let query = supabase.from('doctors').select('*, clinics(clinic_name, address)').order('created_at', { ascending: false });

    if (clinicId) {
      query = query.eq('clinic_id', clinicId);
    }

    if (specialization) {
      query = query.ilike('specialization', `%${specialization}%`);
    }

    if (search) {
      query = query.or(`name.ilike.%${search}%,qualification.ilike.%${search}%`);
    }

    const { data: doctors, error } = await query;

    if (error) {
      captureApiError(error, '/api/patient/doctors', 'GET');
      console.error('Database query error:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const formattedDoctors = (doctors || []).map((doc) => {
      const isWorkingToday = isDoctorWorkingOnDate(doc.working_days);
      const isAvailable = isWorkingToday && doc.is_available !== false;

      return {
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
      };
    });

    return NextResponse.json(
      {
        success: true,
        count: formattedDoctors.length,
        data: formattedDoctors,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=59',
        },
      }
    );
  } catch (err: any) {
    captureApiError(err, '/api/patient/doctors', 'GET');
    console.error('Error fetching doctors for patient:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve doctors' },
      { status: 500 }
    );
  }
}
