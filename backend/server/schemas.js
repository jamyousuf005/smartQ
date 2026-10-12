import { z } from 'zod';

export const walkInSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  patientName: z.string().min(2, { message: "Patient name must be at least 2 characters long" }).max(100),
  patientPhone: z.string().optional(),
  notes: z.string().max(500).optional(),
  appointmentDate: z.string().optional(),
});

export const patientBookingSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  clinicId: z.string().uuid({ message: "Invalid clinic ID format" }),
  userId: z.string().optional(),
  isFuture: z.boolean().optional(),
  notes: z.string().max(500).optional(),
  appointmentDate: z.string().optional(),
});

export const queueControlSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  action: z.enum(['next-patient', 'skip-patient', 'pause-queue', 'resume-queue', 'start-queue'], {
    errorMap: () => ({ message: "Invalid queue action" })
  }),
  tokenId: z.string().uuid({ message: "Invalid token ID format" }).optional(),
});
