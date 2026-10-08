/**
 * @swagger
 * /api/patient/doctors/{id}/available-dates:
 *   get:
 *     summary: Retrieve available booking dates for a doctor (Patient App)
 *     description: Fetch the next 3 available working days for a specific doctor, skipping their off-days and fully booked days. Returns dates starting from tomorrow.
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

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: doctorId } = await params;
    if (!doctorId) {
      return NextResponse.json({ success: false, error: 'Doctor ID is required' }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: doctor, error } = await supabase
      .from('doctors')
      .select('working_days, max_tokens_per_day, is_available')
      .eq('id', doctorId)
      .single();

    if (error || !doctor) {
      return NextResponse.json({ success: false, error: 'Doctor not found' }, { status: 404 });
    }

    if (!doctor.is_available) {
      return NextResponse.json({ success: true, data: [] });
    }

    const workingDays = doctor.working_days || [];
    const maxTokens = doctor.max_tokens_per_day || 0;

    const availableDates = [];
    const dbDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    
    // Start from tomorrow
    let currentDate = new Date();
    currentDate.setDate(currentDate.getDate() + 1);
    
    // Look up to 30 days ahead to find the next 3 available days
    let daysChecked = 0;
    
    while (availableDates.length < 3 && daysChecked < 30) {
      const dayName = dbDaysOfWeek[currentDate.getDay()];
      
      // Check if it's a working day
      if (workingDays.includes(dayName)) {
        const targetDateStr = currentDate.toISOString().split('T')[0];
        
        // Count how many tokens are booked for this day
        const { count, error: countError } = await supabase
          .from('tokens')
          .select('id', { count: 'exact', head: true })
          .eq('doctor_id', doctorId)
          .eq('appointment_date', targetDateStr);
          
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
          const tokensRemaining = maxTokens > 0 ? maxTokens - bookedTokens : null;

          availableDates.push({
            date: targetDateStr,
            dayName: dayName,
            tokensRemaining: tokensRemaining,
            dailyTokenCap: maxTokens,
            nextTokenNumber: nextTokenNumber
          });
        }
      }
      
      // Move to next day
      currentDate.setDate(currentDate.getDate() + 1);
      daysChecked++;
    }

    return NextResponse.json({
      success: true,
      data: availableDates
    });

  } catch (err: any) {
    console.error('Available Dates API Error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Failed to fetch available dates' }, { status: 500 });
  }
}
