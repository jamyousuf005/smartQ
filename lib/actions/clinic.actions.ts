'use server';

import { z } from 'zod';
import { auth } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import connectDB from '../mongodb';
import clinicModel from '../models/clinicModel';
import userModel from '../models/userModel';
import { clinicSchema, type ClinicFormData } from '../schemas/clinic';

export async function createClinic(data: ClinicFormData) {
  try {
    const { userId: clerkId } = await auth();
    
    if (!clerkId) {
      return { success: false, error: 'Unauthorized' };
    }

    // Validate using Zod
    const validatedData = clinicSchema.parse(data);

    await connectDB();

    // Get the user from our DB
    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser) {
      return { success: false, error: 'User not found in database' };
    }

    // Create the clinic
    const newClinic = await clinicModel.create({
      ...validatedData,
      ownerId: dbUser._id
    });

    // Link clinic to the user
    dbUser.clinicId = newClinic._id;
    await dbUser.save();

    revalidatePath('/admin/dashboard');

    return { success: true, data: JSON.parse(JSON.stringify(newClinic)) };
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
    const { userId: clerkId } = await auth();
    
    if (!clerkId) {
      return false;
    }

    await connectDB();

    const dbUser = await userModel.findOne({ clerkId });
    if (!dbUser) {
      return false;
    }

    return !!dbUser.clinicId;
  } catch (error) {
    console.error('Error checking clinic setup status:', error);
    return false;
  }
}

export async function getClinicDetails() {
  try {
    const { userId: clerkId } = await auth();
    
    if (!clerkId) {
      return null;
    }

    await connectDB();

    const dbUser = await userModel.findOne({ clerkId }).populate('clinicId');
    if (!dbUser || !dbUser.clinicId) {
      return null;
    }

    // Since we populated clinicId, it contains the clinic document
    return JSON.parse(JSON.stringify(dbUser.clinicId));
  } catch (error) {
    console.error('Error fetching clinic details:', error);
    return null;
  }
}
