import { z } from 'zod';

export const baseClinicSchema = z.object({
  clinicName: z.string().min(1, 'Clinic name is required'),
  tagline: z.string().optional(),
  description: z.string().optional(),
  address: z.string().min(1, 'Address is required'),
  city: z.string().min(1, 'City is required'),
  state: z.string().optional(),
  zipCode: z.string().optional(),
  phone: z.string().regex(/^\+92\s[1-9][0-9]{8,9}$/, 'Phone number must be in format +92 3XXXXXXXXX (without leading 0)'),
  email: z.string().email('Invalid email address'),
  website: z.string().optional(),
  openTime: z.string().min(1, 'Opening time is required'),
  closeTime: z.string().min(1, 'Closing time is required'),
  workingDays: z.array(z.string()).min(1, 'Select at least one working day'),
  specialties: z.string().min(1, 'Specialties are required'),
  facilities: z.string().optional(),
  emergencyServices: z.boolean().default(false)
});

export const clinicSchema = baseClinicSchema
  .refine((data) => {
    if (data.openTime) {
      return data.openTime >= '06:00';
    }
    return true;
  }, {
    message: 'Opening time must be 06:00 AM or later',
    path: ['openTime'],
  })
  .refine((data) => {
    if (data.openTime && data.closeTime) {
      const isSameDayAfter = data.closeTime > data.openTime;
      const isOvernightUpTo1AM = data.closeTime === '00:00' || data.closeTime === '00:30' || data.closeTime === '01:00';
      return isSameDayAfter || isOvernightUpTo1AM;
    }
    return true;
  }, {
    message: 'Closing time must be after opening time and cannot exceed 01:00 AM',
    path: ['closeTime'],
  });

export type ClinicFormData = z.infer<typeof clinicSchema>;
