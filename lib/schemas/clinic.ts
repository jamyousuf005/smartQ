import { z } from 'zod';

export const clinicSchema = z.object({
  clinicName: z.string().min(1, 'Clinic name is required'),
  tagline: z.string().optional(),
  description: z.string().optional(),
  address: z.string().min(1, 'Address is required'),
  city: z.string().min(1, 'City is required'),
  state: z.string().optional(),
  zipCode: z.string().optional(),
  phone: z.string().min(1, 'Phone is required'),
  email: z.string().email('Invalid email address'),
  website: z.string().optional(),
  openTime: z.string(),
  closeTime: z.string(),
  workingDays: z.array(z.string()).min(1, 'Select at least one working day'),
  specialties: z.string().min(1, 'Specialties are required'),
  facilities: z.string().optional(),
  emergencyServices: z.boolean().default(false)
});

export type ClinicFormData = z.infer<typeof clinicSchema>;
