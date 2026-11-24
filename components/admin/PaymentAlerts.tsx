'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useSocket } from '@/lib/hooks/useSocket';
import { paymentApi } from '@/lib/payment-api';
import { toast } from 'sonner';

interface PaymentAlert {
  id: string;
  amount_pkr: number;
  tracker: string;
  paid_at: string;
  failure_reason: string | null;
  patient: { name: string; phone: string | null } | null;
  doctor: { name: string } | null;
  hold: { appointment_date: string; slot_time: string; estimated_at?: string; reserved_minutes?: number } | null;
}

export function PaymentAlerts({ clinicId, open, onOpen }: { clinicId?: string; open: boolean; onOpen: () => void }) {
  const [alerts, setAlerts] = useState<PaymentAlert[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const refreshId = useRef(0);
  const { socket, isConnected } = useSocket(clinicId, 'clinic');
  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    try {
      const data = await paymentApi<PaymentAlert[]>('/alerts');
      if (id === refreshId.current) { setAlerts(data); setError(''); }
    }
    catch (err) { if (id === refreshId.current) setError(err instanceof Error ? err.message : 'Could not load payment alerts.'); }
    finally { if (id === refreshId.current) setLoading(false); }
  }, []);

  useEffect(() => {
    const requests = refreshId;
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), 30000);
    socket?.on('queue:updated', refresh);
    return () => { requests.current++; clearTimeout(initial); clearInterval(timer); socket?.off('queue:updated', refresh); };
  }, [socket, isConnected, refresh]);

  const resolve = async (payment: PaymentAlert, action: 'book-token' | 'notify-manual-refund') => {
    if (action === 'notify-manual-refund' && !window.confirm('Notify the patient that the clinic will refund them manually? You must return the money separately in the Safepay dashboard.')) return;
    setBusy(payment.id);
    try {
      await paymentApi(`/${payment.id}/${action}`, 'POST');
      toast.success(action === 'book-token' ? 'Token booked for the original doctor and date.' : 'Manual refund decision recorded.');
      await refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not resolve payment.'); }
    finally { setBusy(null); }
  };

  return <>
    {error && !open && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">Payment alerts are unavailable. {error} <button type="button" className="underline" onClick={() => void refresh()}>Retry</button></p>}
    {alerts.length > 0 && <button type="button" onClick={onOpen} role="alert" className="mb-4 flex w-full items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-left text-amber-950">
      <AlertTriangle className="size-5 shrink-0" /><span className="flex-1 font-semibold">{alerts.length} {alerts.length === 1 ? 'patient has' : 'patients have'} paid but did not get a token</span><span className="text-sm underline">View alerts</span>
    </button>}
    {open && <div className="space-y-4">
      <div className="flex items-center justify-between gap-4"><div><h1 className="text-2xl font-semibold">Payment alerts</h1><p className="text-sm text-slate-500">Book the patient in the original queue or arrange a manual refund.</p></div><Button variant="outline" onClick={() => void refresh()}><RefreshCw className="mr-2 size-4" />Refresh</Button></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
      {loading ? <p>Loading payment alerts…</p> : !error && alerts.length === 0 ? <Card className="p-6 text-slate-500">No unresolved payment alerts.</Card> : alerts.map((payment) => <Card key={payment.id} className="space-y-4 p-5">
        <div className="flex flex-wrap justify-between gap-4"><div><h2 className="font-semibold">{payment.patient?.name || 'Patient'}</h2><p className="text-sm text-slate-500">{payment.patient?.phone || 'No phone on profile'}</p></div><strong>PKR {payment.amount_pkr.toLocaleString()}</strong></div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Doctor / queue</dt><dd>{payment.doctor?.name} · {payment.hold?.appointment_date}</dd></div><div><dt className="text-slate-500">Reserved consultation / estimated arrival</dt><dd>{payment.hold?.reserved_minutes != null ? `${payment.hold.reserved_minutes} min · ` : ''}{payment.hold?.estimated_at ? new Date(payment.hold.estimated_at).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' }) : payment.hold?.slot_time}</dd></div><div><dt className="text-slate-500">Tracker</dt><dd className="break-all font-mono text-xs">{payment.tracker}</dd></div><div><dt className="text-slate-500">Paid at</dt><dd>{payment.paid_at ? new Date(payment.paid_at).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }) : 'Pending reconciliation'}</dd></div></dl>
        {payment.failure_reason && <p className="text-sm text-amber-800">Booking issue: {payment.failure_reason.replaceAll('_', ' ').toLowerCase()}</p>}
        <div className="flex flex-wrap gap-3"><Button className="bg-teal-600 text-white hover:bg-teal-700" disabled={busy !== null} onClick={() => void resolve(payment, 'book-token')}>{busy === payment.id ? 'Processing…' : 'Book token'}</Button><Button variant="outline" disabled={busy !== null} onClick={() => void resolve(payment, 'notify-manual-refund')}>Refund manually</Button></div>
        <p className="text-xs text-slate-500">A manual refund is returned by the clinic in Safepay. ClinicQ records the decision and notifies the patient.</p>
      </Card>)}
    </div>}
  </>;
}
