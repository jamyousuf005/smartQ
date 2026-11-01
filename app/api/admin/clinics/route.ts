import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { format12HourTime } from '@/lib/utils/time';

/**
 * @swagger
 * /api/admin/clinics:
 *   get:
 *     summary: Retrieve receptionist's clinic details (Admin Dashboard)
 *     description: Fetch the clinic profile belonging to the authenticated receptionist/admin user.
 *     tags:
 *       - Admin / Receptionist APIs
 *     responses:
 *       200:
 *         description: Clinic details retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/Clinic'
 *       404:
 *         description: Clinic profile not found for user
 *       500:
 *         description: Internal server error
 *
 *   post:
 *     summary: Create clinic profile (Admin Dashboard)
 *     description: Register a new clinic profile for the authenticated receptionist account.
 *     tags:
 *       - Admin / Receptionist APIs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - clinicName
 *               - address
 *               - city
 *               - phone
 *               - email
 *               - specialties
 *             properties:
 *               clinicName:
 *                 type: string
 *                 example: "CarePlus Medical Center"
 *               tagline:
 *                 type: string
 *                 example: "Your trusted neighborhood clinic"
 *               description:
 *                 type: string
 *                 example: "Multi-specialty outpatient healthcare facility"
 *               address:
 *                 type: string
 *                 example: "14-C Main Boulevard, Gulberg III"
 *               city:
 *                 type: string
 *                 example: "Lahore"
 *               state:
 *                 type: string
 *                 example: "Punjab"
 *               zipCode:
 *                 type: string
 *                 example: "54000"
 *               phone:
 *                 type: string
 *                 example: "+92 300 1234567"
 *               email:
 *                 type: string
 *                 example: "contact@careplus.com"
 *               website:
 *                 type: string
 *                 example: "https://careplus.pk"
 *               openTime:
 *                 type: string
 *                 example: "09:00"
 *               closeTime:
 *                 type: string
 *                 example: "21:00"
 *               workingDays:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
 *               specialties:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["Cardiology", "Dermatology", "Pediatrics"]
 *               facilities:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: ["Pharmacy", "Lab"]
 *               emergencyServices:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Clinic profile created successfully
 *
 *   patch:
 *     summary: Update clinic settings (Admin Dashboard)
 *     description: Update registered clinic profile details (name, address, city, phone, email, website, timings) in Supabase.
 *     tags:
 *       - Admin / Receptionist APIs
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               clinicName:
 *                 type: string
 *               address:
 *                 type: string
 *               city:
 *                 type: string
 *               phone:
 *                 type: string
 *               email:
 *                 type: string
 *               website:
 *                 type: string
 *               openTime:
 *                 type: string
 *               closeTime:
 *                 type: string
 *     responses:
 *       200:
 *         description: Clinic settings updated successfully
 *       404:
 *         description: Clinic not found
 *       500:
 *         description: Internal server error
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Clinic profile not configured' },
        { status: 404 }
      );
    }

    const { data: clinic, error } = await supabase
      .from('clinics')
      .select('*')
      .eq('id', profile.clinic_id)
      .single();

    if (error || !clinic) {
      return NextResponse.json(
        { success: false, error: 'Clinic not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: clinic.id,
        ownerId: clinic.owner_id,
        clinicName: clinic.clinic_name,
        tagline: clinic.tagline,
        description: clinic.description,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
        zipCode: clinic.zip_code,
        phone: clinic.phone,
        email: clinic.email,
        website: clinic.website,
        openTime: clinic.open_time,
        closeTime: clinic.close_time,
        workingDays: clinic.working_days || [],
        specialties: clinic.specialties || [],
        facilities: clinic.facilities || [],
        emergencyServices: clinic.emergency_services || false,
        advanceBookingDays: clinic.advance_booking_days ?? 15,
        createdAt: clinic.created_at,
        updatedAt: clinic.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error fetching admin clinic:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve clinic' },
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

    const { data: newClinic, error: clinicError } = await supabase
      .from('clinics')
      .insert([
        {
          owner_id: user.id,
          clinic_name: body.clinicName,
          tagline: body.tagline,
          description: body.description,
          address: body.address,
          city: body.city,
          state: body.state,
          zip_code: body.zipCode,
          phone: body.phone,
          email: body.email,
          website: body.website,
          open_time: body.openTime,
          close_time: body.closeTime,
          working_days: body.workingDays || [],
          specialties: body.specialties || [],
          facilities: body.facilities || [],
          emergency_services: body.emergencyServices || false,
        },
      ])
      .select()
      .single();

    if (clinicError) {
      console.error('Error creating clinic:', clinicError);
      return NextResponse.json(
        { success: false, error: clinicError.message },
        { status: 500 }
      );
    }

    await supabase
      .from('profiles')
      .update({ clinic_id: newClinic.id })
      .eq('id', user.id);

    return NextResponse.json(
      {
        success: true,
        data: {
          id: newClinic.id,
          ownerId: newClinic.owner_id,
          clinicName: newClinic.clinic_name,
          tagline: newClinic.tagline,
          description: newClinic.description,
          address: newClinic.address,
          city: newClinic.city,
          state: newClinic.state,
          zipCode: newClinic.zip_code,
          phone: newClinic.phone,
          email: newClinic.email,
          website: newClinic.website,
          openTime: newClinic.open_time,
          closeTime: newClinic.close_time,
          workingDays: newClinic.working_days,
          specialties: newClinic.specialties,
          facilities: newClinic.facilities,
          emergencyServices: newClinic.emergency_services,
          createdAt: newClinic.created_at,
          updatedAt: newClinic.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Error creating clinic:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create clinic' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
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

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return NextResponse.json(
        { success: false, error: 'Clinic profile not configured' },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, any> = {};
    if (body.clinicName) updatePayload.clinic_name = body.clinicName;
    if (body.tagline !== undefined) updatePayload.tagline = body.tagline;
    if (body.description !== undefined) updatePayload.description = body.description;
    if (body.address) updatePayload.address = body.address;
    if (body.city) updatePayload.city = body.city;
    if (body.state !== undefined) updatePayload.state = body.state;
    if (body.zipCode !== undefined) updatePayload.zip_code = body.zipCode;
    if (body.phone) updatePayload.phone = body.phone;
    if (body.email) updatePayload.email = body.email;
    if (body.website !== undefined) updatePayload.website = body.website;
    if (body.openTime) updatePayload.open_time = body.openTime;
    if (body.closeTime) updatePayload.close_time = body.closeTime;
    if (body.workingDays) updatePayload.working_days = body.workingDays;
    if (body.specialties) updatePayload.specialties = body.specialties;
    if (body.facilities) updatePayload.facilities = body.facilities;
    if (body.emergencyServices !== undefined) updatePayload.emergency_services = body.emergencyServices;
    if (body.advanceBookingDays !== undefined) {
      const parsedDays = parseInt(body.advanceBookingDays, 10);
      if (!isNaN(parsedDays) && parsedDays >= 0 && parsedDays <= 90) {
        updatePayload.advance_booking_days = parsedDays;
      }
    }

    const { data: updatedClinic, error } = await supabase
      .from('clinics')
      .update(updatePayload)
      .eq('id', profile.clinic_id)
      .select()
      .single();

    if (error || !updatedClinic) {
      console.error('Error updating clinic settings:', error);
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed to update clinic' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: updatedClinic.id,
        ownerId: updatedClinic.owner_id,
        clinicName: updatedClinic.clinic_name,
        tagline: updatedClinic.tagline,
        description: updatedClinic.description,
        address: updatedClinic.address,
        city: updatedClinic.city,
        state: updatedClinic.state,
        zipCode: updatedClinic.zip_code,
        phone: updatedClinic.phone,
        email: updatedClinic.email,
        website: updatedClinic.website,
        openTime: updatedClinic.open_time,
        closeTime: updatedClinic.close_time,
        workingDays: updatedClinic.working_days,
        specialties: updatedClinic.specialties,
        facilities: updatedClinic.facilities,
        emergencyServices: updatedClinic.emergency_services,
        advanceBookingDays: updatedClinic.advance_booking_days ?? 15,
        createdAt: updatedClinic.created_at,
        updatedAt: updatedClinic.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error updating clinic:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update clinic' },
      { status: 500 }
    );
  }
}
