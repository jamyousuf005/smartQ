import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { doctorSchema } from '@/lib/schemas/doctor';

/**
 * @swagger
 * /api/admin/doctors/{id}:
 *   get:
 *     summary: Retrieve single doctor by ID (Admin Dashboard)
 *     description: Fetch detailed information for a doctor in the authenticated receptionist's clinic using doctor UUID.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique UUID of the doctor
 *     responses:
 *       200:
 *         description: Doctor profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/Doctor'
 *       404:
 *         description: Doctor not found
 *       500:
 *         description: Internal server error
 *
 *   patch:
 *     summary: Update doctor profile (Admin Dashboard)
 *     description: Update schedule, consultation fees, capacity, or details for a doctor profile.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique UUID of the doctor
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               qualification:
 *                 type: string
 *               experience:
 *                 type: integer
 *               specialization:
 *                 type: string
 *               consultationFee:
 *                 type: integer
 *               avgServiceDuration:
 *                 type: integer
 *               workingDays:
 *                 type: array
 *                 items:
 *                   type: string
 *               startTime:
 *                 type: string
 *               endTime:
 *                 type: string
 *               maxTokensPerDay:
 *                 type: integer
 *               image:
 *                 type: string
 *     responses:
 *       200:
 *         description: Doctor profile updated successfully
 *       404:
 *         description: Doctor not found
 *       500:
 *         description: Server error
 *
 *   delete:
 *     summary: Delete a doctor profile (Admin Dashboard)
 *     description: Remove a doctor from the receptionist's clinic roster by UUID.
 *     tags:
 *       - Admin / Receptionist APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique UUID of the doctor
 *     responses:
 *       200:
 *         description: Doctor profile deleted successfully
 *       404:
 *         description: Doctor not found
 *       500:
 *         description: Server error
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();

    const { data: doc, error } = await supabase
      .from('doctors')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !doc) {
      return NextResponse.json(
        { success: false, error: 'Doctor not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: doc.id,
        clinicId: doc.clinic_id,
        name: doc.name,
        qualification: doc.qualification,
        experience: doc.experience,
        specialization: doc.specialization,
        consultationFee: doc.consultation_fee,
        avgServiceDuration: doc.avg_service_duration,
        workingDays: doc.working_days || [],
        startTime: doc.start_time,
        endTime: doc.end_time,
        maxTokensPerDay: doc.max_tokens_per_day,
        rating: doc.rating || 0,
        image: doc.image || '',
        createdAt: doc.created_at,
        updatedAt: doc.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error fetching doctor details:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve doctor' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const supabase = await createClient();

    const { data: existingDoc } = await supabase
      .from('doctors')
      .select('*')
      .eq('id', id)
      .single();

    if (!existingDoc) {
      return NextResponse.json(
        { success: false, error: 'Doctor not found' },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, any> = {};

    if (body.name) updatePayload.name = body.name;
    if (body.qualification) updatePayload.qualification = body.qualification;
    if (body.experience !== undefined) updatePayload.experience = body.experience;
    if (body.specialization) updatePayload.specialization = body.specialization;
    if (body.consultationFee !== undefined) updatePayload.consultation_fee = body.consultationFee;
    if (body.avgServiceDuration !== undefined) {
      const duration = doctorSchema.shape.avgServiceDuration.safeParse(body.avgServiceDuration);
      if (!duration.success) return NextResponse.json({ success: false, error: duration.error.issues[0].message }, { status: 400 });
      updatePayload.avg_service_duration = duration.data;
    }
    if (body.workingDays) updatePayload.working_days = body.workingDays;
    if (body.startTime) updatePayload.start_time = body.startTime;
    if (body.endTime) updatePayload.end_time = body.endTime;
    if (body.maxTokensPerDay !== undefined) updatePayload.max_tokens_per_day = body.maxTokensPerDay;
    if (body.image !== undefined) updatePayload.image = body.image;

    const { data: updatedDoctor, error: updateError } = await supabase
      .from('doctors')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating doctor:', updateError);
      return NextResponse.json(
        { success: false, error: updateError.message },
        { status: 500 }
      );
    }

    if (redis && updatedDoctor?.clinic_id) {
      try {
        const { getClinicDate } = await import('@/lib/utils/time');
        const today = getClinicDate();
        await redis.del(`doctors:clinic:${updatedDoctor.clinic_id}`);
        await redis.del(`doctors:clinic:${updatedDoctor.clinic_id}:${today}`);
      } catch (err) {
        console.error('Redis delete error:', err);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        id: updatedDoctor.id,
        clinicId: updatedDoctor.clinic_id,
        name: updatedDoctor.name,
        qualification: updatedDoctor.qualification,
        experience: updatedDoctor.experience,
        specialization: updatedDoctor.specialization,
        consultationFee: updatedDoctor.consultation_fee,
        avgServiceDuration: updatedDoctor.avg_service_duration,
        workingDays: updatedDoctor.working_days,
        startTime: updatedDoctor.start_time,
        endTime: updatedDoctor.end_time,
        maxTokensPerDay: updatedDoctor.max_tokens_per_day,
        rating: updatedDoctor.rating,
        image: updatedDoctor.image,
        createdAt: updatedDoctor.created_at,
        updatedAt: updatedDoctor.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error updating doctor:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update doctor' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();

    const { data: existingDoc } = await supabase
      .from('doctors')
      .select('clinic_id')
      .eq('id', id)
      .single();

    const { error: deleteError } = await supabase
      .from('doctors')
      .delete()
      .eq('id', id);

    if (deleteError) {
      console.error('Error deleting doctor:', deleteError);
      return NextResponse.json(
        { success: false, error: deleteError.message },
        { status: 500 }
      );
    }

    if (redis && existingDoc?.clinic_id) {
      try {
        const { getClinicDate } = await import('@/lib/utils/time');
        const today = getClinicDate();
        await redis.del(`doctors:clinic:${existingDoc.clinic_id}`);
        await redis.del(`doctors:clinic:${existingDoc.clinic_id}:${today}`);
      } catch (err) {
        console.error('Redis delete error:', err);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Doctor profile deleted successfully',
    });
  } catch (err: any) {
    console.error('Error deleting doctor:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete doctor' },
      { status: 500 }
    );
  }
}
