import { z } from 'zod';

export const doctorSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  qualification: z.string().min(2, 'Qualification is required'),
  experience: z.coerce.number().min(0, 'Experience must be positive'),
  specialization: z.string().min(2, 'Specialization is required'),
  consultationFee: z.coerce.number().min(0, 'Fee cannot be negative'),
  avgServiceDuration: z.coerce.number().int('ETA must be a whole number of minutes').min(1, 'ETA must be at least 1 minute'),
  workingDays: z.array(z.string()).min(1, 'Select at least one working day'),
  startTime: z.string().min(1, 'Start time is required'),
  endTime: z.string().min(1, 'End time is required'),
  maxTokensPerDay: z.coerce.number().min(1, 'Must allow at least 1 token per day'),
  image: z.string().optional().nullable(),
});

export type DoctorFormData = z.infer<typeof doctorSchema>;
