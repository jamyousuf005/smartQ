'use server';

import { z } from 'zod';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { clinicSchema, type ClinicFormData } from '../schemas/clinic';

export async function createClinic(data: ClinicFormData) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    const validatedData = clinicSchema.parse(data);

    // Insert clinic
    const { data: newClinic, error: clinicError } = await supabase
      .from('clinics')
      .insert([{
        owner_id: user.id,
        clinic_name: validatedData.clinicName,
        tagline: validatedData.tagline,
        description: validatedData.description,
        address: validatedData.address,
        city: validatedData.city,
        state: validatedData.state,
        zip_code: validatedData.zipCode,
        phone: validatedData.phone,
        email: validatedData.email,
        website: validatedData.website,
        open_time: validatedData.openTime,
        close_time: validatedData.closeTime,
        working_days: validatedData.workingDays,
        specialties: validatedData.specialties,
        facilities: validatedData.facilities,
        emergency_services: validatedData.emergencyServices
      }])
      .select()
      .single();

    if (clinicError) throw clinicError;

    // Update profile with clinic_id using admin client (bypasses the user profile escalation trigger)
    const adminSupabase = createAdminClient();
    const { error: profileError } = await adminSupabase
      .from('profiles')
      .update({ clinic_id: newClinic.id })
      .eq('id', user.id);

    if (profileError) throw profileError;

    revalidatePath('/admin/dashboard');

    return { success: true, data: newClinic };
  } catch (error: any) {
    console.error('Error creating clinic:', error);
    if (error instanceof z.ZodError) {
      const firstError = error.issues?.[0] || (error as any).errors?.[0];
      return { success: false, error: firstError?.message || 'Validation failed' };
    }
    return { success: false, error: error.message || 'Failed to create clinic' };
  }
}

export async function getClinicSetupStatus() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return false;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    return !!profile?.clinic_id;
  } catch (error) {
    console.error('Error checking clinic setup status:', error);
    return false;
  }
}

export async function getClinicDetails() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return null;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return null;
    }

    const { data: clinic } = await supabase
      .from('clinics')
      .select('*')
      .eq('id', profile.clinic_id)
      .single();

    if (!clinic) return null;

    // Map snake_case from DB to camelCase for UI compatibility
    return {
      id: clinic.id,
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
      workingDays: clinic.working_days,
      specialties: clinic.specialties,
      facilities: clinic.facilities,
      emergencyServices: clinic.emergency_services
    };
  } catch (error) {
    console.error('Error fetching clinic details:', error);
    return null;
  }
}
