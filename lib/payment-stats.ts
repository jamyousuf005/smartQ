import { getClinicDate } from '@/lib/utils/time';

interface Receipt {
  amount_pkr: number;
  provider: string;
  status: string;
  resolution: string | null;
  paid_at: string | null;
  resolved_at: string | null;
  doctor_id: string | null;
}

const emptyDay = () => ({ onlineRevenue: 0, deskRevenue: 0, totalRevenue: 0, manualRefundNotifiedCount: 0 });

export function paymentStats(receipts: Receipt[], targetDate: string, today: string) {
  const days = new Map<string, ReturnType<typeof emptyDay>>();
  const doctors = new Map<string, { date: string; doctorId: string; revenue: number }>();
  for (const receipt of receipts) {
    // A manual-refund decision is counted on its resolution date; its receipt
    // never contributes to revenue, even if it was paid in an earlier period.
    const manual = receipt.resolution === 'manual_refund_notified';
    const timestamp = manual ? receipt.resolved_at : receipt.paid_at;
    if (!timestamp || (!manual && receipt.status !== 'paid')) continue;
    const date = getClinicDate(new Date(timestamp));
    const day = days.get(date) ?? emptyDay();
    if (manual) day.manualRefundNotifiedCount += 1;
    else {
      const amount = Number(receipt.amount_pkr) || 0;
      day.totalRevenue += amount;
      if (receipt.provider === 'safepay') day.onlineRevenue += amount;
      else if (receipt.provider === 'cash_desk') day.deskRevenue += amount;
      if (receipt.doctor_id) {
        const key = `${date}:${receipt.doctor_id}`;
        const doctor = doctors.get(key) ?? { date, doctorId: receipt.doctor_id, revenue: 0 };
        doctor.revenue += amount;
        doctors.set(key, doctor);
      }
    }
    days.set(date, day);
  }
  const trend = Array.from(days, ([date, values]) => ({ date, ...values })).sort((a, b) => a.date.localeCompare(b.date));
  const sum = (start: string, end: string) => trend.filter(day => day.date >= start && day.date <= end).reduce((total, day) => ({
    totalRevenue: total.totalRevenue + day.totalRevenue,
    onlineRevenue: total.onlineRevenue + day.onlineRevenue,
    deskRevenue: total.deskRevenue + day.deskRevenue,
    manualRefundNotifiedCount: total.manualRefundNotifiedCount + day.manualRefundNotifiedCount,
  }), emptyDay());
  return { daily: sum(targetDate, targetDate), monthly: sum(`${today.slice(0, 7)}-01`, today), trend, doctorTrend: Array.from(doctors.values()) };
}
