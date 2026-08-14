import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { broadcastSocketEvent } from '@/lib/socket';

/**
 * @swagger
 * /api/admin/doctors/{id}/availability:
 *   patch:
 *     summary: Toggle Doctor Availability Status (Admin Dashboard)
 *     description: Receptionist temporarily toggles doctor available / unavailable status during operating hours. Emits real-time Socket.io events to notify connected clients.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Doctor UUID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - isAvailable
 *             properties:
 *               isAvailable:
 *                 type: boolean
 *                 example: false
 *               reason:
 *                 type: string
 *                 example: "In emergency surgery consultation"
 *     responses:
 *       200:
 *         description: Doctor availability status updated successfully
 *       404:
 *         description: Doctor profile not found
 *       500:
 *         description: Internal server error
 */

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: doctorId } = await params;
    const body = await request.json();
    const { isAvailable, reason } = body;

    if (typeof isAvailable !== 'boolean') {
      return NextResponse.json(
        { success: false, error: 'Missing boolean parameter: isAvailable' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user?.id || '')
      .single();

    const queryClient = profile?.clinic_id ? supabase : createAdminClient();

    // 1. Update Doctor Record
    const { data: doctor, error: updateErr } = await queryClient
      .from('doctors')
      .update({
        is_active: isAvailable,
        updated_at: new Date().toISOString(),
      })
      .eq('id', doctorId)
      .select()
      .single();

    if (updateErr || !doctor) {
      return NextResponse.json(
        { success: false, error: updateErr?.message || 'Doctor record not found' },
        { status: 404 }
      );
    }

    const statusMessage = isAvailable
      ? `${doctor.name} is now AVAILABLE for consultations.`
      : `${doctor.name} has been marked UNAVAILABLE (${reason || 'Temporary break'}).`;

    // 2. Broadcast real-time Socket.io event
    broadcastSocketEvent(
      'doctor:availability',
      {
        doctorId: doctor.id,
        clinicId: doctor.clinic_id,
        doctorName: doctor.name,
        isAvailable,
        reason: reason || '',
        message: statusMessage,
      },
      `doctor:${doctor.id}`
    );

    return NextResponse.json({
      success: true,
      message: statusMessage,
      data: {
        id: doctor.id,
        name: doctor.name,
        isAvailable: doctor.is_active,
        clinicId: doctor.clinic_id,
        reason: reason || '',
      },
    });
  } catch (err: any) {
    console.error('Error updating doctor availability:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update doctor availability' },
      { status: 500 }
    );
  }
}
