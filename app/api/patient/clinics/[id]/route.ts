import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime } from '@/lib/utils/time';
import { captureApiError } from '@/lib/observability/api-error';

/**
 * @swagger
 * /api/patient/clinics/{id}:
 *   get:
 *     summary: Retrieve single clinic by ID (Patient App)
 *     description: Fetch detailed clinic information for a patient in Flutter Mobile App using clinic UUID.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique UUID of the clinic
 *     responses:
 *       200:
 *         description: Clinic details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/Clinic'
 *       404:
 *         description: Clinic not found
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

    const { data: clinic, error } = await supabase
      .from('clinics')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !clinic) {
      return NextResponse.json(
        { success: false, error: 'Clinic not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: clinic.id,
        ownerId: clinic.owner_id,
        clinicName: clinic.clinic_name,
        tagline: clinic.tagline,
        description: clinic.description,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
        zipCode: clinic.zip_code,
        phone: clinic.phone,
        email: clinic.email,
        website: clinic.website,
        openTime: format12HourTime(clinic.open_time),
        closeTime: format12HourTime(clinic.close_time),
        workingDays: clinic.working_days || [],
        specialties: clinic.specialties || [],
        facilities: clinic.facilities || [],
        emergencyServices: clinic.emergency_services || false,
        createdAt: clinic.created_at,
        updatedAt: clinic.updated_at,
      },
    });
  } catch (err: any) {
    captureApiError(err, '/api/patient/clinics/[id]', 'GET');
    console.error('Error fetching clinic details for patient:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve clinic' },
      { status: 500 }
    );
  }
}
