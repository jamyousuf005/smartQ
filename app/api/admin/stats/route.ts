import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { setCache } from '@/lib/cache-helper';

/**
 * @swagger
 * /api/admin/stats:
 *   get:
 *     summary: Retrieve dashboard & queue analytics (Admin Dashboard) [Updated 2026-09-26 11:44 PM]
 *     description: Fetch real database metrics for a registered clinic or all registered clinics. Parallelized queries for maximum speed. [Updated 2026-09-26 11:44 PM - Response now includes full 'queues' array to synchronize paused states across clients]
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

    const today = new Date().toISOString().split('T')[0];
    const cacheKey = `stats:clinic:${targetClinicId}:${today}`;

    if (redis) {
      try {
        const cachedData = await redis.get(cacheKey);
        if (cachedData) {
          return NextResponse.json({ success: true, ...JSON.parse(cachedData) });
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

    const [clinicRes, doctorsRes, dailyTokenRes, servedRes, monthlyTokenRes, revenueTokensRes, waitingRes, skippedRes, cancelledRes, queuesRes] = await Promise.all([
      queryClient.from('clinics').select('id, clinic_name').eq('id', targetClinicId).single(),
      queryClient.from('doctors').select('*').eq('clinic_id', targetClinicId),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).gte('created_at', startOfDay),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).eq('status', 'completed').gte('created_at', startOfDay),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).gte('created_at', startOfMonth),
      queryClient.from('tokens').select('created_at, doctors(consultation_fee)').eq('clinic_id', targetClinicId).eq('status', 'completed').gte('created_at', startOfNinetyDays),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).eq('status', 'waiting').gte('created_at', startOfDay),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).eq('status', 'skipped').gte('created_at', startOfDay),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).eq('status', 'cancelled').gte('created_at', startOfDay),
      queryClient.from('queues').select('*').eq('clinic_id', targetClinicId).eq('date', today),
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

    const totalAvgDuration = doctorList.reduce((acc, doc) => acc + (Number(doc.avg_service_duration) || 0), 0);
    const avgWaitingTimeMinutes = totalActiveDoctors > 0 ? Math.round(totalAvgDuration / totalActiveDoctors) : 0;

    const dailyTokenCount = dailyTokenRes.count || 0;
    const patientsServedToday = servedRes.count || 0;
    const monthlyTokenCount = monthlyTokenRes.count || 0;
    const patientsWaitingToday = waitingRes.count || 0;
    const patientsSkippedToday = skippedRes.count || 0;
    const patientsCancelledToday = cancelledRes.count || 0;
    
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

      // Local date parsing to avoid timezone shift on graph
      const dateObj = new Date(token.created_at);
      dateObj.setMinutes(dateObj.getMinutes() - dateObj.getTimezoneOffset());
      const localDateStr = dateObj.toISOString().split('T')[0];
      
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
      queues: queuesRes.data || [],
    };

    // Try to cache in background
    if (redis) {
      await setCache(cacheKey, { data: responseData }, 300);
    }

    return NextResponse.json(
      {
        success: true,
        data: responseData,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=30',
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
