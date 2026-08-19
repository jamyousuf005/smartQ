'use client';

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Play, 
  Pause, 
  SkipForward, 
  CheckCircle2, 
  Clock,
  Users,
  AlertCircle,
  Stethoscope,
  RefreshCw,
  Loader2,
  UserPlus
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Skeleton } from '../ui/skeleton';
import { toast } from 'sonner';
import { useSocket } from '@/lib/hooks/useSocket';
import { createClient } from '@/lib/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';

interface DoctorItem {
  id: string;
  name: string;
  specialization: string;
  consultationFee: number;
  avgServiceDuration: number;
  maxTokensPerDay: number;
  workingDays: string[];
  startTime: string;
  endTime: string;
}

interface TokenItem {
  id: string;
  tokenNumber: number;
  patientName: string;
  appointmentTime?: string;
  status: 'waiting' | 'in_progress' | 'completed' | 'skipped' | 'cancelled' | 'Pending' | 'Checked-In' | 'In Progress' | 'Completed' | 'Skipped';
  eta?: string;
}

export function QueueManagement() {
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>('');
  const [queuePaused, setQueuePaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [tokens, setTokens] = useState<TokenItem[]>([]);

  // Walk-in state
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInAge, setWalkInAge] = useState('');
  const [isAddingWalkIn, setIsAddingWalkIn] = useState(false);

  // Initialize Socket.io connection and join doctor's room
  const { socket, isConnected } = useSocket(selectedDoctor, 'doctor');

  // Listen for real-time queue updates
  useEffect(() => {
    if (!socket || !selectedDoctor) return;

    const handleQueueUpdate = (data: any) => {
      // Only refresh if the update belongs to the currently viewed doctor
      if (data.doctorId === selectedDoctor) {
        fetchDoctorTokens(selectedDoctor);
      }
    };

    socket.on('queue:updated', handleQueueUpdate);
    socket.on('TOKEN_CALLED', handleQueueUpdate);
    socket.on('token:created', handleQueueUpdate);

    return () => {
      socket.off('queue:updated', handleQueueUpdate);
      socket.off('TOKEN_CALLED', handleQueueUpdate);
      socket.off('token:created', handleQueueUpdate);
    };
  }, [socket, selectedDoctor]);

  // Fetch real doctor roster & live tokens
  useEffect(() => {
    async function fetchDoctors() {
      try {
        const res = await fetch('/api/admin/doctors');
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setDoctors(json.data);
          if (json.data.length > 0) {
            setSelectedDoctor(json.data[0].id);
          }
        }
      } catch (err) {
        console.error('Failed to fetch doctor roster for queue management:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchDoctors();
  }, []);

  const fetchDoctorTokens = async (doctorId: string) => {
    try {
      const res = await fetch(`/api/admin/tokens?doctorId=${doctorId}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setTokens(json.data);
      }
    } catch (err) {
      console.error('Failed to fetch doctor tokens:', err);
    }
  };

  useEffect(() => {
    if (selectedDoctor) {
      fetchDoctorTokens(selectedDoctor);
    }
  }, [selectedDoctor]);

  const doctor = doctors.find(d => d.id === selectedDoctor);
  const activeToken = tokens.find(t => t.status === 'in_progress' || t.status === 'In Progress');
  const pendingTokens = tokens.filter(t => t.status === 'waiting' || t.status === 'Pending' || t.status === 'Checked-In');

  const handleNextPatient = async () => {
    if (!selectedDoctor || isProcessing) return;
    setIsProcessing(true);
    setProcessingAction('next');
    try {
      const supabase = createClient();
      // @react-doctor-disable-next-line
      const { data: { session } } = await supabase.auth.getSession();
      
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'}/api/admin/queue/control`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ doctorId: selectedDoctor, action: 'next-patient' }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.data.message);
        fetchDoctorTokens(selectedDoctor);
      } else {
        toast.error(json.error || 'Failed to advance queue');
      }
    } catch (err) {
      toast.error('Error advancing queue');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleSkipPatient = async (tokenId?: string) => {
    if (!selectedDoctor || isProcessing) return;
    setIsProcessing(true);
    setProcessingAction('skip');
    try {
      const supabase = createClient();
      // @react-doctor-disable-next-line
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'}/api/admin/queue/control`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ doctorId: selectedDoctor, action: 'skip-patient', tokenId }),
      });
      const json = await res.json();
      if (json.success) {
        toast.info(json.data.message);
        fetchDoctorTokens(selectedDoctor);
      } else {
        toast.error(json.error || 'Failed to skip patient');
      }
    } catch (err) {
      toast.error('Error skipping patient');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleTogglePause = async () => {
    if (!selectedDoctor || isProcessing) return;
    setIsProcessing(true);
    setProcessingAction('pause');
    const action = queuePaused ? 'resume-queue' : 'pause-queue';
    try {
      const supabase = createClient();
      // @react-doctor-disable-next-line
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'}/api/admin/queue/control`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ doctorId: selectedDoctor, action }),
      });
      const json = await res.json();
      if (json.success) {
        setQueuePaused(!queuePaused);
        toast.info(json.data.message);
      }
    } catch (err) {
      toast.error('Error toggling queue pause state');
    } finally {
      setIsProcessing(false);
      setProcessingAction(null);
    }
  };

  const handleAddWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctor || !walkInName) return;
    setIsAddingWalkIn(true);
    
    try {
      const supabase = createClient();
      // @react-doctor-disable-next-line
      const { data: { session } } = await supabase.auth.getSession();
      
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'}/api/admin/tokens/walk-in`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ 
          doctorId: selectedDoctor, 
          patientName: walkInName,
          notes: walkInAge ? `Age: ${walkInAge}` : 'Walk-in Patient'
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Walk-in added successfully!');
        setIsWalkInModalOpen(false);
        setWalkInName('');
        setWalkInAge('');
      } else {
        toast.error(json.error || 'Failed to add walk-in patient');
      }
    } catch (err) {
      toast.error('Error adding walk-in patient');
    } finally {
      setIsAddingWalkIn(false);
    }
  };

  const handleMarkCompleted = async (tokenId: string) => {
    handleNextPatient();
  };

  const statusColors: Record<string, string> = {
    'Pending': 'bg-yellow-100 text-yellow-700 border-yellow-200',
    'Checked-In': 'bg-blue-100 text-blue-700 border-blue-200',
    'In Progress': 'bg-purple-100 text-purple-700 border-purple-200',
    'Completed': 'bg-green-100 text-green-700 border-green-200',
    'Skipped': 'bg-gray-100 text-gray-700 border-gray-200',
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton className="h-8 w-64 mb-2" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Card className="p-6">
          <Skeleton className="h-4 w-40 mb-3" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n} className="p-4">
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (doctors.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Stethoscope className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-900 mb-2">No Doctors Registered Yet</h3>
        <p className="text-sm text-gray-500 max-w-md mx-auto mb-6">
          Please add your clinic's doctors in the Doctor Management tab before managing live patient queues.
        </p>
      </Card>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-8">
      {/* Header and Add Patient Button */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-teal-600 to-cyan-600">
            Queue Management
          </h2>
          <p className="text-muted-foreground mt-1 text-lg">
            Monitor and control patient flow in real-time
          </p>
        </div>
        
        {/* ADD WALK-IN PATIENT MODAL */}
        <Dialog open={isWalkInModalOpen} onOpenChange={setIsWalkInModalOpen}>
          <DialogTrigger asChild>
            <Button 
              disabled={!selectedDoctor} 
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md gap-2"
            >
              <UserPlus className="w-5 h-5" />
              Add Walk-in Patient
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px]">
            <form onSubmit={handleAddWalkIn}>
              <DialogHeader>
                <DialogTitle>Add Walk-in Patient</DialogTitle>
                <DialogDescription>
                  Enter the patient's details to issue them a token and instantly add them to the queue.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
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
                <Button type="submit" disabled={isAddingWalkIn || !walkInName}>
                  {isAddingWalkIn ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Adding...</>
                  ) : (
                    'Add Patient'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Doctor Selection */}
      <Card className="p-6 mb-6">
        <Label className="mb-2 block font-semibold text-gray-900">Select Registered Doctor</Label>
        <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
          <SelectTrigger className="w-full h-12 text-base">
            <SelectValue placeholder="Select a doctor" />
          </SelectTrigger>
          <SelectContent>
            {doctors.map((doc) => (
              <SelectItem key={doc.id} value={doc.id}>
                {doc.name} — {doc.specialization} (Fee: PKR {doc.consultationFee})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Card>

      {/* Queue Stats */}
      {/* Queue Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-blue-800">Total Today</CardTitle>
            <div className="p-2 bg-blue-200/50 rounded-md">
              <Users className="h-4 w-4 text-blue-700" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-900">{tokens.length}</div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-yellow-50 to-yellow-100 border-yellow-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-yellow-800">Pending</CardTitle>
            <div className="p-2 bg-yellow-200/50 rounded-md">
              <Clock className="h-4 w-4 text-yellow-700" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-900">{pendingTokens.length}</div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-green-50 to-green-100 border-green-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-green-800">Completed</CardTitle>
            <div className="p-2 bg-green-200/50 rounded-md">
              <CheckCircle2 className="h-4 w-4 text-green-700" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-900">
              {tokens.filter(t => t.status === 'Completed').length}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-purple-800">In Progress</CardTitle>
            <div className="p-2 bg-purple-200/50 rounded-md">
              <AlertCircle className="h-4 w-4 text-purple-700" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-900">{activeToken ? 1 : 0}</div>
          </CardContent>
        </Card>
      </div>

      {/* Active Token */}
      {activeToken && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="bg-gradient-to-br from-purple-50 to-blue-50 border-purple-200 shadow-md">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-purple-900">Currently Serving</h3>
                <Badge className="bg-purple-600 text-white animate-pulse">
                  In Progress
                </Badge>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-4xl font-bold text-purple-950 mb-1">
                    Token #{activeToken.tokenNumber}
                  </div>
                  <p className="text-lg font-semibold text-purple-800">{activeToken.patientName}</p>
                  <p className="text-sm text-purple-600/80">{activeToken.appointmentTime}</p>
                </div>

                <div className="flex gap-2">
                  <Button
                    onClick={() => handleSkipPatient(activeToken.id)}
                    variant="outline"
                    disabled={isProcessing}
                    className="border-orange-300 text-orange-600 hover:bg-orange-50 disabled:opacity-50"
                  >
                    {processingAction === 'skip' ? (
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    ) : (
                      <SkipForward className="w-5 h-5 mr-2" />
                    )}
                    Skip
                  </Button>
                  <Button
                    onClick={handleNextPatient}
                    disabled={isProcessing}
                    className="bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50"
                  >
                    {processingAction === 'next' ? (
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 mr-2" />
                    )}
                    Complete & Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Queue Controls */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Queue Controls</h3>
              <p className="text-sm text-muted-foreground">
                {queuePaused ? 'Queue is currently paused' : 'Queue is running normally'}
              </p>
            </div>
            <Button
              onClick={handleTogglePause}
              disabled={isProcessing}
              variant={queuePaused ? 'default' : 'outline'}
              className={queuePaused 
                ? 'bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50'
                : 'border-orange-200 text-orange-600 hover:bg-orange-50 disabled:opacity-50'
              }
            >
              {processingAction === 'pause' ? (
                <Loader2 className="w-5 h-5 mr-2 animate-spin" />
              ) : queuePaused ? (
                <>
                  <Play className="w-5 h-5 mr-2" />
                  Resume Queue
                </>
              ) : (
                <>
                  <Pause className="w-5 h-5 mr-2" />
                  Pause Queue
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Pending Queue */}
      <Card className="p-6 bg-white border border-slate-200/80 shadow-xs rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100/80 flex items-center justify-center text-teal-600 shadow-2xs">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900 tracking-tight">Pending Queue</h3>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200/60">
                  {pendingTokens.length}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-500 mt-0.5">
                {pendingTokens.length === 1 ? '1 patient waiting in queue' : `${pendingTokens.length} patients waiting in queue`}
              </p>
            </div>
          </div>
        </div>
        
        <div className="space-y-3">
          {pendingTokens.length > 0 ? (
            pendingTokens.map((token, index) => {
              const formattedTokenNum = `#${String(token.tokenNumber).padStart(2, '0')}`;
              const waitTimeText = token.eta || token.appointmentTime || `${index * (doctor?.avgServiceDuration || 15)} min wait`;

              return (
                <motion.div
                  key={token.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{ duration: 0.18, delay: index * 0.04 }}
                  className="group relative flex items-center justify-between p-4 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50/70 hover:border-slate-300 hover:shadow-xs transition-all duration-200 gap-4"
                >
                  {/* Subtle left queue indicator line */}
                  <div className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-teal-500/0 group-hover:bg-teal-500 transition-colors duration-200" />

                  {/* Left: Token Number & Patient Info */}
                  <div className="flex items-center gap-4 min-w-0">
                    {/* Token Number Badge */}
                    <div className="w-14 h-12 rounded-xl bg-teal-50/90 border border-teal-200/60 flex items-center justify-center font-bold text-xl text-teal-800 tracking-tight shrink-0 shadow-2xs group-hover:bg-teal-100/80 transition-colors duration-200">
                      {formattedTokenNum}
                    </div>

                    {/* Patient Details */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-slate-900 text-base truncate group-hover:text-teal-950 transition-colors">
                          {token.patientName || 'Patient'}
                        </p>
                      </div>
                      <p className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Waiting • {waitTimeText}</span>
                      </p>
                    </div>
                  </div>
                  
                  {/* Right: Status Badge & Serve Action Button */}
                  <div className="flex items-center gap-3 shrink-0">
                    {/* Modern Soft Green Status Badge */}
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 shadow-2xs">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Waiting</span>
                    </div>

                    {/* Serve Action Button */}
                    <Button
                      onClick={() => handleMarkCompleted(token.id)}
                      disabled={isProcessing}
                      size="sm"
                      aria-label={`Serve patient ${token.patientName} (Token ${formattedTokenNum})`}
                      title={`Serve Token ${formattedTokenNum}`}
                      className="bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs sm:text-sm px-3.5 py-2 rounded-lg transition-all duration-150 shadow-2xs hover:shadow-xs flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {isProcessing && processingAction === 'next' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline font-semibold">Serve</span>
                    </Button>
                  </div>
                </motion.div>
              );
            })
          ) : (
            <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-slate-200/80 bg-slate-50/40">
              <div className="w-12 h-12 rounded-full bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 mx-auto mb-3 shadow-2xs">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-900 mb-1">No patients waiting</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto font-medium">
                Your queue is currently clear for {doctor?.name || 'the selected doctor'}.
              </p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
