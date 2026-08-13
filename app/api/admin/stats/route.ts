import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/admin/stats:
 *   get:
 *     summary: Retrieve dashboard & queue analytics (Admin Dashboard)
 *     description: Fetch real database metrics for a registered clinic or all registered clinics. Parallelized queries for maximum speed.
 *     tags:
 *       - Admin / Receptionist APIs
 *     security:
 *       - BearerAuth: []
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
    const devClinicId = searchParams.get('clinicId');
    const devUserId = searchParams.get('userId');
    const viewAll = searchParams.get('all') === 'true';

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const queryClient = (devClinicId || devUserId || viewAll) ? createAdminClient() : supabase;

    // DEV MODE: If all=true, return stats for EVERY registered clinic in parallel
    if (viewAll) {
      const { data: allClinics, error: clinicsErr } = await queryClient
        .from('clinics')
        .select('*');

      if (clinicsErr) {
        return NextResponse.json({ success: false, error: clinicsErr.message }, { status: 500 });
      }

      const allStats = await Promise.all(
        (allClinics || []).map(async (c) => {
          const [docsRes, dailyRes, servedRes] = await Promise.allSettled([
            queryClient.from('doctors').select('*').eq('clinic_id', c.id),
            queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', c.id).gte('created_at', new Date(new Date().setHours(0,0,0,0)).toISOString()),
            queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', c.id).eq('status', 'completed').gte('created_at', new Date(new Date().setHours(0,0,0,0)).toISOString()),
          ]);

          const doctorList = docsRes.status === 'fulfilled' ? docsRes.value.data || [] : [];
          const totalActiveDoctors = doctorList.length;

          const totalAvgDuration = doctorList.reduce((acc, d) => acc + (Number(d.avg_service_duration) || 0), 0);
          const avgWaitingTimeMinutes = totalActiveDoctors > 0 ? Math.round(totalAvgDuration / totalActiveDoctors) : 0;

          const dailyTokenCount = dailyRes.status === 'fulfilled' ? dailyRes.value.count || 0 : 0;
          const patientsServedToday = servedRes.status === 'fulfilled' ? servedRes.value.count || 0 : 0;

          return {
            clinicId: c.id,
            clinicName: c.clinic_name,
            city: c.city,
            totalActiveDoctors,
            patientsServedToday,
            dailyTokenCount,
            monthlyTokenCount: 0,
            avgWaitingTimeMinutes,
            doctorStats: doctorList.map((d) => ({
              doctorId: d.id,
              doctorName: d.name,
              specialization: d.specialization,
              consultationFee: d.consultation_fee,
              avgServiceDuration: d.avg_service_duration,
              maxTokensPerDay: d.max_tokens_per_day,
            })),
          };
        })
      );

      return NextResponse.json(
        {
          success: true,
          count: allStats.length,
          data: allStats,
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=30',
          },
        }
      );
    }

    // Specific Clinic or User Session
    let targetClinicId = devClinicId;

    if (!targetClinicId) {
      const targetUserId = devUserId || user?.id;

      if (!targetUserId) {
        return NextResponse.json(
          {
            success: false,
            error: 'Unauthorized: Please log in or pass clinicId/userId/all=true for testing.',
          },
          { status: 401 }
        );
      }

      const { data: profile } = await queryClient
        .from('profiles')
        .select('clinic_id')
        .eq('id', targetUserId)
        .single();

      if (!profile || !profile.clinic_id) {
        return NextResponse.json(
          { success: false, error: 'Clinic profile not configured for this user' },
          { status: 404 }
        );
      }
      targetClinicId = profile.clinic_id;
    }

    // Parallelize clinic details, doctors, and token stats in a single Promise.all execution!
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [clinicRes, doctorsRes, dailyTokenRes, servedRes, monthlyTokenRes] = await Promise.all([
      queryClient.from('clinics').select('id, clinic_name').eq('id', targetClinicId).single(),
      queryClient.from('doctors').select('*').eq('clinic_id', targetClinicId),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).gte('created_at', todayStart.toISOString()),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).eq('status', 'completed').gte('created_at', todayStart.toISOString()),
      queryClient.from('tokens').select('*', { count: 'exact', head: true }).eq('clinic_id', targetClinicId).gte('created_at', monthStart.toISOString()),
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

    const doctorStats = doctorList.map((doc) => ({
      doctorId: doc.id,
      doctorName: doc.name,
      specialization: doc.specialization,
      consultationFee: doc.consultation_fee,
      avgServiceDuration: doc.avg_service_duration,
      maxTokensPerDay: doc.max_tokens_per_day,
      rating: doc.rating || 0,
    }));

    return NextResponse.json(
      {
        success: true,
        data: {
          clinicId: clinic.id,
          clinicName: clinic.clinic_name,
          totalActiveDoctors,
          patientsServedToday,
          dailyTokenCount,
          monthlyTokenCount,
          avgWaitingTimeMinutes,
          doctorStats,
        },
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
