import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { createClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { getClinicDate, getClinicTimeParts } from '@/lib/utils/time';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. Verify Authentication & Role
    const supabaseClient = await createClient();
    const { data: { user } } = await supabaseClient.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles')
      .select('clinic_id, role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile || profile.role !== 'admin' || !profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Access restricted to clinic administrators' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const { is_available } = await request.json();

    if (typeof is_available !== 'boolean') {
      return NextResponse.json({ success: false, error: 'Invalid availability status' }, { status: 400 });
    }

    // Use admin client to perform the updates so we bypass RLS for queues update if needed, 
    // or just let the receptionist's session handle it. But Admin Client is safer for complex cross-table updates.
    const adminSupabase = createAdminClient();

    // Fetch doctor to verify start time and tenant ownership
    const { data: doctorInfo } = await adminSupabase
      .from('doctors')
      .select('start_time, clinic_id')
      .eq('id', id)
      .single();
      
    if (!doctorInfo) {
      return NextResponse.json({ success: false, error: 'Doctor not found' }, { status: 404 });
    }

    // Verify tenant isolation: admin's clinic must match doctor's clinic
    if (doctorInfo.clinic_id !== profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Doctor does not belong to your clinic' },
        { status: 403 }
      );
    }

    if (doctorInfo.start_time) {
      const { currentHours, currentMinutes } = getClinicTimeParts();
      const [startHours, startMinutes] = doctorInfo.start_time.split(':').map(Number);
      
      if (currentHours < startHours || (currentHours === startHours && currentMinutes < startMinutes)) {
        return NextResponse.json(
          { success: false, error: `Cannot change availability (start/pause queue) before doctor's start time (${doctorInfo.start_time})` },
          { status: 400 }
        );
      }
    }

    // 2. Update the doctor's availability
    const { error: doctorError } = await adminSupabase
      .from('doctors')
      .update({ is_available })
      .eq('id', id);

    if (doctorError) {
      console.error('Error updating doctor availability:', doctorError);
      return NextResponse.json({ success: false, error: 'Failed to update doctor availability' }, { status: 500 });
    }

    // 2.5 Invalidate the Redis cache for this clinic's doctors
    if (doctorInfo.clinic_id && redis) {
      try {
        const today = getClinicDate();
        await redis.del(`doctors:clinic:${doctorInfo.clinic_id}`);
        await redis.del(`doctors:clinic:${doctorInfo.clinic_id}:${today}`);
      } catch (redisErr) {
        console.error('Failed to clear redis cache:', redisErr);
      }
    }

    // 3. Pause or Resume the Queue accordingly
    // If a doctor is unavailable, the queue is paused (is_paused = true)
    // If a doctor is available, the queue resumes (is_paused = false)
    const { error: queueError } = await adminSupabase
      .from('queues')
      .update({ is_paused: !is_available })
      .eq('doctor_id', id)
      .eq('is_active', true)
      .eq('date', getClinicDate()); // Current Clinic Date

    if (queueError) {
      console.error('Error updating queue pause state:', queueError);
      // We don't fail the whole request if queue update fails, but we should log it
    }

    return NextResponse.json({ success: true, message: 'Availability updated successfully' });
  } catch (error: any) {
    console.error('Exception in availability route:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
