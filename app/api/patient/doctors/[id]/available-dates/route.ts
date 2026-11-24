/**
 * @swagger
 * /api/patient/doctors/{id}/available-dates:
 *   get:
 *     summary: Retrieve available booking dates for a doctor (Patient App) [Updated 2026-10-31]
 *     description: Fetch the next 3 available working days for a specific doctor, skipping their off-days and fully booked days. Safely handles token count errors.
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
 *         description: Available dates retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       date:
 *                         type: string
 *                         format: date
 *                       dayName:
 *                         type: string
 *                       tokensRemaining:
 *                         type: integer
 *                       dailyTokenCap:
 *                         type: integer
 *                       nextTokenNumber:
 *                         type: integer
 *       404:
 *         description: Doctor not found
 *       500:
 *         description: Internal server error
 */
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getClinicDate, DEFAULT_CLINIC_TIMEZONE } from '@/lib/utils/time';
import { checkRateLimit } from '@/lib/rateLimit';
import { captureApiError } from '@/lib/observability/api-error';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown-ip';
    const rateCheck = checkRateLimit(`available_dates:${ip}`, 45, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please try again shortly.', errorCode: 'RATE_LIMIT_EXCEEDED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { id: doctorId } = await params;
    if (!doctorId) {
      return NextResponse.json({ success: false, error: 'Doctor ID is required' }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: doctor, error } = await supabase
      .from('doctors')
      .select('clinic_id, working_days, max_tokens_per_day, is_available, clinics(working_days, advance_booking_days, online_payment_required)')
      .eq('id', doctorId)
      .single();

    if (error || !doctor) {
      return NextResponse.json({ success: false, error: 'Doctor not found' }, { status: 404 });
    }

    if (!doctor.is_available) {
      return NextResponse.json({ success: true, data: [] });
    }

    const doctorWorkingDays = doctor.working_days || [];
    const clinic = Array.isArray(doctor.clinics) ? doctor.clinics[0] : doctor.clinics;
    const clinicWorkingDays = clinic?.working_days || [];
    const advanceBookingLimit = clinic?.advance_booking_days ?? 15;
    const maxTokens = doctor.max_tokens_per_day || 0;

    // Fetch all planned clinic closures & doctor leaves within the allowed advance window
    const { data: leaves } = await supabase
      .from('clinic_leaves')
      .select('date')
      .eq('clinic_id', doctor.clinic_id)
      .or(`doctor_id.is.null,doctor_id.eq.${doctorId}`);

    const leaveDates = new Set((leaves || []).map((l: any) => l.date));

    // Fetch any queues explicitly paused or marked inactive for future dates
    const { data: pausedQueues } = await supabase
      .from('queues')
      .select('date')
      .eq('doctor_id', doctorId)
      .or('is_paused.eq.true,is_active.eq.false');

    const pausedDates = new Set((pausedQueues || []).map((q: any) => q.date));

    const availableDates = [];
    const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    
    // Look ahead within the configured clinic advance booking window
    const now = new Date();
    let daysChecked = 0;
    
    while (availableDates.length < 3 && daysChecked < advanceBookingLimit) {
      daysChecked++;
      const candidateDate = new Date(now.getTime() + daysChecked * 24 * 60 * 60 * 1000);
      const targetDateStr = getClinicDate(candidateDate, DEFAULT_CLINIC_TIMEZONE);

      // 1. Skip if clinic or doctor is on leave/closed on this date
      if (leaveDates.has(targetDateStr) || pausedDates.has(targetDateStr)) {
        continue;
      }

      // Determine day-of-week corresponding accurately to targetDateStr
      const [y, m, d] = targetDateStr.split('-').map(Number);
      const targetUtc = new Date(Date.UTC(y, m - 1, d));
      const dayName = dbDaysOfWeek[targetUtc.getUTCDay()];
      
      // 2. Check both doctor working days AND clinic operating days
      const isDoctorWorking = doctorWorkingDays.includes(dayName);
      const isClinicOpen = clinicWorkingDays.length === 0 || clinicWorkingDays.includes(dayName);

      if (isDoctorWorking && isClinicOpen) {
        // Online booking capacity also includes consultation minutes and live
        // checkout reservations. Reuse the authoritative payment calculation.
        let capacity: { canBook: boolean; availableTokens: number; consultationMinutes: number; estimatedAt: string } | null = null;
        if (clinic?.online_payment_required) {
          const result = await supabase.rpc('payment_capacity', { p_doctor: doctorId, p_date: targetDateStr });
          if (result.error) throw result.error;
          capacity = result.data;
          if (!capacity?.canBook) continue;
        }
        // Count active tokens booked for this day (excluding cancelled tokens)
        const { count, error: countError } = await supabase
          .from('tokens')
          .select('id', { count: 'exact', head: true })
          .eq('doctor_id', doctorId)
          .eq('appointment_date', targetDateStr)
          .neq('status', 'cancelled');
          
        if (countError) {
          captureApiError(countError, '/api/patient/doctors/[id]/available-dates', 'GET');
          console.error(`Error counting tokens for date ${targetDateStr}:`, countError);
          continue; // Safely skip this day if DB query fails rather than assuming 0 booked
        }

        const bookedTokens = count || 0;
        
        if (maxTokens === 0 || bookedTokens < maxTokens) {
          // It's a valid date with remaining capacity!
          
          // Get highest token number for that day to calculate nextTokenNumber
          const { data: highestTokenData } = await supabase
            .from('tokens')
            .select('token_number')
            .eq('doctor_id', doctorId)
            .eq('appointment_date', targetDateStr)
            .order('token_number', { ascending: false })
            .limit(1)
            .maybeSingle();
            
          const nextTokenNumber = (highestTokenData?.token_number || 0) + 1;
          const tokensRemaining = capacity?.availableTokens ?? (maxTokens > 0 ? maxTokens - bookedTokens : null);

          availableDates.push({
            date: targetDateStr,
            dayName: dayName,
            tokensRemaining: tokensRemaining,
            dailyTokenCap: maxTokens,
            nextTokenNumber: nextTokenNumber,
            ...(capacity ? { consultationMinutes: capacity.consultationMinutes, estimatedAt: capacity.estimatedAt } : {}),
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: availableDates
    });

  } catch (err: any) {
    captureApiError(err, '/api/patient/doctors/[id]/available-dates', 'GET');
    console.error('Available Dates API Error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Failed to fetch available dates' }, { status: 500 });
  }
}
