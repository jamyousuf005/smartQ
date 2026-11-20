import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime } from '@/lib/utils/time';
import { captureApiError } from '@/lib/observability/api-error';

/**
 * @swagger
 * /api/patient/clinics:
 *   get:
 *     summary: Retrieve registered clinics (Patient App)
 *     description: Fetch registered clinics for patient browsing in Flutter Mobile App. Optimized with edge caching for maximum speed.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: query
 *         name: city
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter clinics by city (e.g. Lahore, Karachi)
 *       - in: query
 *         name: specialty
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter clinics by specialty (e.g. Cardiology, Pediatrics)
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         required: false
 *         description: Search keyword for clinic name or address
 *     responses:
 *       200:
 *         description: List of clinics retrieved successfully
 *       500:
 *         description: Internal server error
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const city = searchParams.get('city');
    const specialty = searchParams.get('specialty');
    const search = searchParams.get('search');

    const supabase = await createClient();

    let query = supabase.from('clinics').select('*').order('created_at', { ascending: false });

    if (city) {
      query = query.ilike('city', `%${city}%`);
    }

    if (search) {
      query = query.or(`clinic_name.ilike.%${search}%,tagline.ilike.%${search}%,address.ilike.%${search}%`);
    }

    const { data: clinics, error } = await query;

    if (error) {
      captureApiError(error, '/api/patient/clinics', 'GET');
      console.error('Database query error:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    let formattedClinics = (clinics || []).map((c) => ({
      id: c.id,
      ownerId: c.owner_id,
      clinicName: c.clinic_name,
      tagline: c.tagline,
      description: c.description,
      address: c.address,
      city: c.city,
      state: c.state,
      zipCode: c.zip_code,
      phone: c.phone,
      email: c.email,
      website: c.website,
      openTime: format12HourTime(c.open_time),
      closeTime: format12HourTime(c.close_time),
      workingDays: c.working_days || [],
      specialties: c.specialties || [],
      facilities: c.facilities || [],
      emergencyServices: c.emergency_services || false,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));

    if (specialty) {
      formattedClinics = formattedClinics.filter((c) =>
        c.specialties.some((s: string) => s.toLowerCase().includes(specialty.toLowerCase()))
      );
    }

    return NextResponse.json(
      {
        success: true,
        count: formattedClinics.length,
        data: formattedClinics,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=59',
        },
      }
    );
  } catch (err: any) {
    captureApiError(err, '/api/patient/clinics', 'GET');
    console.error('Unexpected error fetching clinics:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch clinics' },
      { status: 500 }
    );
  }
}
