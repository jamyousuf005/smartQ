import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime, isDoctorWorkingOnDate, getClinicDate } from '@/lib/utils/time';
import { z } from 'zod';
import { doctorSchema } from '@/lib/schemas/doctor';
import redis from '@/lib/redis';

/**
 * @swagger
 * /api/admin/doctors:
 *   get:
 *     summary: Retrieve clinic doctors (Admin Dashboard) [Updated 2026-10-31]
 *     description: Fetch all doctors belonging to the authenticated receptionist's clinic with date-scoped caching and working day availability. [Updated 2026-10-31 - Response now correctly scopes cache by date and computes working day availability]
 *     tags:
 *       - Admin / Receptionist APIs
 *     responses:
 *       200:
 *         description: Doctor roster retrieved successfully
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
 *                   example: 3
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Doctor'
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */
export async function GET() {
  try {
    const supabase = await createClient();

    // Step 1: Get user authentication session
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Step 2: Fetch receptionist's clinic_id from profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('clinic_id, role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile || profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Access restricted to clinic administrators' },
        { status: 403 }
      );
    }

    if (!profile.clinic_id) {
      return NextResponse.json({
        success: true,
        count: 0,
        data: [],
      });
    }

    // Step 3: Fetch doctors belonging to this clinic
    const today = getClinicDate();
    const cacheKey = `doctors:clinic:${profile.clinic_id}:${today}`;
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return NextResponse.json(JSON.parse(cached));
        }
      } catch (err) {
        console.error('Redis cache error:', err);
      }
    }

    const { data: doctors, error: doctorsError } = await supabase
      .from('doctors')
      .select('*')
      .eq('clinic_id', profile.clinic_id)
      .order('created_at', { ascending: false });

    if (doctorsError) {
      console.error('Error fetching admin doctors:', doctorsError);
      return NextResponse.json(
        { success: false, error: doctorsError.message },
        { status: 500 }
      );
    }

    const doctorsList = doctors || [];

    const formattedDoctors = doctorsList.map((doc: any) => {
      const isWorkingToday = isDoctorWorkingOnDate(doc.working_days);
      const isAvailable = isWorkingToday && doc.is_available !== false;

      return {
        id: doc.id,
        clinicId: doc.clinic_id,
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
        is_available: isAvailable,
        isAvailable,
        isWorkingToday,
        createdAt: doc.created_at,
        updatedAt: doc.updated_at,
      };
    });

    const responseData = {
      success: true,
      count: formattedDoctors.length,
      data: formattedDoctors,
    };

    if (redis) {
      try {
        await redis.setex(cacheKey, 300, JSON.stringify(responseData)); // Cache for 5 mins
      } catch (err) {
        console.error('Redis set error:', err);
      }
    }

    return NextResponse.json(responseData);
  } catch (err: any) {
    console.error('Error fetching doctors:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve doctors' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const validatedData = doctorSchema.parse(body);

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id, role')
      .eq('id', user.id)
      .single();

    if (!profile || profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Access restricted to clinic administrators' },
        { status: 403 }
      );
    }

    if (!profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Clinic profile not configured for user' },
        { status: 404 }
      );
    }

    const { data: clinic } = await supabase
      .from('clinics')
      .select('working_days')
      .eq('id', profile.clinic_id)
      .single();

    if (Array.isArray(clinic?.working_days) && clinic.working_days.length > 0) {
      const invalidDays = validatedData.workingDays.filter((d) => !clinic.working_days.includes(d));
      if (invalidDays.length > 0) {
        return NextResponse.json(
          { success: false, error: `Doctor working days must be within clinic operating days (${clinic.working_days.join(', ')})` },
          { status: 400 }
        );
      }
    }

    const { data: doctor, error } = await supabase
      .from('doctors')
      .insert([
        {
          clinic_id: profile.clinic_id,
          name: validatedData.name,
          qualification: validatedData.qualification,
          experience: validatedData.experience,
          specialization: validatedData.specialization,
          consultation_fee: validatedData.consultationFee,
          avg_service_duration: validatedData.avgServiceDuration,
          working_days: validatedData.workingDays,
          start_time: validatedData.startTime,
          end_time: validatedData.endTime,
          max_tokens_per_day: validatedData.maxTokensPerDay || 30,
          image: (validatedData as any).image || null,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error('Error creating doctor:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    if (redis) {
      try {
        const today = getClinicDate();
        await redis.del(`doctors:clinic:${profile.clinic_id}`);
        await redis.del(`doctors:clinic:${profile.clinic_id}:${today}`);
      } catch (err) {
        console.error('Redis delete error:', err);
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: doctor.id,
          clinicId: doctor.clinic_id,
          name: doctor.name,
          qualification: doctor.qualification,
          experience: doctor.experience,
          specialization: doctor.specialization,
          consultationFee: doctor.consultation_fee,
          avgServiceDuration: doctor.avg_service_duration,
          workingDays: doctor.working_days,
          startTime: doctor.start_time,
          endTime: doctor.end_time,
          maxTokensPerDay: doctor.max_tokens_per_day,
          rating: doctor.rating || 0,
          image: doctor.image || '',
          createdAt: doctor.created_at,
          updatedAt: doctor.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: 'Validation Error', details: err.issues },
        { status: 400 }
      );
    }

    console.error('Error creating doctor:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create doctor' },
      { status: 500 }
    );
  }
}
