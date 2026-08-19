'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Clock, 
  Users, 
  Pause, 
  Play,
  CheckCircle2,
  AlertCircle,
  Stethoscope,
  RefreshCw
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { useSocket } from '@/lib/hooks/useSocket';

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
  totalWaiting: number;
  status: 'active' | 'paused' | 'completed';
}

export function LiveQueueDisplay() {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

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
        fetch('/api/admin/stats'),
        fetch('/api/admin/tokens')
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

  const [liveTokens, setLiveTokens] = useState<any[]>([]);

  // Initialize Socket.io connection and join clinic room.
  // Note: We use the clinicId from stats once it loads, but for now we'll rely on the backend emitting to all users or the component remounting.
  // Ideally clinicId is fetched from context, but we will pass stats?.clinicId.
  const { socket, isConnected } = useSocket(stats?.clinicId, 'clinic');

  useEffect(() => {
    fetchLiveData();

    if (autoRefresh) {
      const interval = setInterval(fetchLiveData, 4000);
      return () => clearInterval(interval);
    }
  }, [autoRefresh]);

  // Listen for real-time socket updates for the clinic
  useEffect(() => {
    if (!socket || !stats?.clinicId) return;

    const handleUpdate = () => {
      fetchLiveData();
    };

    socket.on('queue:updated', handleUpdate);
    socket.on('TOKEN_CALLED', handleUpdate);

    return () => {
      socket.off('queue:updated', handleUpdate);
      socket.off('TOKEN_CALLED', handleUpdate);
    };
  }, [socket, stats?.clinicId]);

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
    const activeT = docTokens.find(t => t.status === 'in_progress' || t.status === 'In Progress') || docTokens.find(t => t.status === 'waiting');
    const waitingTokens = docTokens.filter(t => t.status === 'waiting');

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
      totalWaiting: waitingTokens.length,
      status: activeT ? 'active' : 'paused'
    };
  });

  const clinicName = stats?.clinicName || 'Your Registered Clinic';
  const totalServedToday = stats?.patientsServedToday ?? 0;
  const avgWait = stats?.avgWaitingTimeMinutes ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-teal-500 to-blue-600 rounded-3xl p-6 text-white shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold mb-1">{clinicName} — Live Queue Display</h1>
            <p className="text-white/80 text-sm">Real-time doctor queue monitoring and active token status</p>
          </div>
          <div className="flex items-center justify-between md:justify-end gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className="bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${autoRefresh ? 'animate-spin' : ''}`} />
              {autoRefresh ? 'Live Syncing' : 'Paused'}
            </Button>
            <div className="text-right">
              <div className="text-3xl font-mono tracking-tight">{formatTime(currentTime)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Loading state with Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <Card key={n} className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <Skeleton className="w-12 h-12 rounded-2xl" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-36 w-full rounded-2xl" />
              <div className="flex justify-between">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-1/4" />
              </div>
            </Card>
          ))}
        </div>
      ) : doctorQueues.length === 0 ? (
        /* Empty state if 0 doctors in database */
        <Card className="p-12 text-center">
          <Stethoscope className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-gray-900 mb-2">No Active Doctors on Roster</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto mb-6">
            There are currently no doctors registered for {clinicName}. Please add doctors in the Doctor Management section to display their live queues here.
          </p>
        </Card>
      ) : (
        /* Doctor Queue Cards Grid */
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {doctorQueues.map((queue, index) => (
            <motion.div
              key={queue.doctorId}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
            >
              <Card className="ring-2 ring-teal-500/30 shadow-md hover:shadow-lg transition-all border-0">
                <CardHeader className="flex flex-row items-start justify-between pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center text-white font-bold text-lg shadow-sm">
                      {queue.doctorName.split(' ')[1]?.charAt(0) || queue.doctorName.charAt(0)}
                    </div>
                    <div>
                      <CardTitle className="text-lg">{queue.doctorName}</CardTitle>
                      <p className="text-sm text-teal-600 font-medium">{queue.specialization}</p>
                    </div>
                  </div>
                  <Badge className="bg-green-100 text-green-700 border-0 hover:bg-green-200">
                    <Play className="w-3 h-3 mr-1" />
                    Active Queue
                  </Badge>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-4 bg-slate-50 p-2 rounded-md border">
                    <span>Timings: {queue.startTime} - {queue.endTime}</span>
                    <span className="font-semibold text-slate-700">Fee: PKR {queue.consultationFee}</span>
                  </div>

                  {/* Current Token Display */}
                  <AnimatePresence mode="wait">
                    {queue.currentToken ? (
                      <motion.div
                        key={`current-${queue.currentToken}`}
                        initial={{ scale: 0.95, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.95, opacity: 0 }}
                        className="bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl p-6 mb-4 text-center text-white shadow-md"
                      >
                        <div className="text-sm mb-1 text-white/80 font-medium tracking-wide uppercase">Now Serving</div>
                        <div className="text-6xl font-bold mb-2 text-white">{queue.currentToken}</div>
                        <div className="text-base font-medium text-white/90">{queue.currentPatient}</div>
                      </motion.div>
                    ) : (
                      <div className="bg-gradient-to-br from-slate-50 to-teal-50/50 border border-teal-100 rounded-2xl p-6 mb-4 text-center">
                        <AlertCircle className="w-10 h-10 text-teal-600/70 mx-auto mb-2" />
                        <div className="text-slate-900 font-medium">Queue Initialized</div>
                        <div className="text-xs text-muted-foreground mt-1">
                          Ready to process tokens • Max {queue.maxTokensPerDay} tokens/day
                        </div>
                      </div>
                    )}
                  </AnimatePresence>

                {/* Footer Stats */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    <span>Avg: {String(queue.avgServiceDuration).padStart(2, '0')} mins / patient</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Capacity: {queue.maxTokensPerDay}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Summary Footer */}
      <Card className="bg-slate-50/50 border shadow-sm">
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 font-semibold">Active Doctors</div>
              <div className="text-3xl font-bold text-slate-900">{doctorQueues.length}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 font-semibold">Clinic Roster</div>
              <div className="text-3xl font-bold text-teal-600">{doctorQueues.length} Active</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 font-semibold">Served Today</div>
              <div className="text-3xl font-bold text-blue-600">{totalServedToday}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 font-semibold">Avg Waiting Time</div>
              <div className="text-3xl font-bold text-orange-600">{avgWait > 0 ? `${avgWait} mins` : '00 mins'}</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
