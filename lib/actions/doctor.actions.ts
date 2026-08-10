'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { doctorSchema } from '../schemas/doctor';
import { uploadImageToSupabaseStorage } from '@/lib/storage';

export async function addDoctor(formData: FormData) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    const doctorDataString = formData.get('data') as string;
    const imageFile = formData.get('image') as File | null;

    if (!doctorDataString) return { success: false, error: 'Missing doctor data' };

    const parsedData = JSON.parse(doctorDataString);
    const validatedData = doctorSchema.parse(parsedData);

    // Get the user's clinic ID
    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return { success: false, error: 'User or clinic not found' };
    }

    let imageUrl = '';
    if (imageFile && imageFile.size > 0) {
      imageUrl = await uploadImageToSupabaseStorage(imageFile, 'smartq', 'doctors');
    }

    const { data: newDoctor, error: insertError } = await supabase
      .from('doctors')
      .insert([{
        clinic_id: profile.clinic_id,
        name: validatedData.name,
        qualification: validatedData.qualification,
        experience: validatedData.experience,
        specialization: validatedData.specialization,
        consultation_fee: validatedData.consultationFee,
        avg_service_duration: validatedData.avgServiceDuration,
        working_days: validatedData.workingDays,
        start_time: validatedData.startTime,
        end_time: validatedData.endTime,
        max_tokens_per_day: validatedData.maxTokensPerDay,
        rating: 4.5,
        image: imageUrl || 'https://images.unsplash.com/photo-1632054224659-280be3239aff?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxtYWxlJTIwZG9jdG9yJTIwcHJvZmVzc2lvbmFsfGVufDF8fHx8MTc3MTUwNDE0MXww&ixlib=rb-4.1.0&q=80&w=1080'
      }])
      .select()
      .single();

    if (insertError) throw insertError;

    revalidatePath('/admin/dashboard');

    return { 
      success: true, 
      data: {
        ...newDoctor,
        _id: newDoctor.id, // For UI compatibility if it expects _id
        consultationFee: newDoctor.consultation_fee,
        avgServiceDuration: newDoctor.avg_service_duration,
        workingDays: newDoctor.working_days,
        startTime: newDoctor.start_time,
        endTime: newDoctor.end_time,
        maxTokensPerDay: newDoctor.max_tokens_per_day
      } 
    };
  } catch (error: any) {
    console.error('Error adding doctor:', error);
    if (error instanceof z.ZodError) {
      const firstError = error.issues?.[0] || (error as any).errors?.[0];
      return { success: false, error: firstError?.message || 'Validation failed' };
    }
    return { success: false, error: error.message || 'Failed to add doctor' };
  }
}

export async function getClinicDoctors() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return { success: false, error: 'Unauthorized', data: [] };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return { success: false, error: 'User or clinic not found', data: [] };
    }

    const { data: doctors, error: doctorsError } = await supabase
      .from('doctors')
      .select('*')
      .eq('clinic_id', profile.clinic_id)
      .order('created_at', { ascending: false });

    if (doctorsError) throw doctorsError;

    const formattedDoctors = doctors.map(doc => ({
      ...doc,
      _id: doc.id,
      consultationFee: doc.consultation_fee,
      avgServiceDuration: doc.avg_service_duration,
      workingDays: doc.working_days,
      startTime: doc.start_time,
      endTime: doc.end_time,
      maxTokensPerDay: doc.max_tokens_per_day
    }));

    return { success: true, data: formattedDoctors };
  } catch (error) {
    console.error('Error fetching doctors:', error);
    return { success: false, error: 'Failed to fetch doctors', data: [] };
  }
}

export async function updateDoctor(doctorId: string, formData: FormData) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return { success: false, error: 'Unauthorized' };

    const doctorDataString = formData.get('data') as string;
    const imageFile = formData.get('image') as File | null;

    if (!doctorDataString) return { success: false, error: 'Missing doctor data' };

    const parsedData = JSON.parse(doctorDataString);
    const validatedData = doctorSchema.parse(parsedData);

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return { success: false, error: 'User or clinic not found' };
    }

    let imageUrl = '';
    if (imageFile && imageFile.size > 0) {
      imageUrl = await uploadImageToSupabaseStorage(imageFile, 'smartq', 'doctors');
    }

    const updatePayload: any = {
      name: validatedData.name,
      qualification: validatedData.qualification,
      experience: validatedData.experience,
      specialization: validatedData.specialization,
      consultation_fee: validatedData.consultationFee,
      avg_service_duration: validatedData.avgServiceDuration,
      working_days: validatedData.workingDays,
      start_time: validatedData.startTime,
      end_time: validatedData.endTime,
      max_tokens_per_day: validatedData.maxTokensPerDay,
    };

    if (imageUrl) {
      updatePayload.image = imageUrl;
    }

    const { data: updatedDoctor, error: updateError } = await supabase
      .from('doctors')
      .update(updatePayload)
      .eq('id', doctorId)
      .eq('clinic_id', profile.clinic_id)
      .select()
      .single();

    if (updateError || !updatedDoctor) {
      return { success: false, error: 'Doctor not found or unauthorized' };
    }

    revalidatePath('/admin/dashboard');

    return { 
      success: true, 
      data: {
        ...updatedDoctor,
        _id: updatedDoctor.id,
        consultationFee: updatedDoctor.consultation_fee,
        avgServiceDuration: updatedDoctor.avg_service_duration,
        workingDays: updatedDoctor.working_days,
        startTime: updatedDoctor.start_time,
        endTime: updatedDoctor.end_time,
        maxTokensPerDay: updatedDoctor.max_tokens_per_day
      }
    };
  } catch (error: any) {
    console.error('Error updating doctor:', error);
    if (error instanceof z.ZodError) {
      const firstError = error.issues?.[0] || (error as any).errors?.[0];
      return { success: false, error: firstError?.message || 'Validation failed' };
    }
    return { success: false, error: error.message || 'Failed to update doctor' };
  }
}

export async function deleteDoctor(doctorId: string) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return { success: false, error: 'Unauthorized' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('clinic_id')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.clinic_id) {
      return { success: false, error: 'User or clinic not found' };
    }

    const { error: deleteError } = await supabase
      .from('doctors')
      .delete()
      .eq('id', doctorId)
      .eq('clinic_id', profile.clinic_id);

    if (deleteError) {
      return { success: false, error: 'Doctor not found or unauthorized' };
    }

    revalidatePath('/admin/dashboard');
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting doctor:', error);
    return { success: false, error: error.message || 'Failed to delete doctor' };
  }
}
