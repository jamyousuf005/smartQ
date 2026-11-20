import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { setCache } from '@/lib/cache-helper';
import { getActiveShiftDate, getClinicDate } from '@/lib/utils/time';

/**
 * @swagger
 * /api/admin/stats:
 *   get:
 *     summary: Retrieve dashboard & queue analytics (Admin Dashboard) [Updated 2026-10-31]
 *     description: Fetch real database metrics for a registered clinic or all registered clinics. Parallelized queries for maximum speed. [Updated 2026-10-31 - Scoped strictly to authenticated administrator's clinic to prevent cross-tenant exposure]
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: query
 *         name: clinicId
 *         schema:
 *           type: string
 *         required: false
 *         description: "(Dev Testing Only) Optional clinic UUID to fetch stats for a specific clinic"
 *       - in: query
 *         name: all
 *         schema:
 *           type: boolean
 *         required: false
 *         description: "(Dev Testing Only) Set to true to view stats for ALL registered clinics"
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         required: false
 *         description: "(Dev Testing Only) Optional receptionist user UUID"
 *     responses:
 *       200:
 *         description: Analytics statistics retrieved successfully
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Clinic profile not found
 *       500:
 *         description: Internal server error
 */

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const urlDate = searchParams.get('date');

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized: Please log in.',
        },
        { status: 401 }
      );
    }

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
        { success: false, error: 'Clinic profile not configured for this user' },
        { status: 404 }
      );
    }
    
    const targetClinicId = profile.clinic_id;
    const queryClient = createAdminClient();

    const today = getClinicDate();
    const targetDate = urlDate || today;
    const isCurrentDate = targetDate === today;
    const cacheKey = `stats:clinic:${targetClinicId}:${targetDate}`;

    if (redis && !isCurrentDate) {
      try {
        const cachedData = await redis.get(cacheKey);
        if (cachedData) {
          return NextResponse.json(
            { success: true, ...JSON.parse(cachedData) },
            {
              headers: {
                'Cache-Control': 'private, no-cache, no-store, must-revalidate',
              },
            }
          );
        }
      } catch (redisErr) {
        console.error('Redis cache read error:', redisErr);
      }
    }

    const startOfDay = `${today}T00:00:00.000Z`;

    const monthStr = today.substring(0, 7); // YYYY-MM
    const startOfMonth = `${monthStr}-01T00:00:00.000Z`;

    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const startOfNinetyDays = ninetyDaysAgo.toISOString().split('T')[0] + 'T00:00:00.000Z';

    const [year, month, day] = today.split('-').map(Number);
    const previousDate = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
    const queueDates = isCurrentDate ? [targetDate, previousDate] : [targetDate];

    const [clinicRes, doctorsRes, dailyTokensRes, monthlyTokenRes, revenueTokensRes, queuesRes] = await Promise.all([
      queryClient.from('clinics').select('id, clinic_name').eq('id', targetClinicId).single(),
      queryClient.from('doctors').select('*').eq('clinic_id', targetClinicId),
      queryClient.from('tokens').select('id, status').eq('clinic_id', targetClinicId).eq('appointment_date', targetDate),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).gte('created_at', startOfMonth),
      queryClient.from('tokens').select('created_at, doctors(consultation_fee)').eq('clinic_id', targetClinicId).eq('status', 'completed').gte('created_at', startOfNinetyDays),
      queryClient.from('queues').select('*').eq('clinic_id', targetClinicId).in('date', queueDates),
    ]);

    if (clinicRes.error || !clinicRes.data) {
      return NextResponse.json(
        { success: false, error: 'Registered clinic not found' },
        { status: 404 }
      ); 
    }

    const clinic = clinicRes.data;
    const doctorList = doctorsRes.data || [];
    const totalActiveDoctors = doctorList.length;
    const queueRows = queuesRes.data || [];
    const effectiveQueues = doctorList.flatMap((doctor: any) => {
      const shiftDate = isCurrentDate
        ? getActiveShiftDate(doctor.start_time, doctor.end_time, doctor.working_days)
        : targetDate;
      const queue = queueRows.find((row: any) => row.doctor_id === doctor.id && row.date === shiftDate);
      return queue ? [queue] : [];
    });

    const dailyTokens = dailyTokensRes.data || [];
    const dailyTokenCount = dailyTokens.length;
    const patientsServedToday = dailyTokens.filter(t => t.status === 'completed').length;
    const patientsWaitingToday = dailyTokens.filter(t => t.status === 'waiting' || t.status === 'in_progress').length;
    const patientsSkippedToday = dailyTokens.filter(t => t.status === 'skipped').length;
    const patientsCancelledToday = dailyTokens.filter(t => t.status === 'cancelled').length;

    // Calculate actual estimated waiting time across active clinic queues:
    // (patients waiting in queue * doctor's average service duration)
    const totalAvgDuration = doctorList.reduce((acc, doc) => acc + (Number(doc.avg_service_duration) || 0), 0);
    const clinicAvgConsultationMins = totalActiveDoctors > 0 ? (totalAvgDuration / totalActiveDoctors) : 15;
    const avgWaitingTimeMinutes = Math.round(patientsWaitingToday * clinicAvgConsultationMins);
    
    const monthlyTokenCount = monthlyTokenRes.count || 0;
    
    const revenueTokens = revenueTokensRes.data || [];
    
    // Calculate monthly served count from the 90 days of tokens
    const monthlyServedCount = revenueTokens.filter(t => new Date(t.created_at) >= new Date(startOfMonth)).length;

    let totalMonthlyRevenue = 0;
    const dailyRevenueMap: Record<string, number> = {};

    revenueTokens.forEach((token: any) => {
      const fee = Number(token.doctors?.consultation_fee) || 0;
      
      // Add to monthly revenue only if it's within the current month
      if (new Date(token.created_at) >= new Date(startOfMonth)) {
        totalMonthlyRevenue += fee;
      }

      // Local date parsing using clinic timezone to avoid graph date shifts
      const localDateStr = getClinicDate(new Date(token.created_at));
      
      dailyRevenueMap[localDateStr] = (dailyRevenueMap[localDateStr] || 0) + fee;
    });

    const revenueTrend = Object.keys(dailyRevenueMap)
      .map((date) => {
        return {
          date,
          revenue: dailyRevenueMap[date],
        };
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const doctorStats = doctorList.map((doc) => ({
      doctorId: doc.id,
      doctorName: doc.name,
      specialization: doc.specialization,
      consultationFee: doc.consultation_fee,
      avgServiceDuration: doc.avg_service_duration,
      maxTokensPerDay: doc.max_tokens_per_day,
      rating: doc.rating || 0,
      image: doc.image || '',
    }));

    const responseData = {
      clinicId: clinic.id,
      clinicName: clinic.clinic_name,
      totalActiveDoctors,
      patientsServedToday,
      dailyTokenCount,
      monthlyTokenCount,
      monthlyServedCount,
      patientsWaitingToday,
      patientsSkippedToday,
      patientsCancelledToday,
      totalMonthlyRevenue,
      revenueTrend,
      avgWaitingTimeMinutes,
      doctorStats,
      queues: effectiveQueues,
    };

    // Try to cache in background
    if (redis && !isCurrentDate) {
      await setCache(cacheKey, { data: responseData }, 300);
    }

    return NextResponse.json(
      {
        success: true,
        data: responseData,
      },
      {
        headers: {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        },
      }
    );
  } catch (err: any) {
    console.error('Error fetching clinic dashboard stats:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve analytics' },
      { status: 500 }
    );
  }
}
