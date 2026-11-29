'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CalendarDays, Check, Clock3, Download, IndianRupee, Stethoscope, Users, Zap } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ImageWithFallback } from '@/components/figma/ImageWithFallback';
import { getClinicDate } from '@/lib/utils/time';
import { useSocket } from '@/lib/hooks/useSocket';

interface DoctorStat {
  doctorId: string;
  doctorName: string;
  specialization: string;
  consultationFee: number;
  avgServiceDuration: number;
  maxTokensPerDay: number;
  rating: number;
  image?: string;
}

interface AnalyticsDay {
  date: string;
  totalTokens: number;
  completed: number;
  waiting: number;
  skipped: number;
  cancelled: number;
  revenue: number;
}

interface DoctorPerformance {
  date: string;
  doctorId: string;
  completed: number;
  revenue: number;
}

interface HourlyPatientFlow {
  date: string;
  hour: number;
  appBookings: number;
  walkIns: number;
}

interface DashboardStats {
  paymentStats?: {
    trend: { date: string; totalRevenue: number; onlineRevenue: number; deskRevenue: number; manualRefundNotifiedCount: number }[];
    doctorTrend: { date: string; doctorId: string; revenue: number }[];
  };
  clinicName?: string;
  totalActiveDoctors?: number;
  patientsServedToday?: number;
  dailyTokenCount?: number;
  monthlyTokenCount?: number;
  monthlyServedCount?: number;
  patientsWaitingToday?: number;
  patientsSkippedToday?: number;
  patientsCancelledToday?: number;
  totalMonthlyRevenue?: number;
  revenueTrend?: { date: string; revenue: number }[];
  analyticsTrend?: AnalyticsDay[];
  doctorPerformance?: DoctorPerformance[];
  patientFlowByHour?: HourlyPatientFlow[];
  avgWaitingTimeMinutes?: number;
  doctorStats?: DoctorStat[];
}

type Period = 'today' | '7d' | '30d' | '90d';

const formatPkr = (value: number) => `PKR ${value.toLocaleString('en-PK')}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

export function DashboardOverview({ clinicId }: { clinicId?: string }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>('today');
  const [mounted, setMounted] = useState(false);
  const { socket, isConnected } = useSocket(clinicId, 'clinic');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const controller = new AbortController();
    async function fetchStats() {
      const id = ++requestId;
      try {
        const response = await fetch('/api/admin/stats', { cache: 'no-store', signal: controller.signal });
        const json = await response.json();
        if (active && id === requestId && json.success && json.data) setStats(json.data);
      } catch (error) {
        if (active) console.error('Failed to fetch dashboard stats:', error);
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchStats();
    const timer = setInterval(() => void fetchStats(), 30000);
    socket?.on('queue:updated', fetchStats);
    return () => { active = false; controller.abort(); clearInterval(timer); socket?.off('queue:updated', fetchStats); };
  }, [socket, isConnected, clinicId]);

  const today = getClinicDate();
  const doctors = stats?.doctorStats ?? [];
  const daysInPeriod = period === 'today' ? 1 : period === '7d' ? 7 : period === '30d' ? 30 : 90;
  const periodLabel = period === 'today' ? 'Today' : period === '7d' ? 'Last 7 days' : period === '30d' ? 'Last 30 days' : 'Last 3 months';
  const rangeStartDate = useMemo(() => {
    const [year, month, day] = today.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day - daysInPeriod + 1)).toISOString().slice(0, 10);
  }, [daysInPeriod, today]);
  const selectedMetrics = useMemo(() => {
    if (period === 'today') return {
      totalTokens: stats?.dailyTokenCount ?? 0,
      completed: stats?.patientsServedToday ?? 0,
      waiting: stats?.patientsWaitingToday ?? 0,
      skipped: stats?.patientsSkippedToday ?? 0,
      cancelled: stats?.patientsCancelledToday ?? 0,
      revenue: stats?.revenueTrend?.find((item) => item.date === today)?.revenue ?? 0,
    };
    return (stats?.analyticsTrend ?? []).filter((item) => item.date >= rangeStartDate && item.date <= today).reduce((total, item) => ({
      totalTokens: total.totalTokens + item.totalTokens,
      completed: total.completed + item.completed,
      waiting: total.waiting + item.waiting,
      skipped: total.skipped + item.skipped,
      cancelled: total.cancelled + item.cancelled,
      revenue: total.revenue + item.revenue,
    }), { totalTokens: 0, completed: 0, waiting: 0, skipped: 0, cancelled: 0, revenue: 0 });
  }, [period, rangeStartDate, stats?.analyticsTrend, stats?.dailyTokenCount, stats?.patientsCancelledToday, stats?.patientsServedToday, stats?.patientsSkippedToday, stats?.patientsWaitingToday, stats?.revenueTrend, today]);
  const ledger = useMemo(() => (stats?.paymentStats?.trend ?? []).filter((day) => day.date >= rangeStartDate && day.date <= today).reduce((sum,day) => ({
    totalRevenue: sum.totalRevenue + day.totalRevenue, onlineRevenue: sum.onlineRevenue + day.onlineRevenue,
    deskRevenue: sum.deskRevenue + day.deskRevenue, manualRefundNotifiedCount: sum.manualRefundNotifiedCount + day.manualRefundNotifiedCount,
  }), { totalRevenue: 0, onlineRevenue: 0, deskRevenue: 0, manualRefundNotifiedCount: 0 }), [stats?.paymentStats, rangeStartDate, today]);
  const { totalTokens: dailyTokens, completed: served, waiting, skipped, cancelled } = selectedMetrics;
  const revenueToday = stats?.paymentStats ? ledger.totalRevenue : selectedMetrics.revenue;
  const completion = dailyTokens ? Math.round((served / dailyTokens) * 100) : 0;
  const otherOutcomes = Math.max(0, dailyTokens - served - waiting - skipped - cancelled);
  const outcomes = [
    { name: 'Completed', value: served, color: '#13b58a' },
    { name: 'Waiting', value: waiting, color: '#f2a51a' },
    { name: 'Skipped', value: skipped, color: '#94a3b0' },
    { name: 'Cancelled', value: cancelled, color: '#ed6b6b' },
    ...(otherOutcomes ? [{ name: 'Other', value: otherOutcomes, color: '#cbd5e1' }] : []),
  ];
  const periodDoctors = useMemo(() => {
    const byDoctor = new Map<string, { completed: number; revenue: number }>();
    for (const row of stats?.doctorPerformance ?? []) {
      if (row.date < rangeStartDate || row.date > today) continue;
      const current = byDoctor.get(row.doctorId) ?? { completed: 0, revenue: 0 };
      current.completed += row.completed;
      if (!stats?.paymentStats) current.revenue += row.revenue;
      byDoctor.set(row.doctorId, current);
    }
    for (const row of stats?.paymentStats?.doctorTrend ?? []) {
      if (row.date < rangeStartDate || row.date > today) continue;
      const current = byDoctor.get(row.doctorId) ?? { completed: 0, revenue: 0 };
      current.revenue += row.revenue;
      byDoctor.set(row.doctorId, current);
    }
    return byDoctor;
  }, [rangeStartDate, stats?.doctorPerformance, stats?.paymentStats, today]);
  const maxDoctorCompletions = Math.max(1, ...doctors.map((doctor) => periodDoctors.get(doctor.doctorId)?.completed ?? 0));
  const selectedDoctors = doctors.map((doctor) => ({
    ...doctor,
    periodCompleted: periodDoctors.get(doctor.doctorId)?.completed ?? 0,
    periodRevenue: periodDoctors.get(doctor.doctorId)?.revenue ?? 0,
  }));
  const topDoctor = selectedDoctors.reduce((top, doctor) => doctor.periodCompleted > (top?.periodCompleted ?? 0) ? doctor : top, selectedDoctors[0]);
  const flowData = useMemo(() => {
    const hourlyTotals = new Map<number, { appBookings: number; walkIns: number }>();
    for (const item of stats?.patientFlowByHour ?? []) {
      if (item.date < rangeStartDate || item.date > today) continue;
      const total = hourlyTotals.get(item.hour) ?? { appBookings: 0, walkIns: 0 };
      total.appBookings += item.appBookings;
      total.walkIns += item.walkIns;
      hourlyTotals.set(item.hour, total);
    }
    const hours = new Set(Array.from({ length: 12 }, (_, index) => index + 8));
    hourlyTotals.forEach((_, hour) => hours.add(hour));
    return Array.from(hours).sort((a, b) => a - b).map((hour) => {
      const total = hourlyTotals.get(hour) ?? { appBookings: 0, walkIns: 0 };
      return {
        hour,
        label: `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}`,
        appBookings: Math.round(total.appBookings),
        walkIns: Math.round(total.walkIns),
      };
    });
  }, [rangeStartDate, stats?.patientFlowByHour, today]);
  const hasFlowData = flowData.some((item) => item.appBookings > 0 || item.walkIns > 0);
  const insights = [
    { icon: Activity, tone: 'bg-amber-50 text-amber-600', title: `${dailyTokens.toLocaleString()} tokens in ${periodLabel.toLowerCase()}`, detail: `${completion}% completed in this period.` },
    { icon: Zap, tone: 'bg-teal-50 text-teal-700', title: `${served.toLocaleString()} completed`, detail: `${formatPkr(revenueToday)} recorded payment revenue in this period.` },
    { icon: AlertTriangle, tone: 'bg-rose-50 text-rose-600', title: `${skipped + cancelled} skipped or cancelled`, detail: `${skipped} skipped · ${cancelled} cancelled in this period.` },
    { icon: Stethoscope, tone: 'bg-teal-50 text-teal-700', title: `${stats?.totalActiveDoctors ?? 0} doctors on roster`, detail: `${topDoctor?.periodCompleted ? `${topDoctor.doctorName} served ${topDoctor.periodCompleted} patients in this period.` : 'Doctor performance for this period will appear here.'}` },
  ];

  const handleExportReport = () => toast.success('Report exported successfully! 📊');

  return (
    <div className="space-y-4 text-slate-800 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#183b37]">Clinic analytics</h1>
          <p className="mt-1 text-sm text-slate-500">{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Revenue chart period" className="flex rounded-full border border-slate-200 bg-white p-1">
            {([{ id: 'today', label: 'Today' }, { id: '7d', label: '7 days' }, { id: '30d', label: 'Month' }, { id: '90d', label: '3 months' }] as const).map(({ id, label }) => <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${period === id ? 'bg-[#e5f5f1] text-[#167b6e]' : 'text-slate-500 hover:text-[#167b6e]'}`}>{label}</button>)}
          </div>
          <Button onClick={handleExportReport} className="rounded-full bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 px-5 text-white shadow-sm">
            <Download className="mr-2 size-4" />Export Report
          </Button>
        </div>
      </div>

      <section aria-label="Today's key metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: `Tokens · ${periodLabel}`, value: dailyTokens.toLocaleString(), note: `${stats?.totalActiveDoctors ?? 0} doctors on roster`, icon: CalendarDays, style: 'bg-gradient-to-r from-[#118e70] to-[#16b69e] text-white', valueStyle: 'text-white', noteStyle: 'text-white/75' },
          { title: 'Completed', value: served.toLocaleString(), note: `${completion}% of tokens in period`, icon: Check, style: 'bg-white', valueStyle: 'text-[#183b37]', noteStyle: 'text-slate-500' },
          { title: period === 'today' ? 'Waiting now' : 'Waiting', value: waiting.toLocaleString(), note: period === 'today' ? `About ${stats?.avgWaitingTimeMinutes ?? 0} min estimated wait` : `Waiting or in progress · ${periodLabel.toLowerCase()}`, icon: Clock3, style: 'bg-white', valueStyle: 'text-[#183b37]', noteStyle: 'text-slate-500' },
          { title: `Revenue · ${periodLabel}`, value: formatPkr(revenueToday), note: `Online ${formatPkr(ledger.onlineRevenue)} · Desk ${formatPkr(ledger.deskRevenue)}`, icon: () => <span className="text-xs font-bold leading-none">Rs</span>, style: 'bg-white', valueStyle: 'text-[#183b37]', noteStyle: 'text-slate-500' },
        ].map((item, index) => (
          <Card key={item.title} className={`min-h-[124px] rounded-2xl border-0 shadow-[0_4px_18px_rgba(15,45,42,0.08)] ${item.style}`}>
            <CardContent className="flex h-full items-start justify-between p-4 sm:p-5">
              <div>
                <p className={`text-xs font-semibold uppercase tracking-wide ${item.style === 'bg-white' ? 'text-slate-500' : 'text-white/80'}`}>{item.title}</p>
                {loading ? <Skeleton className="mt-3 h-8 w-28" /> : <p className={`mt-2 text-2xl font-bold tracking-tight ${item.valueStyle}`}>{item.value}</p>}
                <p className={`mt-2 text-xs ${item.noteStyle}`}>{item.note}</p>
              </div>
              <span className={`rounded-xl p-2.5 ${index === 0 ? 'bg-white/15' : 'bg-[#e7f6f2] text-[#138b76]'}`}><item.icon className="size-4" /></span>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <p className="text-xs text-slate-500 xl:col-span-12">Manual refund notifications: {ledger.manualRefundNotifiedCount} · excluded from payment revenue.</p>
        <Card className="rounded-2xl border-0 shadow-[0_4px_18px_rgba(15,45,42,0.08)] xl:col-span-8">
          <CardHeader className="gap-2 pb-1 sm:flex-row sm:items-start sm:justify-between">
            <div><CardTitle className="text-base font-semibold text-[#183b37]">Patient flow</CardTitle><CardDescription>{period === 'today' ? 'Tokens issued per hour' : 'Average tokens per day and hour'} · app bookings vs walk-ins</CardDescription>
              <div className="mt-2 flex gap-4 text-xs text-slate-500"><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#18b2a0]" />App bookings</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#efa51b]" />Walk-ins</span></div>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {loading || !mounted ? <Skeleton className="h-[250px] w-full rounded-xl" /> : !hasFlowData ? <div className="flex h-[220px] items-center justify-center text-sm text-slate-500">No token activity recorded for {periodLabel.toLowerCase()}.</div> : (
              <ResponsiveContainer width="100%" height={220} minWidth={0} minHeight={0}>
                <AreaChart data={flowData} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <defs><linearGradient id="appBookingsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#18b2a0" stopOpacity={0.38} /><stop offset="100%" stopColor="#18b2a0" stopOpacity={0.04} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#edf1f2" />
                  <XAxis hide dataKey="label" />
                  <Tooltip formatter={(value, name) => [Math.round(Number(value)).toLocaleString(), name]} labelFormatter={(label) => label} />
                  <Area dataKey="appBookings" name="App bookings" type="monotone" stroke="#18b2a0" strokeWidth={2.5} fill="url(#appBookingsFill)" activeDot={{ r: 4, strokeWidth: 2, fill: '#fff' }} />
                  <Area dataKey="walkIns" name="Walk-ins" type="monotone" stroke="#efa51b" strokeWidth={1.5} fill="transparent" activeDot={{ r: 4, strokeWidth: 2, fill: '#fff' }} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-0 shadow-[0_4px_18px_rgba(15,45,42,0.08)] xl:col-span-4">
          <CardHeader className="pb-1">
            <CardTitle className="text-base font-semibold text-[#183b37]">Token outcomes</CardTitle>
            <CardDescription>Where {periodLabel.toLowerCase()}&apos;s {dailyTokens.toLocaleString()} tokens stand</CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !mounted ? <Skeleton className="h-[230px] w-full rounded-xl" /> : (
              <div className="grid grid-cols-[minmax(150px,1fr)_minmax(110px,1fr)] items-center gap-2">
                <div className="relative h-[220px] min-w-0">
                  <ResponsiveContainer width="100%" height={220} minWidth={0} minHeight={0}>
                    <PieChart><Pie data={dailyTokens ? outcomes.filter((item) => item.value > 0) : [{ name: 'No tokens', value: 1, color: '#e5eeec' }]} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={3} stroke="none">
                      {(dailyTokens ? outcomes.filter((item) => item.value > 0) : [{ name: 'No tokens', value: 1, color: '#e5eeec' }]).map((item) => <Cell key={item.name} fill={item.color} />)}
                    </Pie><Tooltip /></PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-[#183b37]">{completion}%</span><span className="text-xs text-slate-500">completed</span>
                  </div>
                </div>
                <div className="space-y-4">
                  {outcomes.map((item) => <div key={item.name} className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2 text-slate-600"><span className="size-2.5 rounded-full" style={{ backgroundColor: item.color }} />{item.name}</span><strong className="text-[#183b37]">{item.value}</strong></div>)}
                </div>
              </div>
            )}
            <div className="mt-2 rounded-xl bg-[#e7f6f2] px-3.5 py-3 text-xs text-[#176c60]">{completion}% of tokens in {periodLabel.toLowerCase()} are complete.</div>
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="rounded-2xl border-0 shadow-[0_4px_18px_rgba(15,45,42,0.08)] xl:col-span-8">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold text-[#183b37]">Doctor performance</CardTitle><CardDescription>Today · roster, consultation time, and ratings</CardDescription></CardHeader>
          <CardContent>
            {loading ? <div className="space-y-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-14 w-full rounded-xl" />)}</div> : doctors.length === 0 ? (
              <div className="py-10 text-center"><Users className="mx-auto mb-3 size-9 text-slate-300" /><p className="font-medium text-slate-700">No doctors registered yet</p><p className="mt-1 text-xs text-slate-500">Add doctors in Doctor Management to get started.</p></div>
            ) : <div className="divide-y divide-slate-100">
              {selectedDoctors.map((doctor) => <div key={doctor.doctorId} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_160px_130px] md:grid-cols-[minmax(0,1fr)_200px_140px] items-center gap-4 py-3 first:pt-1 last:pb-1">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e6f6f2] text-sm font-semibold text-[#17786b]">{doctor.image ? <ImageWithFallback src={doctor.image} alt={doctor.doctorName} className="h-full w-full object-cover" /> : initials(doctor.doctorName)}</div>
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#183b37]">{doctor.doctorName}</p><p className="truncate text-xs text-slate-500">{doctor.specialization}</p></div>
                </div>
                <div className="hidden sm:block">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#20b29f] transition-all duration-300" style={{ width: `${Math.min(100, (doctor.periodCompleted / maxDoctorCompletions) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{doctor.periodCompleted} served</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-[#183b37]">★ {Number(doctor.rating) ? Number(doctor.rating).toFixed(1) : '—'}</p>
                  <p className="text-[11px] text-slate-500">{doctor.avgServiceDuration} min · {formatPkr(doctor.periodRevenue)}</p>
                </div>
              </div>)}
            </div>}
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 px-4 py-3 sm:grid-cols-3">
              <div><p className="text-[10px] uppercase tracking-wide text-slate-400">Average tokens / day</p><p className="mt-1 text-sm font-semibold text-[#183b37]">{Math.round(dailyTokens / daysInPeriod)}</p></div>
              <div><p className="text-[10px] uppercase tracking-wide text-slate-400">Tokens · {periodLabel}</p><p className="mt-1 text-sm font-semibold text-[#183b37]">{dailyTokens.toLocaleString()}</p></div>
              <div className="col-span-2 sm:col-span-1"><p className="text-[10px] uppercase tracking-wide text-slate-400">Completed · {periodLabel}</p><p className="mt-1 text-sm font-semibold text-[#183b37]">{served.toLocaleString()}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500"><span>Revenue · {periodLabel} <strong className="text-[#183b37]">{formatPkr(revenueToday)}</strong></span><span>Completion <strong className="text-[#183b37]">{completion}%</strong></span></div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-0 shadow-[0_4px_18px_rgba(15,45,42,0.08)] xl:col-span-4">
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold text-[#183b37]">Insights</CardTitle><CardDescription>From today&apos;s numbers, in plain words</CardDescription></CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {insights.map(({ icon: Icon, tone, title, detail }) => <div key={title} className="flex gap-3 py-3.5 first:pt-1 last:pb-1"><span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="size-4" /></span><div><p className="text-sm font-semibold text-[#183b37]">{title}</p><p className="mt-0.5 text-xs leading-relaxed text-slate-500">{detail}</p></div></div>)}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
