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

  // Walk-in States
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInAge, setWalkInAge] = useState('');
  const [isAddingWalkIn, setIsAddingWalkIn] = useState(false);
  const [walkInDoctor, setWalkInDoctor] = useState<string>('');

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
      console.error('Error fetching live queue display data:', err);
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
          patientAge: walkInAge ? parseInt(walkInAge) : null,
          patientPhone: '',
          appointmentDate: dateStr
        }),
      });
      
      const json = await res.json();
      if (json.success) {
        toast.success(`Walk-in token #${json.data.tokenNumber} added for ${walkInName}`);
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-teal-500 to-blue-600 rounded-3xl p-6 text-white shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold mb-1">{clinicName} — Live Queue Display</h1>
            <p className="text-white/80 text-sm">Real-time doctor queue monitoring and management</p>
          </div>
          <div className="flex items-center justify-between md:justify-end gap-4 flex-wrap">
            <Popover>
              <PopoverTrigger asChild>
                <Button 
                  variant="outline" 
                  className="bg-white/10 hover:bg-white/20 border-white/20 text-white hover:text-white rounded-xl"
                >
                  <Calendar className="mr-2 h-4 w-4" />
                  {format(selectedDate, "PPP")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <CalendarComponent
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => date && setSelectedDate(date)}
                  className="rounded-md border"
                />
              </PopoverContent>
            </Popover>
            <Dialog open={isWalkInModalOpen} onOpenChange={setIsWalkInModalOpen}>
              <DialogTrigger asChild>
                <Button 
                  disabled={isPastDate}
                  title={isPastDate ? "Cannot issue tokens for past dates" : undefined}
                  className="bg-white text-teal-700 hover:bg-slate-100 shadow-md gap-2 rounded-xl border-0 disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  {isFutureDate ? 'Book Walk-in' : 'Add Walk-in'}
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
                    <Button type="button" variant="outline" onClick={() => setIsWalkInModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isAddingWalkIn || !walkInName || !walkInDoctor} className="bg-teal-600 hover:bg-teal-700 text-white">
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

            <Button
              variant="ghost"
              size="sm"
              onClick={() => fetchLiveData()}
              className="bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              {isConnected ? '⚡ Live WebSocket' : 'Refresh'}
            </Button>
            <div className="text-right">
              <div className="text-3xl font-mono tracking-tight">{formatTime(currentTime)}</div>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <Card key={n} className="p-6 space-y-4">
              <Skeleton className="w-12 h-12 rounded-2xl" />
              <Skeleton className="h-36 w-full rounded-2xl" />
            </Card>
          ))}
        </div>
      ) : doctorQueues.length === 0 ? (
        <Card className="p-12 text-center">
          <Stethoscope className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-gray-900 mb-2">No Active Doctors on Roster</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto mb-6">
            There are currently no doctors registered for {clinicName}.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-start">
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
            return (
            <motion.div
              key={queue.doctorId}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
            >
              <Card className="ring-2 ring-teal-500/30 shadow-md transition-all border-0 overflow-hidden flex flex-col bg-white">
                <CardHeader className="flex flex-row items-start justify-between pb-4 bg-slate-50 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl overflow-hidden flex-shrink-0 bg-gradient-to-br from-teal-100 to-blue-100 shadow-sm border border-slate-200 flex items-center justify-center">
                      {queue.image ? (
                        <ImageWithFallback 
                          src={queue.image} 
                          alt={queue.doctorName} 
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-teal-500 to-blue-600 flex items-center justify-center text-white font-bold text-lg">
                          {queue.doctorName.split(' ')[1]?.charAt(0) || queue.doctorName.charAt(0)}
                        </div>
                      )}
                    </div>
                    <div>
                      <CardTitle className="text-lg">{queue.doctorName}</CardTitle>
                      <p className="text-sm text-teal-600 font-medium">{queue.specialization}</p>
                    </div>
                  </div>
                  <Badge className={
                    isFutureDate
                      ? isWorkingOnSelectedDate ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"
                      : isPastDate
                      ? "bg-slate-100 text-slate-600"
                      : isPaused ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-700 hover:bg-green-200"
                  }>
                    {isFutureDate ? (
                      <><Calendar className="w-3 h-3 mr-1" />{isWorkingOnSelectedDate ? 'Scheduled' : 'Off Duty'}</>
                    ) : isPastDate ? (
                      <><Clock className="w-3 h-3 mr-1" />Past Roster</>
                    ) : (
                      <>{isPaused ? <Pause className="w-3 h-3 mr-1" /> : <Play className="w-3 h-3 mr-1" />}{isPaused ? 'Paused' : 'Active'}</>
                    )}
                  </Badge>
                </CardHeader>

                <CardContent className="p-0 flex-1 flex flex-col">
                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex justify-between text-xs text-muted-foreground mb-4">
                      <span>{formatTime12h(queue.startTime)} - {formatTime12h(queue.endTime)}</span>
                      <span className="font-semibold text-slate-700">Fee: PKR {queue.consultationFee}</span>
                    </div>

                    <AnimatePresence mode="wait">
                      {queue.currentToken ? (
                        <motion.div
                          key={`current-${queue.currentToken}`}
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.95, opacity: 0 }}
                          className="bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl p-6 text-center text-white shadow-md flex-1 flex flex-col justify-center min-h-[180px]"
                        >
                          <div className="text-sm mb-1 text-white/80 font-medium uppercase flex items-center justify-center gap-2">
                            <span>Now Serving</span>
                            {isViewingToday && !isShiftActive && (
                              <span className="bg-white/20 text-white text-[11px] px-2 py-0.5 rounded-full font-normal lowercase tracking-normal">
                                shift ended
                              </span>
                            )}
                          </div>
                          <div className="text-6xl font-bold mb-2 text-white">#{queue.currentToken}</div>
                          <div className="text-base font-medium text-white/90">{queue.currentPatient}</div>
                        </motion.div>
                      ) : isFutureDate ? (
                        <div className="bg-gradient-to-br from-slate-50 to-blue-50/40 border border-slate-200 rounded-2xl p-6 text-center flex-1 flex flex-col justify-center items-center min-h-[180px]">
                          <Calendar className="w-10 h-10 text-teal-600/80 mb-2" />
                          <div className="text-slate-900 font-semibold">
                            {isWorkingOnSelectedDate ? 'Upcoming Schedule' : 'Off Duty'}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {!isWorkingOnSelectedDate
                              ? `Doctor is not scheduled on ${format(selectedDate, 'EEEE')}s`
                              : queue.totalWaiting > 0
                              ? `${queue.totalWaiting} patient${queue.totalWaiting > 1 ? 's' : ''} booked for this date`
                              : `Shift scheduled: ${formatTime12h(queue.startTime)} - ${formatTime12h(queue.endTime)}`}
                          </div>
                        </div>
                      ) : isPastDate ? (
                        <div className="bg-gradient-to-br from-slate-50 to-slate-100/70 border border-slate-200 rounded-2xl p-6 text-center flex-1 flex flex-col justify-center items-center min-h-[180px]">
                          <Clock className="w-10 h-10 text-slate-500 mb-2" />
                          <div className="text-slate-900 font-semibold">Day Concluded</div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {queue.totalWaiting > 0
                              ? `${queue.totalWaiting} unserved token${queue.totalWaiting > 1 ? 's' : ''} remained`
                              : 'All consultations concluded'}
                          </div>
                        </div>
                      ) : isBeforeShiftToday ? (
                        <div className="bg-gradient-to-br from-slate-50 to-amber-50/40 border border-amber-100 rounded-2xl p-6 text-center flex-1 flex flex-col justify-center items-center min-h-[180px]">
                          <Clock className="w-10 h-10 text-amber-600/80 mb-2" />
                          <div className="text-slate-900 font-semibold">Shift Not Started</div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {queue.totalWaiting > 0
                              ? `${queue.totalWaiting} patient${queue.totalWaiting > 1 ? 's' : ''} waiting • Opens at ${formatTime12h(queue.startTime)}`
                              : `Shift begins today at ${formatTime12h(queue.startTime)}`}
                          </div>
                        </div>
                      ) : !isShiftActive ? (
                        <div className="bg-gradient-to-br from-slate-50 to-slate-100/70 border border-slate-200 rounded-2xl p-6 text-center flex-1 flex flex-col justify-center items-center min-h-[180px]">
                          <Clock className="w-10 h-10 text-slate-500 mb-2" />
                          <div className="text-slate-900 font-semibold">Shift Ended</div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {queue.totalWaiting > 0 ? `${queue.totalWaiting} unserved patient${queue.totalWaiting > 1 ? 's' : ''} remaining from today's shift` : 'All consultations wrapped up'}
                          </div>
                        </div>
                      ) : (
                        <div className="bg-gradient-to-br from-slate-50 to-teal-50/50 border border-teal-100 rounded-2xl p-6 text-center flex-1 flex flex-col justify-center items-center min-h-[180px]">
                          <AlertCircle className="w-10 h-10 text-teal-600/70 mb-2" />
                          <div className="text-slate-900 font-medium">Queue Empty</div>
                          <div className="text-xs text-muted-foreground mt-1">Ready for tokens</div>
                        </div>
                      )}
                    </AnimatePresence>

                    {/* Inline Controls */}
                    {isViewingToday ? (
                      <div className="flex flex-wrap items-center justify-between mt-6 gap-2">
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isProcessing || !queue.currentToken || !isShiftActive}
                            onClick={() => handleSkipPatient(queue.doctorId, queue.activeTokenId || undefined)}
                            className="border-orange-200 text-orange-600 hover:bg-orange-50 disabled:opacity-40"
                          >
                            {processingAction === `skip-${queue.doctorId}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <SkipForward className="w-4 h-4 mr-2" />}
                            Skip
                          </Button>
                          <Button
                            size="sm"
                            disabled={isProcessing || (!queue.currentToken && (queue.totalWaiting === 0 || !isShiftActive))}
                            onClick={() => handleNextPatient(queue.doctorId, queue.activeTokenId || undefined)}
                            className="bg-teal-600 hover:bg-teal-700 text-white"
                          >
                            {processingAction === `next-${queue.doctorId}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                            {queue.currentToken ? 'Complete & Next' : 'Call Next Patient'}
                          </Button>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isProcessing || !isShiftActive}
                          onClick={() => handleTogglePause(queue.doctorId)}
                          className={isPaused ? "text-teal-600 disabled:opacity-40" : "text-orange-600 disabled:opacity-40"}
                        >
                          {processingAction === `pause-${queue.doctorId}` ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : isPaused ? <Play className="w-4 h-4 mr-1" /> : <Pause className="w-4 h-4 mr-1" />}
                          {isPaused ? 'Resume' : 'Pause'}
                        </Button>
                      </div>
                    ) : queue.currentToken ? (
                      /* When viewing a non-current date where a consultation was left in_progress */
                      <div className="mt-6 flex items-center justify-between gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                        <div className="text-xs text-amber-800 font-medium">
                          Consultation left in progress from {format(selectedDate, "PPP")}
                        </div>
                        <Button
                          size="sm"
                          disabled={isProcessing}
                          onClick={() => handleNextPatient(queue.doctorId, queue.activeTokenId || undefined)}
                          className="bg-teal-600 hover:bg-teal-700 text-white shadow-sm"
                        >
                          {processingAction === `next-${queue.doctorId}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                          {queue.currentToken ? 'Complete & Next' : 'Call Next Patient'}
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-6 py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500 text-center">
                        {isFutureDate
                          ? `Viewing future schedule for ${format(selectedDate, "PPP")}. Live queue controls will activate on that day.`
                          : `Viewing historical roster for ${format(selectedDate, "PPP")}. Live queue controls are disabled for non-current dates.`}
                      </div>
                    )}
                  </div>

                  {/* Expandable Pending Queue */}
                  <div className="bg-slate-50 border-t border-slate-100">
                    <button
                      onClick={() => setExpandedDoctorId(expandedDoctorId === queue.doctorId ? null : queue.doctorId)}
                      className="w-full p-4 flex items-center justify-between hover:bg-slate-100 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-slate-500" />
                        <span className="font-semibold text-sm text-slate-700">Pending Queue ({queue.totalWaiting})</span>
                      </div>
                      {expandedDoctorId === queue.doctorId ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                    </button>
                    
                    <AnimatePresence>
                      {expandedDoctorId === queue.doctorId && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="p-4 pt-0 space-y-2 max-h-[250px] overflow-y-auto">
                            {queue.waitingTokens.length > 0 ? queue.waitingTokens.map((token, i) => (
                              <div key={token.id} className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200 shadow-sm group">
                                <div className="flex items-center gap-3">
                                  <div className="bg-teal-50 text-teal-700 font-bold w-10 h-10 rounded-lg flex items-center justify-center text-sm border border-teal-100">
                                    #{token.tokenNumber}
                                  </div>
                                  <div>
                                    <div className="font-semibold text-sm text-slate-900">{token.patientName}</div>
                                    <div className="text-xs text-slate-500">{token.appointmentTime || `${i * (queue.avgServiceDuration || 15)} min wait`}</div>
                                  </div>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleCancelToken(token.id, token.tokenNumber)}
                                  className="text-red-500 hover:text-red-700 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity h-8 px-2"
                                >
                                  Remove
                                </Button>
                              </div>
                            )) : (
                              <div className="text-center py-4 text-sm text-slate-500 bg-white rounded-lg border border-slate-100">
                                No patients in queue.
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )})}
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
