import { describe, expect, it } from 'vitest';
import { paymentHoldSchema } from '../server/schemas.js';
import { doctorSchema } from '../../lib/schemas/doctor';

describe('ETA capacity inputs', () => {
  const doctorId = '00000000-0000-4000-8000-000000000001';
  it('books by doctor/date and discards client-selected time, duration, amount and patient identity', () => {
    expect(paymentHoldSchema.parse({ doctorId, date: '2026-11-25', slotTime: '23:59', reservedMinutes: 1, amountPkr: 1, patientId: 'someone-else' }))
      .toEqual({ doctorId, date: '2026-11-25' });
  });
  it('requires a real date without requiring a chosen appointment time', () => {
    expect(paymentHoldSchema.safeParse({ doctorId, date: '2026-11-25' }).success).toBe(true);
    expect(paymentHoldSchema.safeParse({ doctorId, date: '2026-02-30' }).success).toBe(false);
  });
  it.each([7, 10, 20, 30])('accepts a doctor-specific ETA of %i minutes', minutes => {
    expect(doctorSchema.shape.avgServiceDuration.parse(String(minutes))).toBe(minutes);
  });
  it.each([0, -1, 1.5, '', 'invalid'])('rejects an invalid doctor ETA (%s)', minutes => {
    expect(doctorSchema.shape.avgServiceDuration.safeParse(minutes).success).toBe(false);
  });
});
