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
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';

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
      const [doctorsRes, statsRes] = await Promise.all([
        fetch('/api/admin/doctors'),
        fetch('/api/admin/stats')
      ]);

      const doctorsJson = await doctorsRes.json();
      const statsJson = await statsRes.json();

      if (doctorsJson.success && Array.isArray(doctorsJson.data)) {
        setDoctors(doctorsJson.data);
      }

      if (statsJson.success && statsJson.data) {
        setStats(statsJson.data);
      }

      // Fetch tokens for active clinic
      const tokensRes = await fetch('/api/admin/tokens');
      const tokensJson = await tokensRes.json();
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

  useEffect(() => {
    fetchLiveData();

    if (autoRefresh) {
      const interval = setInterval(fetchLiveData, 4000);
      return () => clearInterval(interval);
    }
  }, [autoRefresh]);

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
      avgServiceDuration: doc.avgServiceDuration || 15,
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
              <Card className="p-6 relative overflow-hidden ring-2 ring-teal-500/30 shadow-md hover:shadow-lg transition-all">
                {/* Header info */}
                <div className="mb-4 pb-4 border-b border-gray-100">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center text-white font-bold text-lg">
                        {queue.doctorName.split(' ')[1]?.charAt(0) || queue.doctorName.charAt(0)}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-gray-900">{queue.doctorName}</h3>
                        <p className="text-sm text-teal-600 font-medium">{queue.specialization}</p>
                      </div>
                    </div>
                    <Badge className="bg-green-100 text-green-700 border-0">
                      <Play className="w-3 h-3 mr-1" />
                      Active Queue
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500 mt-3 bg-gray-50 p-2 rounded-lg">
                    <span>Timings: {queue.startTime} - {queue.endTime}</span>
                    <span className="font-semibold text-gray-700">Fee: PKR {queue.consultationFee}</span>
                  </div>
                </div>

                {/* Current Token Display */}
                <AnimatePresence mode="wait">
                  {queue.currentToken ? (
                    <motion.div
                      key={`current-${queue.currentToken}`}
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.8, opacity: 0 }}
                      className="bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl p-6 mb-4 text-center text-white"
                    >
                      <div className="text-sm mb-1 text-white/80">Now Serving Token</div>
                      <div className="text-6xl font-bold mb-2">{queue.currentToken}</div>
                      <div className="text-base font-medium">{queue.currentPatient}</div>
                    </motion.div>
                  ) : (
                    <div className="bg-gradient-to-br from-slate-50 to-teal-50/50 rounded-2xl p-6 mb-4 text-center border border-teal-100">
                      <AlertCircle className="w-10 h-10 text-teal-600/70 mx-auto mb-2" />
                      <div className="text-gray-900 font-semibold">Queue Initialized</div>
                      <div className="text-xs text-gray-500 mt-1">
                        Ready to process tokens • Max {queue.maxTokensPerDay} tokens/day
                      </div>
                    </div>
                  )}
                </AnimatePresence>

                {/* Footer Stats */}
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    <span>Avg: {queue.avgServiceDuration} mins / patient</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Capacity: {queue.maxTokensPerDay}</span>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Summary Footer */}
      <Card className="p-6 bg-gradient-to-br from-gray-50 to-gray-100 border border-gray-200">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wider mb-1 font-semibold">Active Doctors</div>
            <div className="text-3xl font-bold text-gray-900">{doctorQueues.length}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wider mb-1 font-semibold">Clinic Roster</div>
            <div className="text-3xl font-bold text-teal-600">{doctorQueues.length} Active</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wider mb-1 font-semibold">Served Today</div>
            <div className="text-3xl font-bold text-blue-600">{totalServedToday}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wider mb-1 font-semibold">Avg Waiting Time</div>
            <div className="text-3xl font-bold text-orange-600">{avgWait > 0 ? `${avgWait} mins` : '15 mins'}</div>
          </div>
        </div>
      </Card>
    </div>
  );
}
