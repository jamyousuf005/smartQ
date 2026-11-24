import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

// Enforces both format (YYYY-MM-DD) and real calendar date validity (rejects 2026-02-30)
const dateValidation = z.string().regex(dateRegex, "Invalid date format (expected YYYY-MM-DD)").refine((val) => {
  const [y, m, d] = val.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}, { message: "Invalid calendar date" }).optional();

export const paymentDateSchema = dateValidation.unwrap();
export const paymentHoldSchema = z.object({
  doctorId: z.string().uuid(),
  date: paymentDateSchema,
});

export const walkInSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  patientName: z.string().min(2, { message: "Patient name must be at least 2 characters long" }).max(100),
  patientPhone: z.string().optional(),
  patientAge: z.number().nullable().optional(),
  paidAtDesk: z.boolean().optional(),
  notes: z.string().max(500).optional(),
  appointmentDate: dateValidation,
});

export const patientBookingSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  clinicId: z.string().uuid({ message: "Invalid clinic ID format" }),
  userId: z.string().optional(),
  notes: z.string().max(500).optional(),
  appointmentDate: dateValidation,
});

export const queueControlSchema = z.object({
  doctorId: z.string().uuid({ message: "Invalid doctor ID format" }),
  action: z.enum(['next-patient', 'skip-patient', 'pause-queue', 'resume-queue', 'start-queue'], {
    errorMap: () => ({ message: "Invalid queue action" })
  }),
  tokenId: z.string().uuid({ message: "Invalid token ID format" }).optional(),
  appointmentDate: dateValidation,
  timeZone: z.string().optional(),
});
