import { describe, expect, it, vi } from 'vitest';
import { paymentStats } from '../../lib/payment-stats';
import { readAll } from '../../lib/supabase/read-all';

describe('Payment reporting', () => {
  const receipt = { amount_pkr: 1500, provider: 'safepay', status: 'paid', resolution: null, paid_at: '2026-11-24T20:15:00Z', resolved_at: null, doctor_id: 'doctor' };
  it('uses Karachi dates and actual receipts for both totals and doctor revenue', () => {
    const stats = paymentStats([receipt, { ...receipt, amount_pkr: 1000, provider: 'cash_desk' }], '2026-11-25', '2026-11-25');
    expect(stats.daily).toEqual({ totalRevenue: 2500, onlineRevenue: 1500, deskRevenue: 1000, manualRefundNotifiedCount: 0 });
    expect(stats.doctorTrend).toEqual([{ date: '2026-11-25', doctorId: 'doctor', revenue: 2500 }]);
  });
  it('excludes unconfirmed money and counts manual-refund decisions on the resolution date', () => {
    const stats = paymentStats([
      { ...receipt, status: 'created' },
      { ...receipt, status: 'needs_attention' },
      { ...receipt, status: 'failed' },
      { ...receipt, resolution: 'manual_refund_notified', paid_at: '2026-08-01T12:00:00Z', resolved_at: '2026-11-25T04:00:00Z' },
    ], '2026-11-25', '2026-11-25');
    expect(stats.daily).toEqual({ totalRevenue: 0, onlineRevenue: 0, deskRevenue: 0, manualRefundNotifiedCount: 1 });
    expect(stats.doctorTrend).toEqual([]);
  });
  it('loads over 1,000 rows without truncating a busy clinic', async () => {
    const rows = Array.from({ length: 1201 }, (_, id) => ({ id }));
    const range = vi.fn(async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }));
    expect((await readAll({ range })).data).toEqual(rows);
    expect(range).toHaveBeenCalledTimes(3);
  });
  it('fails visibly on a page error instead of returning partial financial totals', async () => {
    const error = new Error('Database unavailable');
    await expect(readAll({ range: async () => ({ data: null, error }) })).rejects.toBe(error);
  });
});
