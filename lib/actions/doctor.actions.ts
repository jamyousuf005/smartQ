'use server';

import { z } from 'zod';
import { auth } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import connectDB from '../mongodb';
import doctorModel from '../models/doctorModel';
import userModel from '../models/userModel';
import { doctorSchema, type DoctorFormData } from '../schemas/doctor';
import { uploadImageToCloudinary } from '../cloudinary';

export async function addDoctor(formData: FormData) {
  try {
    const { userId: clerkId } = await auth();
    
    if (!clerkId) {
      return { success: false, error: 'Unauthorized' };
    }

    // Extract data and file
    const doctorDataString = formData.get('data') as string;
    const imageFile = formData.get('image') as File | null;

    if (!doctorDataString) return { success: false, error: 'Missing doctor data' };

    const parsedData = JSON.parse(doctorDataString);
    const validatedData = doctorSchema.parse(parsedData);

    await connectDB();

    // Get the user and their clinic ID
    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser || !dbUser.clinicId) {
      return { success: false, error: 'User or clinic not found' };
    }

    let imageUrl = '';
    if (imageFile && imageFile.size > 0) {
      imageUrl = await uploadImageToCloudinary(imageFile);
    }

    const newDoctor = await doctorModel.create({
      ...validatedData,
      clinicId: dbUser.clinicId,
      rating: 4.5, // Default rating for new doctors
      image: imageUrl || 'https://images.unsplash.com/photo-1632054224659-280be3239aff?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxtYWxlJTIwZG9jdG9yJTIwcHJvZmVzc2lvbmFsfGVufDF8fHx8MTc3MTUwNDE0MXww&ixlib=rb-4.1.0&q=80&w=1080'
    });

    // We can't revalidate /admin/dashboard perfectly inside a client action that doesn't trigger full reload
    // but revalidatePath helps with RSCs fetching this later.
    revalidatePath('/admin/dashboard');

    return { success: true, data: JSON.parse(JSON.stringify(newDoctor)) };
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
    const { userId: clerkId } = await auth();
    
    if (!clerkId) {
      return { success: false, error: 'Unauthorized', data: [] };
    }

    await connectDB();

    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser || !dbUser.clinicId) {
      return { success: false, error: 'User or clinic not found', data: [] };
    }

    const doctors = await doctorModel.find({ clinicId: dbUser.clinicId }).sort({ createdAt: -1 });

    return { success: true, data: JSON.parse(JSON.stringify(doctors)) };
  } catch (error) {
    console.error('Error fetching doctors:', error);
    return { success: false, error: 'Failed to fetch doctors', data: [] };
  }
}

export async function updateDoctor(doctorId: string, formData: FormData) {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) return { success: false, error: 'Unauthorized' };

    const doctorDataString = formData.get('data') as string;
    const imageFile = formData.get('image') as File | null;

    if (!doctorDataString) return { success: false, error: 'Missing doctor data' };

    const parsedData = JSON.parse(doctorDataString);
    const validatedData = doctorSchema.parse(parsedData);

    await connectDB();
    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser || !dbUser.clinicId) {
      return { success: false, error: 'User or clinic not found' };
    }

    let imageUrl = '';
    if (imageFile && imageFile.size > 0) {
      imageUrl = await uploadImageToCloudinary(imageFile);
    }

    const updatePayload: any = { ...validatedData };
    if (imageUrl) {
      updatePayload.image = imageUrl;
    }

    const updatedDoctor = await doctorModel.findOneAndUpdate(
      { _id: doctorId, clinicId: dbUser.clinicId }, // Ensure ownership
      { $set: updatePayload },
      { new: true }
    );

    if (!updatedDoctor) {
      return { success: false, error: 'Doctor not found or unauthorized' };
    }

    revalidatePath('/admin/dashboard');
    return { success: true, data: JSON.parse(JSON.stringify(updatedDoctor)) };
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
    const { userId: clerkId } = await auth();
    if (!clerkId) return { success: false, error: 'Unauthorized' };

    await connectDB();
    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser || !dbUser.clinicId) {
      return { success: false, error: 'User or clinic not found' };
    }

    const result = await doctorModel.deleteOne({ _id: doctorId, clinicId: dbUser.clinicId });

    if (result.deletedCount === 0) {
      return { success: false, error: 'Doctor not found or unauthorized' };
    }

    revalidatePath('/admin/dashboard');
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting doctor:', error);
    return { success: false, error: error.message || 'Failed to delete doctor' };
  }
}
