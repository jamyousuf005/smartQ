import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { setCache } from '@/lib/cache-helper';
import { getActiveShiftDate, getClinicDate } from '@/lib/utils/time';

/**
 * @swagger
 * /api/admin/tokens:
 *   get:
 *     summary: Retrieve Doctor / Clinic Token Roster (Admin Web Dashboard) [Updated 2026-10-31]
 *     description: Fetch all patient tokens (waiting, in-progress, completed, skipped) for a doctor or clinic roster sorted sequentially by token number. Enforces clinic tenant boundaries before accessing cache and database.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: query
 *         name: doctorId
 *         schema:
 *           type: string
 *         required: false
 *         description: Filter tokens by doctor UUID
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [waiting, in_progress, completed, skipped, cancelled]
 *         required: false
 *         description: Filter tokens by current queue status
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *           format: date
 *         required: false
 *         description: Filter tokens by date (YYYY-MM-DD, defaults to today)
 *     responses:
 *       200:
 *         description: Doctor token roster retrieved successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const doctorId = searchParams.get('doctorId');
    const status = searchParams.get('status');
    const dateStr = searchParams.get('date') || getClinicDate();

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Please log in.' },
        { status: 401 }
      );
    }

    // Security Check: Enforce Role-Based Access Control
    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id, role')
      .eq('id', user.id)
      .single();

    if (!profile || profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Access restricted to clinic administrators.' },
        { status: 403 }
      );
    }

    if (!profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Clinic profile not configured.' },
        { status: 404 }
      );
    }

    const queryClient = createAdminClient();
    const isCurrentDate = dateStr === getClinicDate();

    // During an active overnight shift, its queue remains attached to yesterday's shift date.
    let queryDates = [dateStr];
    let activeOvernightDoctorIds = new Set<string>();
    if (isCurrentDate) {
      const today = getClinicDate();
      const [year, month, day] = today.split('-').map(Number);
      const previousDate = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
      const { data: clinicDoctors } = await queryClient
        .from('doctors')
        .select('id, start_time, end_time, working_days')
        .eq('clinic_id', profile.clinic_id);
      activeOvernightDoctorIds = new Set<string>(
        (clinicDoctors || [])
          .filter(doctor => getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days) === previousDate)
          .map(doctor => doctor.id)
      );
      if (doctorId) {
        if (activeOvernightDoctorIds.has(doctorId)) queryDates.push(previousDate);
      } else if (activeOvernightDoctorIds.size > 0) {
        queryDates.push(previousDate);
      }
    }

    // Verify doctor belongs to admin's clinic before reading or using doctor-scoped data
    if (doctorId) {
      const { data: doctor, error: docErr } = await queryClient
        .from('doctors')
        .select('id, clinic_id')
        .eq('id', doctorId)
        .eq('clinic_id', profile.clinic_id)
        .maybeSingle();

      if (docErr || !doctor) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: Doctor not found or belongs to another clinic.' },
          { status: 403 }
        );
      }
    }

    const cacheKey = doctorId 
      ? `tokens:clinic:${profile.clinic_id}:doctor:${doctorId}:${dateStr}`
      : `tokens:clinic:${profile.clinic_id}:${dateStr}`;

    if (redis && !isCurrentDate) {
      try {
        const cachedTokens = await redis.get(cacheKey);
        if (cachedTokens) {
          return NextResponse.json({
            success: true,
            ...JSON.parse(cachedTokens)
          });
        }
      } catch (err) {
        console.error('Redis cache read error:', err);
      }
    }

    let query = queryClient
      .from('tokens')
      .select('*, profiles(name, phone, email), doctors(name, specialization, image), payments(status, provider)')
      .in('appointment_date', queryDates)
      .order('token_number', { ascending: true });

    // Always enforce clinic tenant isolation: query must filter by the admin's clinic_id
    query = query.eq('clinic_id', profile.clinic_id);

    if (doctorId) {
      query = query.eq('doctor_id', doctorId);
    } else if (queryDates.length > 1) {
      query = query.or(`appointment_date.eq.${dateStr},and(appointment_date.eq.${queryDates[1]},doctor_id.in.(${[...activeOvernightDoctorIds].join(',')}))`);
    }

    if (status) {
      query = query.eq('status', status);
    }

    const { data: tokens, error } = await query;

    if (error) {
      console.error('Error fetching admin tokens:', error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const formattedTokens = (tokens || []).map((t: any) => {
      const profileObj = Array.isArray(t.profiles) ? t.profiles[0] : t.profiles;
      const isWalkIn = !t.patient_id && Boolean(t.walk_in_patient_name);
      const doctorObj = Array.isArray(t.doctors) ? t.doctors[0] : t.doctors;

      return {
        id: t.id,
        tokenNumber: t.token_number,
        payment: t.payments?.find((p: { status: string }) => p.status === 'paid') || t.payments?.[0] || null,
        clinicId: t.clinic_id,
        doctorId: t.doctor_id,
        doctorName: doctorObj?.name || '',
        doctorImage: doctorObj?.image || '',
        patientId: t.patient_id || null,
        patientName: isWalkIn ? t.walk_in_patient_name : (profileObj?.name || 'Patient'),
        patientPhone: isWalkIn ? (t.walk_in_patient_phone || '') : (profileObj?.phone || ''),
        tokenType: isWalkIn ? 'walk_in' : 'online_app',
        isWalkIn,
        status: t.status,
        estimatedTime: t.estimated_time,
        notes: t.notes || '',
        createdAt: t.created_at,
        appointmentDate: t.appointment_date,
      };
    });

    const responseData = {
      count: formattedTokens.length,
      data: formattedTokens,
    };

    if (redis && !isCurrentDate) {
      await setCache(cacheKey, responseData, 300); // 5 minutes TTL
    }

    return NextResponse.json({
      success: true,
      ...responseData,
    });
  } catch (err: any) {
    console.error('Error fetching admin tokens:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve clinic tokens' },
      { status: 500 }
    );
  }
}
