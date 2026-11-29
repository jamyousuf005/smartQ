'use client';

import Image from 'next/image';
import { useState, useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { motion, AnimatePresence } from 'motion/react';
import {
  User, Clock, Users, Pause, Play, CheckCircle2,
  AlertCircle, Stethoscope, RefreshCw, SkipForward, Loader2, UserPlus, ChevronDown, ChevronUp, Calendar
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import { useSocket } from '@/lib/hooks/useSocket';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Calendar as CalendarComponent } from '../ui/calendar';
import { format } from 'date-fns';
import { format12HourTime as formatTime12h, getActiveShiftDate, isShiftCurrentlyActive, isDoctorWorkingOnDate, getClinicTimeParts, to24HourTime } from '@/lib/utils/time';

interface LiveDoctorQueueCard {
  doctorId: string;
  doctorName: string;
  specialization: string;
  consultationFee: number;
  avgServiceDuration: number;
  maxTokensPerDay: number;
  workingDays: string[];
  startTime: string;
  endTime: string;
  currentToken: number | null;
  currentPatient: string | null;
  activeTokenId: string | null;
  totalWaiting: number;
  status: 'active' | 'paused' | 'completed';
  waitingTokens: any[];
  image: string;
}

function LiveQueueDisplayInternal() {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [doctors, setDoctors] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [liveTokens, setLiveTokens] = useState<any[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const dateStr = format(selectedDate, 'yyyy-MM-dd');
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const isViewingToday = dateStr === todayStr;
  const isFutureDate = dateStr > todayStr;
  const isPastDate = dateStr < todayStr;

  // Queue Management States
  const [expandedDoctorId, setExpandedDoctorId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [pausedDoctors, setPausedDoctors] = useState<Set<string>>(new Set());
  const [skeletonCount, setSkeletonCount] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const cached = Number(localStorage.getItem('clinicq_live_doctor_count'));
      if (cached > 0) return cached;
    }
    return 2;
  });

  // Walk-in States
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInAge, setWalkInAge] = useState('');
  const [isAddingWalkIn, setIsAddingWalkIn] = useState(false);
  const [walkInDoctor, setWalkInDoctor] = useState<string>('');
  const [paidAtDesk, setPaidAtDesk] = useState(false);

  // Update clock every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch real doctors and queue stats for this clinic
  const fetchLiveData = async () => {
    try {
      const [doctorsRes, statsRes, tokensRes] = await Promise.all([
        fetch('/api/admin/doctors'),
        fetch(`/api/admin/stats?date=${dateStr}`),
        fetch(`/api/admin/tokens?date=${dateStr}`)
      ]);

      const [doctorsJson, statsJson, tokensJson] = await Promise.all([
        doctorsRes.json(),
        statsRes.json(),
        tokensRes.json()
      ]);

      if (doctorsJson.success && Array.isArray(doctorsJson.data)) {
        setDoctors(doctorsJson.data);
        const count = doctorsJson.data.length || 1;
        setSkeletonCount(count);
        if (typeof window !== 'undefined') {
          localStorage.setItem('clinicq_live_doctor_count', String(count));
        }
      }

      if (statsJson.success && statsJson.data) {
        setStats(statsJson.data);
        if (statsJson.data.queues) {
          const pausedSet = new Set<string>();
          statsJson.data.queues.forEach((q: any) => {
            if (q.is_paused) {
              pausedSet.add(q.doctor_id);
            }
          });
          setPausedDoctors(pausedSet);
        }
      }

      if (tokensJson.success && Array.isArray(tokensJson.data)) {
        setLiveTokens(tokensJson.data);
      }
    } catch (err) {
      console.warn('Error fetching live queue display data:', err);
    } finally {
      setLoading(false);
    }
  };

  const { socket, isConnected } = useSocket(stats?.clinicId, 'clinic');

  useEffect(() => {
    fetchLiveData();
  }, [selectedDate]);

  useEffect(() => {
    if (!socket || !stats?.clinicId) return;
    const handleUpdate = () => {
      fetchLiveData();
    };

    socket.on('queue:updated', handleUpdate);
    socket.on('token:created', handleUpdate);
    socket.on('TOKEN_CALLED', handleUpdate);
    socket.on('ETA_UPDATED', handleUpdate);
    socket.on('NEXT_PATIENT', handleUpdate);
    socket.on('PATIENT_SERVED', handleUpdate);
    socket.on('PATIENT_SKIPPED', handleUpdate);
    socket.on('PATIENT_CANCELLED', handleUpdate);

    return () => {
      socket.off('queue:updated', handleUpdate);
      socket.off('token:created', handleUpdate);
      socket.off('TOKEN_CALLED', handleUpdate);
      socket.off('ETA_UPDATED', handleUpdate);
      socket.off('NEXT_PATIENT', handleUpdate);
      socket.off('PATIENT_SERVED', handleUpdate);
      socket.off('PATIENT_SKIPPED', handleUpdate);
      socket.off('PATIENT_CANCELLED', handleUpdate);
    };
  }, [socket, stats?.clinicId]);

  const handleAddWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInDoctor || !walkInName) {
      toast.error('Please select a doctor and enter a patient name');
      return;
    }
    if (!paidAtDesk) {
      toast.error('Please confirm payment at desk before proceeding');
      return;
    }
    setIsAddingWalkIn(true);

    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error('Session expired or admin not authenticated. Please log in again.');
        setIsAddingWalkIn(false);
        return;
      }

      const res = await fetch('/api/admin/tokens/walk-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({
          doctorId: walkInDoctor,
          patientName: walkInName,
          paidAtDesk,
          patientAge: walkInAge ? parseInt(walkInAge) : null,
          patientPhone: '',
          appointmentDate: dateStr
        }),
      });

      const json = await res.json();
      if (json.success) {
        toast.success(`Walk-in token #${json.data.tokenNumber} added for ${walkInName}`);
        setPaidAtDesk(false);
        setIsWalkInModalOpen(false);
        setWalkInName('');
        setWalkInAge('');
        setWalkInDoctor('');
        fetchLiveData();
      } else {
        toast.error(json.error || 'Failed to add walk-in patient');
      }
    } catch (err: any) {
      Sentry.captureException(err, { tags: { area: 'admin-queue', action: 'add-walk-in' } });
      toast.error(err?.message || 'Network error: Unable to add walk-in patient. Please check your connection.');
    } finally {
      setIsAddingWalkIn(false);
    }
  };

  const handleNextPatient = async (doctorId: string, tokenId?: string) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setProcessingAction(`next-${doctorId}`);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch('/api/admin/queue/control', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({
          doctorId,
          action: 'next-patient',
          tokenId,
          appointmentDate: dateStr,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.data.message);
        fetchLiveData();
      } else {
        toast.error(json.error || 'Failed to call next patient. Shift may have ended or queue is paused.');
      }
    } catch (err: any) {
      Sentry.captureException(err, { tags: { area: 'admin-queue', action: 'next-patient' } });
      toast.error(err?.message || 'Network error: Unable to advance queue. Please check your connection.');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleSkipPatient = async (doctorId: string, tokenId?: string) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setProcessingAction(`skip-${doctorId}`);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch('/api/admin/queue/control', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({
          doctorId,
          action: 'skip-patient',
          tokenId,
          appointmentDate: dateStr,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.info(json.data.message);
        fetchLiveData();
      } else {
        toast.error(json.error || 'Unable to skip patient. No active waiting token found.');
      }
    } catch (err: any) {
      Sentry.captureException(err, { tags: { area: 'admin-queue', action: 'skip-patient' } });
      toast.error(err?.message || 'Network error: Unable to skip patient. Please check your connection.');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleTogglePause = async (doctorId: string) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setProcessingAction(`pause-${doctorId}`);

    const isPaused = pausedDoctors.has(doctorId);
    const action = isPaused ? 'resume-queue' : 'pause-queue';
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch('/api/admin/queue/control', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({
          doctorId,
          action,
          appointmentDate: dateStr,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.info(json.data.message);
        setPausedDoctors(prev => {
          const newSet = new Set(prev);
          if (isPaused) newSet.delete(doctorId);
          else newSet.add(doctorId);
          return newSet;
        });
        fetchLiveData();
      }
    } catch (err: any) {
      Sentry.captureException(err, { tags: { area: 'admin-queue', action: 'toggle-pause' } });
      toast.error(err?.message || 'Network error: Unable to toggle queue pause status.');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleCancelToken = async (tokenId: string, tokenNumber: number) => {
    if (!confirm(`Are you sure you want to remove token #${tokenNumber} from the queue?`)) return;

    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch(`/api/admin/tokens/${tokenId}/cancel`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || `Token #${tokenNumber} removed successfully`);
        fetchLiveData();
      } else {
        toast.error(json.error || `Failed to remove Token #${tokenNumber}. Please try again.`);
      }
    } catch (err: any) {
      Sentry.captureException(err, { tags: { area: 'admin-queue', action: 'cancel-token' } });
      toast.error(err?.message || `Network error: Unable to remove Token #${tokenNumber}.`);
    }
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  };

  const doctorQueues: LiveDoctorQueueCard[] = doctors.map(doc => {
    const docTokens = liveTokens.filter(t => t.doctorId === doc.id);
    const activeT = docTokens.find(t => t.status === 'in_progress' || t.status === 'In Progress');
    const waitingTokens = docTokens.filter(t =>
      (t.status === 'waiting' || t.status === 'Pending' || t.status === 'Checked-In') &&
      (!activeT || t.id !== activeT.id)
    );

    return {
      doctorId: doc.id,
      doctorName: doc.name,
      specialization: doc.specialization,
      consultationFee: doc.consultationFee,
      avgServiceDuration: doc.avgServiceDuration || 0,
      maxTokensPerDay: doc.maxTokensPerDay || 30,
      workingDays: doc.workingDays || [],
      startTime: doc.startTime || '09:00',
      endTime: doc.endTime || '17:00',
      currentToken: activeT ? activeT.tokenNumber : null,
      currentPatient: activeT ? activeT.patientName : null,
      activeTokenId: activeT ? activeT.id : null,
      totalWaiting: waitingTokens.length,
      status: activeT ? 'active' : 'paused',
      waitingTokens,
      image: doc.image || ''
    };
  });

  const clinicName = stats?.clinicName || 'Your Registered Clinic';
  const greeting = (() => {
    const h = currentTime.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  return (
    <div className="space-y-4 -mt-2">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#183b37]">Live queue tracking</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {format(selectedDate, 'EEEE, MMM d, yyyy')} · {clinicName} — the live floor, all doctors at a glance
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full border-slate-200 bg-white text-slate-700 hover:bg-slate-50 h-9 px-3.5 text-xs font-medium"
              >
                <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#0d9488]" />
                {format(selectedDate, 'MMM d, yyyy')}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-3 rounded-2xl border border-slate-200/80 bg-white shadow-xl" align="end">
              <CalendarComponent
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                disabled={{ before: new Date(new Date().setHours(0, 0, 0, 0)) }}
                className="p-0"
                classNames={{
                  today: 'bg-teal-50 text-[#0d9488] font-semibold rounded-lg',
                  selected: 'bg-[#0d9488] text-white hover:bg-[#0f766e] hover:text-white focus:bg-[#0d9488] focus:text-white rounded-lg',
                }}
              />
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  {format(selectedDate, 'EEEE, MMM d')}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedDate(new Date())}
                  className="h-7 px-2.5 text-xs font-medium text-[#0d9488] hover:text-[#0f766e] hover:bg-teal-50 rounded-lg"
                >
                  Today
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchLiveData()}
            title={isConnected ? 'Live WebSocket Connected' : 'Refresh'}
            className="rounded-full border-slate-200 bg-white text-slate-600 hover:bg-slate-50 h-9 px-3 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>

          <div className="bg-[#0d9488] text-white rounded-full px-4 py-1.5 flex flex-col items-center justify-center leading-none h-9 shadow-sm">
            <span className="text-xs font-mono font-semibold tracking-tight">{formatTime(currentTime)}</span>
            <span className="text-[9px] uppercase tracking-widest text-teal-100 mt-0.5">
              {isConnected ? 'LIVE' : 'SYNC'}
            </span>
          </div>

          <Dialog open={isWalkInModalOpen} onOpenChange={setIsWalkInModalOpen}>
            <DialogTrigger asChild>
              <Button
                disabled={isPastDate}
                title={isPastDate ? "Cannot issue tokens for past dates" : undefined}
                className="bg-[#0d9488] hover:bg-[#0f766e] text-white shadow-sm gap-1.5 rounded-full h-9 px-4 text-xs font-semibold disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {isFutureDate ? 'Book Walk-in' : 'Walk-in Token'}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <form onSubmit={handleAddWalkIn}>
                <DialogHeader>
                  <DialogTitle>{isFutureDate ? 'Book Walk-in for Future Date' : 'Add Walk-in Patient'}</DialogTitle>
                  <DialogDescription>
                    {isFutureDate
                      ? `Book an in-person appointment for ${format(selectedDate, "PPP")}.`
                      : "Enter patient details and select a doctor to issue a token."}
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label>Appointment Date</Label>
                    <div className="text-sm font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-center justify-between">
                      <span>{format(selectedDate, "PPP")}</span>
                      <Badge variant="outline" className={isFutureDate ? "text-blue-600 bg-blue-50 border-blue-200" : "text-teal-600 bg-teal-50 border-teal-200"}>
                        {isFutureDate ? 'Future Date' : 'Today'}
                      </Badge>
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Select Doctor</Label>
                    <Select value={walkInDoctor} onValueChange={setWalkInDoctor}>
                      <SelectTrigger className="w-full h-10 bg-white">
                        <SelectValue placeholder={doctors.length === 0 ? "Loading doctors..." : "Select a doctor"} />
                      </SelectTrigger>
                      <SelectContent className="z-[100] max-h-60" position="popper">
                        {doctors.length === 0 ? (
                          <SelectItem value="none" disabled>
                            No doctors found for this clinic
                          </SelectItem>
                        ) : (
                          doctors.map((doc) => {
                            const rawWorkingDays = doc.workingDays || doc.working_days;
                            const hasConfiguredDays = Array.isArray(rawWorkingDays) && rawWorkingDays.length > 0;
                            const scheduleDate = isViewingToday
                              ? getActiveShiftDate(doc.startTime || doc.start_time, doc.endTime || doc.end_time, rawWorkingDays, currentTime)
                              : dateStr;
                            const isWorking = hasConfiguredDays
                              ? isDoctorWorkingOnDate(rawWorkingDays, new Date(`${scheduleDate}T12:00:00Z`))
                              : true; // Fallback: allow receptionist to issue if schedule is flexible
                            return (
                              <SelectItem key={doc.id} value={doc.id} disabled={!isWorking}>
                                {doc.name} — {doc.specialization} {!isWorking ? '(Off on this day)' : ''}
                              </SelectItem>
                            );
                          })
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="name">Patient Name</Label>
                    <Input
                      id="name"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      placeholder="e.g. John Doe"
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="age">Age (Optional)</Label>
                    <Input
                      id="age"
                      type="number"
                      value={walkInAge}
                      onChange={(e) => setWalkInAge(e.target.value)}
                      placeholder="e.g. 45"
                      min="1"
                      max="150"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <label className="mr-auto flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" className="accent-teal-600" checked={paidAtDesk} onChange={(event) => setPaidAtDesk(event.target.checked)} />Paid at desk *</label>
                  <Button type="button" variant="outline" onClick={() => setIsWalkInModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isAddingWalkIn || !walkInName || !walkInDoctor || !paidAtDesk} className="bg-teal-600 hover:bg-teal-700 text-white">
                    {isAddingWalkIn ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Adding...</>
                    ) : (
                      isFutureDate ? 'Book Appointment' : 'Add Patient'
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {Array.from({ length: skeletonCount }, (_, i) => i + 1).map((n) => (
            <Card key={n} className="rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,45,42,0.05)] bg-white overflow-hidden flex flex-col">
              {/* Header */}
              <div className="p-4 pb-3 flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Skeleton className="w-10 h-10 rounded-full shrink-0" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-44" />
                  </div>
                </div>
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              {/* Now Serving Box */}
              <div className="px-4">
                <Skeleton className="h-[108px] w-full rounded-2xl" />
              </div>
              {/* Controls */}
              <div className="px-4 pt-3 space-y-2">
                <Skeleton className="h-10 w-full rounded-full" />
                <div className="grid grid-cols-3 gap-2">
                  <Skeleton className="h-8 w-full rounded-full" />
                  <Skeleton className="h-8 w-full rounded-full" />
                  <Skeleton className="h-8 w-full rounded-full" />
                </div>
              </div>
              {/* Up Next List */}
              <div className="p-4 pt-3 space-y-2.5">
                <div className="flex justify-between">
                  <Skeleton className="h-3.5 w-14" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
                {[1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-2 py-0.5">
                    <div className="flex items-center gap-2.5">
                      <Skeleton className="w-7 h-7 rounded-full shrink-0" />
                      <div className="space-y-1">
                        <Skeleton className="h-3 w-24" />
                        <Skeleton className="h-2.5 w-12" />
                      </div>
                    </div>
                    <Skeleton className="h-5 w-14 rounded-full" />
                  </div>
                ))}
              </div>
              {/* Footer */}
              <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-3">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-1.5 flex-1 rounded-full" />
                <Skeleton className="h-3.5 w-8" />
              </div>
            </Card>
          ))}
        </div>
      ) : doctorQueues.length === 0 ? (
        <Card className="p-12 text-center rounded-2xl border-slate-100">
          <Stethoscope className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-gray-900 mb-2">No Active Doctors on Roster</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto mb-6">
            There are currently no doctors registered for {clinicName}.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {doctorQueues.map((queue, index) => {
            const isPaused = pausedDoctors.has(queue.doctorId);
            const scheduleDate = isViewingToday
              ? getActiveShiftDate(queue.startTime, queue.endTime, queue.workingDays, currentTime)
              : dateStr;
            const isWorkingOnSelectedDate = isDoctorWorkingOnDate(queue.workingDays, new Date(`${scheduleDate}T12:00:00Z`));
            const isShiftActive = isViewingToday && isWorkingOnSelectedDate && isShiftCurrentlyActive(queue.startTime, queue.endTime);
            const isBeforeShiftToday = isViewingToday && isWorkingOnSelectedDate && (() => {
              if (!queue.startTime) return false;
              const parsedStart = to24HourTime(queue.startTime);
              if (!parsedStart) return false;
              const { currentHours, currentMinutes } = getClinicTimeParts(new Date());
              const currentTotal = currentHours * 60 + currentMinutes;
              const [startH, startM] = parsedStart.split(':').map(Number);
              const startTotal = startH * 60 + (startM || 0);
              const parsedEnd = to24HourTime(queue.endTime);
              const [endH, endM] = (parsedEnd || '00:00').split(':').map(Number);
              const endTotal = endH * 60 + (endM || 0);
              const isOvernight = startTotal > endTotal;
              return currentTotal < startTotal && (!isOvernight || currentTotal > endTotal);
            })();

            const docTokensForDate = liveTokens.filter((t) => {
              if (t.doctorId !== queue.doctorId) return false;
              const tDate = t.appointmentDate || (t.createdAt ? t.createdAt.split('T')[0] : todayStr);
              return tDate === scheduleDate;
            });
            const servedCount = docTokensForDate.filter((t) => t.status === 'completed').length;
            const maxCap = queue.maxTokensPerDay || 30;
            const progressPct = Math.min(100, Math.round((servedCount / maxCap) * 100));
            const initials = queue.doctorName
              .replace(/^Dr\.?\s+/i, '')
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((p: string) => p[0])
              .join('')
              .toUpperCase();
            const isExpanded = expandedDoctorId === queue.doctorId;
            const visibleTokens = isExpanded ? queue.waitingTokens : queue.waitingTokens.slice(0, 6);
            const remainingCount = Math.max(0, queue.waitingTokens.length - 6);

            return (
              <motion.div
                key={queue.doctorId}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <Card className="rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,45,42,0.05)] bg-white overflow-hidden flex flex-col">
                  {/* Card Header */}
                  <div className="p-4 pb-3 flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center font-semibold text-sm">
                        {queue.image ? (
                          <ImageWithFallback
                            src={queue.image}
                            alt={queue.doctorName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#183b37] truncate">{queue.doctorName}</h3>
                        <p className="text-xs text-slate-500 truncate">
                          {queue.specialization} · {formatTime12h(queue.startTime)} – {formatTime12h(queue.endTime)}
                        </p>
                      </div>
                    </div>
                    <Badge
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border-0 shrink-0 ${isFutureDate
                          ? isWorkingOnSelectedDate
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-500'
                          : isPastDate
                            ? 'bg-slate-100 text-slate-500'
                            : isPaused
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-[#e6f6f2] text-[#0d9488]'
                        }`}
                    >
                      {isFutureDate
                        ? isWorkingOnSelectedDate
                          ? 'SCHEDULED'
                          : 'OFF DUTY'
                        : isPastDate
                          ? 'PAST'
                          : isPaused
                            ? 'PAUSED'
                            : 'LIVE'}
                    </Badge>
                  </div>

                  {/* Now Serving / Status Box */}
                  <div className="px-4">
                    <AnimatePresence mode="wait">
                      {isPaused ? (
                        <motion.div
                          key={`paused-${queue.doctorId}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="bg-[#fef3e2] rounded-2xl p-4 min-h-[108px] flex flex-col justify-center"
                        >
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">ON BREAK</span>
                          <div className="text-2xl font-bold text-[#183b37] mt-0.5">Paused</div>
                          <p className="text-xs text-slate-600 mt-1">Patients keep their places in line.</p>
                        </motion.div>
                      ) : queue.currentToken ? (
                        <motion.div
                          key={`current-${queue.currentToken}`}
                          initial={{ scale: 0.98, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.98, opacity: 0 }}
                          className="bg-[#eaf7f4] rounded-2xl p-4 min-h-[108px] flex flex-col justify-center"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0d9488]">
                              NOW SERVING
                            </span>
                            {isViewingToday && !isShiftActive && (
                              <span className="text-[10px] bg-white/80 text-slate-600 px-2 py-0.5 rounded-full">
                                shift ended
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-4">
                            <div>
                              <div className="text-4xl font-bold text-[#183b37] tabular-nums leading-none">
                                {String(queue.currentToken).padStart(2, '0')}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-1">Token number</div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-[#183b37] truncate">{queue.currentPatient}</div>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-[#0d9488]">
                                  In room
                                </span>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      ) : isFutureDate ? (
                        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 min-h-[108px] flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                            {isWorkingOnSelectedDate ? 'UPCOMING SCHEDULE' : 'OFF DUTY'}
                          </span>
                          <div className="text-base font-bold text-[#183b37] mt-1">
                            {!isWorkingOnSelectedDate
                              ? `Not scheduled on ${format(selectedDate, 'EEEE')}s`
                              : `${queue.totalWaiting} patient${queue.totalWaiting === 1 ? '' : 's'} booked`}
                          </div>
                        </div>
                      ) : isPastDate ? (
                        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 min-h-[108px] flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">DAY CONCLUDED</span>
                          <div className="text-base font-bold text-[#183b37] mt-1">
                            {queue.totalWaiting > 0 ? `${queue.totalWaiting} unserved` : 'All consultations concluded'}
                          </div>
                        </div>
                      ) : isBeforeShiftToday ? (
                        <div className="bg-amber-50/70 border border-amber-100 rounded-2xl p-4 min-h-[108px] flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">SHIFT NOT STARTED</span>
                          <div className="text-base font-bold text-[#183b37] mt-1">
                            Opens at {formatTime12h(queue.startTime)}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{queue.totalWaiting} waiting</p>
                        </div>
                      ) : !isShiftActive ? (
                        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 min-h-[108px] flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">SHIFT ENDED</span>
                          <div className="text-base font-bold text-[#183b37] mt-1">
                            {queue.totalWaiting > 0 ? `${queue.totalWaiting} unserved remaining` : 'All consultations wrapped up'}
                          </div>
                        </div>
                      ) : (
                        <div className="bg-[#f4fbf9] border border-teal-100/80 rounded-2xl p-4 min-h-[108px] flex flex-col justify-center">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0d9488]">READY</span>
                          <div className="text-lg font-bold text-[#183b37] mt-0.5">Queue Empty</div>
                          <p className="text-xs text-slate-500 mt-0.5">Ready for next token</p>
                        </div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Primary & Secondary Action Controls */}
                  <div className="px-4 pt-3 space-y-2">
                    {isViewingToday ? (
                      <>
                        {isPaused ? (
                          <Button
                            disabled={isProcessing || !isShiftActive}
                            onClick={() => handleTogglePause(queue.doctorId)}
                            className="w-full rounded-full bg-[#e59a24] hover:bg-[#d48b1a] text-white font-semibold h-10 flex items-center justify-between px-4"
                          >
                            <span className="w-5" />
                            <span className="flex items-center gap-1.5 text-sm">
                              {processingAction === `pause-${queue.doctorId}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                              Resume Queue
                            </span>
                            <span className="w-5 h-5 rounded-full bg-black/20 text-[11px] flex items-center justify-center">
                              {index + 1}
                            </span>
                          </Button>
                        ) : (
                          <Button
                            disabled={isProcessing || (!queue.currentToken && (queue.totalWaiting === 0 || !isShiftActive))}
                            onClick={() => handleNextPatient(queue.doctorId, queue.activeTokenId || undefined)}
                            className="w-full rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white font-semibold h-10 flex items-center justify-between px-4 disabled:opacity-50"
                          >
                            <span className="w-5" />
                            <span className="flex items-center gap-1.5 text-sm">
                              {processingAction === `next-${queue.doctorId}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                              Call Next Patient
                            </span>
                            <span className="w-5 h-5 rounded-full bg-black/20 text-[11px] flex items-center justify-center">
                              {index + 1}
                            </span>
                          </Button>
                        )}

                        <div className="grid grid-cols-3 gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isProcessing || !queue.currentToken || !isShiftActive}
                            onClick={() => handleSkipPatient(queue.doctorId, queue.activeTokenId || undefined)}
                            className="rounded-full border-slate-200 text-slate-700 hover:bg-slate-50 h-8 text-xs font-medium disabled:opacity-40"
                          >
                            {processingAction === `skip-${queue.doctorId}` ? (
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            ) : (
                              <SkipForward className="w-3 h-3 mr-1" />
                            )}
                            Skip
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => fetchLiveData()}
                            className="rounded-full border-slate-200 text-slate-700 hover:bg-slate-50 h-8 text-xs font-medium"
                          >
                            <RefreshCw className="w-3 h-3 mr-1" />
                            Refresh
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isProcessing || !isShiftActive}
                            onClick={() => handleTogglePause(queue.doctorId)}
                            className="rounded-full border-slate-200 text-slate-700 hover:bg-slate-50 h-8 text-xs font-medium disabled:opacity-40"
                          >
                            {processingAction === `pause-${queue.doctorId}` ? (
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            ) : isPaused ? (
                              <Play className="w-3 h-3 mr-1" />
                            ) : (
                              <Pause className="w-3 h-3 mr-1" />
                            )}
                            {isPaused ? 'Resume' : 'Pause'}
                          </Button>
                        </div>
                      </>
                    ) : queue.currentToken ? (
                      <Button
                        size="sm"
                        disabled={isProcessing}
                        onClick={() => handleNextPatient(queue.doctorId, queue.activeTokenId || undefined)}
                        className="w-full rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white h-9 text-xs font-semibold"
                      >
                        {processingAction === `next-${queue.doctorId}` ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Complete & Next
                      </Button>
                    ) : null}
                  </div>

                  {/* Up Next List */}
                  <div className="p-4 pt-3 flex-1 flex flex-col">
                    <div className="flex items-center justify-between text-xs mb-2.5">
                      <span className="font-semibold text-[#183b37]">Up next</span>
                      <span className="text-slate-400 font-medium">{queue.totalWaiting} waiting</span>
                    </div>

                    {visibleTokens.length > 0 ? (
                      <div className="space-y-2 flex-1">
                        {visibleTokens.map((token, i) => {
                          const waitMins = (i + 1) * (queue.avgServiceDuration || 15);
                          const isWalkIn = token.tokenType === 'walk_in' || !token.patientId;
                          return (
                            <div
                              key={token.id}
                              className="flex items-center justify-between gap-2 group py-0.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-full bg-[#0d9488] text-white text-xs font-bold flex items-center justify-center shrink-0">
                                  {String(token.tokenNumber).padStart(2, '0')}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#183b37] truncate">
                                    {token.patientName}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {isWalkIn ? 'Walk-in' : 'App'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {token.payment?.status === 'paid' && (
                                  <Badge className="bg-teal-50 text-teal-700 text-[10px] px-1.5 py-0">
                                    {token.payment.provider === 'cash_desk' ? 'Paid' : 'Paid'}
                                  </Badge>
                                )}
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  ~{waitMins} min
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCancelToken(token.id, token.tokenNumber)}
                                  className="text-[11px] text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 transition-opacity px-1"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {remainingCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDoctorId(isExpanded ? null : queue.doctorId)
                            }
                            className="w-full flex items-center justify-between text-xs font-semibold text-[#0d9488] hover:text-[#0f766e] pt-1"
                          >
                            <span>
                              {isExpanded ? 'Show fewer' : `+ ${remainingCount} more in queue`}
                            </span>
                            <span>{isExpanded ? '↑' : '→'}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 py-3">
                        That&apos;s everyone waiting
                      </div>
                    )}
                  </div>

                  {/* Card Footer: Served Today Progress */}
                  <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-3 text-xs">
                    <span className="text-slate-500 whitespace-nowrap">
                      Served today <strong className="text-[#183b37]">{servedCount} of {maxCap}</strong>
                    </span>
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${isPaused ? 'bg-[#e59a24]' : 'bg-[#0d9488]'
                          }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="text-slate-500 font-medium tabular-nums">{progressPct}%</span>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LiveQueueDisplay() {
  return (
    <Sentry.ErrorBoundary
      fallback={({ error, resetError }) => (
        <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-center space-y-3">
          <h3 className="text-base font-semibold text-red-800">Live Queue Display Encountered an Issue</h3>
          <p className="text-sm text-red-600">The error has been reported to Sentry monitoring.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => resetError()}
            className="border-red-300 text-red-700 hover:bg-red-100"
          >
            Reload Queue Display
          </Button>
        </div>
      )}
    >
      <LiveQueueDisplayInternal />
    </Sentry.ErrorBoundary>
  );
}
